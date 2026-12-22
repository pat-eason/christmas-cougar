/**
 * A child waking to a scream on the roof: out go the covers, up they sit, a look
 * each way, then round and off the side of the bed at a run. Everything is staged
 * in the bed's own space, with the pillow towards +z and the footboard at -z, so
 * hands find the quilt and the mattress wherever the bed is in the house.
 */
import * as THREE from 'three';
import { FLOOR_H } from '../sim/config';
import type { Point } from '../sim/map';
import type { KidExpression } from './face';
import type { Hold, KidAct, KidModel } from './kid-model';
import { at, held, ramp, type Keys } from './keys';
import { BED, Quilt, type Pin } from './quilt';

/** Seconds from sound asleep to on their feet. */
export const WAKE_LENGTH = 5.6;

const GRAB = 0.72;
const LET_GO = 1.46;
const TURN = 3.5;
const PUSH = 4.28;
const LAND = 4.74;

const HIPS_Y: Keys = [[0, 0.75], [0.95, 0.75], [1.12, 0.73], [1.42, 0.76, 'out'], [1.62, 0.705], [3.1, 0.7], [TURN, 0.7], [TURN + 0.26, 0.77], [TURN + 0.5, 0.7],
  [4.0, 0.7], [4.18, 0.66, 'out'], [PUSH, 0.8, 'in'], [4.5, 1.14, 'out'], [LAND, 0.46, 'in'], [4.88, 0.27, 'out'], [5.12, 0.46, 'over']];
/** How far out from the middle of the bed, towards the side they get out. */
const HIPS_X: Keys = [[TURN, 0], [TURN + 0.5, 0.47], [4.0, 0.48], [4.18, 0.4], [PUSH, 0.58, 'in'], [LAND, 1, 'lin']];
const HIPS_Z: Keys = [[0, 0.1], [1.1, 0.1], [1.45, 0.2, 'out'], [TURN, 0.2], [TURN + 0.5, 0.08]];
/** PI/2 is flat out; 0 is bolt upright; past that is leaning forward. */
const TILT: Keys = [[0, 1.55], [1.02, 1.55], [1.14, 1.62], [1.46, -0.1, 'out'], [1.66, 0.12], [2.9, 0.06], [3.1, 0.24, 'out'], [3.4, 0.14], [TURN + 0.25, 0.3], [TURN + 0.5, 0.02],
  [4.0, 0.05], [4.18, 0.3, 'out'], [PUSH + 0.06, -0.62, 'in'], [4.5, -0.16], [LAND, 0.12], [4.9, -0.4, 'out'], [5.14, -0.12, 'over']];
const CURL: Keys = [[0, -0.42], [0.42, -0.42], [0.5, -0.62, 'out'], [1.02, -0.5], [1.2, -0.75], [1.5, -0.12], [3.0, -0.1], [3.12, 0.16, 'over'], [TURN, 0],
  [TURN + 0.25, -0.3], [4.0, -0.1], [4.18, -0.42], [4.42, 0.34, 'over'], [LAND, -0.1], [4.9, -0.34, 'out'], [5.14, 0]];
/** Which way the body faces: 0 down the bed, 1 out over the side. */
const SWING: Keys = [[TURN, 0], [TURN + 0.52, 1, 'out']];
/** Left is positive. */
const LOOK: Keys = [[0, 0.32], [0.42, 0.32], [0.52, 0, 'out'], [1.72, 0], [1.88, 1.05, 'over'], [2.3, 1.0], [2.36, 1.05], [2.54, -1.05, 'over'], [2.96, -1.0], [3.1, 0, 'over']];
const TWIST: Keys = [[1.74, 0], [2.0, 0.42, 'out'], [2.34, 0.4], [2.66, -0.42, 'out'], [2.96, -0.4], [3.14, 0]];
const NOD: Keys = [[0, 0.12], [0.45, 0.12], [0.55, -0.12, 'out'], [1.1, 0], [1.3, 0.3], [1.55, -0.16], [1.75, 0], [3.1, 0.18, 'over'], [TURN, 0.1], [TURN + 0.4, -0.35], [4.18, -0.2], [4.4, 0.1],
  [LAND, -0.1], [4.9, 0.55], [5.2, 0]];
