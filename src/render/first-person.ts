/**
 * The local child's own hands, seen from inside its head: pumping fists on the
 * run, hands over the mouth, rummaging, lacing, rigging, turning keys. The
 * whole body is there, minus the head, so sitting down shows a lap and feet.
 */
import * as THREE from 'three';
import type { KidLook } from '../cosmetics';
import type { Kid, TrapKind, World } from '../sim/types';
import { TRAP_KINDS } from '../sim/types';
import { isCrawling } from '../sim/world';
import { disposeGroup } from './batch';
import { trapModel } from './effects';
import { REACH, SHOE_ON, TOSSES, vaultPath, type Reach } from './handling';
import { at, held, ramp } from './keys';
import { KidModel, type Hold } from './kid-model';
import { ease } from './rig';

/** Eyes sit this far above and ahead of the shoulders. */
const EYE = { up: 0.92, ahead: 0.09 };
const TAU = Math.PI * 2;

export class FirstPerson {
  readonly root: THREE.Group;
  private readonly model: KidModel;
  private readonly w = { run: 0, sprint: 0, sneak: 0, hold: 0, lap: 0, crawl: 0 };
  private trap: { kind: TrapKind; mesh: THREE.Group } | null = null;
  private readonly turn = new THREE.Quaternion();
  private readonly eye = new THREE.Vector3();

  constructor(look: KidLook, private readonly scene: THREE.Scene) {
    this.model = new KidModel(look, { rim: 0.35, emissive: 0.05 });
    this.root = this.model.root;
    // No shadow under the hands: the real body casts one.
    for (const o of this.root.children) if ((o as THREE.Mesh).isMesh) o.visible = false;
    this.root.traverse((o) => (o.frustumCulled = false));
    scene.add(this.root);
  }

  /** How far the camera should be pulled down to watch the hands at work, 0..1. */
  get lap(): number {
    return this.w.lap;
  }

  palm(side: 'L' | 'R'): THREE.Vector3 {
    return this.model.palm(side, new THREE.Vector3());
  }

  hide(): void {
    this.root.visible = false;
    if (this.trap) this.trap.mesh.visible = false;
  }

