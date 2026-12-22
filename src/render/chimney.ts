/**
 * The cougar and the chimney: it lands on the roof, screams, spots the flue,
 * wiggles, leaps onto the rim, peers down, dives in head first, gets its
 * backside stuck, plants its feet, heaves, and is gone.
 *
 * The cat is staged side on in its own scale: `u` runs towards the chimney,
 * whose middle is 0, and `v` is the height above the roof.
 */
import * as THREE from 'three';
import { BALL, Batch } from './batch';
import type { CougarAct, CougarModel, CougarMood, PawHold } from './cougar-model';
import { at, held, ramp, type Keys } from './keys';
import { model } from './models';

export const SCALE = 1.8;
/** Height of the rim above the roof, and how far the chimney sinks into it, in metres. */
const RIM = 1.5;
const SUNK = 0.9;
const R = RIM / SCALE;

export const BEATS = { touch: 1.3, roar: 1.75, hush: 3.25, turn: 3.35, crouch: 3.8, leap: 4.5, perch: 4.9, smirk: 5.42, dive: 5.8, stuck: 6.24, heave: 6.84, gone: 7.12, clonk: 7.5, end: 7.95 };
const B = BEATS;

/** Where it stands to scream. */
const STAND = -1.75;

const ROOT: Keys = [[B.leap + 0.04, STAND], [B.perch, 0.1, 'lin']];
const HIPS_U: Keys = [[B.crouch, STAND - 0.4], [B.leap - 0.1, STAND - 0.5], [B.leap + 0.06, STAND - 0.28, 'in'], [B.perch, -0.26, 'lin'], [B.perch + 0.1, -0.16, 'out'], [B.perch + 0.32, -0.3],
  [B.dive - 0.06, -0.36], [B.dive + 0.14, -0.3], [B.dive + 0.3, -0.06], [B.stuck, 0.0]];
const HIPS_V: Keys = [[0, 0.56], [B.touch, 0.5], [B.touch + 0.1, 0.27, 'out'], [B.touch + 0.34, 0.6, 'over'], [B.touch + 0.5, 0.56], [B.crouch - 0.08, 0.56], [B.crouch + 0.2, 0.42], [B.leap - 0.1, 0.36],
  [B.leap + 0.06, 0.62, 'in'], [B.leap + 0.25, 1.62, 'out'], [B.perch, R + 0.4, 'in'], [B.perch + 0.1, R + 0.3, 'out'], [B.perch + 0.3, R + 0.56, 'over'], [B.smirk + 0.2, R + 0.52],
  [B.dive - 0.06, R + 0.44], [B.dive + 0.12, R + 0.78, 'out'], [B.dive + 0.26, R + 1.2, 'out'], [B.stuck, R + 0.24, 'in'], [B.stuck + 0.08, R + 0.12, 'out'], [B.stuck + 0.2, R + 0.24], [B.heave, R + 0.2],
  [B.heave + 0.16, R + 0.33, 'out'], [B.gone, R - 0.08, 'in'], [B.gone + 0.26, -1.5, 'in']];
/** Negative tips the nose down. */
const PITCH: Keys = [[B.touch, 0.2], [B.touch + 0.1, -0.2, 'out'], [B.touch + 0.4, 0], [B.crouch, 0], [B.crouch + 0.25, -0.16], [B.leap - 0.1, -0.22], [B.leap + 0.08, 0.85, 'in'], [B.leap + 0.26, 0.25],
  [B.perch, -0.34], [B.perch + 0.12, -0.42], [B.perch + 0.34, -0.12, 'over'], [B.smirk, -0.2], [B.dive - 0.06, -0.24], [B.dive + 0.1, 0.32, 'out'], [B.dive + 0.31, -1.52, 'io']];
const SPINE: Keys = [[B.crouch, 0], [B.leap - 0.1, 0.16], [B.leap + 0.12, -0.2, 'out'], [B.perch, 0.2], [B.perch + 0.12, 0.34], [B.perch + 0.4, 0.05], [B.dive, 0.1], [B.dive + 0.14, 0.2], [B.stuck, -0.05]];
const CHEST: Keys = [[B.crouch, 0], [B.leap - 0.1, -0.2], [B.leap + 0.12, 0.1], [B.perch + 0.1, -0.25], [B.perch + 0.4, -0.1], [B.dive + 0.12, -0.1], [B.dive + 0.26, -0.35], [B.stuck, 0]];
/** Where the face points, up from level. */
const GAZE: Keys = [[B.touch, 0], [B.touch + 0.1, -0.35, 'out'], [B.touch + 0.4, 0.05], [B.crouch, 0.2], [B.leap - 0.1, 0.42], [B.leap + 0.2, 0.2], [B.perch, -0.3], [B.perch + 0.2, -1.15, 'out'], [B.smirk - 0.08, -1.2],
  [B.smirk + 0.08, 0.08, 'over'], [B.dive - 0.08, 0.05], [B.dive + 0.12, -0.6], [B.dive + 0.3, -2.4]];