const STRETCH: Keys = [[1.1, 0], [1.34, 0.07, 'out'], [1.6, 0], [4.05, 0], [4.18, -0.1, 'out'], [4.36, 0.13, 'out'], [LAND, 0.05], [4.84, -0.16, 'out'], [5.05, 0.06], [5.25, 0]];

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export interface Berth {
  id: number;
  x: number;
  z: number;
  yaw: number;
}

export class Waking {
  readonly quilt: Quilt | null;
  /** From the bed's space into the world. */
  readonly space = new THREE.Matrix4();
  private readonly back = new THREE.Matrix4();
  private readonly yaw: number;
  /** 1 to get out on the bed's +x side, -1 on the other. */
  readonly side: number;
  private readonly land: THREE.Vector3;
  private readonly home: THREE.Vector3;
  private readonly fists = { L: v(), R: v() };
  private clock = 0;
  private thrown = false;

  constructor(readonly model: KidModel, scene: THREE.Scene, bed: Berth | null, private readonly spawn: Point, private readonly delay: number) {
    const y = spawn.floor * FLOOR_H;
    const berth = bed ?? { x: spawn.x, z: spawn.z, yaw: 0 };
    this.yaw = berth.yaw + Math.PI;
    this.space.makeRotationY(this.yaw).setPosition(berth.x, y, berth.z);
    this.back.copy(this.space).invert();
    this.home = v(spawn.x, y, spawn.z).applyMatrix4(this.back);
    this.side = this.home.x < 0 ? -1 : 1;
    // Hop down beside the bed, then scamper the rest of the way.
    this.land = v(this.side * THREE.MathUtils.clamp(Math.abs(this.home.x) - 0.25, 1.0, 1.2), 0, THREE.MathUtils.clamp(this.home.z, -0.6, 0.5));
    this.quilt = bed ? new Quilt() : null;
    scene.add(model.root);
    if (this.quilt) {
      this.quilt.mesh.matrixAutoUpdate = false;
      this.quilt.mesh.matrix.copy(this.space);
      scene.add(this.quilt.mesh);
      // Let the covers settle over the sleeper before anyone sees them.
      this.pose(0);
      for (let i = 0; i < 90; i++) this.quilt.step(model.capsules(this.back), []);
      this.quilt.draw();
    }
  }

  private world(p: THREE.Vector3): THREE.Vector3 {
    return p.applyMatrix4(this.space);
  }

