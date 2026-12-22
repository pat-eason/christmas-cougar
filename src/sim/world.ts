/** The authoritative game rules, advanced one fixed tick at a time. */
import { searchBlock } from './illumination';
import { COUGAR, DT, FLOOR_H, KID, NOISE, SCENT_LIFE } from './config';
import { roomAt, type Collider, type DoorSlot, type Furniture, type GameMap } from './map';
import { applyStairs, moveBody, overlaps, wallsBetween, type SolidTest } from './physics';
import {
  COMPONENT_NAMES, RECIPES, SOURCE_COUGAR, SOURCE_WORLD, TRAP_KINDS,
  type Actor, type Component, type Cougar, type InputCommand, type Kid, type Loot, type Noise,
  type NoiseKind, type World,
} from './types';

export const KID_NAMES = ['Timmy', 'Susie', 'Marcus', 'Priya'];
const TAU = Math.PI * 2;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const forward = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
export const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function shuffle<T>(list: T[], rng: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/* ------------------------------------------------------------------ setup */

export interface WorldOptions {
  kids: number;
  headstart: number;
  seed: number;
}

export function createWorld(map: GameMap, opts: WorldOptions): World {
  const rng = mulberry32(opts.seed);
  const blank = () => ({ marbles: 0, string: 0, bell: 0, bricks: 0, toy: 0, tape: 0 });
  const kids: Kid[] = Array.from({ length: opts.kids }, (_, id) => {
    const s = map.def.kidSpawns[id % map.def.kidSpawns.length];
    return {
      id, name: KID_NAMES[id % KID_NAMES.length], status: 'active',
      floor: s.floor, x: s.x, y: s.floor * FLOOR_H, z: s.z, yaw: rng() * TAU, pitch: 0,
      speed: 0, sneaking: false, busy: null, stride: 0,
      stamina: KID.staminaMax, regenWait: 0, exhausted: false, sprinting: false,
      breath: KID.breathMax, holding: false, winded: false, breatheT: 0, scentT: 0,
      hideSpot: -1, returnPos: { x: s.x, z: s.z }, hideYaw: 0,
      flashlight: false, flashlightOn: false, shoesFound: false, shoesOn: false, hasKey: false, inventory: blank(), recipe: 0, searched: new Set(),
    };
  });

  const cs = map.def.cougarSpawn;
  const cougar: Cougar = {
    floor: cs.floor, x: cs.x, y: cs.floor * FLOOR_H, z: cs.z, yaw: 0, pitch: 0, speed: 0,
    sneaking: false, busy: null, stride: 0,
    state: 'ready', t: 0, slow: 0, focus: 0, pounceDir: { x: 0, z: 0 }, cooldown: 0,
    ventAt: -1, ventPick: 0, maulKid: -1,
  };

  const doors = map.doors.map((d) => ({
    open: d.kind === 'open',
    swing: d.kind === 'open' ? 1 : 0,
    locked: d.kind === 'exit' || d.kind === 'garage',
  }));
  for (const d of map.doors) {
    if (d.kind === 'door' && !d.lockable && rng() < 0.35) {
      doors[d.id].open = true;
      doors[d.id].swing = 1;
    }
  }
  const lights = map.rooms.map((r) => !r.outdoor && !r.noLamp && rng() < 0.4);

  const cuckooF = map.furniture.find((f) => f.kind === 'cuckoo');
  const world: World = {
    map, time: 0, headstart: opts.headstart, phase: opts.headstart > 0 ? 'headstart' : 'hunt', winner: null,
    kids, cougar, doors, lights, lamps: map.lamps.map(() => false),
    initialDoors: doors.map((d) => d.open), initialLights: [...lights],
    loot: new Map(), droppedKey: null, traps: [], scents: [], noises: [], events: [], garage: null,
    elevator: { floor: map.def.elevatorFloors?.[0] ?? 0, target: -1, t: 0 },
    cuckoo: cuckooF ? { timer: 0, calls: 0, cooldown: 0, furniture: cuckooF.id } : null,
    rng,
  };
  placeLoot(world);
  return world;
}

function placeLoot(world: World): void {
  const { map, rng, loot } = world;
  const spawnRooms = new Set(map.def.kidSpawns.map((s) => roomAt(map, s.floor, s.x, s.z)));
  const spots = shuffle(map.furniture.filter((f) => f.spec.search), rng);
  const taken = new Set<number>();
  const claim = (item: Loot, prefer: (f: Furniture) => boolean) => {
    const spot = spots.find((f) => !taken.has(f.id) && prefer(f)) ?? spots.find((f) => !taken.has(f.id));
    if (!spot) throw new Error(`${map.def.id}: not enough places to hide things`);
    taken.add(spot.id);
    loot.set(spot.id, [item]);
  };
  claim({ type: 'key' }, (f) => !spawnRooms.has(f.room));
  for (const kid of world.kids) claim({ type: 'shoes', owner: kid.id }, (f) => !spawnRooms.has(f.room));
  // A cache in each starting bedroom. Keep duplicate flashlights for other kids.
  for (const room of spawnRooms) {
    const spot = spots.find(f => f.room === room && !taken.has(f.id));
    if (!spot) continue;
    taken.add(spot.id);
    loot.set(spot.id, [{ type: 'flashlight' }]);
  }
  const parts = Object.keys(COMPONENT_NAMES) as Component[];
  const bag = shuffle([...parts, ...parts, ...parts], rng);
  for (const spot of spots) {
    if (taken.has(spot.id)) continue;
    const part = bag.pop() ?? (rng() < 0.4 ? parts[Math.floor(rng() * parts.length)] : null);
    if (part) loot.set(spot.id, [{ type: 'part', part }]);
  }
}

/* ---------------------------------------------------------------- queries */

export const doorSolid = (world: World, id: number) => world.doors[id].swing < 0.6;

export function kidSolid(world: World, kid: Kid): SolidTest {
  return (c: Collider) => {
    if (c.block === 'cougar') return false;
    if (c.door === undefined) return true;
    if (doorSolid(world, c.door)) return true;
    // No going out into the snow in your socks.
    const d = world.map.doors[c.door];
    return !kid.shoesOn && d.rooms.some((r) => r >= 0 && world.map.rooms[r].escape);
  };
}

export function cougarSolid(world: World): SolidTest {
  return (c: Collider) => {
    if (c.door === undefined) return true;
    const d = world.map.doors[c.door];
    if (d.rooms.some((r) => r >= 0 && world.map.rooms[r].escape)) return true;
    return doorSolid(world, c.door);
  };
}

const sightSolid = (world: World): SolidTest => (c) => c.door === undefined || doorSolid(world, c.door);

export function canSee(world: World, a: Actor, b: { floor: number; x: number; z: number }): boolean {
  if (a.floor !== b.floor) return false;
  return wallsBetween(world.map, a.floor, a.x, a.z, b.x, b.z, sightSolid(world), 1) === 0;
}

/**
 * How far above the threshold of hearing a noise is at a listener. Zero or less
 * means it is not heard. Walls and floors muffle.
 */
export function hearing(world: World, noise: Noise, l: { floor: number; x: number; z: number }): number {
  const floors = Math.abs(noise.floor - l.floor);
  const dist = Math.hypot(noise.x - l.x, noise.z - l.z) + floors * FLOOR_H;
  let margin = noise.loudness - dist - floors * 2.5;
  if (margin <= 0) return margin;
  margin -= 1.5 * wallsBetween(world.map, l.floor, l.x, l.z, noise.x, noise.z, sightSolid(world), 6);
  return margin;
}

export function emit(world: World, at: { floor: number; x: number; z: number }, kind: NoiseKind, loudness: number, source: number): void {
  const noise: Noise = { floor: at.floor, x: at.x, z: at.z, kind, loudness, source, time: world.time };
  world.noises.push(noise);
  world.events.push({ type: 'noise', noise });
}

const say = (world: World, to: 'all' | 'kids' | 'cougar' | number, text: string) =>
  world.events.push({ type: 'message', to, text });

const inElevator = (world: World, a: Actor) => {
  const r = roomAt(world.map, a.floor, a.x, a.z);
  return r >= 0 && world.map.rooms[r].id.startsWith('elevator');
};

/** Whether this side of a lockable door is the side with the latch. */
function insideLock(world: World, door: DoorSlot, a: Actor): boolean {
  const r = roomAt(world.map, a.floor, a.x, a.z);
  return door.rooms.includes(r) && r >= 0 && !/^(hall|lobby|stair|corridor)/.test(world.map.rooms[r].id);
}

/* ------------------------------------------------------------ interaction */

export type Target =
  | { type: 'door'; id: number; label: string; use?: string }
  | { type: 'lamp'; id: number; label: string; use?: string }
  | { type: 'switch'; id: number; label: string; use?: string }
  | { type: 'furniture'; id: number; label: string; use?: string; hold?: 'interact' | 'use' }
  | { type: 'vault'; id: number; label: string; use?: string }
  | { type: 'vent'; id: number; label: string; use?: string }
  | { type: 'key'; id: number; label: string; use?: string }
  | { type: 'kid'; id: number; label: string; use?: string };

/** What the actor is looking at and could act on, for both the rules and the HUD. */
export function findTarget(world: World, actor: Kid | Cougar): Target | null {
  const { map } = world;
  const isCougar = !('status' in actor);
  const f = forward(actor.yaw);
  let best: Target | null = null;
  let bestScore = Infinity;
  const consider = (x: number, z: number, reach: number, make: () => Target | null) => {
    const dx = x - actor.x;
    const dz = z - actor.z;
    const d = Math.hypot(dx, dz);
    if (d > reach) return;
    const facing = d > 0.05 ? (dx * f.x + dz * f.z) / d : 1;
    if (facing < 0.25) return;
    const score = d - facing * 0.9;
    if (score >= bestScore) return;
    const target = make();
    if (target) {
      best = target;
      bestScore = score;
    }
  };

  if (!isCougar && world.droppedKey && world.droppedKey.floor === actor.floor) {
    consider(world.droppedKey.x, world.droppedKey.z, 1.3, () => ({ type: 'key', id: 0, label: 'Pick up the key' }));
  }

  for (const d of map.doors) {
    if (d.floor !== actor.floor || d.kind === 'open' || d.kind === 'crawl' || d.kind === 'vault') continue;
    // Aim at the nearest point of the doorway, so wide doors work from either end.
    const px = d.axis === 'h' ? Math.max(d.x + 0.2, Math.min(actor.x, d.x + d.width - 0.2)) : d.cx;
    const pz = d.axis === 'v' ? Math.max(d.z + 0.2, Math.min(actor.z, d.z + d.width - 0.2)) : d.cz;
    consider(px, pz, 1.35, () => doorTarget(world, actor, d));
  }

  const room = roomAt(map, actor.floor, actor.x, actor.z);
  for (const [id, lamp] of map.lamps.entries()) {
    if (lamp.room !== room || (lamp.furniture !== undefined && !isCougar)) continue;
    consider(lamp.x, lamp.z, 1.15, () => ({ type: 'lamp', id, label: world.lamps[id] ? 'Lamp off' : 'Lamp on' }));
  }
  for (const s of map.switches) {
    if (s.room !== room) continue;
    consider(s.x, s.z, 1.0, () => ({ type: 'switch', id: s.room, label: world.lights[s.room] ? 'Overheads off' : 'Overheads on' }));
  }

  for (const p of map.furniture) {
    if (p.floor !== actor.floor) continue;
    const px = Math.max(p.x - p.hw, Math.min(actor.x, p.x + p.hw));
    const pz = Math.max(p.z - p.hd, Math.min(actor.z, p.z + p.hd));
    consider(px, pz, 0.95, () => furnitureTarget(world, actor, p));
  }

  if (!isCougar) {
    for (let i = 0; i < map.walls.length; i++) {
      const w = map.walls[i];
      if (w.kind !== 'vault' || w.floor !== actor.floor) continue;
      const cx = w.axis === 'h' ? w.x + 0.5 : w.x;
      const cz = w.axis === 'h' ? w.z : w.z + 0.5;
      consider(cx, cz, 0.9, () => ({ type: 'vault', id: i, label: 'Climb across' }));
    }
  } else {
    (map.def.vents ?? []).forEach((v, i) => {
      if (v.floor === actor.floor) consider(v.x, v.z, 1.2, () => ({ type: 'vent', id: i, label: 'Squeeze into vent' }));
    });
    for (const kid of world.kids) {
      if (kid.status === 'active' && kid.floor === actor.floor && canSee(world, actor, kid)) {
        consider(kid.x, kid.z, COUGAR.swipeReach, () => ({ type: 'kid', id: kid.id, label: 'MAUL!' }));
      }
    }
  }
  return best;
}

function doorTarget(world: World, actor: Kid | Cougar, d: DoorSlot): Target | null {
  const state = world.doors[d.id];
  const isCougar = !('status' in actor);
  if (d.kind === 'elevator') {
    const here = world.elevator.floor === d.floor && world.elevator.target < 0;
    return { type: 'door', id: d.id, label: !here ? 'Call elevator' : state.open ? 'Close elevator' : 'Open elevator' };
  }
  const leadsOut = d.rooms.some((r) => r >= 0 && world.map.rooms[r].escape);
  if (leadsOut && isCougar) return null;
  if (d.kind === 'garage') {
    if (state.open || world.garage) return null;
    return { type: 'door', id: d.id, label: (actor as Kid).hasKey ? 'Open garage (slow and LOUD)' : 'Garage needs the key' };
  }
  if (state.locked) {
    if (isCougar) return { type: 'door', id: d.id, label: 'Claw through the lock' };
    const kid = actor as Kid;
    if (d.kind === 'exit') return { type: 'door', id: d.id, label: kid.hasKey ? 'Unlock the door' : 'Locked. Find the key' };
    if (insideLock(world, d, kid)) return { type: 'door', id: d.id, label: 'Unlock', use: 'Unlock' };
    return { type: 'door', id: d.id, label: 'Locked from inside' };
  }
  const target: Target = { type: 'door', id: d.id, label: state.open ? 'Close door' : 'Open door' };
  if (!isCougar && d.lockable && !state.open && insideLock(world, d, actor)) target.use = 'Lock';
  return target;
}

function furnitureTarget(world: World, actor: Kid | Cougar, p: Furniture): Target | null {
  if (!('status' in actor)) {
    return p.spec.hide ? { type: 'furniture', id: p.id, label: `Rip open the ${p.spec.label}` } : null;
  }
  if (p.kind === 'cuckoo') {
    return world.cuckoo && world.cuckoo.cooldown <= 0
      ? { type: 'furniture', id: p.id, label: 'Wind the cuckoo clock' }
      : null;
  }
  const lamp = world.map.lamps.findIndex(l => l.furniture === p.id);
  const lampLabel = world.lamps[lamp] ? 'Lamp off' : 'Lamp on';
  const unsearched = p.spec.search && !actor.searched.has(p.id);
  if (unsearched) {
    const blocked = searchBlock(world, actor, p);
    if (blocked && lamp >= 0 && !world.lamps[lamp] && roomAt(world.map, actor.floor, actor.x, actor.z) === p.room) {
      return { type: 'lamp', id: lamp, label: 'Lamp on' };
    }
    return { type: 'furniture', id: p.id, label: blocked ?? `Search ${p.spec.label}`, use: p.spec.hide ? 'Hold to hide' : lamp >= 0 ? lampLabel : undefined, hold: p.spec.hide ? 'use' : undefined };
  }
  if (lamp >= 0 && roomAt(world.map, actor.floor, actor.x, actor.z) === p.room) return { type: 'lamp', id: lamp, label: lampLabel };
  if (p.spec.hide) {
    return { type: 'furniture', id: p.id, label: `Hold to hide ${where(p)}`, hold: 'interact' };
  }
  return null;
}

/* ------------------------------------------------------------------- tick */

export function step(world: World, kidInputs: InputCommand[], cougarInput: InputCommand): void {
  if (world.phase === 'over') {
    world.time += DT;
    return;
  }
  world.time += DT;
  if (world.phase === 'headstart') {
    world.headstart -= DT;
    if (world.headstart <= 0) {
      world.headstart = 0;
      world.phase = 'hunt';
      say(world, 'all', 'The Christmas Cougar is on the prowl!');
      emit(world, world.cougar, 'growl', 60, SOURCE_COUGAR);
    }
  }

  for (const kid of world.kids) stepKid(world, kid, kidInputs[kid.id]);
  stepCougar(world, cougarInput);
  stepDoors(world);
  stepGadgets(world);

  while (world.noises.length && world.time - world.noises[0].time > 2) world.noises.shift();
  while (world.scents.length && world.time - world.scents[0].time > SCENT_LIFE) world.scents.shift();

  if (world.kids.every((k) => k.status === 'mauled' || k.status === 'escaped') && world.cougar.state !== 'maul') {
    world.winner = world.kids.some((k) => k.status === 'escaped') ? 'kids' : 'cougar';
    world.phase = 'over';
    world.events.push({ type: 'over', winner: world.winner });
  }
}

export function moveActor(world: World, a: Actor, input: InputCommand, speed: number, r: number, solid: SolidTest): number {
  let mx = input.moveX;
  let my = input.moveY;
  const len = Math.hypot(mx, my);
  if (len < 0.15) return 0;
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  const f = forward(a.yaw);
  const dx = (f.x * my - f.z * mx) * speed * DT;
  const dz = (f.z * my + f.x * mx) * speed * DT;
  const bx = a.x;
  const bz = a.z;
  moveBody(world.map, a, dx, dz, r, solid);
  return Math.hypot(a.x - bx, a.z - bz);
}

/* -------------------------------------------------------------------- kid */

function stepKid(world: World, kid: Kid, input: InputCommand): void {
  if (kid.status === 'mauled' || kid.status === 'escaped') return;
  kid.pitch = input.pitch;

  stepBreath(world, kid, input);

  if (kid.status === 'hidden') {
    // Peek around, but only so far.
    let rel = ((input.yaw - kid.hideYaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
    rel = Math.max(-1.1, Math.min(1.1, rel));
    kid.yaw = kid.hideYaw + rel;
    kid.speed = 0;
    recover(kid, 1.3);
    if (input.interact || input.use) leaveHiding(world, kid);
    return;
  }

  kid.yaw = input.yaw;
  if (kid.flashlight && input.toggleLight) {
    kid.flashlightOn = !kid.flashlightOn;
    emit(world, kid, 'switch', NOISE.switch, kid.id);
  }
  const moving = Math.hypot(input.moveX, input.moveY) > 0.3;

  if (kid.busy) {
    kid.speed = 0;
    recover(kid, 1);
    // Hiding lasts as long as the button is held; anything else, until you walk off.
    const stop = kid.busy.type === 'hide' ? !input.held : moving && kid.busy.type !== 'vault';
    const blocked = kid.busy.type === 'search' && searchBlock(world, kid, world.map.furniture[kid.busy.target]);
    if (blocked && !stop) say(world, kid.id, blocked);
    if (stop || blocked) kid.busy = null;
    else {
      kid.busy.t += DT;
      if (kid.busy.type === 'search' && Math.floor(kid.busy.t / 0.55) !== Math.floor((kid.busy.t - DT) / 0.55)) {
        emit(world, kid, 'search', NOISE.search, kid.id);
      }
      if (kid.busy.t >= kid.busy.dur) finishKidAction(world, kid);
    }
    return;
  }

  const crawling = isCrawling(world.map, kid);
  kid.sneaking = input.sneak || crawling;
  kid.sprinting = input.sprint && moving && !kid.sneaking && !kid.exhausted && kid.stamina > 0;
  const gait = kid.sneaking ? 'sneak' : kid.sprinting ? 'sprint' : input.run || input.sprint ? 'run' : 'walk';

  const dist = moveActor(world, kid, input, KID.speed[gait], KID.radius, kidSolid(world, kid));
  kid.speed = dist / DT;

  if (kid.sprinting) {
    kid.stamina = Math.max(0, kid.stamina - KID.sprintDrain * DT);
    kid.regenWait = KID.regenDelay;
    if (kid.stamina === 0) kid.exhausted = true;
  } else {
    recover(kid, dist > 0.001 ? (gait === 'run' ? 0.45 : 0.8) : 1.2);
  }

  if (dist > 0) {
    kid.stride += dist;
    const stride = { sneak: 0.65, walk: 0.8, run: 1.05, sprint: 1.3 }[gait];
    if (kid.stride >= stride) {
      kid.stride = 0;
      const loud = { sneak: NOISE.stepSneak, walk: NOISE.stepWalk, run: NOISE.stepRun, sprint: NOISE.stepSprint }[gait];
      emit(world, kid, 'step', loud, kid.id);
    }
    kid.scentT -= DT;
    if (kid.scentT <= 0) {
      kid.scentT = 0.45;
      world.scents.push({ floor: kid.floor, x: kid.x, z: kid.z, time: world.time, strong: kid.sprinting, kid: kid.id });
    }
  }

  const room = roomAt(world.map, kid.floor, kid.x, kid.z);
  if (room >= 0 && world.map.rooms[room].escape && kid.shoesOn) {
    kid.status = 'escaped';
    say(world, 'all', `${kid.name} escaped into the night!`);
    return;
  }

  if (input.cycle) kid.recipe = (kid.recipe + input.cycle + TRAP_KINDS.length) % TRAP_KINDS.length;
  if (input.primary) startTrap(world, kid);
  if (input.interact) kidInteract(world, kid);
  else if (input.use) kidUse(world, kid);
}

function recover(kid: Kid, factor: number): void {
  if (kid.regenWait > 0) {
    kid.regenWait -= DT;
    return;
  }
  kid.stamina = Math.min(KID.staminaMax, kid.stamina + KID.regen * factor * DT);
  if (kid.stamina >= KID.exhaustedUntil) kid.exhausted = false;
}

function stepBreath(world: World, kid: Kid, input: InputCommand): void {
  if (kid.winded && kid.breath > 3) kid.winded = false;
  const wasHolding = kid.holding;
  kid.holding = input.holdBreath && !kid.winded && kid.breath > 0 && !kid.sprinting;
  const tired = kid.stamina < KID.pantBelow;
  if (kid.holding) {
    kid.breath -= DT * (tired ? 2 : 1);
    if (kid.breath <= 0) {
      kid.breath = 0;
      kid.winded = true;
      kid.holding = false;
      emit(world, kid, 'gasp', NOISE.gasp, kid.id);
    }
    return;
  }
  kid.breath = Math.min(KID.breathMax, kid.breath + KID.breathRegen * DT);
  if (wasHolding) kid.breatheT = 0.3;
  kid.breatheT -= DT;
  if (kid.breatheT > 0) return;
  if (tired) {
    const k = 1 - kid.stamina / KID.pantBelow;
    kid.breatheT = 0.75 - 0.3 * k;
    emit(world, kid, 'pant', 3 + (NOISE.pantMax - 3) * k, kid.id);
  } else {
    kid.breatheT = 1.7;
    if (kid.speed < 0.2) emit(world, kid, 'breath', NOISE.breath, kid.id);
  }
}

export function isCrawling(map: GameMap, a: { floor: number; x: number; z: number }): boolean {
  return map.walls.some((w) => w.kind === 'crawl' && w.floor === a.floor
    && Math.abs(a.x - (w.axis === 'h' ? w.x + 0.5 : w.x)) < (w.axis === 'h' ? 0.55 : 0.45)
    && Math.abs(a.z - (w.axis === 'h' ? w.z : w.z + 0.5)) < (w.axis === 'h' ? 0.45 : 0.55));
}

function kidInteract(world: World, kid: Kid): void {
  const t = findTarget(world, kid);
  if (!t) return;
  if (t.type === 'key') {
    kid.hasKey = true;
    world.droppedKey = null;
    say(world, 'kids', `${kid.name} picked up the key!`);
  } else if (t.type === 'lamp') {
    world.lamps[t.id] = !world.lamps[t.id];
    emit(world, kid, 'switch', NOISE.switch, kid.id);
  } else if (t.type === 'switch') {
    world.lights[t.id] = !world.lights[t.id];
    emit(world, kid, 'switch', NOISE.switch, kid.id);
  } else if (t.type === 'vault') {
    kid.busy = { type: 'vault', t: 0, dur: 1.1, target: t.id, label: 'Climbing' };
  } else if (t.type === 'furniture') {
    const p = world.map.furniture[t.id];
    if (p.kind === 'cuckoo') {
      world.cuckoo!.timer = 6;
      world.cuckoo!.cooldown = 40;
      emit(world, kid, 'switch', NOISE.switch, kid.id);
      say(world, kid.id, 'The cuckoo will sing in 6 seconds. Scram!');
    } else if (p.spec.search && !kid.searched.has(p.id)) {
      const blocked = searchBlock(world, kid, p);
      if (blocked) {
        say(world, kid.id, blocked);
        return;
      }
      kid.busy = { type: 'search', t: 0, dur: 1.4, target: p.id, label: `Searching the ${p.spec.label}` };
    } else if (p.spec.hide) {
      startHiding(world, kid, p, false);
    }
  } else if (t.type === 'door') {
    kidDoor(world, kid, world.map.doors[t.id]);
  }
}

function kidUse(world: World, kid: Kid): void {
  if (inElevator(world, kid)) {
    rideElevator(world, kid);
    return;
  }
  const t = findTarget(world, kid);
  if (t?.type === 'door' && t.use) {
    const state = world.doors[t.id];
    state.locked = !state.locked;
    emit(world, kid, 'switch', NOISE.switch, kid.id);
    say(world, kid.id, state.locked ? 'Latched.' : 'Unlatched.');
  } else if (t?.type === 'furniture' && world.map.furniture[t.id].spec.hide) {
    startHiding(world, kid, world.map.furniture[t.id], true);
  } else if (t?.type === 'furniture' && t.use) {
    const lamp = world.map.lamps.findIndex(l => l.furniture === t.id && l.room === roomAt(world.map, kid.floor, kid.x, kid.z));
    if (lamp >= 0) {
      world.lamps[lamp] = !world.lamps[lamp];
      emit(world, kid, 'switch', NOISE.switch, kid.id);
    }
  } else if (kid.shoesFound && !kid.shoesOn) {
    startShoes(kid);
  }
}

function startShoes(kid: Kid): void {
  kid.busy = { type: 'shoes', t: 0, dur: 3.2, target: 0, label: 'Lacing up your shoes', use: true };
}

function kidDoor(world: World, kid: Kid, d: DoorSlot): void {
  const state = world.doors[d.id];
  const quiet = kid.sneaking;
  if (d.kind === 'elevator') {
    useElevatorDoor(world, kid, d);
    return;
  }
  if (d.kind === 'garage') {
    if (state.open || world.garage) return;
    if (!kid.hasKey) return say(world, kid.id, 'The garage switch is locked. You need the key.'), undefined;
    world.garage = { door: d.id, t: 8, noiseT: 0 };
    say(world, 'all', 'The garage door is grinding open...');
    return;
  }
  if (state.locked) {
    if (d.kind === 'exit') {
      if (!kid.hasKey) return say(world, kid.id, 'Locked tight. Find the key.'), undefined;
      kid.busy = { type: 'unlock', t: 0, dur: 1.6, target: d.id, label: 'Turning the key' };
      emit(world, kid, 'unlock', NOISE.unlock, kid.id);
    } else if (insideLock(world, d, kid)) {
      state.locked = false;
      emit(world, kid, 'switch', NOISE.switch, kid.id);
    } else {
      say(world, kid.id, 'Someone latched it from the other side.');
    }
    return;
  }
  if (!kid.shoesOn && d.rooms.some((r) => r >= 0 && world.map.rooms[r].escape) && !state.open) {
    say(world, kid.id, "You can't go out in the snow without your shoes!");
  }
  toggleDoor(world, kid, d, quiet ? NOISE.doorQuiet : NOISE.door, kid.id);
}

function toggleDoor(world: World, actor: Actor, d: DoorSlot, loudness: number, source: number): void {
  const state = world.doors[d.id];
  if (state.open && doorwayBlocked(world, d)) return;
  state.open = !state.open;
  emit(world, { floor: d.floor, x: d.cx, z: d.cz }, 'door', loudness, source);
}

function doorwayBlocked(world: World, d: DoorSlot): boolean {
  const along = d.width / 2 + 0.1;
  return [...world.kids.filter((k) => k.status === 'active'), world.cougar].some((a) =>
    a.floor === d.floor
    && Math.abs(a.x - d.cx) < (d.axis === 'h' ? along : 0.35)
    && Math.abs(a.z - d.cz) < (d.axis === 'h' ? 0.35 : along));
}

function finishKidAction(world: World, kid: Kid): void {
  const busy = kid.busy!;
  kid.busy = null;
  if (busy.type === 'search') {
    kid.searched.add(busy.target);
    const items = world.loot.get(busy.target) ?? [];
    const keep: Loot[] = [];
    if (!items.length) say(world, kid.id, 'Nothing but lint.');
    for (const item of items) {
      if (item.type === 'flashlight') {
        if (kid.flashlight) keep.push(item);
        else {
          kid.flashlight = true;
          kid.flashlightOn = true;
          say(world, kid.id, 'Flashlight found! Aim at furniture up close to search.');
        }
      } else if (item.type === 'key') {
        kid.hasKey = true;
        say(world, 'kids', `${kid.name} found the KEY!`);
      } else if (item.type === 'part') {
        kid.inventory[item.part]++;
        say(world, kid.id, `Found: ${COMPONENT_NAMES[item.part]}`);
      } else if (item.owner === kid.id) {
        kid.shoesFound = true;
        say(world, kid.id, 'Your shoes! Hold still to put them on.');
        startShoes(kid);
      } else {
        keep.push(item);
        say(world, kid.id, `These are ${world.kids[item.owner].name}'s shoes.`);
        say(world, item.owner, `${kid.name} found your shoes: ${world.map.rooms[world.map.furniture[busy.target].room]?.name ?? 'somewhere'}`);
      }
    }
    world.loot.set(busy.target, keep);
  } else if (busy.type === 'hide') {
    enterHiding(world, kid, world.map.furniture[busy.target]);
  } else if (busy.type === 'shoes') {
    kid.shoesOn = true;
    say(world, kid.id, 'Shoes on! Now get out.');
  } else if (busy.type === 'unlock') {
    const d = world.map.doors[busy.target];
    world.doors[d.id].locked = false;
    world.doors[d.id].open = true;
    emit(world, { floor: d.floor, x: d.cx, z: d.cz }, 'door', NOISE.door, kid.id);
    say(world, 'kids', `${kid.name} unlocked an exit!`);
  } else if (busy.type === 'trap') {
    placeTrap(world, kid, busy.target);
  } else if (busy.type === 'vault') {
    const w = world.map.walls[busy.target];
    if (w.axis === 'h') {
      kid.z = w.z + (kid.z < w.z ? 0.55 : -0.55);
      kid.x = w.x + 0.5;
    } else {
      kid.x = w.x + (kid.x < w.x ? 0.55 : -0.55);
      kid.z = w.z + 0.5;
    }
    emit(world, kid, 'step', NOISE.stepWalk, kid.id);
  }
}

function startTrap(world: World, kid: Kid): void {
  const kind = TRAP_KINDS[kid.recipe];
  const recipe = RECIPES[kind];
  const missing = recipe.needs.filter((c) => kid.inventory[c] < 1);
  if (missing.length) {
    say(world, kid.id, `${recipe.name} needs ${missing.map((m) => COMPONENT_NAMES[m]).join(' + ')}`);
    return;
  }
  kid.busy = { type: 'trap', t: 0, dur: 1.8, target: kid.recipe, label: `Rigging a ${recipe.name.toLowerCase()}` };
}

function placeTrap(world: World, kid: Kid, recipeIndex: number): void {
  const kind = TRAP_KINDS[recipeIndex];
  for (const part of RECIPES[kind].needs) kid.inventory[part]--;
  world.traps.push({ kind, floor: kid.floor, x: kid.x, z: kid.z, owner: kid.id, timer: kind === 'decoy' ? 4 : 0, spent: false, noiseT: 0 });
  say(world, kid.id, `${RECIPES[kind].name} set.`);
}

const occupied = (world: World, kid: Kid, p: Furniture) => {
  const taken = world.kids.some((k) => k !== kid && k.status === 'hidden' && k.hideSpot === p.id);
  if (taken) say(world, kid.id, 'Occupied! Find your own.');
  return taken;
};

const where = (p: Furniture) => `${p.spec.hide === 'in' ? 'in' : 'under'} the ${p.spec.label}`;

function startHiding(world: World, kid: Kid, p: Furniture, use: boolean): void {
  if (occupied(world, kid, p)) return;
  kid.busy = { type: 'hide', t: 0, dur: KID.hideTime, target: p.id, label: `Hiding ${where(p)}`, use };
}

function enterHiding(world: World, kid: Kid, p: Furniture): void {
  // Somebody may have got there first.
  if (occupied(world, kid, p)) return;
  kid.returnPos = { x: kid.x, z: kid.z };
  kid.hideSpot = p.id;
  kid.status = 'hidden';
  kid.busy = null;
  kid.speed = 0;
  kid.sprinting = false;
  // Face back out towards where you climbed in.
  kid.hideYaw = kid.yaw = yawTo(kid.returnPos.x - p.x, kid.returnPos.z - p.z);
  kid.x = p.x;
  kid.z = p.z;
  emit(world, kid, 'search', NOISE.search * 0.6, kid.id);
}

function leaveHiding(world: World, kid: Kid): void {
  kid.status = 'active';
  kid.hideSpot = -1;
  kid.x = kid.returnPos.x;
  kid.z = kid.returnPos.z;
  emit(world, kid, 'search', NOISE.search * 0.6, kid.id);
}

/* ----------------------------------------------------------------- cougar */

function stepCougar(world: World, input: InputCommand): void {
  const c = world.cougar;
  if (world.phase === 'headstart') {
    c.yaw = input.yaw;
    c.speed = 0;
    return;
  }
  c.cooldown = Math.max(0, c.cooldown - DT);
  c.slow = Math.max(0, c.slow - DT);

  if (c.state === 'maul' || c.state === 'stunned' || c.state === 'recover') {
    c.speed = 0;
    c.focus = 0;
    c.t -= DT;
    if (c.t <= 0) {
      c.state = 'ready';
      c.maulKid = -1;
    }
    return;
  }

  if (c.state === 'vent') {
    stepVent(world, c, input);
    return;
  }

  c.pitch = input.pitch;

  if (c.state === 'pounce') {
    c.t -= DT;
    moveBody(world.map, c, c.pounceDir.x * COUGAR.pounceSpeed * DT, c.pounceDir.z * COUGAR.pounceSpeed * DT, COUGAR.radius, cougarSolid(world));
    c.speed = COUGAR.pounceSpeed;
    const prey = world.kids.find((k) => k.status === 'active' && k.floor === c.floor
      && Math.hypot(k.x - c.x, k.z - c.z) < COUGAR.catchRadius && canSee(world, c, k));
    if (prey) return maul(world, prey);
    checkTraps(world, c);
    if (c.t <= 0 && c.state === 'pounce') {
      c.state = 'recover';
      c.t = COUGAR.recoverTime;
    }
    return;
  }

  c.yaw = input.yaw;
  const moving = Math.hypot(input.moveX, input.moveY) > 0.25;

  c.focus = input.focus && !moving ? Math.min(1, c.focus + DT / COUGAR.focusRamp) : Math.max(0, c.focus - DT * 3);

  if (c.busy) {
    c.speed = 0;
    if (moving) c.busy = null;
    else {
      c.busy.t += DT;
      if (c.busy.type === 'break' && Math.floor(c.busy.t / 0.6) !== Math.floor((c.busy.t - DT) / 0.6)) {
        emit(world, c, 'scratch', NOISE.scratch, SOURCE_COUGAR);
      }
      if (c.busy.t >= c.busy.dur) {
        if (c.busy.type === 'break') {
          const d = world.map.doors[c.busy.target];
          world.doors[d.id].locked = false;
          world.doors[d.id].open = true;
          emit(world, { floor: d.floor, x: d.cx, z: d.cz }, 'door', NOISE.scratch, SOURCE_COUGAR);
        }
        c.busy = null;
      }
    }
    return;
  }

  c.sneaking = input.sneak;
  const gait = c.sneaking ? 'sneak' : input.sprint ? 'sprint' : 'walk';
  const speed = COUGAR.speed[gait] * (c.slow > 0 ? 0.5 : 1);
  const dist = moveActor(world, c, input, speed, COUGAR.radius, cougarSolid(world));
  c.speed = dist / DT;
  if (dist > 0) {
    c.stride += dist;
    if (c.stride > (gait === 'sprint' ? 1.5 : 1.0)) {
      c.stride = 0;
      emit(world, c, 'cougarStep', gait === 'sneak' ? 2.5 : gait === 'walk' ? 8 : 15, SOURCE_COUGAR);
    }
  }

  checkTraps(world, c);
  if ((c.state as Cougar['state']) !== 'ready') return;

  if (input.primary && c.cooldown <= 0) {
    c.state = 'pounce';
    c.t = COUGAR.pounceTime;
    c.pounceDir = forward(c.yaw);
    c.cooldown = 1.6;
    c.focus = 0;
    emit(world, c, 'pounce', 14, SOURCE_COUGAR);
    return;
  }

  if (input.use && inElevator(world, c)) rideElevator(world, c);
  else if (input.interact) cougarInteract(world, c);
}

function cougarInteract(world: World, c: Cougar): void {
  const t = findTarget(world, c);
  if (!t) return;
  if (t.type === 'kid') {
    maul(world, world.kids[t.id]);
  } else if (t.type === 'lamp') {
    world.lamps[t.id] = !world.lamps[t.id];
    emit(world, c, 'switch', NOISE.switch, SOURCE_COUGAR);
  } else if (t.type === 'switch') {
    world.lights[t.id] = !world.lights[t.id];
    emit(world, c, 'switch', NOISE.switch, SOURCE_COUGAR);
  } else if (t.type === 'vent') {
    c.state = 'vent';
    c.ventAt = t.id;
    c.ventPick = t.id;
    c.t = 0;
    c.focus = 0;
    emit(world, c, 'vent', 12, SOURCE_COUGAR);
  } else if (t.type === 'furniture') {
    const prey = world.kids.find((k) => k.status === 'hidden' && k.hideSpot === t.id);
    emit(world, c, 'scratch', 12, SOURCE_COUGAR);
    if (prey) maul(world, prey);
    else {
      c.busy = { type: 'sniff', t: 0, dur: 0.9, target: t.id, label: 'Sniffing around' };
      say(world, 'cougar', 'Nobody in there.');
    }
  } else if (t.type === 'door') {
    const d = world.map.doors[t.id];
    if (d.kind === 'elevator') useElevatorDoor(world, c, d);
    else if (world.doors[d.id].locked) c.busy = { type: 'break', t: 0, dur: 6, target: d.id, label: 'Clawing through' };
    else toggleDoor(world, c, d, NOISE.door, SOURCE_COUGAR);
  }
}

function stepVent(world: World, c: Cougar, input: InputCommand): void {
  const vents = world.map.def.vents!;
  c.speed = 0;
  if (c.t > 0) {
    // Crawling to the chosen grate.
    c.t -= DT;
    if (c.t <= 0) {
      const v = vents[c.ventPick];
      c.floor = v.floor;
      c.x = v.x;
      c.z = v.z;
      applyStairs(world.map, c);
      c.state = 'ready';
      emit(world, c, 'vent', 14, SOURCE_COUGAR);
    }
    return;
  }
  if (input.cycle) c.ventPick = (c.ventPick + input.cycle + vents.length) % vents.length;
  if (input.interact) {
    const a = vents[c.ventAt];
    const b = vents[c.ventPick];
    c.t = 0.6 + (Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.floor - b.floor) * 4) * 0.12;
    // Thumps arrive at the far end first, which gives any kid there a warning.
    emit(world, b, 'vent', 12, SOURCE_COUGAR);
  }
}

export function maul(world: World, kid: Kid): void {
  const c = world.cougar;
  if (kid.status === 'hidden') {
    kid.x = kid.returnPos.x;
    kid.z = kid.returnPos.z;
  }
  kid.status = 'mauled';
  kid.busy = null;
  kid.speed = 0;
  if (kid.hasKey) {
    kid.hasKey = false;
    world.droppedKey = { floor: kid.floor, x: kid.x, z: kid.z };
    say(world, 'kids', `${kid.name} dropped the key!`);
  }
  c.state = 'maul';
  c.t = COUGAR.maulTime;
  c.maulKid = kid.id;
  c.busy = null;
  c.focus = 0;
  c.speed = 0;
  world.events.push({ type: 'maul', kid: kid.id });
  say(world, 'all', `${kid.name} got MAULED!`);
}

function checkTraps(world: World, c: Cougar): void {
  for (const trap of world.traps) {
    if (trap.spent || trap.kind === 'decoy' || trap.floor !== c.floor) continue;
    if (Math.hypot(trap.x - c.x, trap.z - c.z) > 0.65) continue;
    trap.spent = true;
    c.busy = null;
    c.focus = 0;
    if (trap.kind === 'marbles') {
      c.state = 'stunned';
      c.t = 2.8;
      emit(world, c, 'slip', NOISE.yowl, SOURCE_COUGAR);
    } else if (trap.kind === 'tripwire') {
      c.state = 'stunned';
      c.t = 1.2;
      emit(world, c, 'jingle', NOISE.jingle, SOURCE_WORLD);
    } else {
      c.slow = 6;
      c.state = 'stunned';
      c.t = 0.6;
      emit(world, c, 'yowl', NOISE.yowl, SOURCE_COUGAR);
    }
    say(world, 'kids', `The cougar hit a ${RECIPES[trap.kind].name.toLowerCase()}!`);
  }
}

/* --------------------------------------------------------- doors and toys */

function useElevatorDoor(world: World, actor: Actor, d: DoorSlot): void {
  const e = world.elevator;
  if (e.target >= 0) return;
  if (e.floor === d.floor) {
    toggleDoor(world, actor, d, NOISE.door, SOURCE_WORLD);
    return;
  }
  setElevatorDoors(world, false);
  e.target = d.floor;
  e.t = 3;
}

function rideElevator(world: World, actor: Actor): void {
  const e = world.elevator;
  const floors = world.map.def.elevatorFloors;
  if (!floors || e.target >= 0 || actor.floor !== e.floor) return;
  const next = floors[(floors.indexOf(e.floor) + 1) % floors.length];
  setElevatorDoors(world, false);
  e.target = next;
  e.t = 3;
}

function setElevatorDoors(world: World, open: boolean, floor?: number): void {
  for (const d of world.map.doors) {
    if (d.kind !== 'elevator' || (floor !== undefined && d.floor !== floor)) continue;
    world.doors[d.id].open = open;
  }
}

export function stepDoors(world: World): void {
  for (let i = 0; i < world.doors.length; i++) {
    const d = world.doors[i];
    const goal = d.open ? 1 : 0;
    if (d.swing === goal) continue;
    const speed = world.map.doors[i].kind === 'garage' ? 1 : 4.5;
    d.swing = goal > d.swing ? Math.min(goal, d.swing + speed * DT) : Math.max(goal, d.swing - speed * DT);
  }
}

function stepGadgets(world: World): void {
  const g = world.garage;
  if (g) {
    const d = world.map.doors[g.door];
    g.t -= DT;
    g.noiseT -= DT;
    if (g.noiseT <= 0) {
      g.noiseT = 0.7;
      emit(world, { floor: d.floor, x: d.cx, z: d.cz }, 'garage', NOISE.garage, SOURCE_WORLD);
    }
    if (g.t <= 0) {
      world.doors[g.door].locked = false;
      world.doors[g.door].open = true;
      world.garage = null;
      say(world, 'all', 'The garage is open!');
    }
  }

  const e = world.elevator;
  if (e.target >= 0) {
    e.t -= DT;
    if (e.t <= 0) {
      for (const a of [...world.kids.filter((k) => k.status === 'active'), world.cougar]) {
        if (a.floor === e.floor && inElevator(world, a)) {
          a.floor = e.target;
          a.y = a.floor * FLOOR_H;
        }
      }
      e.floor = e.target;
      e.target = -1;
      setElevatorDoors(world, true, e.floor);
      const door = world.map.doors.find((d) => d.kind === 'elevator' && d.floor === e.floor)!;
      emit(world, { floor: e.floor, x: door.cx, z: door.cz }, 'elevator', NOISE.elevator, SOURCE_WORLD);
    }
  }

  const k = world.cuckoo;
  if (k) {
    k.cooldown = Math.max(0, k.cooldown - DT);
    if (k.timer > 0) {
      k.timer -= DT;
      if (k.timer <= 0) {
        k.calls++;
        emit(world, world.map.furniture[k.furniture], 'cuckoo', NOISE.cuckoo, SOURCE_WORLD);
        if (k.calls < 4) k.timer = 1.1;
        else k.calls = 0;
      }
    }
  }

  for (const t of world.traps) {
    if (t.kind !== 'decoy' || t.spent) continue;
    t.timer -= DT;
    if (t.timer > 0) continue;
    t.noiseT -= DT;
    if (t.noiseT <= 0) {
      t.noiseT = 0.8;
      emit(world, t, 'decoy', NOISE.decoy, SOURCE_WORLD);
    }
    if (t.timer < -6) t.spent = true;
  }
}

export { overlaps };
