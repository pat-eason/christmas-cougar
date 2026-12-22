/**
 * Children handling things: rummaging in drawers, pulling shoes on, rigging
 * traps, fighting with locks, climbing rails, diving under beds. Each routine
 * works out where the real object is and puts hands, feet and body to it.
 */
import * as THREE from 'three';
import { FLOOR_H } from '../sim/config';
import type { Furniture } from '../sim/map';
import type { Kid, Noise, World } from '../sim/types';
import { forward, isCrawling } from '../sim/world';
import type { Debris, Effects } from './effects';
import { at, held, ramp } from './keys';
import type { Hold, KidAct, KidModel } from './kid-model';
import type { Level } from './level';
import { ease } from './rig';

export const SHOE_ON = { R: 1.15, L: 2.35 };
/** When, in a search, something gets thrown over a shoulder, and by which hand. */
export const TOSSES = [{ at: 0.5, side: 'L' }, { at: 1.05, side: 'R' }] as const;
const TOSSED: Debris[] = ['sock', 'teddy', 'sock', 'book', 'robot', 'sock', 'mug'];
const DIVE = 0.5;
const EMERGE = 0.38;

/** A quick reach for something: a door, a light switch. */
export interface Reach {
  kind: 'door' | 'switch';
  at: THREE.Vector3;
  age: number;
}
export const REACH = { door: 0.42, switch: 0.4 };

const TAU = Math.PI * 2;
const wrap = (a: number) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

/** Turns "right, up, ahead" into the world, for a body at `root` facing `yaw`. */
class Frame {
  readonly root = new THREE.Vector3();
  yaw = 0;

  dir(right: number, up: number, ahead: number): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return new THREE.Vector3(right * c - ahead * s, up, -right * s - ahead * c);
  }

  spot(right: number, up: number, ahead: number): THREE.Vector3 {
    return this.dir(right, up, ahead).add(this.root);
  }
}

