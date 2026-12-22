/**
 * What each player may be told. The server builds every message through here, so
 * a tampered browser has nothing hidden to reveal.
 */
import { FLOOR_H } from '../sim/config';
import type { Cougar, GameEvent, Kid, Noise, Trap, World } from '../sim/types';
import { SOURCE_COUGAR } from '../sim/types';
import { canSee, hearing } from '../sim/world';
import type { KidSnapshot, Side, Snapshot } from './protocol';

export interface Viewer {
  side: Side;
  /** Kid number, when a kid. */
  kid: number;
  /** When each other actor was last in view, so peeking does not flicker. */
  seen: Map<number, number>;
}

/** Kids notice the cougar this close even through a wall: it is their heartbeat. */
const KID_SENSE = 9;
const LINGER = 0.4;
const COUGAR_ID = -1;

type Spot = { floor: number; x: number; z: number };

/** Line of sight with a little width, so half a shoulder round a corner counts. */
function sees(world: World, from: Cougar | Kid, to: Spot): boolean {
  if (from.floor !== to.floor) return false;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  return [0, -0.3, 0.3].some((o) => canSee(world, from, { floor: to.floor, x: to.x - (dz / d) * o, z: to.z + (dx / d) * o }));
}

function lingering(world: World, viewer: Viewer, id: number, now: boolean): boolean {
  if (now) viewer.seen.set(id, world.time);
  return world.time - (viewer.seen.get(id) ?? -99) < LINGER;
}

/** A kid who is out of the round watches a friend, and sees what the friend sees. */
export function eyesOf(world: World, viewer: Viewer): Kid {
  const own = world.kids[viewer.kid];
  if (own.status !== 'mauled' && own.status !== 'escaped') return own;
  return world.kids.find((k) => k.status === 'active' || k.status === 'hidden') ?? own;
}

const packKid = (kid: Kid): KidSnapshot => ({ ...kid, searched: [...kid.searched] });

const nowhere = { floor: -1, x: 0, y: -50, z: 0, speed: 0, yaw: 0, pitch: 0, stride: 0, busy: null, unseen: true };

/** What the cougar learns about a kid. A hidden kid looks the same as a loose one. */
function kidForCougar(world: World, viewer: Viewer, kid: Kid): KidSnapshot {
  const c = world.cougar;
  const blank: KidSnapshot = {
    ...packKid(kid),
    searched: [],
    inventory: { marbles: 0, string: 0, bell: 0, bricks: 0, toy: 0, tape: 0 },
    hasKey: false,
    shoesFound: false,
    recipe: 0,
    hideSpot: -1,
    returnPos: { x: 0, z: 0 },
    hideYaw: 0,
  };
  // A mauling is a loud and public affair.
  if (kid.status === 'mauled') return blank;
  const inView = kid.status === 'active' && world.phase !== 'headstart' && c.state !== 'vent' && sees(world, c, kid);
  if (kid.status === 'active' && lingering(world, viewer, kid.id, inView)) return blank;
  return { ...blank, ...nowhere, flashlight: false, flashlightOn: false, status: kid.status === 'escaped' ? 'escaped' : 'active', sneaking: false, sprinting: false, holding: false, shoesOn: false };
}

function cougarForKid(world: World, viewer: Viewer): Cougar {
  const c = world.cougar;
  if (c.state === 'maul') return { ...c };
  const eyes = eyesOf(world, viewer);
  const close = c.floor === eyes.floor && Math.hypot(c.x - eyes.x, c.z - eyes.z) < KID_SENSE;
  const inView = world.phase !== 'headstart' && c.state !== 'vent' && (close || sees(world, eyes, c));
  if (lingering(world, viewer, COUGAR_ID, inView)) return { ...c };
  return { ...c, ...nowhere, state: 'ready', sneaking: false, focus: 0, ventAt: -1, ventPick: 0 };
}

export function snapshotFor(world: World, viewer: Viewer, trapIds: Map<Trap, number>): Omit<Snapshot, 'ack' | 'intro' | 'events'> {
  const kid = viewer.side === 'kid';
  const c = world.cougar;
  const traps = world.traps
    .filter((t) => kid || t.spent || (sees(world, c, t) && Math.hypot(t.x - c.x, t.z - c.z) < 8))
    .map((t) => {
      let id = trapIds.get(t);
      if (id === undefined) trapIds.set(t, (id = trapIds.size));
      return { ...t, id };
    });
  const k = world.droppedKey;
  return {
    time: world.time,
    phase: world.phase,
    headstart: world.headstart,
    winner: world.winner,
    kids: world.kids.map((other) => {
      if (!kid) return kidForCougar(world, viewer, other);
      return other.id === viewer.kid ? packKid(other) : { ...packKid(other), searched: [] };
    }),
    cougar: kid ? cougarForKid(world, viewer) : { ...c },
    doors: world.doors,
    lights: world.lights,
    lamps: world.lamps,
    droppedKey: k && (kid || sees(world, c, k)) ? k : null,
    traps,
    // Smells carry through walls; that is what sensing is for.
    scents: !kid && c.focus > 0.05 ? world.scents.slice(-200).map((s) => ({ ...s, kid: 0 })) : [],
    garage: world.garage,
    elevator: world.elevator,
    cuckoo: world.cuckoo,
  };
}

function audible(world: World, viewer: Viewer, noise: Noise): boolean {
  if (viewer.side === 'cougar') {
    if (noise.source === SOURCE_COUGAR) return true;
    const c = world.cougar;
    // Focusing sharpens its ears, matching what the renderer draws.
    return hearing(world, c.focus > 0.5 ? { ...noise, loudness: noise.loudness * 2.2 } : noise, c) > 0;
  }
  if (noise.source === viewer.kid) return true;
  const eyes = eyesOf(world, viewer);
  const distance = Math.hypot(noise.x - eyes.x, noise.z - eyes.z) + Math.abs(noise.floor - eyes.floor) * FLOOR_H;
  return distance < noise.loudness * 1.6 + 3;
}

/** The events from one tick that this player gets to hear about. */
export function eventsFor(world: World, viewer: Viewer, events: readonly GameEvent[]): GameEvent[] {
  return events.filter((event) => {
    if (event.type === 'noise') return audible(world, viewer, event.noise);
    if (event.type !== 'message') return true;
    if (event.to === 'all') return true;
    if (viewer.side === 'cougar') return event.to === 'cougar';
    return event.to === 'kids' || event.to === viewer.kid;
  });
}
