/**
 * Rooms, lobbies and running rounds. It knows nothing about sockets: the server
 * hands it parsed messages and somewhere to send replies.
 */
import { BOT_LOOKS, COUGAR_OPTIONS, DEFAULT_COUGAR, DEFAULT_KID, KID_OPTIONS } from '../cosmetics';
import { MAPS } from '../maps';
import { CougarBot, createKidBots, type KidBot } from '../sim/bots';
import { DT, INTRO_LENGTH } from '../sim/config';
import { buildMap, type GameMap } from '../sim/map';
import { emptyInput, type GameEvent, type InputCommand, type Trap, type World } from '../sim/types';
import { createWorld, step } from '../sim/world';
import { HEADSTARTS, MAX_KIDS, PROTOCOL, SNAPSHOT_EVERY, type LobbyPlayer, type Looks, type RoomConfig, type ServerMessage, type Side } from './protocol';
import { eventsFor, snapshotFor, type Viewer } from './view';

export interface Peer {
  send(message: ServerMessage): void;
}

/** Seconds a dropped player keeps their place, and an empty room stays open. */
const GRACE = 60;
/** Seconds to wait for a slow browser to build the level. */
const LOAD_LIMIT = 30;
const MAX_ROOMS = 32;
const MAX_MEMBERS = MAX_KIDS + 1;

interface Member {
  id: number;
  token: string;
  peer: Peer | null;
  droppedFor: number;
  side: Side;
  looks: Looks;
  ready: boolean;
  queue: { seq: number; input: InputCommand }[];
  last: InputCommand;
  idle: number;
  ack: number;
  /** Set while this player is in the round. */
  viewer: Viewer | null;
  outbox: GameEvent[];
}

interface Game {
  map: GameMap;
  world: World;
  cougar: Member | null;
  kids: (Member | null)[];
  cougarBot: CougarBot | null;
  kidBots: Map<number, KidBot>;
  loading: number;
  intro: number;
  started: boolean;
  ticks: number;
  trapIds: Map<Trap, number>;
}

interface Room {
  code: string;
  members: Member[];
  config: RoomConfig;
  game: Game | null;
  emptyFor: number;
  nextId: number;
}

const random = (limit: number) => crypto.getRandomValues(new Uint32Array(1))[0] % limit;
const secret = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

const num = (v: unknown, lo: number, hi: number, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;

function cleanInput(raw: unknown): InputCommand {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    moveX: num(r.moveX, -1, 1), moveY: num(r.moveY, -1, 1), yaw: num(r.yaw, -1e6, 1e6), pitch: num(r.pitch, -1.25, 1.25),
    sprint: r.sprint === true, run: r.run === true, sneak: r.sneak === true,
    toggleLight: r.toggleLight === true,
    interact: r.interact === true, primary: r.primary === true, use: r.use === true, held: r.held === true,
    cycle: r.cycle === 1 ? 1 : r.cycle === -1 ? -1 : 0,
    focus: r.focus === true, holdBreath: r.holdBreath === true,
  };
}

/** Keeps only choices that exist, so a bad message cannot break anyone's renderer. */
function cleanLook<T extends object>(raw: unknown, options: Record<string, unknown[]>, fallback: T): T {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out = { ...fallback } as Record<string, number>;
  for (const [key, list] of Object.entries(options)) {
    const v = r[key];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < list.length) out[key] = v;
  }
  return out as T;
}

const cleanLooks = (raw: unknown): Looks => {
  const r = (raw ?? {}) as Partial<Looks>;
  return { kid: cleanLook(r.kid, KID_OPTIONS, DEFAULT_KID), cougar: cleanLook(r.cougar, COUGAR_OPTIONS, DEFAULT_COUGAR) };
};

export class Hub {
  private readonly rooms = new Map<string, Room>();
  private readonly seats = new Map<Peer, { room: Room; member: Member }>();
  private readonly maps = new Map<number, GameMap>();

  /** `address` is what friends should open, if the server knows it. */
  constructor(private readonly address: string | null = null) {}

  receive(peer: Peer, raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const message = raw as Record<string, unknown>;
    const seat = this.seats.get(peer);
    if (message.t === 'create' || message.t === 'join' || message.t === 'resume') {
      if (seat) return;
      if (message.v !== PROTOCOL) return peer.send({ t: 'error', text: 'This page is out of date. Reload it.' });
      if (message.t === 'create') this.create(peer, cleanLooks(message.looks));
      else if (message.t === 'join') this.join(peer, String(message.code), cleanLooks(message.looks));
      else this.resume(peer, String(message.code), String(message.token));
      return;
    }
    if (!seat) return;
    const { room, member } = seat;
    if (message.t === 'input') this.input(member, message);
    else if (message.t === 'ready') member.ready = true;
    else if (message.t === 'leave') this.leave(peer, room, member);
    else if (room.game) return;
    else if (message.t === 'side') this.choose(room, member, message.side === 'cougar' ? 'cougar' : 'kid');
    else if (member !== this.host(room)) return;
    else if (message.t === 'config') this.configure(room, message.config);
    else if (message.t === 'start') this.start(room);
  }