/** The nearest point of a piece of furniture to somebody. */
export function nearest(p: Furniture, a: { x: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(
    THREE.MathUtils.clamp(a.x, p.x - p.hw, p.x + p.hw), p.floor * FLOOR_H,
    THREE.MathUtils.clamp(a.z, p.z - p.hd, p.z + p.hd),
  );
}

/** Where a kid climbing a rail is at time `t`: on the ground, over the top, down the far side. */
export function vaultPath(world: World, kid: Kid, t: number): { at: THREE.Vector3; yaw: number; rail: THREE.Vector3 } {
  const w = world.map.walls[kid.busy!.target];
  const h = w.axis === 'h';
  const rail = new THREE.Vector3(h ? w.x + 0.5 : w.x, kid.y + 0.66, h ? w.z : w.z + 0.5);
  const over = h ? (kid.z < w.z ? 1 : -1) : kid.x < w.x ? 1 : -1;
  const from = h ? (kid.z - w.z) * over : (kid.x - w.x) * over;
  const across = at(t, [[0, from], [0.26, -0.3], [0.5, -0.06], [0.84, 0.42, 'lin'], [1.1, 0.55]]);
  const slide = ramp(t, 0, 0.3);
  const y = kid.y + at(t, [[0.24, 0], [0.48, 0.36, 'out'], [0.62, 0.36], [0.86, 0, 'in']]);
  return {
    at: h ? new THREE.Vector3(THREE.MathUtils.lerp(kid.x, rail.x, slide), y, w.z + across * over)
      : new THREE.Vector3(w.x + across * over, y, THREE.MathUtils.lerp(kid.z, rail.z, slide)),
    yaw: h ? (over > 0 ? Math.PI : 0) : over > 0 ? -Math.PI / 2 : Math.PI / 2,
    rail,
  };
}

/** What a kid's hands have just been to, told from the noise it made. */
export function reachFor(world: World, level: Level, noise: Noise): Reach | null {
  const kid = world.kids[noise.source];
  if (!kid || (noise.kind !== 'door' && noise.kind !== 'switch')) return null;
  let best: THREE.Vector3 | null = null;
  let near = 1.9;
  const offer = (p: THREE.Vector3) => {
    const d = Math.hypot(p.x - kid.x, p.z - kid.z);
    if (d >= near) return;
    near = d;
    best = p;
  };
  if (noise.kind === 'switch') for (const l of world.map.lamps) {
    if (l.floor === kid.floor) offer(new THREE.Vector3(l.x, l.floor * FLOOR_H + l.height + (l.model === 'tableLamp' ? 0.2 : 1.2), l.z));
  }
  if (noise.kind === 'switch') for (const s of world.map.switches) if (s.floor === kid.floor) offer(new THREE.Vector3(s.x, s.floor * FLOOR_H + 1.22, s.z));
  for (const d of world.map.doors) {
    if (d.floor !== kid.floor || (noise.kind === 'door' && Math.hypot(d.cx - noise.x, d.cz - noise.z) > 0.1)) continue;
    if (d.kind === 'door' || d.kind === 'exit' || d.kind === 'elevator') offer(level.handle(d, kid));
  }
  return best ? { kind: noise.kind, at: best, age: 0 } : null;
}

/** Everything one child does with objects, laid over its ordinary animation. */
export class Handling {
  private readonly frame = new Frame();
  /** How far the body has moved from where the rules say it is, to be within reach. */
  readonly shift = new THREE.Vector3();
  yaw = 0;
  private crawl = 0;
  private last: Kid['status'] = 'active';
  private readonly was = new THREE.Vector3();
  private move: { out: boolean; age: number; from: THREE.Vector3; to: THREE.Vector3; piece: Furniture } | null = null;
  private busyT = 0;
  reach: Reach | null = null;

  /** Something has been touched. Coming straight from a lock, the hands are already there. */
  touch(reach: Reach): void {
    this.reach = { ...reach, age: this.busyT > 1 ? 0.1 : 0 };
  }

  constructor(private readonly model: KidModel, private readonly world: World, private readonly level: Level, private readonly effects: Effects) {}

  /** Climbing into or out of somewhere, so still on show while the rules say hidden. */
  get moving(): boolean {
    return !!this.move;
  }

  /** Call before `animate`: places the root. Returns whether the child can be seen. */
  place(kid: Kid, heading: number, dt: number): boolean {
    const { frame, world } = this;
    const { root } = this.model;
    const changed = kid.status !== this.last;
    if (changed && kid.status === 'hidden' && this.last === 'active' && !kid.unseen) {
      this.move = { out: false, age: 0, from: this.was.clone(), to: new THREE.Vector3(kid.x, kid.y, kid.z), piece: world.map.furniture[kid.hideSpot] };
    } else if (changed && kid.status === 'active' && this.last === 'hidden' && !kid.unseen) {
      const piece = world.map.furniture.find((f) => f.floor === kid.floor && Math.hypot(f.x - this.was.x, f.z - this.was.z) < 0.05);
      if (piece) this.move = { out: true, age: 0, from: this.was.clone(), to: new THREE.Vector3(), piece };
    } else if (changed) this.move = null;
    this.last = kid.status;
    this.was.set(kid.x, kid.y, kid.z);

    if (this.move) {
      this.move.age += dt;
      if (this.move.age > (this.move.out ? EMERGE : DIVE)) this.move = null;
    }
    if (this.reach && (this.reach.age += dt) > REACH[this.reach.kind]) this.reach = null;
    // Busy time ticks at the rate of the rules; smooth it for the screen.
    this.busyT = kid.busy ? (Math.abs(this.busyT - kid.busy.t) > 0.12 ? kid.busy.t : Math.max(kid.busy.t, this.busyT)) : 0;

    const goal = new THREE.Vector3();
    let yaw = kid.busy ? kid.yaw : heading;
    let rate = 14;
    const stand = (spot: THREE.Vector3, apart: number, most: number) => {
      // Step up to the thing, squarely, but no further than it takes.
      const gap = new THREE.Vector3(spot.x - kid.x, 0, spot.z - kid.z);
      const d = gap.length();
      if (d < 0.02) return;
      yaw = Math.atan2(-gap.x, -gap.z);
      goal.copy(gap).multiplyScalar(THREE.MathUtils.clamp(d - apart, -0.15, most) / d);
    };
    const { busy } = kid;
    if (busy?.type === 'search' || busy?.type === 'hide') stand(nearest(world.map.furniture[busy.target], kid), 0.3, 0.8);
    else if (busy?.type === 'unlock') stand(this.level.handle(world.map.doors[busy.target], kid), 0.29, 1.1);
    else if (this.reach) stand(this.reach.at, 0.3, 0.3);
    if (busy?.type === 'vault') {
      const path = vaultPath(world, kid, this.busyT);
      goal.set(path.at.x - kid.x, path.at.y - kid.y, path.at.z - kid.z);
      yaw = path.yaw;
      rate = 1000;
    } else if (this.shift.lengthSq() > 0.2 && !busy) this.shift.set(0, 0, 0);
    this.shift.lerp(goal, Math.min(1, dt * rate));
    this.yaw += wrap(yaw - this.yaw) * (busy || this.reach ? Math.min(1, dt * 16) : 1);
    frame.root.set(kid.x, kid.y, kid.z).add(this.shift);
    frame.yaw = this.yaw;
    if (this.move) this.climb(kid);
    root.position.copy(frame.root);
    root.rotation.y = frame.yaw;
    root.scale.setScalar(1);
    this.crawl = ease(this.crawl, kid.status === 'active' && !busy && isCrawling(world.map, kid) ? 1 : 0, dt, 15);
    return kid.status === 'active' || !!this.move;
  }

  /** Moves the body between the floor and the hiding place. */
  private climb(kid: Kid): void {
    const { piece, out, age, from, to } = this.move!;
    const u = out ? age / EMERGE : age / DIVE;
    // Climbing out, the child is already free to run, so come from the hiding place to wherever it is.
    const inside = out ? from : to;
    const outside = out ? new THREE.Vector3(kid.x, kid.y, kid.z) : from;
    const { hide, h } = piece.spec;
    const hop = hide === 'in' && h < 1.5;
    const deep = out ? 1 - ramp(u, hop ? 0.15 : 0, 1, 'out') : hop ? ramp(u, 0.1, 0.72) : ramp(u, 0.18, 1, 'in');
    this.frame.root.lerpVectors(outside, inside, deep * 0.85);
    this.frame.yaw = Math.atan2(outside.x - inside.x, outside.z - inside.z) + (out ? Math.PI : 0);
    // Up over the side, then down inside.
    if (hop) this.frame.root.y += out ? at(u, [[0, 0.05], [0.4, h * 0.9 + 0.1, 'out'], [1, 0, 'in']]) : at(u, [[0.06, 0], [0.5, h * 0.9 + 0.12, 'out'], [0.95, 0.05, 'in']]);
  }

  /** Call after `animate`: lays the performance over it. */
  perform(kid: Kid, phase: number, time: number): void {
    const { model } = this;
    const t = this.busyT;
    const busy = kid.busy?.type;
    model.give('R', busy === 'unlock' ? 'key' : busy === 'shoes' && t > 0.3 && t < SHOE_ON.R ? 'shoe' : null);
    model.give('L', busy === 'shoes' && t > 1.55 && t < SHOE_ON.L ? 'shoe' : null);
    if (busy === 'shoes') for (const s of ['L', 'R'] as const) model.wear(s, t >= SHOE_ON[s]);
    else model.setShoes(kid.shoesOn);

    if (this.move) model.act(this.diving());
    else if (busy === 'search') model.act(this.searching(this.world.map.furniture[kid.busy!.target], t));
    else if (busy === 'hide') model.act(this.sneakingIn(this.world.map.furniture[kid.busy!.target], t));
    else if (busy === 'shoes') model.act(this.lacing(t));
    else if (busy === 'trap') model.act(this.rigging(t));
    else if (busy === 'unlock') model.act(this.unlocking(this.level.handle(this.world.map.doors[kid.busy!.target], kid), t));
    else if (busy === 'vault') model.act(this.vaulting(vaultPath(this.world, kid, t).rail, t));
    else if (this.reach) model.act(this.reaching(this.reach));
    else if (this.crawl > 0.01) model.act(this.crawling(phase, time));
  }

  /** Crouched at the edge, easing it open and checking over a shoulder. */
  private sneakingIn(p: Furniture, t: number): KidAct {
    const { frame } = this;
    const k = ramp(t, 0, 0.2);
    const h = p.spec.hide === 'under' ? 0.2 : THREE.MathUtils.clamp(p.spec.h * 0.6, 0.3, 0.72);
    const glance = held(t, 0.2, 0.55, 0.14, 0.14);
    const hold = (side: 'L' | 'R'): Hold => {
      const s = side === 'L' ? -1 : 1;
      return { at: frame.spot(s * (0.06 + ramp(t, 0.15, 0.75) * 0.17), h, 0.27), k, along: frame.dir(s * 0.1, 0.5, 0.8), face: frame.dir(s * 0.7, 0, 0.6), pole: frame.dir(s, -0.2, -0.3) };
    };
    const low = p.spec.hide === 'under' ? 1 : 0.35;
    return {
      k, hips: 0.42 - low * 0.18, tilt: -0.25 - low * 0.3, curl: -0.35, nod: 0.15 - glance * 0.1, look: glance * 1.1, twist: glance * 0.3,
      hands: { L: hold('L'), R: hold('R') }, face: { eyes: 3, brow: 2, mouth: 'worry' },
    };
  }

  private searching(p: Furniture, t: number): KidAct {
    const { frame } = this;
    const k = held(t, 0, 1.4, 0.16, 0.14);
    const h = THREE.MathUtils.clamp(p.spec.h * 0.78, 0.2, 0.74);
    const low = 1 - THREE.MathUtils.smoothstep(h, 0.3, 0.7);
    const hold = (side: 'L' | 'R'): Hold => {
      const s = side === 'L' ? -1 : 1;
      const w = t * 13 + (s > 0 ? Math.PI : 0);
      // Elbow deep and digging like a dog.
      const dig = frame.spot(s * (0.09 + Math.sin(w * 0.7) * 0.05), h + 0.03 + Math.max(0, Math.sin(w)) * 0.13, 0.27 + Math.cos(w) * 0.08);
      const toss = TOSSES.find((x) => x.side === side)!;
      const up = held(t, toss.at - 0.16, toss.at + 0.22, 0.16, 0.2);
      dig.lerp(frame.spot(s * 0.24, h + 0.5, 0.0), up);
      return { at: dig, k, along: frame.dir(s * 0.1, -0.7 + up * 1.7, 0.7 - up), face: frame.dir(-s * 0.6, 0.1, -0.5), pole: frame.dir(s * 0.9, 0.2, -0.3) };
    };
    const toss = held(t, 0.36, 0.7, 0.12, 0.2) - held(t, 0.9, 1.26, 0.12, 0.2);
    return {
      k, hips: 0.42 - low * 0.17 + Math.sin(t * 26) * 0.008, tilt: -0.3 - low * 0.15, curl: -0.5 + Math.abs(toss) * 0.35, roll: Math.sin(t * 13) * 0.07, twist: toss * 0.45 + Math.sin(t * 13) * 0.12,
      nod: 0.12 - Math.abs(toss) * 0.1, look: -toss * 0.35 + Math.sin(t * 9) * 0.12, cock: Math.sin(t * 13) * 0.08,
      hands: { L: hold('L'), R: hold('R') },
      face: { eyes: Math.abs(toss) > 0.5 ? 3 : 1, brow: -1, mouth: Math.abs(toss) > 0.5 ? 'open' : 'worry' },
    };
  }

  /** Sat on the floor with one foot in the air, hauling. */
  private lacing(t: number): KidAct {
    const { frame } = this;
    const k = held(t, 0, 3.2, 0.3, 0.28);
    const feet = {} as Record<'L' | 'R', Hold>;
    const hands = {} as Record<'L' | 'R', Hold>;
    const right = held(t, 0.32, 1.62, 0.22, 0.2);
    const left = held(t, 1.52, 2.86, 0.22, 0.2);
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? -1 : 1;
      const up = side === 'R' ? right : left;
      const on = SHOE_ON[side];
      const tug = held(t, on - 0.5, on, 0.1, 0.02) * Math.sin(t * 40) * 0.018;
      feet[side] = {
        at: frame.spot(s * 0.11, 0.03, 0.34).lerp(frame.spot(s * 0.06, 0.2 + tug, 0.27), up), k,
        along: frame.dir(s * 0.15, 0.9, 0.35 + up * 0.2), face: frame.dir(0, 0.35, -0.9), pole: frame.dir(s * 0.5, 0.8, 0.2),
      };
    }
    const busy = right > left ? 'R' : 'L';
    const s = busy === 'L' ? -1 : 1;
    const on = SHOE_ON[busy];
    const foot = feet[busy].at;
    // Hauled on from the toes, then tied: two loops and a tug.
    const gap = at(t, [[on - 0.75, 0.2], [on - 0.45, 0.1], [on - 0.1, 0.07], [on, 0.0, 'in']]);
    const tie = ramp(t, on + 0.04, on + 0.14);
    for (const side of ['L', 'R'] as const) {
      const h = side === 'L' ? -1 : 1;
      const w = t * 19 + (h > 0 ? Math.PI : 0);
      const haul = foot.clone().add(frame.dir(h * 0.06, 0.12 + gap, 0.05));
      const bow = foot.clone().add(frame.dir(h * (0.06 + Math.max(0, Math.sin(w)) * 0.05), 0.11 + Math.cos(w) * 0.03, -0.07));
      hands[side] = {
        at: haul.lerp(bow, tie), k: k * Math.max(right, left), along: frame.dir(-h * 0.25, 0.15, 1), face: frame.dir(-h, 0, 0), pole: frame.dir(h, -0.4, -0.2), grip: tie < 0.5 && gap < 0.15,
      };
    }
    const strain = held(t, on - 0.5, on + 0.04, 0.15, 0.06);
    return {
      k, hips: 0.12 + at(t, [[2.86, 0], [3.0, -0.02], [3.2, 0.34, 'out']]), tilt: 0.14 + strain * 0.14, curl: -0.5 + strain * 0.2, roll: s * -0.06 * Math.max(right, left), twist: 0,
      nod: -0.05, look: s * -0.12, cock: s * 0.1 + strain * Math.sin(t * 40) * 0.03, hands, feet,
      face: strain > 0.4 ? { eyes: 0, brow: -1, mouth: 'pucker' } : { eyes: 2, brow: 0, mouth: tie > 0.5 ? 'smile' : 'worry' },
      stretch: -strain * 0.05 + (t > on ? Math.exp(-(t - on) * 9) * 0.08 : 0),
    };
  }

  /** Down on one knee, fiddling with something small and nasty. */
  private rigging(t: number): KidAct {
    const { frame } = this;
    const k = held(t, 0, 1.8, 0.22, 0.2);
    const set = ramp(t, 1.42, 1.55, 'in');
    const hold = (s: number): Hold => {
      const w = t * 16 + (s > 0 ? 2 : 0);
      return {
        at: frame.spot(s * (0.09 + Math.sin(w) * 0.03 + set * 0.05), 0.12 + Math.max(0, Math.cos(w)) * 0.06 - set * 0.05, 0.28 + Math.cos(w * 0.8) * 0.03), k,
        along: frame.dir(-s * 0.3, -0.75, 0.6), face: frame.dir(-s, -0.3, 0), pole: frame.dir(s, 0.2, -0.3),
      };
    };
    const glance = held(t, 0.75, 1.15, 0.1, 0.12);
    return {
      k, hips: 0.27, tilt: -0.3, curl: -0.62 + glance * 0.25, twist: 0, nod: 0.05 + glance * 0.35, look: glance * 0.9, cock: Math.sin(t * 8) * 0.05,
      hands: { L: hold(-1), R: hold(1) },
      feet: {
        L: { at: frame.spot(-0.13, 0.0, 0.12), k },
        R: { at: frame.spot(0.12, 0.05, -0.2), k, along: frame.dir(0, -0.75, 0.6), face: frame.dir(0, 0.6, 0.75), pole: frame.dir(0.2, -0.8, 0.9) },
      },
      // One look over the shoulder, then a very pleased face.
      face: glance > 0.4 ? { eyes: 3, gaze: 2, brow: 2, mouth: 'worry' } : set > 0.5 ? { eyes: 1, brow: -1, mouth: 'smile' } : { eyes: 1, brow: -1, mouth: 'pucker' },
    };
  }

  private unlocking(handle: THREE.Vector3, t: number): KidAct {
    const { frame } = this;
    const k = held(t, 0, 1.7, 0.2, 0.1);
    const lock = handle.clone().add(frame.dir(0, -0.13, 0));
    const inside = ramp(t, 0.3, 0.42, 'in');
    const turn = at(t, [[0.5, 0], [0.62, 0.9], [0.72, -0.4], [0.84, 1.1], [0.94, -0.4], [1.08, 0.7], [1.16, 0.1], [1.32, 1.9, 'over']]);
    const shake = held(t, 0.5, 1.16, 0.05, 0.05) * Math.sin(t * 46);
    const push = ramp(t, 1.38, 1.58, 'in');
    return {
      k, hips: 0.45 - push * 0.03, tilt: -0.1 - push * 0.3, curl: -0.1, roll: turn * -0.06, twist: 0.12 + shake * 0.06, nod: 0.12, look: shake * 0.06, cock: 0.16 + shake * 0.05,
      hands: {
        // The key sticks out past the fingers, so the hand stops short.
        R: { at: lock.clone().add(frame.dir(0, 0, -0.17 + inside * 0.05)), k, along: frame.dir(0, 0, 1), face: frame.dir(-Math.cos(turn), -Math.sin(turn), 0), pole: frame.dir(0.8, -0.6, -0.2), grip: true },
        L: { at: lock.clone().add(frame.dir(-0.24, -0.02, -0.04 + push * 0.12)), k, along: frame.dir(-0.1, 1, 0.1), face: frame.dir(0, 0, 1), pole: frame.dir(-0.9, -0.4, 0) },
      },
      face: turn > 1.3 ? { eyes: 3, brow: 0, mouth: 'smile' } : { eyes: 1, brow: -1, mouth: Math.floor(t * 4) % 2 ? 'pucker' : 'worry' },
    };
  }

  /** Hands on the rail, legs swung over it, down in a crouch. */
  private vaulting(rail: THREE.Vector3, t: number): KidAct {
    const { frame } = this;
    const k = held(t, 0, 1.1, 0.14, 0.14);
    const grip = held(t, 0.06, 0.74, 0.14, 0.1);
    const air = held(t, 0.26, 0.88, 0.16, 0.12);
    const land = held(t, 0.82, 1.1, 0.06, 0.2);
    const hand = (s: number): Hold => {
      const on = rail.clone().add(frame.dir(s * 0.14, 0, 0));
      const free = frame.spot(s * 0.3, 0.75 - land * 0.35, 0.12);
      return { at: free.lerp(on, grip), k, along: frame.dir(s * 0.3, -0.25, 0.9), face: frame.dir(0, -1, -0.2), pole: frame.dir(s, 0.1, -0.5), grip: grip > 0.6 };
    };
    const foot = (s: number): Hold => {
      const lag = s < 0 ? 0.05 : 0;
      const over = at(t - lag, [[0.3, -0.12], [0.5, 0.0], [0.7, 0.26], [0.88, 0.04]]);
      // Both legs go over to the right of the hands.
      return { at: frame.spot(0.1 + s * 0.06 + air * 0.24, 0.36 + (s > 0 ? 0.07 : 0), over), k: air, along: frame.dir(0.8, 0.3, 0.5), face: frame.dir(-0.4, 1, -0.1), pole: frame.dir(0.3, 0.9, 0.7) };
    };
    return {
      k, hips: 0.44 - held(t, 0.1, 0.34, 0.12, 0.1) * 0.13 - land * 0.17, tilt: -0.35 * grip - air * 0.35 - land * 0.4, roll: air * 0.3, curl: -0.25 - land * 0.2, twist: air * -0.2, nod: 0.25 + air * 0.25, look: 0, cock: -air * 0.25,
      hands: { L: hand(-1), R: hand(1) }, feet: { L: foot(-1), R: foot(1) },
      stretch: air * 0.05 - land * 0.12, face: { eyes: air > 0.4 ? 3 : 1, brow: air > 0.4 ? 2 : -1, mouth: air > 0.4 ? 'yell' : 'pucker' },
    };
  }

  private reaching({ kind, at: spot, age }: Reach): KidAct {
    const { frame } = this;
    const out = held(age, 0, REACH[kind], 0.09, 0.2);
    const press = held(age, 0.08, 0.24, 0.06, 0.1);
    // Switches are a stretch for somebody this size.
    const high = kind === 'switch' ? 1 : 0;
    const hand = spot.clone().add(frame.dir(0, high ? press * -0.05 : 0, -0.05 + press * (high ? 0.03 : 0.12)));
    return {
      k: out * 0.75, hips: 0.44 + high * 0.07, tilt: -0.1 - press * 0.1, curl: 0, twist: 0.35, nod: high * 0.35, look: -0.15, stretch: high * 0.1,
      hands: { R: { at: hand, k: out, along: high ? frame.dir(-0.1, 0.75, 0.7) : frame.dir(0, 0.4, 0.9), face: high ? frame.dir(0, -0.5, 0.8) : frame.dir(0, 0, 1), pole: frame.dir(0.8, -0.6, -0.3) } },
    };
  }

  /** On hands and knees through a gap. */
  private crawling(phase: number, time: number): KidAct {
    const { frame, crawl: k } = this;
    const limb = (s: number, offset: number) => {
      const c = (phase / 0.42 + offset) * TAU;
      return { swing: Math.sin(c) * 0.09, lift: Math.max(0, Math.cos(c)) * 0.07, s };
    };
    const hand = (s: number): Hold => {
      const { swing, lift } = limb(s, s > 0 ? 0.5 : 0);
      return { at: frame.spot(s * 0.13, 0.02 + lift, 0.36 + swing), k, along: frame.dir(0, -0.1, 1), face: frame.dir(0, -1, 0), pole: frame.dir(s * 0.9, 0.3, -0.4) };
    };
    const foot = (s: number): Hold => {
      const { swing, lift } = limb(s, s > 0 ? 0 : 0.5);
      return { at: frame.spot(s * 0.1, 0.12 + lift * 0.5, -0.24 + swing), k, along: frame.dir(0, -0.5, -0.9), face: frame.dir(0, -0.9, 0.4), pole: frame.dir(s * 0.2, -1, 0.7) };
    };
    return {
      k, hips: 0.29, tilt: -1.2, curl: -0.1, roll: Math.sin((phase / 0.42) * TAU) * 0.08, twist: Math.sin((phase / 0.42) * TAU) * 0.15, nod: 1.0, look: Math.sin(time * 1.4) * 0.3,
      hands: { L: hand(-1), R: hand(1) }, feet: { L: foot(-1), R: foot(1) }, face: { eyes: 3, brow: 2, mouth: 'worry' },
    };
  }

  /** Under the bed on its belly, or in with both feet and a lid pulled down. */
  private diving(): KidAct {
    const { frame, model } = this;
    const { piece, out, age } = this.move!;
    const u = out ? 1 - age / EMERGE : age / DIVE;
    const k = ramp(u, 0, 0.3);
    if (piece.spec.hide === 'under') {
      const flat = ramp(u, 0.05, 0.4);
      // Squashed flat as a pancake to fit.
      const thin = ramp(u, 0.22, 0.46);
      model.root.scale.set(1 + thin * 0.12, 1 - thin * 0.52, 1 + thin * 0.05);
      const hand = (s: number): Hold => ({ at: frame.spot(s * 0.15, 0.04 + (1 - flat) * 0.4, 0.5), k: flat, along: frame.dir(0, 0, 1), face: frame.dir(0, -1, 0), pole: frame.dir(s, 0.3, 0) });
      const kick = Math.sin(age * 34) * 0.08;
      const foot = (s: number): Hold => ({ at: frame.spot(s * 0.11, 0.12 + s * kick, -0.36), k: flat, along: frame.dir(0, -0.6, -0.8), face: frame.dir(0, -0.9, 0.4), pole: frame.dir(0, -1, 0.3) });
      return { k, hips: 0.44 - flat * 0.27, tilt: -1.45 * flat, curl: 0, nod: flat * 0.7, look: 0, hands: { L: hand(-1), R: hand(1) }, feet: { L: foot(-1), R: foot(1) }, face: { eyes: 3, brow: 2, mouth: 'yell' } };
    }
    const tuck = ramp(u, 0.15, 0.8);
    // Slims down to vanish into coats, branches or boxes.
    model.root.scale.set(1 - ramp(u, 0.6, 1, 'in') * 0.7, 1 - ramp(u, 0.6, 1, 'in') * 0.75, 1 - ramp(u, 0.6, 1, 'in') * 0.7);
    const hand = (s: number): Hold => ({ at: frame.spot(s * (0.26 - tuck * 0.12), 0.75 + (1 - tuck) * 0.25, 0.22), k, along: frame.dir(s * 0.2, 0.8, 0.5), face: frame.dir(0, 0, 1), pole: frame.dir(s, 0, -0.2) });
    const low = piece.spec.h < 1.5 ? 1 : 0.35;
    const foot = (s: number): Hold => ({ at: frame.spot(s * 0.1, tuck * 0.12, 0.08 * tuck), k: k * low });
    return { k, hips: 0.44 - tuck * 0.2 * low, tilt: -0.25, curl: -0.35 * tuck, nod: 0.1, look: 0, hands: { L: hand(-1), R: hand(1) }, feet: { L: foot(-1), R: foot(1) }, face: { eyes: 3, brow: 2, mouth: 'pucker' } };
  }
}