/** Negative turns towards the camera. */
const LOOK: Keys = [[B.perch + 0.3, 0], [B.perch + 0.42, 0.25], [B.smirk - 0.1, -0.2], [B.smirk + 0.1, -1.15, 'over'], [B.dive - 0.1, -1.1], [B.dive + 0.04, 0, 'out']];
const TAIL: Keys = [[B.touch, 0.9], [B.touch + 0.3, 0.2], [B.crouch, 0.2], [B.crouch + 0.3, -0.18], [B.leap, 0.1], [B.leap + 0.2, -0.3], [B.perch, 0.9], [B.perch + 0.4, 1.0], [B.dive, 0.7], [B.dive + 0.25, 0.5], [B.stuck, 0.95]];
const LASH: Keys = [[B.crouch, 0.2], [B.crouch + 0.3, 1], [B.leap, 0.2], [B.perch + 0.3, 0.55], [B.dive, 0.4], [B.stuck + 0.1, 1.5], [B.heave, 1.3], [B.gone, 0.1]];

/** How tight a squeeze it is, 0..1. */
const squeeze = (t: number) => held(t, B.stuck - 0.02, B.gone + 0.06, 0.06, 0.1);

function pose(t: number): { root: number; act: CougarAct } {
  const root = at(t, ROOT);
  const here = (u: number, v: number, extra: Partial<PawHold> = {}): PawHold => ({ z: root - u, y: v, ...extra });
  const wriggle = squeeze(t);
  const hipsU = at(t, HIPS_U);
  const hipsV = at(t, HIPS_V) + wriggle * Math.sin(t * 27) * 0.022;
  // The haunches wind up before the spring.
  const wiggle = held(t, B.crouch + 0.2, B.leap - 0.08, 0.12, 0.1) * Math.sin(t * 30);

  const paws = [0, 1, 2, 3].map((leg): PawHold => {
    const late = leg % 2 ? 0.035 : 0;
    const k = t - late;
    if (leg < 2) {
      // Fore paws: off the roof, out ahead, and claws into the far rim.
      const u = at(k, [[B.crouch, STAND + 0.215], [B.crouch + 0.24, STAND + 0.3], [B.leap - 0.06, STAND + 0.3], [B.leap + 0.1, STAND + 0.62, 'out'], [B.perch - 0.02, 0.37, 'lin'],
        [B.dive + 0.02, 0.37], [B.dive + 0.12, 0.34], [B.dive + 0.26, 0.08], [B.stuck, 0.06]]);
      const v = at(k, [[B.crouch, 0], [B.leap - 0.06, 0], [B.leap + 0.1, 0.95, 'out'], [B.leap + 0.28, R + 0.62], [B.perch - 0.02, R, 'in'],
        [B.dive + 0.02, R], [B.dive + 0.13, R + 0.6, 'out'], [B.dive + 0.28, R + 0.1], [B.stuck, R - 0.95, 'in'], [B.gone, R - 0.95], [B.gone + 0.26, -2.4, 'in']]);
      const wide = (t < B.crouch && t > B.touch - 0.4) || t > B.leap - 0.02;
      return here(t < B.crouch ? root + 0.26 : u, t < B.crouch ? 0 : v, { wide, curl: at(k, [[B.leap - 0.06, 0], [B.leap + 0.1, 0.7], [B.perch - 0.02, -0.12], [B.dive, -0.12], [B.dive + 0.13, 0.4], [B.stuck, -1.4]]) });
    }
    // Hind paws: drive off the roof, catch the near rim, kick at the air, then heave.
    if (t > B.stuck - 0.12 && t < B.heave + 0.02) {
      const spin = (t - B.stuck) * 19 + (leg === 3 ? Math.PI : 0);
      const free = held(t, B.stuck - 0.12, B.heave + 0.02, 0.1, 0.1);
      return here(THREE.MathUtils.lerp(-0.36, -0.27 + Math.cos(spin) * 0.2, free), THREE.MathUtils.lerp(R, R + 0.72 + Math.sin(spin) * 0.17, free),
        { curl: -0.9 * free + Math.sin(spin) * 0.35 * free, wide: true });
    }
    const u = at(k, [[B.crouch, STAND - 0.455], [B.leap + 0.09, STAND - 0.42], [B.leap + 0.22, STAND + 0.45, 'lin'], [B.perch + 0.02, -0.37, 'lin'], [B.gone - 0.03, -0.36], [B.gone + 0.12, 0]]);
    const v = at(k, [[B.crouch, 0], [B.leap + 0.09, 0], [B.leap + 0.22, 0.85, 'out'], [B.perch - 0.06, R + 0.2], [B.perch + 0.02, R, 'in'], [B.gone - 0.03, R], [B.gone + 0.08, R + 0.35], [B.gone + 0.3, -0.9, 'in']]);
    return here(t < B.crouch ? root - 0.455 : u, t < B.crouch ? 0 : v, { wide: t > B.perch - 0.1, curl: at(k, [[B.leap, 0], [B.leap + 0.09, 0.4], [B.leap + 0.24, -0.8], [B.perch + 0.02, 0], [B.gone - 0.03, 0.15], [B.gone + 0.1, -1.2]]) });
  });

  const act: CougarAct = {
    k: Math.max(held(t, B.touch - 0.05, B.roar + 0.05, 0.05, 0.2), ramp(t, B.crouch - 0.15, B.crouch)),
    hips: { y: hipsV, z: root - hipsU, pitch: at(t, PITCH) + wriggle * Math.sin(t * 27) * 0.05 },
    spine: at(t, SPINE), chest: at(t, CHEST),
    roll: wiggle * 0.13 + wriggle * Math.sin(t * 21) * 0.14,
    gaze: at(t, GAZE), look: at(t, LOOK), cock: at(t, [[B.smirk, 0], [B.smirk + 0.12, 0.2, 'over'], [B.dive - 0.1, 0.18], [B.dive, 0]]),
    tail: at(t, TAIL), lash: at(t, LASH), paws,
    // Out of sight down the flue, the head has to be small enough to fit.
    duck: ramp(t, B.stuck - 0.15, B.stuck - 0.07),
    stretch: at(t, [[B.leap, -0.06], [B.leap + 0.14, 0.16, 'out'], [B.perch, 0.04], [B.perch + 0.1, -0.12, 'out'], [B.perch + 0.35, 0], [B.dive + 0.1, -0.05], [B.dive + 0.26, 0.12], [B.stuck, 0], [B.stuck + 0.08, -0.12, 'out'],
      [B.heave, 0], [B.heave + 0.16, -0.14, 'out'], [B.gone + 0.05, 0.22, 'out']]),
  };
  return { root, act };
}