  private direction(p: THREE.Vector3): THREE.Vector3 {
    return p.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw));
  }

  /** Advances to `t` seconds after the scream; steps the cloth in fixed time. */
  update(t: number): void {
    const { quilt, model } = this;
    while (this.clock < t - 1e-6) {
      this.clock = Math.min(t, this.clock + 1 / 60);
      this.pose(this.clock - this.delay);
      quilt?.step(model.capsules(this.back), this.pins(this.clock - this.delay));
    }
    quilt?.draw();
  }

  /** The fists that have hold of the hem, and the throw as they let go. */
  private pins(t: number): Pin[] {
    if (t < GRAB) return [];
    if (t >= LET_GO) {
      if (!this.thrown) this.quilt!.fling(v(-this.side * 1.9, 1.2, -2.7), 0.75);
      this.thrown = true;
      return [];
    }
    return (['L', 'R'] as const).flatMap((n) => {
      const col = n === 'L' ? 5 : 11;
      const hem = this.model.palm(n, v()).applyMatrix4(this.back);
      return [{ col, row: 0, at: hem }];
    });
  }

  private pose(time: number): void {
    const t = Math.max(0, time);
    const { model, side, land } = this;
    const swing = at(t, SWING);
    const facing = -side * swing * (Math.PI / 2);
    const jump = at(t, HIPS_X);
    // Along the bed until the push, then across to the landing.
    const flight = ramp(t, PUSH, LAND, 'lin');
    const hips = v(side * jump, at(t, HIPS_Y), at(t, HIPS_Z));
    if (t > PUSH) {
      hips.x = THREE.MathUtils.lerp(side * 0.58, land.x, flight);
      hips.z = THREE.MathUtils.lerp(0.08, land.z, flight);
    }
    // Feet going before they grip, then away.
    const run = ramp(t, 5.14, WAKE_LENGTH, 'in');
    const root = this.world(v(hips.x, 0, hips.z).lerp(this.home, run));
    model.root.position.copy(root);
    const away = this.home.clone().sub(land);
    const leaving = away.length() > 0.35 ? ramp(t, 4.98, 5.3) : 0;
    const course = Math.atan2(-away.x, -away.z);
    const turn = facing + Math.atan2(Math.sin(course - facing), Math.cos(course - facing)) * leaving;
    model.root.rotation.set(0, this.yaw + turn, 0);

    const scramble = Math.max(0, t - 5.02);
    model.animate({ phase: scramble * 4.6, speed: scramble > 0 ? 4.6 : 0, sneaking: false, time: 20 + this.delay * 7 + t, scared: t > LAND && !scramble, sprinting: scramble > 0 });

    const body = 1 - ramp(t, 5.02, 5.24);
    if (body <= 0) return;
    const breathe = Math.sin(t * 2.6) * 0.012 * (1 - ramp(t, 0.4, 0.5));
    // Shivers: once at the scream, and again when the penny drops.
    const shiver = Math.sin(t * 61) * (0.05 * held(t, 0.42, 0.75, 0.04, 0.2) + 0.028 * held(t, 3.08, 3.5, 0.05, 0.1));
    const act: KidAct = {
      k: body,
      hips: at(t, HIPS_Y) + breathe,
      tilt: at(t, TILT),
      curl: at(t, CURL),
      twist: at(t, TWIST) + shiver,
      nod: at(t, NOD),
      look: at(t, LOOK) + shiver,
      cock: at(t, [[0, 0.16], [0.42, 0.16], [0.5, 0], [1.8, 0], [2.0, -0.12], [2.35, -0.12], [2.6, 0.12], [2.95, 0.12], [3.1, 0]]),
      roll: side * at(t, [[TURN, 0], [TURN + 0.2, -0.2], [TURN + 0.5, 0], [PUSH, 0], [4.46, 0.2], [LAND, 0]]),
      stretch: at(t, STRETCH),
      hands: { L: this.hand(t, 'L', hips), R: this.hand(t, 'R', hips) },
      feet: { L: this.foot(t, 'L', hips), R: this.foot(t, 'R', hips) },
      face: this.face(t),
    };
    model.act(act);
  }

  private hand(t: number, n: 'L' | 'R', hips: THREE.Vector3): Hold {
    const s = n === 'L' ? -1 : 1;
    const { side } = this;
    const lead = s === side;
    // Asleep, one hand is out on the covers and the other tucked by the cheek.
    if (t < 0.5) {
      const at_ = s < 0 ? v(-0.2, 0.9, 0.5) : v(0.24, 0.9, 0.26);
      this.fists[n].copy(at_);
      return { at: this.world(at_), k: 1, along: this.direction(s < 0 ? v(0.1, 0.1, 1) : v(-0.7, -0.15, -0.7)), face: this.direction(v(0, -1, 0)), pole: this.direction(v(s, 0.2, 0)) };
    }
    if (t < LET_GO + 0.16) {
      // Reach for the hem, haul it up to the chin, then rip it off and over.
      const hem = this.quilt && t < GRAB ? this.quilt.point(n === 'L' ? 5 : 11, 0, v()) : v(s * 0.2, 0.92, 0.42);
      const reach = this.fists[n].clone().lerp(hem, ramp(t, 0.5, GRAB));
      const grip = v(s * 0.2, 0.92, 0.42);
      const k = ramp(t, GRAB, GRAB + 0.06);
      const path = v(
        s * at(t, [[GRAB, 0.2], [0.95, 0.15], [1.12, 0.19], [1.3, 0.24], [LET_GO, 0.2]]) - side * at(t, [[1.12, 0], [LET_GO, 0.17, 'in'], [LET_GO + 0.16, 0.24, 'out']]),
        at(t, [[GRAB, 0.92], [0.95, 1.0, 'out'], [1.1, 0.95], [1.3, 1.3, 'out'], [LET_GO, 1.32], [LET_GO + 0.16, 1.12]]),
        at(t, [[GRAB, 0.42], [0.95, 0.5, 'out'], [1.1, 0.47], [1.3, 0.18, 'in'], [LET_GO, -0.12, 'lin'], [LET_GO + 0.16, -0.2, 'out']]),
      );
      const p = t < GRAB ? reach : grip.lerp(path, k);
      return {
        at: this.world(p), k: 1, grip: t > GRAB - 0.02 && t < LET_GO, face: this.direction(v(0, -0.5, 1)), pole: this.direction(v(s * 1, 0.1, 0.35)),
        along: this.direction(t < 1.1 ? v(-s * 0.35, 0.1, 1) : v(-s * 0.2, 0.5 - ramp(t, 1.3, LET_GO + 0.1) * 0.7, -1)),
      };
    }
    // Planted on the mattress, either side of the hips.
    const planted = v(s * 0.27, BED.top + 0.045, hips.z + 0.06);
    let p = v(-side * 0.24 + s * 0.2, 1.12, -0.2).lerp(planted, ramp(t, LET_GO + 0.16, 1.82));
    if (t > LET_GO + 0.16 && t < 1.82) p.y += Math.sin(ramp(t, LET_GO + 0.16, 1.82) * Math.PI) * 0.1;
    let along = v(s * 0.8, -0.15, -0.6);
    let face = v(0, -1, 0);
    let pole = v(s * 0.9, 0.2, 0.7);
    // The penny drops: both hands to the cheeks.
    const cheeks = held(t, 3.0, TURN + 0.08, 0.14, 0.16);
    if (cheeks > 0) {
      p.lerp(v(s * 0.205, 1.24, hips.z - 0.1), cheeks);
      along.lerp(v(-s * 0.1, 1, 0.1), cheeks);
      face.lerp(v(-s, 0, 0.2), cheeks);
      pole.lerp(v(s, -0.8, -0.2), cheeks);
    }
    if (t > TURN) {
      // Hand over hand round to the edge, gripping it to push off.
      const edge = v(side * (BED.x - 0.1), BED.top + 0.04, hips.z + s * side * 0.28);
      const go = ramp(t, TURN + (lead ? 0.02 : 0.2), TURN + (lead ? 0.34 : 0.52));
      p.lerp(edge, go);
      p.y += Math.sin(go * Math.PI) * 0.1;
      along.lerp(v(side * 1, -0.35, 0), go);
      pole.lerp(v(-side * 0.7, 0.4, s * side), go);
    }
    if (t > PUSH) {
      // They leave the mattress last, fly up, then come down for balance.
      const off = ramp(t, PUSH + 0.05, PUSH + 0.2, 'out');
      const high = v(hips.x + side * 0.02, hips.y + 0.56 + Math.sin(t * 34 + s) * 0.05, hips.z + s * side * 0.52);
      const low = v(hips.x + side * 0.12, hips.y + 0.26, hips.z + s * side * 0.42);
      p.lerp(high.lerp(low, ramp(t, 4.56, 4.86)), off);
      along.lerp(v(side * 0.2, 1 - ramp(t, 4.56, 4.8) * 1.3, s * side * 0.5), off);
      pole.lerp(v(-side * 0.3, -0.2, s * side), off);
    }
    return { at: this.world(p), k: 1 - ramp(t, 4.98, 5.18), along: this.direction(along), face: this.direction(face), pole: this.direction(pole) };
  }

  private foot(t: number, n: 'L' | 'R', hips: THREE.Vector3): Hold {
    const s = n === 'L' ? -1 : 1;
    const { side, land } = this;
    const lead = s === side;
    // Lying and sitting, heels on the mattress and toes up.
    const kick = held(t, 1.16, 1.6, 0.14, 0.2);
    const pull = at(t, [[1.2, 0], [1.6, 0.1], [2.95, 0.1], [3.1, 0.2, 'over']]);
    const ankle = v(s * (0.1 + kick * 0.03), BED.top + 0.1 + kick * (lead ? 0.16 : 0.06), hips.z - 0.345 + pull);
    const flop = (s < 0 ? 0.28 : 0.42) * (1 - ramp(t, 0.42, 0.55));
    let toes = v(s * flop, 1, -0.2 - pull);
    let top = v(0, 0.2 + pull, 1);
    let knee = v(s * 0.3, 1, 0);
    let p = ankle.addScaledVector(top.clone().normalize(), -0.08);
    if (t > TURN) {
      // One leg over the side, then the other, and both dangle.
      const go = ramp(t, TURN + (lead ? 0.04 : 0.16), TURN + (lead ? 0.42 : 0.56));
      const dangle = v(side * 0.73, at(t, [[TURN + 0.3, 0.3], [4.0, 0.3], [4.18, 0.36], [PUSH, 0.27]]), hips.z + s * side * 0.1);
      p.lerp(dangle, go);
      p.y += Math.sin(go * Math.PI) * 0.3;
      p.x += side * Math.sin(go * Math.PI) * 0.08;
      toes.lerp(v(side, 0.12, 0), go);
      top.lerp(v(-side * 0.15, 1, 0), go);
      knee.lerp(v(side, 0.5, 0), go);
    }
    if (t > PUSH) {
      const go = ramp(t, PUSH, LAND, 'io');
      const down = v(land.x + side * 0.03, 0, land.z + s * side * 0.13);
      const tuck = v(hips.x + side * (lead ? 0.16 : -0.14), hips.y - (lead ? 0.17 : 0.27), hips.z + s * side * 0.27);
      p.lerp(tuck.lerp(down, ramp(t, PUSH + 0.2, LAND, 'in')), Math.min(1, go * 2.4));
      top.lerp(v(0, 1, 0), go);
      knee.lerp(v(side * 0.8, 0.5, s * side * 0.9), Math.min(1, go * 3));
      toes.lerp(v(side, -0.5 * Math.sin(go * Math.PI), s * side * 0.2), go);
    }
    return { at: this.world(p), k: 1 - ramp(t, 4.98, 5.1), along: this.direction(toes.normalize()), face: this.direction(top.normalize()), pole: this.direction(knee) };
  }

  private face(t: number): Partial<KidExpression> | undefined {
    const blink = (from: number) => t > from && t < from + 0.1;
    if (t < 0.42) return { eyes: 0, gaze: 0, brow: 0, mouth: Math.sin(t * 2.6) > 0.4 ? 'open' : 'smile' };
    if (t < 1.1) return { eyes: 3, gaze: t < 0.6 ? 0 : t < 0.8 ? 2 : t < 1.0 ? -2 : 0, brow: 2, mouth: t < 0.6 ? 'open' : 'worry' };
    if (t < 1.6) return { eyes: 3, gaze: 0, brow: 1, mouth: 'open' };
    if (blink(1.66) || blink(2.4)) return { eyes: 0, gaze: 0, brow: 1, mouth: 'worry' };
    if (t < 2.4) return { eyes: 3, gaze: t < 1.8 ? 0 : 2, brow: 2, mouth: 'worry' };
    if (t < 3.02) return { eyes: 3, gaze: -2, brow: 2, mouth: 'worry' };
    if (t < 3.58) return { eyes: 3, gaze: 0, brow: 2, mouth: 'yell' };
    if (t < PUSH) return { eyes: 1, gaze: 0, brow: -1, mouth: 'worry' };
    return { eyes: 3, gaze: 0, brow: 2, mouth: 'yell' };
  }

  /** Runs whatever is left at once, so a skipped cutscene still leaves an unmade bed. */
  finish(): void {
    this.update(this.delay + WAKE_LENGTH);
  }
}
