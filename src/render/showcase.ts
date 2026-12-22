/**
 * The street behind the menus. The two of them stand about on the title, take
 * turns in the spotlight when it is time to pick a side, and model their clothes.
 */
import * as THREE from 'three';
import type { CougarLook, KidLook } from '../cosmetics';
import { disposeGroup } from './batch';
import type { CougarMood } from './cougar-model';
import { CougarModel } from './cougar-model';
import type { KidAct } from './kid-model';
import { KidModel } from './kid-model';
import { held } from './keys';
import { shared } from './material';
import { Outdoors } from './outdoors';
import { ease } from './rig';
import { Spotlight } from './spotlight';

type Who = 'kid' | 'cougar';

/** Different by a hair, so that each has materials of its own to be lit by. */
const FLAT = { kid: 0xdfe0f2, cougar: 0xdfe0f3 };
const FULL = new THREE.Color(FLAT.kid);
const SPOT = new THREE.Color(1.04, 1.0, 0.92);
const SHADE = new THREE.Color(0.2, 0.23, 0.42);

export interface Staging {
  /** Leave room for a menu on the left. */
  side: boolean;
  /** Who is in the spotlight, if it is on. */
  chosen?: Who | null;
  /** Still choosing: show both. */
  picking?: boolean;
  /** The title: they stand either side of the logo. */
  title?: boolean;
}