interface Bit {
  mesh: THREE.Object3D;
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  /** Clouds swell and thin out; lumps fall. */
  cloud: boolean;
}

interface Pot {
  mesh: THREE.Group;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  loose: boolean;
}

/** The stack itself, its pots, and everything that gets knocked off it. */
export class Chimney {
  readonly root = new THREE.Group();
  private readonly stack: THREE.Group;
  private readonly pots: Pot[] = [];
  private readonly snow: Bit[] = [];
  private readonly soot: Bit[] = [];
  private clock = 0;

  constructor(readonly spot: THREE.Vector3, private readonly slope: (z: number) => number, light: { flat: number }) {
    this.stack = new Batch().model(model('chimneyOpen')).build(light);
    this.stack.position.copy(spot).setY(spot.y - SUNK);
    this.root.add(this.stack);
    for (const [x, z] of [[0.66, 0.34], [0.66, -0.4]]) {
      const mesh = new Batch().model(model('chimneyPot')).build(light);
      mesh.position.set(spot.x + x, spot.y + RIM, spot.z + z);
      this.root.add(mesh);
      this.pots.push({ mesh, v: new THREE.Vector3(), spin: new THREE.Vector3(), loose: false });
    }
    const pool = (into: Bit[], n: number, colour: number, emissive: number) => {
      for (let i = 0; i < n; i++) {
        const mesh = new Batch().shape(BALL, 0, 0, 0, 1, 1, 1, colour).build({ ...light, emissive });
        mesh.visible = false;
        this.root.add(mesh);
        into.push({ mesh, v: new THREE.Vector3(), age: 9, life: 1, size: 1, cloud: false });
      }
    };
    pool(this.snow, 54, 0xeaf0fc, 0.5);
    pool(this.soot, 18, 0x6d6675, 0.3);
  }