  /** The socket closed. Their place is held for a while. */
  drop(peer: Peer): void {
    const seat = this.seats.get(peer);
    if (!seat) return;
    this.seats.delete(peer);
    const { room, member } = seat;
    member.peer = null;
    member.droppedFor = 0;
    member.queue = [];
    if (room.game) this.coverFor(room.game, member);
    this.publish(room);
  }

  /** Advances every room by one simulation tick. */
  tick(): void {
    for (const room of this.rooms.values()) {
      const gone = room.members.filter((m) => !m.peer && (m.droppedFor += DT) > GRACE && !room.game);
      if (gone.length) {
        room.members = room.members.filter((m) => !gone.includes(m));
        this.publish(room);
      }
      if (room.members.every((m) => !m.peer)) {
        room.emptyFor += DT;
        if (room.emptyFor > GRACE) this.rooms.delete(room.code);
        continue;
      }
      room.emptyFor = 0;
      if (room.game) this.play(room, room.game);
    }
  }

  /* --------------------------------------------------------------- lobby */

  private create(peer: Peer, looks: Looks): void {
    if (this.rooms.size >= MAX_ROOMS) return peer.send({ t: 'error', text: 'The server is full.' });
    let code = '';
    do code = String(random(10000)).padStart(4, '0');
    while (this.rooms.has(code));
    const room: Room = { code, members: [], config: { map: 0, kids: 2, headstart: HEADSTARTS[0] }, game: null, emptyFor: 0, nextId: 1 };
    this.rooms.set(code, room);
    this.admit(peer, room, looks);
  }

  private join(peer: Peer, code: string, looks: Looks): void {
    const room = this.rooms.get(code);
    if (!room) return peer.send({ t: 'error', text: 'No game has that code.' });
    if (room.members.length >= MAX_MEMBERS) return peer.send({ t: 'error', text: 'That game is full.' });
    this.admit(peer, room, looks);
  }

  private admit(peer: Peer, room: Room, looks: Looks): void {
    const kids = room.members.filter((m) => m.side === 'kid').length;
    const member: Member = {
      id: room.nextId++, token: secret(), peer, droppedFor: 0, side: kids < MAX_KIDS ? 'kid' : 'cougar', looks,
      ready: false, queue: [], last: emptyInput(), idle: 0, ack: 0, viewer: null, outbox: [],
    };
    room.members.push(member);
    this.seats.set(peer, { room, member });
    peer.send({ t: 'joined', code: room.code, you: member.id, token: member.token, address: this.address });
    this.publish(room);
  }

  private resume(peer: Peer, code: string, token: string): void {
    const room = this.rooms.get(code);
    const member = room?.members.find((m) => m.token === token);
    if (!room || !member) return peer.send({ t: 'error', text: 'That seat is gone.' });
    if (member.peer) this.seats.delete(member.peer);
    member.peer = peer;
    member.queue = [];
    member.ack = 0;
    member.outbox = [];
    this.seats.set(peer, { room, member });
    peer.send({ t: 'joined', code: room.code, you: member.id, token: member.token, address: this.address });
    this.publish(room);
    const game = room.game;
    if (!game || !member.viewer) return;
    // Take the controls back from the bot.
    if (member.viewer.side === 'cougar') game.cougarBot = null;
    else game.kidBots.delete(member.viewer.kid);
    this.sendLoad(room, game, member, true);
  }

  private leave(peer: Peer, room: Room, member: Member): void {
    this.seats.delete(peer);
    member.peer = null;
    if (room.game) this.coverFor(room.game, member);
    room.members = room.members.filter((m) => m !== member);
    if (!room.members.length) this.rooms.delete(room.code);
    else this.publish(room);
  }

  private host(room: Room): Member | undefined {
    return room.members.find((m) => m.peer);
  }

  private choose(room: Room, member: Member, side: Side): void {
    const taken = room.members.filter((m) => m !== member && m.side === side).length;
    if (taken >= (side === 'cougar' ? 1 : MAX_KIDS)) return;
    member.side = side;
    this.publish(room);
  }

  private configure(room: Room, raw: unknown): void {
    const r = (raw ?? {}) as Partial<RoomConfig>;
    room.config = {
      map: Math.round(num(r.map, 0, MAPS.length - 1, room.config.map)),
      kids: Math.round(num(r.kids, 1, MAX_KIDS, room.config.kids)),
      headstart: HEADSTARTS.includes(r.headstart!) ? r.headstart! : room.config.headstart,
    };
    this.publish(room);
  }

  private publish(room: Room): void {
    const host = this.host(room);
    const players: LobbyPlayer[] = room.members.map((m) => ({ id: m.id, side: m.side, host: m === host, connected: !!m.peer }));
    const message: ServerMessage = { t: 'lobby', players, config: room.config, playing: !!room.game };
    for (const m of room.members) m.peer?.send(message);
  }