export class Showcase {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 140);
  private kid: KidModel | null = null;
  private cougar: CougarModel | null = null;
  private stamp = '';
  private outdoors: Outdoors | null = null;
  private readonly spot = new Spotlight();
  private last = 0;
  /** 0 on the ordinary street, 1 with the lights down. */
  private stage = 0;
  private beam = 0;
  private spread = 0;
  private apart = 0;
  private chosen: Who | null = null;
  private since = -9;
  private cheered = -9;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private settled = false;

  constructor() {
    this.scene.background = new THREE.Color(0x0a1230);
    this.scene.add(this.spot.root);
  }

  /** Built on first use, once the models have arrived. */
  private dress(): void {
    this.outdoors = new Outdoors();
    this.scene.add(this.outdoors.root);
    this.scene.userData.prepare = (renderer: THREE.WebGLRenderer) => this.outdoors?.prepare(renderer, this.scene);
  }

  /** `only` hides the other character for the wardrobe. */
  set(kidLook: KidLook, cougarLook: CougarLook, only: Who | null): void {
    if (!this.outdoors) this.dress();
    const stamp = JSON.stringify([kidLook, cougarLook, only]);
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    this.settled = false;
    for (const m of [this.kid, this.cougar]) {
      if (!m) continue;
      this.scene.remove(m.root);
      disposeGroup(m.root);
    }
    this.kid = only === 'cougar' ? null : new KidModel(kidLook, { flat: FLAT.kid, rim: 0.6 });
    this.cougar = only === 'kid' ? null : new CougarModel(cougarLook, { flat: FLAT.cougar, rim: 0.6 });
    this.kid?.setShoes(false);
    if (this.kid) this.scene.add(this.kid.root);
    if (this.cougar) this.scene.add(this.cougar.root);
  }

  /** Whoever was picked is pleased about it. */
  cheer(): void {
    this.cheered = this.last;
  }

  /** Just over someone's head, in fractions of the window from its top left. */
  above(who: Who): { x: number; y: number } {
    const root = (who === 'kid' ? this.kid : this.cougar)?.root;
    if (!root) return { x: 0.5, y: 0.5 };
    // The cougar carries its head well in front of its feet.
    const p = who === 'kid' ? new THREE.Vector3(0, 1.44, 0) : new THREE.Vector3(0, 1.5, -0.5);
    p.applyQuaternion(root.quaternion).setY(who === 'kid' ? 1.44 : 1.5).add(root.position).setY(who === 'kid' ? 1.44 : 1.5);
    p.project(this.camera);
    return { x: p.x * 0.5 + 0.5, y: 0.5 - p.y * 0.5 };
  }

  update(time: number, { side, chosen = null, picking = false, title = false }: Staging): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    if (chosen !== this.chosen) {
      // The light comes on where it is wanted, and only then slides about.
      if (!this.chosen && chosen) this.beam = chosen === 'kid' ? -0.95 : 0.95;
      this.chosen = chosen;
      this.since = time;
    }
    this.stage = ease(this.stage, chosen ? 1 : 0, dt, 5);
    this.spread = ease(this.spread, chosen ? 1 : 0, dt, 6);
    this.outdoors?.update(time, 1 - this.stage * 0.74);
    shared.night.value = 0;
    shared.fogColor.value.set(0x0a1230);
    shared.fogRange.value.set(9, 30);
    const both = !!this.kid && !!this.cougar;
    this.apart = ease(this.apart, title ? 1 : 0, dt, 6);
    const kidX = both ? -0.55 - this.spread * 0.45 - this.apart * 1.45 : 0;
    const catX = both ? 0.65 + this.spread * 0.4 + this.apart * 1.4 : 0;
    if (chosen) this.beam = ease(this.beam, chosen === 'kid' ? kidX : catX, dt, 9);
    this.spot.update(this.beam, this.stage * (0.94 + Math.sin(time * 23) * 0.012), time);
    const lit = (x: number) => THREE.MathUtils.smoothstep(1.5 - Math.abs(this.beam - x), 0, 1.1);
    const t = time - this.since;
    const cheer = time - this.cheered;

    if (this.kid) {
      const { root } = this.kid;
      this.light(root, lit(kidX));
      root.position.set(kidX, 0, 0);
      root.rotation.y = Math.PI + (both ? 0.35 - this.spread * 0.2 : Math.sin(time * 0.6) * 1.4);
      const up = chosen === 'kid';
      const hop = up ? Math.max(0, Math.sin(Math.min(1, t / 0.34) * Math.PI)) * 0.13 + (cheer < 0.9 ? Math.abs(Math.sin((cheer / 0.45) * Math.PI)) * 0.3 : 0) : 0;
      root.position.y = hop;
      this.kid.animate({ phase: 0, speed: 0, sneaking: false, time, wind: 0.4 });
      if (chosen) this.kid.act(up ? this.proud(root, t, cheer) : this.wary(root, t, time));
    }
    if (this.cougar) {
      const { root } = this.cougar;
      this.light(root, lit(catX));
      root.position.set(catX, 0, 0);
      root.rotation.y = Math.PI + (both ? -0.75 + this.spread * 0.2 : 0.9 + Math.sin(time * 0.5) * 1.3);
      const up = chosen === 'cougar';
      const mood: CougarMood = !chosen ? { roar: Math.max(0, Math.sin(time * 0.9) - 0.75) * 3 }
        : up ? { roar: Math.max(held(t, 0.1, 1.1, 0.14, 0.3), held(cheer, 0, 1.2, 0.1, 0.3)), spot: true }
          // Out of the light, it is thinking about lunch.
          : { spot: t > 0.4, watch: { bearing: 0.9, height: -0.2 }, focus: 0.3 };
      this.cougar.animate({ phase: 0, speed: 0, sneaking: !!chosen && !up, time }, mood);
    }
    this.frame(dt, title, side, chosen, picking, both, kidX, catX);
  }

  /** Hands on hips, chest out. */
  private proud(root: THREE.Object3D, t: number, cheer: number): KidAct {
    root.updateMatrixWorld();
    const k = held(t, 0.12, 1e9, 0.25, 1);
    const joy = held(cheer, 0, 0.95, 0.1, 0.2);
    const hand = (s: number) => ({
      at: new THREE.Vector3(s * (0.17 + joy * 0.12), 0.5 + joy * 0.72, -0.05).applyMatrix4(root.matrixWorld), k: 1,
      pole: new THREE.Vector3(s, joy ? 0.4 : 0, 0.5).transformDirection(root.matrixWorld), grip: joy > 0.3,
    });
    return {
      k, curl: 0.1, nod: 0.08, cock: Math.sin(t * 1.4) * 0.05, hands: k > 0.02 ? { L: { ...hand(-1), k }, R: { ...hand(1), k } } : undefined,
      face: { eyes: 2, brow: joy > 0.2 ? 0 : -1, mouth: joy > 0.2 ? 'open' : 'smile', gaze: 0 },
    };
  }

  /** Not taking their eyes off the thing under the light. */
  private wary(root: THREE.Object3D, t: number, time: number): KidAct {
    root.updateMatrixWorld();
    const k = held(t, 0.15, 1e9, 0.25, 1);
    const shiver = Math.sin(time * 38) * 0.006;
    const hand = (s: number) => ({ at: new THREE.Vector3(s * 0.055 + shiver, 0.8, -0.17).applyMatrix4(root.matrixWorld), k, grip: true });
    return { k, curl: -0.12, look: 0.75, nod: 0.05, roll: -0.05, hands: { L: hand(-1), R: hand(1) }, face: { eyes: 3, brow: 2, mouth: 'worry', gaze: 1.6 } };
  }

  /** In the light or out of it. With the stage off, simply out in the street. */
  private light(root: THREE.Object3D, lit: number): void {
    const colour = SHADE.clone().lerp(SPOT, lit);
    colour.lerpColors(FULL, colour, this.stage);
    root.traverse((o) => {
      const uniforms = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (uniforms?.flatLight) (uniforms.flatLight.value as THREE.Color).copy(colour);
    });
  }

  private frame(dt: number, title: boolean, side: boolean, chosen: Who | null, picking: boolean, both: boolean, kidX: number, catX: number): void {
    const { aspect } = this.camera;
    const eye = new THREE.Vector3();
    const aim = new THREE.Vector3();
    if (title) {
      eye.set(0, 1.12, 5.2 * Math.max(1, 1.75 / aspect));
      aim.set(0, 1.18, 0);
    } else if (picking) {
      const far = 5.3 * Math.max(1, 1.45 / aspect);
      eye.set(0, 0.98, far);
      aim.set(0, 0.86, 0);
    } else if (side && aspect < 1) {
      // A tall window has no room beside the menu, so they stand underneath it.
      eye.set(chosen === 'kid' ? kidX : chosen ? catX : 0, 1.12, 5.4 / aspect);
      aim.set(eye.x, 2.5, 0);
    } else {
      // With a menu on the left, aim left of the subject so it sits on the right.
      // Squarer windows step back, which keeps the same width of street in view.
      const pair = both && !chosen;
      const shift = (chosen === 'kid' ? kidX : chosen ? catX : 0) + (side ? (pair ? -1.45 : chosen === 'cougar' ? -1.05 : -0.85) : 0);
      const distance = (pair ? 4.6 : chosen === 'kid' || !this.cougar ? 3.2 : 3.9) * Math.max(1, 1.75 / aspect);
      // Low enough to see the street and the sky over the characters' heads.
      eye.set(shift, 1.12, distance);
      aim.set(shift, side ? 0.84 : 1.05, 0);
    }
    const k = this.settled ? 1 - Math.exp(-dt * 5.5) : 1;
    this.settled = true;
    this.eye.lerp(eye, k);
    this.aim.lerp(aim, k);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.aim);
  }
}