  private burst(from: Bit[], n: number, make: (i: number) => { at: THREE.Vector3; v: THREE.Vector3; size: number; life: number; cloud?: boolean }): void {
    for (let i = 0; i < n; i++) {
      const bit = from.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
      const { at: p, v, size, life, cloud = false } = make(i);
      bit.mesh.position.copy(p);
      bit.v.copy(v);
      Object.assign(bit, { age: 0, size, life, cloud });
    }
  }

  /** Snow thrown up in a ring where something heavy has come down. */
  private stamp(x: number, y: number, z: number, n: number, speed: number): void {
    this.burst(this.snow, n, (i) => {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const s = speed * (0.7 + ((i * 7) % 5) / 8);
      return {
        at: new THREE.Vector3(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3), v: new THREE.Vector3(Math.cos(a) * s, speed * (0.5 + (i % 3) * 0.3), Math.sin(a) * s),
        size: 0.16 + (i % 4) * 0.1, life: 0.6 + (i % 3) * 0.2, cloud: i % 3 === 0,
      };
    });
  }

  update(t: number, cat: THREE.Vector3): void {
    while (this.clock < t - 1e-6) {
      const before = this.clock;
      this.clock = Math.min(t, before + 1 / 60);
      const dt = this.clock - before;
      const passed = (beat: number) => before < beat && this.clock >= beat;
      const { spot } = this;
      const rim = spot.y + RIM;
      if (passed(B.touch)) this.stamp(cat.x, cat.y, cat.z, 30, 3.2);
      if (passed(B.leap + 0.08)) this.stamp(cat.x - 0.7, spot.y, spot.z, 12, 1.7);
      if (passed(B.perch - 0.02)) {
        for (const x of [-0.66, 0.66]) this.stamp(spot.x + x, rim, spot.z + 0.2, 13, 1.9);
        // One pot is swatted clean off. The other only teeters.
        Object.assign(this.pots[0], { loose: true });
        this.pots[0].v.set(1.5, 2.6, 2.3);
        this.pots[0].spin.set(5, 1, -9);
      }
      if (passed(B.stuck)) this.stamp(spot.x, rim, spot.z, 14, 1.3);
      if (this.clock > B.stuck && this.clock < B.gone && Math.floor(this.clock * 9) !== Math.floor(before * 9)) {
        const s = Math.floor(this.clock * 9) % 2 ? 1 : -1;
        this.burst(this.snow, 2, (i) => ({ at: new THREE.Vector3(spot.x + s * 0.7, rim + 0.05, spot.z + 0.3 - i * 0.5), v: new THREE.Vector3(s * 1.2, 0.9, 0.7), size: 0.13 + i * 0.05, life: 0.7 }));
      }
      if (passed(B.gone + 0.12)) {
        this.burst(this.soot, 16, (i) => ({
          at: new THREE.Vector3(spot.x + Math.sin(i * 2.4) * 0.25, rim - 0.2, spot.z + Math.cos(i * 2.4) * 0.25),
          v: new THREE.Vector3(Math.sin(i * 2.4) * (0.5 + (i % 4) * 0.22), 2.4 + (i % 5) * 0.5, Math.cos(i * 2.4) * (0.5 + (i % 3) * 0.25)), size: 0.34 + (i % 4) * 0.1, life: 0.85 + (i % 3) * 0.16, cloud: true,
        }));
      }
      if (passed(B.clonk)) {
        this.pots[1].loose = true;
        this.pots[1].v.set(-1.5, 1.0, 1.0);
        this.pots[1].spin.set(1.5, 0, 6);
      }
      this.fly(dt);
    }

    // The brickwork takes the weight, bulges round the backside, and springs back.
    const land = ramp(t, B.perch - 0.02, B.perch + 0.05) * Math.exp(-Math.max(0, t - B.perch) * 5);
    const bulge = squeeze(t);
    const pop = t > B.gone ? Math.exp(-(t - B.gone) * 6) * Math.sin((t - B.gone) * 34) : 0;
    this.stack.rotation.z = -land * Math.sin((t - B.perch) * 30) * 0.03 + bulge * Math.sin(t * 21) * 0.012;
    this.stack.scale.set(1 + bulge * (0.045 + Math.sin(t * 27) * 0.015) + pop * 0.05, 1 - land * 0.035 - pop * 0.05 - bulge * 0.01, 1 + bulge * (0.045 + Math.sin(t * 27) * 0.015) + pop * 0.05);
    const [, last] = this.pots;
    if (!last.loose) {
      const shaken = Math.exp(-Math.max(0, t - B.perch) * 1.6) * (t > B.perch ? 0.3 : 0) + bulge * 0.14 + (t > B.gone ? 0.42 * ramp(t, B.gone, B.clonk) : 0);
      last.mesh.rotation.set(Math.cos(t * 15) * shaken * 0.6, 0, Math.sin(t * 15) * shaken);
      last.mesh.position.y = this.spot.y + RIM * this.stack.scale.y + Math.abs(Math.sin(t * 15)) * shaken * 0.1;
    }
  }

