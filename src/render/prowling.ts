/**
 * The cougar handling things: rearing up to rake a door down, nosing into
 * wardrobes, diving down vents, swatting switches, and skidding out of a pounce.
 */
import * as THREE from 'three';
import { COUGAR, FLOOR_H } from '../sim/config';
import type { Cougar, World } from '../sim/types';
import { forward } from '../sim/world';
import type { CougarAct, CougarModel, PawHold } from './cougar-model';
import type { Effects } from './effects';
import { groundAt } from './footing';
import { nearest } from './handling';
import { at, held, ramp } from './keys';
import type { Level } from './level';
import { ease } from './rig';

/** One rake of the claws; the rules make a scratching noise as often. */
const STROKE = 0.6;
const DOWN = 0.55;
const UP = 0.5;
const SWAT = 0.38;
/** Where the paws stand, ahead of the root and behind it. */
const FRONT = 0.32;
const BACK = 0.44;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Prowling {
  private readonly shift = new THREE.Vector3();
  private yaw = 0;
  private last: Cougar['state'] = 'ready';
  private hole: { up: boolean; age: number; at: THREE.Vector3 } | null = null;
  private swat: { at: THREE.Vector3; age: number } | null = null;
  private busyT = 0;
  private apart = 0.6;

  constructor(private readonly model: CougarModel, private readonly world: World, private readonly level: Level, private readonly effects: Effects) {}

  /** It has just pawed at a door or a switch. */
  paw(spot: THREE.Vector3): void {
    this.swat = { at: spot, age: 0 };
  }

  /** Places the root. Returns whether the cougar can be seen, and what it is up to. */
  update(c: Cougar, heading: number, dt: number): { shown: boolean; act: CougarAct | null } {
    const { world, model } = this;
    if (c.state !== this.last) {
      const vents = world.map.def.vents ?? [];
      const v = c.state === 'vent' ? vents[c.ventAt] : this.last === 'vent' && c.state === 'ready' ? vents[c.ventPick] : null;
      this.hole = v && !c.unseen ? { up: c.state !== 'vent', age: 0, at: new THREE.Vector3(v.x, v.floor * FLOOR_H, v.z) } : null;
      this.last = c.state;
    }
    if (this.hole && (this.hole.age += dt) > (this.hole.up ? UP : DOWN)) this.hole = null;
    if (this.swat && (this.swat.age += dt) > SWAT) this.swat = null;
    const before = this.busyT;
    this.busyT = c.busy?.t ?? 0;

    const goal = new THREE.Vector3();
    let yaw = c.state === 'pounce' || c.busy ? c.yaw : heading;
    const door = c.busy?.type === 'break' ? world.map.doors[c.busy.target] : null;
    const spot = door ? new THREE.Vector3(door.axis === 'h' ? door.cx : door.x, 0, door.axis === 'h' ? door.z : door.cz)
      : c.busy?.type === 'sniff' ? nearest(world.map.furniture[c.busy.target], c) : this.swat?.at ?? null;
    if (spot) {
      const gap = new THREE.Vector3(spot.x - c.x, 0, spot.z - c.z);
      const d = Math.max(0.01, gap.length());
      const want = door ? 0.5 : c.busy ? 0.78 : 0.5;
      yaw = Math.atan2(-gap.x, -gap.z);
      goal.copy(gap).multiplyScalar(THREE.MathUtils.clamp(d - want, -0.35, this.swat && !c.busy ? 0.35 : 1) / d);
      this.apart = d - goal.length() * Math.sign(d - want);
    }
    this.shift.lerp(goal, Math.min(1, dt * 11));
    this.yaw += wrap(yaw - this.yaw) * (spot ? Math.min(1, dt * 14) : 1);
    model.root.position.set(c.x, c.y, c.z).add(this.shift);
    this.climb(dt);
    model.root.scale.setScalar(1);

    let act: CougarAct | null = null;
    if (this.hole) act = this.squeeze();
    else if (door) {
      act = this.breaking(this.busyT);
      this.damage(c, c.busy!.target, before, this.busyT);
    } else if (c.busy) act = this.sniffing(world.map.furniture[c.busy.target].spec.h, world.map.furniture[c.busy.target].spec.hide === 'under', this.busyT);
    else if (c.state === 'recover') act = this.skidding(1 - c.t / COUGAR.recoverTime);
    else if (this.swat) act = this.swatting(this.swat.at.y - c.y, this.swat.age);
    return { shown: !!this.hole || (c.state !== 'vent' && c.state !== 'maul'), act };
  }

  /** How far the body tips on stairs: positive is nose up. */
  slope = 0;
  private lift = 0;

  /** Lies the body along the ground between its fore and hind paws. */
  private climb(dt: number): void {
    const { root } = this.model;
    const { map } = this.world;
    const f = forward(this.yaw);
    const y = root.position.y;
    const under = (ahead: number) => groundAt(map, root.position.x + f.x * ahead, root.position.z + f.z * ahead, y);
    const front = under(FRONT);
    const back = under(-BACK);
    const slope = Math.atan2(front.ramp - back.ramp, FRONT + BACK);
    this.slope = ease(this.slope, slope, dt, 11);
    // The treads stand proud of the ramp by half a step on average.
    const lift = back.ramp + ((front.ramp - back.ramp) * BACK) / (FRONT + BACK) - y + (Math.abs(slope) > 0.02 ? 0.125 * Math.min(1, Math.abs(slope) / 0.5) : 0);
    // Out of sight it moves in jumps, and arrives as it means to go on.
    this.lift = Math.abs(lift - this.lift) > 0.8 ? lift : ease(this.lift, lift, dt, 14);
    root.position.y = y + this.lift;
    root.rotation.set(this.slope, this.yaw, 0, 'YXZ');
  }

  /** Height of whatever a paw would land on, in the body's own frame, `z` metres behind the root. */
  readonly ground = (z: number): number => {
    const { root } = this.model;
    const f = forward(this.yaw);
    const cos = Math.cos(this.slope);
    const line = root.position.y - z * Math.sin(this.slope);
    const { tread } = groundAt(this.world.map, root.position.x - f.x * z * cos, root.position.z - f.z * z * cos, root.position.y);
    return THREE.MathUtils.clamp((tread - line) * cos, -0.24, 0.24);
  };

  /** Up on its hind legs against the door, one paw braced and the other tearing. */
  private breaking(t: number): CougarAct {
    const k = ramp(t, 0, 0.35);
    // It loses its temper towards the end.
    const rate = t > 4.2 ? 2 : 1;
    const beat = (t / STROKE) * rate;
    const n = Math.floor(beat);
    const u = beat - n;
    const right = n % 2 === 0;
    const reach = -this.apart + 0.02;
    const rake: PawHold = {
      y: at(u, [[0, 0.95], [0.5, 1.42, 'out'], [0.62, 1.46], [1, 0.62, 'in']]), z: at(u, [[0, reach], [0.4, reach + 0.2], [0.64, reach + 0.05], [0.74, reach - 0.03], [1, reach]]),
      curl: at(u, [[0, -0.6], [0.55, 0.9], [1, -0.7, 'in']]), wide: true, k,
    };
    const brace: PawHold = { y: 1.02 - ramp(u, 0.6, 1) * 0.07, z: reach, curl: 0.9, wide: true, k };
    const hit = ramp(u, 0.62, 0.95, 'in') * (1 - ramp(u, 0.95, 1));
    const s = right ? 1 : -1;
    return {
      k, hips: { y: 0.5 - hit * 0.05, z: 0.34 - hit * 0.03, pitch: 1.02 - hit * 0.14 }, spine: 0.12 - hit * 0.2, chest: -0.12 - hit * 0.1, roll: s * (0.12 - hit * 0.26),
      gaze: 0.12 - hit * 0.3, look: -s * 0.2 + s * hit * 0.35, cock: s * (0.12 - hit * 0.2),
      paws: [right ? brace : rake, right ? rake : brace, { y: 0, z: 0.46, k, curl: 0.35, wide: true }, { y: 0, z: 0.52, k, curl: 0.35, wide: true }],
      tail: 0.1 + hit * 0.4, lash: 1.1, stretch: 0.03 - hit * 0.07,
    };
  }

  private damage(c: Cougar, door: number, before: number, now: number): void {
    const rate = now > 4.2 ? 2 : 1;
    const u = ((now / STROKE) * rate) % 1;
    this.level.rattle(door, Math.exp(-u * 5) * (now > 0.5 ? 1 : 0) * rate * 0.8);
    if (now < before || Math.floor((now / STROKE) * rate) === Math.floor((before / STROKE) * rate) || now < 0.5) return;
    this.level.gouge(door, c);
    this.splinters(c, 5);
  }

  /** Splintered wood, out of the door in front of it. */
  splinters(c: Cougar, count: number): void {
    const f = forward(this.yaw);
    const { root } = this.model;
    for (let i = 0; i < count; i++) {
      const side = ((i * 5) % 7) / 7 - 0.45;
      const from = new THREE.Vector3(root.position.x + f.x * (this.apart - 0.1) - f.z * side * 0.7, c.y + 0.7 + ((i * 3) % 5) * 0.14, root.position.z + f.z * (this.apart - 0.1) + f.x * side * 0.7);
      const v = new THREE.Vector3(-f.x * (1 + (i % 3) * 0.6) - f.z * side * 3, 1.4 + (i % 4) * 0.5, -f.z * (1 + (i % 3) * 0.6) + f.x * side * 3);
      this.effects.fling(i % 5 === 4 ? 'dust' : 'chip', from, v, c.floor * FLOOR_H);
    }
  }

  /** Low things get a play bow and a paw underneath; tall ones a good look inside. */
  private sniffing(height: number, under: boolean, t: number): CougarAct {
    const k = held(t, 0, 0.9, 0.16, 0.18);
    const snuffle = Math.sin(t * 34) * 0.05;
    const reach = -this.apart;
    if (under || height < 0.5) {
      const bat = Math.sin(t * 17);
      return {
        k, hips: { y: 0.6, z: 0.3, pitch: -0.56 }, spine: -0.12, chest: -0.05, roll: Math.sin(t * 17) * 0.06, gaze: -0.3 + snuffle, look: Math.sin(t * 8) * 0.4, cock: 0.25 * Math.sin(t * 8),
        paws: [{ y: 0, z: -0.5, k }, { y: 0.04 + Math.max(0, bat) * 0.1, z: reach + 0.05 - Math.cos(t * 17) * 0.12, k, wide: true, curl: bat * 0.5 }, null, null], tail: 1, lash: 1,
      };
    }
    const top = Math.min(height, 0.92);
    return {
      k, hips: { y: 0.55, z: 0.28, pitch: 0.55 }, spine: 0.05, chest: -0.15, roll: Math.sin(t * 9) * 0.05, gaze: -0.5 + snuffle * 2 - Math.sin(t * 7) * 0.2, look: Math.sin(t * 8) * 0.45, cock: Math.sin(t * 8) * 0.2,
      paws: [{ y: top, z: reach, k, wide: true, curl: height > 1 ? 0.8 : -0.1 }, { y: top - Math.max(0, Math.sin(t * 15)) * 0.16, z: reach, k, wide: true, curl: height > 1 ? 0.8 : -0.2 }, null, null], tail: 0.5, lash: 0.8,
    };
  }

  /** Head first through the grate, or bursting out of it. */
  private squeeze(): CougarAct {
    const { up, age, at: hole } = this.hole!;
    const { root } = this.model;
    const f = forward(this.yaw);
    if (up) {
      const u = age / UP;
      const y = at(u, [[0, -1.15], [0.55, 0.22, 'out'], [1, 0, 'in']]);
      root.position.set(hole.x, hole.y + y, hole.z);
      root.scale.setScalar(0.7 + 0.3 * ramp(u, 0, 0.5, 'out'));
      const k = 1 - ramp(u, 0.75, 1);
      const floor = Math.max(0, -y);
      return {
        k, hips: { y: 0.56, z: 0.36 - k * 0.2, pitch: at(u, [[0, 1.35], [0.5, 0.9], [1, 0]]) }, spine: 0.1, chest: -0.1, gaze: 0.2, tail: -0.4, lash: 0.4,
        paws: [{ y: floor + 0.05, z: -0.4, k, wide: true }, { y: floor + 0.05, z: -0.42, k, wide: true }, { y: 0.1, z: 0.3, k, curl: -0.8 }, { y: 0.1, z: 0.34, k, curl: -0.8 }],
        stretch: at(u, [[0, 0.16], [0.6, 0.05], [0.85, -0.12], [1, 0]]),
      };
    }
    const u = age / DOWN;
    const y = at(u, [[0.3, 0], [0.45, 0.12, 'out'], [1, -1.5, 'in']]);
    const back = at(u, [[0, 0.5], [0.3, 0.55], [0.6, 0.12]]);
    root.position.set(hole.x - f.x * back, hole.y + y, hole.z - f.z * back);
    const thin = ramp(u, 0.35, 0.65);
    root.scale.set(1 - thin * 0.35, 1 - thin * 0.2, 1 - thin * 0.35);
    const pitch = at(u, [[0, 0], [0.3, 0.3], [0.62, -1.5, 'io']]);
    return {
      k: ramp(u, 0, 0.12), hips: { y: at(u, [[0, 0.56], [0.3, 0.5], [0.55, 0.95, 'out'], [1, 0.95]]), z: at(u, [[0, 0.4], [0.6, 0.05]]), pitch }, spine: 0, chest: 0, gaze: at(u, [[0, -0.8], [0.3, -0.7], [0.6, -1.9]]),
      paws: [0, 1, 2, 3].map((leg) => leg < 2
        ? { y: at(u, [[0, 0], [0.3, 0.35], [0.6, -0.1]]), z: at(u, [[0, -0.3], [0.3, -0.4], [0.6, -0.05]]), wide: true, curl: -0.6 * thin }
        : { y: at(u, [[0.38, 0], [0.7, 1.15 + (leg - 2) * 0.12]]), z: at(u, [[0, 0.46], [0.7, 0.32]]), curl: -0.9 * thin, wide: true }),
      tail: 0.2 + thin * 0.7, lash: 0.6, stretch: thin * 0.14, duck: ramp(u, 0.6, 0.75),
    };
  }

  /** Out of a pounce that caught nothing but carpet. */
  private skidding(u: number): CougarAct {
    const k = 1 - ramp(u, 0.6, 1);
    const slide = 1 - ramp(u, 0, 0.45, 'out');
    return {
      k, hips: { y: at(u, [[0, 0.36], [0.2, 0.62, 'out'], [0.45, 0.4], [1, 0.56]]), z: 0.36, pitch: at(u, [[0, -0.1], [0.2, -0.42, 'out'], [0.5, -0.08], [1, 0]]) },
      spine: 0.12 * slide, chest: -0.05, gaze: at(u, [[0, -0.2], [0.25, 0.15], [0.7, -0.1]]), look: at(u, [[0.35, 0], [0.5, 0.55], [0.72, -0.5], [0.95, 0]]), roll: Math.sin(u * 20) * 0.05 * slide,
      paws: [{ y: 0, z: -0.44 - slide * 0.05, k, wide: true, curl: 0.35 * slide }, { y: 0, z: -0.36 - slide * 0.1, k, wide: true, curl: 0.35 * slide }, null, null],
      tail: 0.7 * slide, lash: 0.9, stretch: -0.12 * slide,
    };
  }

  /** One flat-pawed slap. */
  private swatting(height: number, age: number): CougarAct {
    const k = held(age, 0, SWAT, 0.1, 0.16);
    const hit = ramp(age, 0.08, 0.16, 'in');
    return {
      k, hips: { y: 0.54, z: 0.38, pitch: 0.5 }, spine: 0.08, chest: -0.05, gaze: 0.2, look: -0.1, roll: 0.1 - hit * 0.16, tail: 0.3, lash: 0.6,
      paws: [{ y: 0.42, z: -0.36, k, curl: -0.6 }, { y: Math.min(1.15, height) - hit * 0.05, z: -this.apart + 0.14 - hit * 0.14, k, wide: true, curl: 0.7 }, null, null],
    };
  }
}