  update(world: World, kid: Kid, camera: THREE.Camera, reach: Reach | null, lock: THREE.Vector3 | null, stride: number, time: number, dt: number): void {
    const { w, model, eye } = this;
    const busy = kid.busy?.type;
    const t = kid.busy?.t ?? 0;
    const go = (key: keyof typeof w, goal: boolean, rate = 9) => (w[key] = ease(w[key], goal ? 1 : 0, dt, rate));
    const free = !busy && kid.status === 'active';
    go('run', free && !kid.sneaking && kid.speed > 3.2);
    go('sprint', free && kid.sprinting && kid.speed > 3.5);
    go('crawl', free && isCrawling(world.map, kid));
    go('sneak', free && kid.sneaking && w.crawl < 0.5, 7);
    go('hold', kid.holding, 11);
    go('lap', busy === 'shoes' && t < 2.95, 8);

    this.root.visible = true;
    camera.getWorldPosition(eye);
    camera.getWorldQuaternion(this.turn);
    const { lap } = w;
    // Hands ride with the eyes; a lap stays level with the floor.
    const yaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, new THREE.Euler().setFromQuaternion(this.turn, 'YXZ').y, 0));
    const body = this.turn.clone().slerp(yaw, lap);
    this.root.quaternion.copy(body);
    this.root.position.copy(eye).add(new THREE.Vector3(0, -EYE.up + lap * 0.1, EYE.ahead - lap * 0.02).applyQuaternion(body));

    /** A point in front of the eyes: right, up, ahead. */
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, -z).applyQuaternion(body).add(eye);
    const d = (x: number, y: number, z: number) => new THREE.Vector3(x, y, -z).applyQuaternion(body);
    model.animate({ phase: 0, speed: 0, sneaking: false, time });
    for (const side of ['L', 'R'] as const) model.wear(side, kid.shoesOn || (busy === 'shoes' && t >= SHOE_ON[side]));
    model.give('R', busy === 'unlock' ? 'key' : busy === 'shoes' && t > 0.3 && t < SHOE_ON.R ? 'shoe' : null);
    model.give('L', busy === 'shoes' && t > 1.55 && t < SHOE_ON.L ? 'shoe' : null);

    const hands: { L?: Hold; R?: Hold } = {};
    const feet: { L?: Hold; R?: Hold } = {};
    const both = (make: (s: number) => Hold) => {
      hands.L = make(-1);
      hands.R = make(1);
    };
    const step = (stride / 1.75) * TAU;
    this.stage(busy === 'trap' ? TRAP_KINDS[kid.busy!.target] : null);

    if (busy === 'search') {
      const k = held(t, 0, 1.4, 0.16, 0.14);
      both((s) => {
        const c = t * 13 + (s > 0 ? Math.PI : 0);
        const toss = TOSSES.find((x) => (x.side === 'L') === s < 0)!;
        const up = held(t, toss.at - 0.16, toss.at + 0.24, 0.16, 0.2);
        return {
          at: p(s * (0.1 + Math.sin(c * 0.7) * 0.04), -0.2 + Math.max(0, Math.sin(c)) * 0.09, 0.29 + Math.cos(c) * 0.04).lerp(p(s * 0.26, 0.1, 0.16), up), k,
          along: d(-s * 0.15, -0.35 + up * 1.3, 0.9 - up * 0.6), face: d(-s * 0.6, -0.5, 0), pole: d(s, -0.5, 0),
        };
      });
    } else if (busy === 'hide') {
      // Hands on the edge of it, easing it apart.
      const k = ramp(t, 0, 0.18);
      const open = ramp(t, 0.15, 0.75);
      both((s) => ({ at: p(s * (0.05 + open * 0.15), -0.12, 0.3), k, along: d(-s * 0.1, 0.7, 0.7), face: d(s * 0.6, 0, 0.8), pole: d(s, -0.5, 0) }));
    } else if (busy === 'shoes') this.lace(t, hands, feet, p, d);
    else if (busy === 'trap') {
      const k = held(t, 0, 1.8, 0.2, 0.18);
      const set = ramp(t, 1.45, 1.6, 'in');
      both((s) => {
        const c = t * 16 + (s > 0 ? 2 : 0);
        return {
          at: p(s * (0.11 + Math.sin(c) * 0.03 + set * 0.03), -0.17 + Math.max(0, Math.cos(c)) * 0.05 * (1 - set) - set * 0.05, 0.27), k,
          along: d(-s * 0.35, -0.25, 1), face: d(-s, -0.3, 0), pole: d(s, -0.4, 0),
        };
      });
      const { mesh } = this.trap!;
      mesh.position.copy(p(0, -0.27 - set * 0.1, 0.33 + set * 0.03));
      mesh.quaternion.copy(body);
      mesh.scale.setScalar(Math.max(0.001, at(t, [[0.1, 0], [0.4, 0.2, 'over'], [1.2, 0.4], [1.5, 0.45]]) * (1 - ramp(t, 1.68, 1.8))));
    } else if (busy === 'unlock') {
      const k = held(t, 0, 1.7, 0.2, 0.1);
      const inside = ramp(t, 0.3, 0.42, 'in');
      const roll = at(t, [[0.5, 0], [0.62, 0.9], [0.72, -0.4], [0.84, 1.1], [0.94, -0.4], [1.08, 0.7], [1.16, 0.1], [1.32, 1.9, 'over']]);
      const push = ramp(t, 1.38, 1.58, 'in');
      hands.R = { at: lock ? lock.clone().add(d(0, 0, -0.17 + inside * 0.05)) : p(0.07, -0.12, 0.24 + inside * 0.07), k, along: d(-0.05, 0.1, 1), face: d(-Math.cos(roll), -Math.sin(roll), 0), pole: d(0.8, -0.7, 0), grip: true };
      hands.L = { at: p(-0.17, -0.12, 0.28 + push * 0.05), k, along: d(-0.1, 0.9, 0.5), face: d(0, -0.2, 1), pole: d(-0.9, -0.5, 0) };
    } else if (busy === 'vault') {
      const { rail, yaw: facing } = vaultPath(world, kid, t);
      const k = held(t, 0.02, 0.8, 0.14, 0.14);
      const side = new THREE.Vector3(Math.cos(facing), 0, -Math.sin(facing));
      both((s) => ({ at: rail.clone().addScaledVector(side, s * 0.15), k, along: d(-s * 0.15, 0.1, 1), face: new THREE.Vector3(0, -1, 0), pole: d(s, 0.1, -0.2), grip: k > 0.8 }));
    } else if (reach) {
      const out = held(reach.age, 0, REACH[reach.kind], 0.09, 0.2);
      const press = held(reach.age, 0.08, 0.24, 0.06, 0.1);
      const high = reach.kind === 'switch';
      hands.R = {
        at: p(0.09, high ? -0.04 - press * 0.03 : -0.11, 0.24 + press * 0.08), k: out, along: d(-0.1, high ? 0.5 : 0.8, high ? 1 : 0.6), face: d(0, -0.4, 0.9), pole: d(0.8, -0.8, 0),
      };
    } else if (w.hold > 0.02) {
      // Both hands clapped over the mouth, just below the eyes.
      const tremble = Math.sin(time * 31) * 0.003 * (1 + (1 - Math.min(1, kid.breath / 8)) * 3);
      both((s) => ({ at: p(s * 0.055 + tremble, -0.135 + tremble, 0.15), k: w.hold, along: d(-s * 0.9, 0.35, 0.1), face: d(0, 0.1, -1), pole: d(s, -0.6, 0.2) }));
    } else if (w.crawl > 0.02) {
      both((s) => {
        const c = (stride / 0.42 + (s > 0 ? 0.5 : 0)) * TAU;
        return { at: p(s * 0.14, -0.24 + Math.max(0, Math.cos(c)) * 0.07, 0.26 + Math.sin(c) * 0.07), k: w.crawl, along: d(0, 0.05, 1), face: d(0, -1, 0), pole: d(s, 0.2, -0.3) };
      });
    } else if (w.run > 0.02) {
      both((s) => {
        const c = Math.sin(step + (s > 0 ? 0 : Math.PI));
        const fast = w.sprint;
        return {
          at: p(s * (0.19 - Math.max(0, c) * 0.05), -0.27 + Math.max(0, c) * (0.12 + fast * 0.05), 0.2 + c * 0.1), k: w.run,
          along: d(-s * 0.3, 0.6, 0.8), face: d(-s * 0.45, -0.7, 0.6), pole: d(s * 0.7, -1, -0.3), grip: true,
        };
      });
    } else if (w.sneak > 0.02) {
      const creep = Math.sin((stride / 0.85) * TAU);
      both((s) => ({
        at: p(s * 0.15, -0.21 + Math.max(0, s * creep) * 0.035, 0.24 + s * creep * 0.025), k: w.sneak,
        along: d(-s * 0.1, -0.55, 0.8), face: d(0, -0.8, -0.6), pole: d(s, -0.2, 0),
      }));
    }
    const strongest = Math.max(hands.L?.k ?? 0, hands.R?.k ?? 0);
    this.root.visible = strongest > 0.02 || lap > 0.02;
    model.act({ k: 1, hips: lap > 0.02 ? 0.44 - lap * 0.1 : 0.44, tilt: lap * -0.12, hands, feet });
    model.behead();
  }

  /** Sat down with a foot in the lap. */
  private lace(t: number, hands: { L?: Hold; R?: Hold }, feet: { L?: Hold; R?: Hold }, p: (x: number, y: number, z: number) => THREE.Vector3, d: (x: number, y: number, z: number) => THREE.Vector3): void {
    const right = held(t, 0.32, 1.62, 0.22, 0.2);
    const left = held(t, 1.52, 2.86, 0.22, 0.2);
    const { lap } = this.w;
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? -1 : 1;
      const up = side === 'R' ? right : left;
      feet[side] = { at: p(s * 0.13, -0.6, 0.4).lerp(p(s * 0.05, -0.5, 0.38), up), k: lap, along: d(s * 0.1, 0.75, 0.6), face: d(0, 0.6, -0.75), pole: d(s * 0.6, 0.8, 0) };
    }
    const now = right > left ? 'R' : 'L';
    const on = SHOE_ON[now];
    const foot = feet[now]!.at;
    const gap = at(t, [[on - 0.75, 0.2], [on - 0.45, 0.1], [on - 0.1, 0.07], [on, 0, 'in']]);
    const tie = ramp(t, on + 0.04, on + 0.14);
    const tug = held(t, on - 0.5, on, 0.1, 0.02) * Math.sin(t * 40) * 0.01;
    for (const side of ['L', 'R'] as const) {
      const h = side === 'L' ? -1 : 1;
      const c = t * 19 + (h > 0 ? Math.PI : 0);
      const haul = foot.clone().add(d(h * 0.075, 0.08 + gap * 0.55 + tug, -0.02));
      const bow = foot.clone().add(d(h * (0.065 + Math.max(0, Math.sin(c)) * 0.05), 0.09 + Math.cos(c) * 0.03, -0.06));
      hands[side] = { at: haul.lerp(bow, tie), k: lap * Math.max(right, left), along: d(-h * 0.25, -0.2, 1), face: d(-h, -0.2, 0), pole: d(h, -0.3, -0.2) };
    }
  }

  private stage(kind: TrapKind | null): void {
    if (this.trap?.kind === kind || (!this.trap && !kind)) {
      if (this.trap) this.trap.mesh.visible = true;
      return;
    }
    if (this.trap) {
      this.scene.remove(this.trap.mesh);
      disposeGroup(this.trap.mesh);
      this.trap = null;
    }
    if (!kind) return;
    this.trap = { kind, mesh: trapModel(kind) };
    this.scene.add(this.trap.mesh);
  }
}