/** Throws out whatever a search or a trap turns up, for bodies and first person alike. */
export function tossFrom(effects: Effects, kid: Kid, before: number, now: number, palm: (side: 'L' | 'R') => THREE.Vector3): void {
  TOSSES.forEach((toss, i) => {
    if (before >= toss.at || now < toss.at) return;
    const f = forward(kid.yaw);
    const s = toss.side === 'L' ? -1 : 1;
    const n = Math.abs(Math.floor(kid.x * 7 + kid.z * 13) + kid.busy!.target * 3 + i * 2);
    const v = new THREE.Vector3(-f.x * 1.5 - f.z * s * 0.9, 2.7 + (n % 3) * 0.4, -f.z * 1.5 + f.x * s * 0.9);
    effects.fling(TOSSED[n % TOSSED.length], palm(toss.side), v, kid.floor * FLOOR_H);
    for (let j = 0; j < 3; j++) {
      const p = kid.busy ? nearestDust(kid, f, j, n) : palm(toss.side);
      effects.fling('dust', p, new THREE.Vector3((j - 1) * -f.z * 0.6 + f.x * 0.3, 0.35 + ((n + j * 2) % 3) * 0.3, (j - 1) * f.x * 0.6 + f.z * 0.3), kid.floor * FLOOR_H);
    }
  });
}

/** Puffs up around whatever is being searched, not in the searcher's eyes. */
const nearestDust = (kid: Kid, f: { x: number; z: number }, j: number, n: number) => {
  const across = (j - 1) * 0.17 + (((n + j * 3) % 5) - 2) * 0.035;
  const ahead = 0.86 + ((n + j) % 3) * 0.05;
  return new THREE.Vector3(kid.x + f.x * ahead - f.z * across, kid.y + 0.42 + ((n * 2 + j * 3) % 5) * 0.045, kid.z + f.z * ahead + f.x * across);
};