  private fly(dt: number): void {
    for (const pot of this.pots) {
      if (!pot.loose || !pot.mesh.visible) continue;
      const { mesh, v } = pot;
      v.y -= 9 * dt;
      mesh.position.addScaledVector(v, dt);
      mesh.rotation.x += pot.spin.x * dt;
      mesh.rotation.y += pot.spin.y * dt;
      mesh.rotation.z += pot.spin.z * dt;
      const inside = Math.abs(mesh.position.x - this.spot.x) < 0.47 && Math.abs(mesh.position.z - this.spot.z) < 0.52;
      if (inside) {
        mesh.visible = mesh.position.y > this.spot.y + 0.1;
        continue;
      }
      const floor = this.slope(mesh.position.z) + 0.1;
      if (mesh.position.y < floor) {
        mesh.position.y = floor;
        v.set(v.x * 0.8, Math.abs(v.y) * 0.45, v.z * 0.9 + 0.5);
        this.burst(this.snow, 3, (i) => ({ at: mesh.position.clone(), v: new THREE.Vector3((i - 1) * 0.8, 1.2, 0.6), size: 0.16, life: 0.5 }));
      }
    }
    for (const bit of [...this.snow, ...this.soot]) {
      bit.age += dt;
      const k = bit.age / bit.life;
      bit.mesh.visible = k < 1;
      if (k >= 1) continue;
      if (bit.cloud) bit.v.multiplyScalar(1 - dt * 3.2);
      else bit.v.y -= 7 * dt;
      bit.mesh.position.addScaledVector(bit.v, dt);
      bit.mesh.scale.setScalar(Math.max(0.01, bit.size * (bit.cloud ? (0.7 + k * 1.1) * (1 - k * k) : 1 - k * k)));
    }
  }
}

/** Puts the cougar where it belongs at time `t` of the roof shot. */
export function stageCougar(cat: CougarModel, spot: THREE.Vector3, t: number): void {
  const { root, act } = pose(t);
  const body = cat.root;
  const stand = spot.x + STAND * SCALE;
  body.visible = t < B.gone + 0.3;
  let yaw = -Math.PI / 2;
  let speed = 0;
  let phase = 0;
  if (t < B.touch) {
    // Out of the night sky in a long arc, all four feet reaching for the roof.
    const k = t / B.touch;
    body.position.set(stand - 8.5 * (1 - k), spot.y + 15 * (1 - k) * (1 - k * 0.35) - Math.sin(k * Math.PI) * 1.2, spot.z);
  } else {
    body.position.set(spot.x + root * SCALE, spot.y, spot.z);
    // It faces us to scream, then steps round towards the chimney.
    const face = ramp(t, B.touch + 0.12, B.touch + 0.5);
    const round = ramp(t, B.turn + 0.1, B.crouch - 0.04);
    yaw = -Math.PI / 2 - (Math.PI / 2) * 0.86 * (face - round);
    if ((face > 0 && face < 1) || (round > 0 && round < 1)) speed = 1.6;
    phase = (face + round) * 0.9;
  }
  body.rotation.set(t < B.touch ? THREE.MathUtils.lerp(-0.5, 0.12, t / B.touch) : 0, yaw, 0, 'YXZ');
  const pinch = squeeze(t);
  body.scale.set(SCALE * (1 - ramp(t, B.dive + 0.1, B.stuck) * 0.12 - pinch * 0.03), SCALE, SCALE);
  const roar = held(t, B.roar, B.hush, 0.25, 0.2);
  const mood: CougarMood = {
    act: t < B.touch - 0.05 ? null : act,
    pounce: t < B.touch ? THREE.MathUtils.lerp(0.35, 0.8, t / B.touch) : undefined,
    roar: t < B.crouch ? roar : 0,
    light: 0.3,
    // The double take, with its eyes on the chimney.
    spot: t > B.turn - 0.12 && t < B.perch,
    watch: t > B.turn - 0.2 && t < B.crouch ? { bearing: (1 - ramp(t, B.turn + 0.1, B.crouch - 0.04)) * 1.4, height: 0.4 } : t > B.smirk && t < B.dive ? { bearing: -0.25, height: 0.1 } : null,
    gloat: t > B.smirk + 0.02,
  };
  cat.animate({ phase, speed, sneaking: false, time: t }, mood);
}
