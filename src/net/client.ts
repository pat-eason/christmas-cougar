/**
 * The browser's end of an online round. The server owns the rules; this keeps a
 * local copy of the world to draw, moves your own character at once, and eases
 * everyone else between snapshots.
 */
import { COUGAR, DT, KID } from '../sim/config';
import type { GameMap } from '../sim/map';
import type { Actor, Cougar, InputCommand, Kid, Trap, World } from '../sim/types';
import { cougarSolid, createWorld, isCrawling, kidSolid, moveActor, stepDoors } from '../sim/world';
import { SNAPSHOT_EVERY, type ClientMessage, type ServerMessage, type Side, type Snapshot } from './protocol';

export class Connection {
  onMessage: (message: ServerMessage) => void = () => {};
  onClose: () => void = () => {};

  private constructor(private readonly socket: WebSocket) {
    socket.onmessage = (e) => this.onMessage(JSON.parse(e.data as string) as ServerMessage);
    socket.onclose = () => this.onClose();
  }

  /** The game server shares an address with the page. */
  static open(url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${import.meta.env.BASE_URL}ws`): Promise<Connection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const fail = () => reject(new Error('No game server answered.'));
      const timer = setTimeout(() => {
        socket.close();
        fail();
      }, 4000);
      socket.onerror = () => {
        clearTimeout(timer);
        fail();
      };
      socket.onopen = () => {
        clearTimeout(timer);
        resolve(new Connection(socket));
      };
    });
  }

  send(message: ClientMessage): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close(): void {
    this.onClose = () => {};
    this.onMessage = () => {};
    this.socket.close();
  }
}

/** Moves your own character the way the server is about to. */
function predict(world: World, side: Side, actor: Kid | Cougar, input: InputCommand): void {
  const moving = Math.hypot(input.moveX, input.moveY) > 0.3;
  let speed: number;
  if (side === 'kid') {
    const kid = actor as Kid;
    kid.sneaking = input.sneak || isCrawling(world.map, kid);
    kid.sprinting = input.sprint && moving && !kid.sneaking && !kid.exhausted && kid.stamina > 0;
    speed = KID.speed[kid.sneaking ? 'sneak' : kid.sprinting ? 'sprint' : input.run || input.sprint ? 'run' : 'walk'];
  } else {
    const cougar = actor as Cougar;
    cougar.sneaking = input.sneak;
    speed = COUGAR.speed[input.sneak ? 'sneak' : input.sprint ? 'sprint' : 'walk'] * (cougar.slow > 0 ? 0.5 : 1);
  }
  actor.yaw = input.yaw;
  actor.pitch = input.pitch;
  const solid = side === 'kid' ? kidSolid(world, actor as Kid) : cougarSolid(world);
  const radius = side === 'kid' ? KID.radius : COUGAR.radius;
  actor.speed = moveActor(world, actor, input, speed, radius, solid) / DT;
}

interface Glide {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  k: number;
}

export class NetMatch {
  readonly world: World;
  /** True once the server has everyone loaded and has sent the first picture. */
  started = false;
  intro = true;
  private seq = 0;
  private pending: { seq: number; input: InputCommand }[] = [];
  private readonly glides = new Map<Actor, Glide>();
  private readonly traps = new Map<number, Trap>();

  constructor(
    map: GameMap,
    readonly side: Side,
    readonly id: number,
    kids: number,
    headstart: number,
    private readonly send: (message: ClientMessage) => void,
  ) {
    this.world = createWorld(map, { kids, headstart, seed: 0 });
    // What is in the drawers is the server's secret.
    this.world.loot.clear();
  }

  private get own(): Kid | Cougar {
    return this.side === 'kid' ? this.world.kids[this.id] : this.world.cougar;
  }

  private predictable(actor: Kid | Cougar): boolean {
    if (this.intro || this.world.phase === 'over' || actor.busy) return false;
    if (this.side === 'kid') return (actor as Kid).status === 'active';
    return this.world.phase === 'hunt' && (actor as Cougar).state === 'ready';
  }

  receive(snap: Snapshot): void {
    const { world } = this;
    const first = !this.started;
    this.started = true;
    this.intro = snap.intro;
    world.time = first || Math.abs(world.time - snap.time) > 0.25 ? snap.time : world.time + (snap.time - world.time) * 0.2;
    world.phase = snap.phase;
    world.headstart = snap.headstart;
    world.winner = snap.winner;
    snap.doors.forEach((d, i) => {
      const door = world.doors[i];
      door.open = d.open;
      door.locked = d.locked;
      if (first || Math.abs(door.swing - d.swing) > 0.35) door.swing = d.swing;
    });
    world.lamps.splice(0, world.lamps.length, ...snap.lamps);
    world.lights.splice(0, world.lights.length, ...snap.lights);
    world.droppedKey = snap.droppedKey;
    world.garage = snap.garage;
    world.elevator = snap.elevator;
    world.cuckoo = snap.cuckoo;
    world.scents = snap.scents;
    world.traps = snap.traps.map(({ id, ...fields }) => {
      const trap = this.traps.get(id);
      if (!trap) this.traps.set(id, { ...fields });
      return Object.assign(this.traps.get(id)!, fields);
    });

    snap.kids.forEach((kid, i) => {
      this.adopt(world.kids[i], { ...kid, searched: new Set(kid.searched) }, this.side === 'kid' && i === this.id, snap.ack, first);
    });
    this.adopt(world.cougar, snap.cougar, this.side === 'cougar', snap.ack, first);
    world.events.push(...snap.events);
  }

  private adopt<T extends Kid | Cougar>(actor: T, next: T, mine: boolean, ack: number, first: boolean): void {
    const { x, y, z, yaw } = actor;
    const jumped = first || actor.floor !== next.floor || !!actor.unseen !== !!next.unseen || Math.hypot(next.x - x, next.z - z) > 2;
    // Fields the server leaves out mean "not set", so clear before copying.
    actor.unseen = false;
    Object.assign(actor, next);
    if (mine) {
      this.pending = this.pending.filter((p) => p.seq > ack);
      if (this.predictable(actor)) {
        this.glides.delete(actor);
        for (const p of this.pending) predict(this.world, this.side, actor, p.input);
        return;
      }
    }
    if (jumped) {
      this.glides.delete(actor);
      return;
    }
    this.glides.set(actor, { fromX: x, fromY: y, fromZ: z, toX: next.x, toY: next.y, toZ: next.z, k: 0 });
    Object.assign(actor, { x, y, z, yaw: mine ? next.yaw : yaw + Math.atan2(Math.sin(next.yaw - yaw), Math.cos(next.yaw - yaw)) * 0.6 });
  }

  /** One tick on this side of the wire. */
  tick(input: InputCommand): void {
    const { world } = this;
    if (!this.started || world.phase === 'over') return;
    const seq = ++this.seq;
    this.send({ t: 'input', seq, input });
    if (this.intro) return;
    this.pending.push({ seq, input });
    if (this.pending.length > 90) this.pending.shift();

    world.time += DT;
    if (world.phase === 'headstart') world.headstart = Math.max(0, world.headstart - DT);
    stepDoors(world);
    const own = this.own;
    if (this.predictable(own)) predict(world, this.side, own, input);
    for (const [actor, g] of this.glides) {
      g.k = Math.min(1, g.k + 1 / SNAPSHOT_EVERY);
      actor.x = g.fromX + (g.toX - g.fromX) * g.k;
      actor.y = g.fromY + (g.toY - g.fromY) * g.k;
      actor.z = g.fromZ + (g.toZ - g.fromZ) * g.k;
      if (g.k >= 1) this.glides.delete(actor);
    }
    for (const actor of [...world.kids, world.cougar]) if (actor.busy) actor.busy.t += DT;
    if (world.cougar.state !== 'ready') world.cougar.t -= DT;
  }
}