  /* --------------------------------------------------------------- round */

  private start(room: Room): void {
    const present = room.members.filter((m) => m.peer);
    const cougar = present.find((m) => m.side === 'cougar') ?? null;
    const players = present.filter((m) => m.side === 'kid');
    const count = Math.max(room.config.kids, players.length);
    let map = this.maps.get(room.config.map);
    if (!map) this.maps.set(room.config.map, (map = buildMap(MAPS[room.config.map])));
    const world = createWorld(map, { kids: count, headstart: room.config.headstart, seed: random(2 ** 31) });
    const kids = world.kids.map((k) => players[k.id] ?? null);
    const game: Game = {
      map, world, cougar, kids,
      cougarBot: cougar ? null : new CougarBot(map),
      kidBots: createKidBots(map, world.kids.map((k) => k.id).filter((id) => !kids[id])),
      loading: LOAD_LIMIT, intro: INTRO_LENGTH, started: false, ticks: 0, trapIds: new Map(),
    };
    room.game = game;
    for (const m of room.members) {
      m.viewer = null;
      m.ready = false;
      m.queue = [];
      m.outbox = [];
      m.ack = 0;
      m.idle = 0;
      m.last = emptyInput();
    }
    if (cougar) cougar.viewer = { side: 'cougar', kid: 0, seen: new Map() };
    kids.forEach((m, id) => {
      if (m) m.viewer = { side: 'kid', kid: id, seen: new Map() };
    });
    this.publish(room);
    for (const m of room.members) if (m.viewer) this.sendLoad(room, game, m, false);
  }

  private sendLoad(room: Room, game: Game, member: Member, resumed: boolean): void {
    member.peer?.send({
      t: 'load',
      map: room.config.map,
      side: member.viewer!.side,
      kid: member.viewer!.kid,
      headstart: room.config.headstart,
      kidLooks: game.kids.map((m, i) => m?.looks.kid ?? BOT_LOOKS[i % BOT_LOOKS.length]),
      cougarLook: game.cougar?.looks.cougar ?? DEFAULT_COUGAR,
      resumed,
    });
  }

  /** A bot plays for someone who has dropped out. */
  private coverFor(game: Game, member: Member): void {
    if (game.cougar === member) game.cougarBot = new CougarBot(game.map);
    const id = game.kids.indexOf(member);
    if (id >= 0) game.kidBots.set(id, createKidBots(game.map, [id]).get(id)!);
  }

  private input(member: Member, message: Record<string, unknown>): void {
    if (!member.viewer) return;
    member.queue.push({ seq: num(message.seq, 0, Number.MAX_SAFE_INTEGER), input: cleanInput(message.input) });
    // A burst after a stall is squashed rather than replayed late, keeping any presses.
    while (member.queue.length > 6) {
      const old = member.queue.shift()!.input;
      const next = member.queue[0].input;
      next.interact ||= old.interact;
      next.toggleLight = next.toggleLight !== old.toggleLight;
      next.primary ||= old.primary;
      next.use ||= old.use;
      next.cycle ||= old.cycle;
    }
  }

  private nextInput(member: Member): InputCommand {
    const queued = member.queue.shift();
    if (queued) {
      member.last = queued.input;
      member.ack = queued.seq;
      member.idle = 0;
      return queued.input;
    }
    // Silence for half a second means hands off, not "keep walking".
    if (++member.idle > 30) return emptyInput(member.last.yaw);
    return { ...member.last, interact: false, toggleLight: false, primary: false, use: false, cycle: 0 };
  }

  private play(room: Room, game: Game): void {
    const { world } = game;
    if (!game.started) {
      game.loading -= DT;
      const waiting = room.members.some((m) => m.peer && m.viewer && !m.ready);
      if (waiting && game.loading > 0) return;
      game.started = true;
      this.sendSnapshots(room, game);
      return;
    }
    game.ticks++;
    if (game.intro > 0) {
      game.intro -= DT;
    } else {
      const kidInputs = world.kids.map((k) => game.kidBots.get(k.id)?.update(world) ?? this.nextInput(game.kids[k.id]!));
      const cougarInput = game.cougarBot?.update(world) ?? this.nextInput(game.cougar!);
      step(world, kidInputs, cougarInput);
      for (const m of room.members) {
        if (m.peer && m.viewer) m.outbox.push(...eventsFor(world, m.viewer, world.events));
      }
      world.events.length = 0;
    }
    const over = world.phase === 'over';
    if (over || game.ticks % SNAPSHOT_EVERY === 0) this.sendSnapshots(room, game);
    if (!over) return;
    room.game = null;
    for (const m of room.members) m.viewer = null;
    this.publish(room);
  }

  private sendSnapshots(room: Room, game: Game): void {
    for (const m of room.members) {
      if (!m.peer || !m.viewer) continue;
      m.peer.send({ t: 'snap', ack: m.ack, intro: game.intro > 0, events: m.outbox, ...snapshotFor(game.world, m.viewer, game.trapIds) });
      m.outbox = [];
    }
  }
}
