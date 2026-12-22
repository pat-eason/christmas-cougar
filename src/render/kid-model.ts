/**
 * The kid: big head, big eyes, noodle limbs, huge feet. Animation is built from
 * smoothly blended weights (sneaking, running, scared...) so nothing ever pops.
 */
import * as THREE from 'three';
import { aim, placeLimb } from './limb';
import { KID_OPTIONS, type KidLook } from '../cosmetics';
import { Batch, CYLINDER, disposeGroup, type Finish } from './batch';
import { facePatch, kidFace, KID_FACE, type KidColours, type KidExpression } from './face';
import { Hair } from './hair';
import { model } from './models';
import { Anatomy, chainsFor } from './skin';
import { blobShadow } from './shadow';
import type { MaterialOptions } from './material';
import { ease, Rig, Spring } from './rig';
import type { TextureKey } from './textures';

const PATTERNS: TextureKey[] = ['grain', 'pjStripes', 'pjDots', 'pjStars'];

export interface KidPose {
  /** Distance travelled, which drives the walk cycle. */
  phase: number;
  speed: number;
  sneaking: boolean;
  time: number;
  sprinting?: boolean;
  scared?: boolean;
  panting?: boolean;
  holding?: boolean;
  /** How hard the wind is blowing where they stand, 0..1. */
  wind?: number;
  busy?: 'search' | 'shoes' | 'trap' | 'unlock' | 'vault' | null;
}

const faces = new Map<string, THREE.Texture>();
let patch: THREE.BufferGeometry | null = null;
/** Eye colour to go with each hair colour. */
const IRIS = [0x7a5230, 0x5a3a2a, 0x3f86c9, 0x3f9a62, 0x3f86c9];

/** Hair ties, chosen to stand out against each colour of pyjamas. */
const TIE = [0xf2c84b, 0xe5484f, 0xf2c84b, 0x7fe0c4, 0xd8404c, 0x8fd3ff];

/** A hand or foot put somewhere on purpose. Everything is in world space. */
export interface Hold {
  at: THREE.Vector3;
  /** How firmly it is there, 0..1. */
  k: number;
  /** Which way the fingers or toes point. */
  along?: THREE.Vector3;
  /** Which way the palm faces, or the top of the foot. */
  face?: THREE.Vector3;
  /** Which way the elbow or knee points. */
  pole?: THREE.Vector3;
  /** Closed into a fist. */
  grip?: boolean;
}

/** A pose laid over the usual animation, for handling things and for cutscenes. */
export interface KidAct {
  /** How much of the body pose applies, 0..1. Holds have their own strength. */
  k: number;
  /** Height of the hips above the root; standing is 0.44. */
  hips?: number;
  /** Lean of the whole body about the hips: negative forwards, PI/2 flat on the back. */
  tilt?: number;
  /** Sideways lean of the hips. */
  roll?: number;
  /** Bend of the back, and its twist to the left. */
  curl?: number;
  twist?: number;
  /** The head, relative to the chest: nod down is negative, left is positive. */
  nod?: number;
  look?: number;
  cock?: number;
  hands?: { L?: Hold; R?: Hold };
  feet?: { L?: Hold; R?: Hold };
  face?: Partial<KidExpression>;
  /** Stretch (positive) or squash of the whole body. */
  stretch?: number;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, -1);
const spot = new THREE.Vector3();
const way = new THREE.Vector3();
const facing = new THREE.Vector3();
const elbow = new THREE.Vector3();
const turned = new THREE.Quaternion();

const WEIGHTS = ['move', 'run', 'sprint', 'sneak', 'scared', 'pant', 'hold', 'search', 'sit', 'unlock', 'vault'] as const;

export class KidModel {
  readonly root = new THREE.Group();
  readonly head: THREE.Bone;
  private readonly rig: Rig;
  private readonly paintFace: (art: THREE.Texture) => void;
  private readonly colours: KidColours;
  private expression = '';
  private worn: KidExpression = { eyes: 2, gaze: 0, brow: 0, mouth: 'smile' };
  private readonly shoes: THREE.Group[] = [];
  private readonly bare: THREE.Group[] = [];
  /** Consoles swapped whole hands to make a fist, and so do we. */
  private readonly hands = {} as Record<'L' | 'R', { open: THREE.Group; grip: THREE.Group }>;
  private readonly held = { L: { what: null, thing: null }, R: { what: null, thing: null } } as Record<'L' | 'R', { what: string | null; thing: THREE.Group | null }>;
  private readonly floppy: { group: THREE.Group; x: Spring; z: Spring }[] = [];
  private readonly w = Object.fromEntries(WEIGHTS.map((k) => [k, 0])) as Record<(typeof WEIGHTS)[number], number>;
  private theta = 0;
  private lastPhase = 0;
  private lastTime = 0;
  private lastSpeed = 0;
  private blink = 2;
  private readonly seed = Math.random() * 10;
  private readonly squash = new Spring(260, 16);
  private readonly hair: Hair;

  constructor(look: KidLook, options: MaterialOptions = {}) {
    const pj = KID_OPTIONS.pajamas[look.pajamas].color;
    const tex = PATTERNS[look.pattern];
    const skin = KID_OPTIONS.skin[look.skin].color;
    const hair = KID_OPTIONS.hairColor[look.hairColor].color;
    const rig = (this.rig = new Rig({ rim: 0.55, ...options }));

    rig.bone('base', null, [0, 0, 0]);
    rig.bone('hips', 'base', [0, 0.44, 0]);
    rig.bone('spine', 'hips', [0, 0.55, 0]);
    rig.bone('chest', 'spine', [0, 0.67, 0]);
    this.head = rig.bone('head', 'chest', [0, 0.83, 0]);
    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      rig.bone(`arm${n}`, 'chest', [s * 0.13, 0.75, 0]);
      rig.bone(`fore${n}`, `arm${n}`, [s * 0.205, 0.6, 0]);
      rig.bone(`hand${n}`, `fore${n}`, [s * 0.25, 0.465, 0]);
      rig.bone(`leg${n}`, 'hips', [s * 0.08, 0.43, 0]);
      rig.bone(`shin${n}`, `leg${n}`, [s * 0.092, 0.255, 0]);
      rig.bone(`foot${n}`, `shin${n}`, [s * 0.1, 0.08, 0]);
    }

    const cloth: Record<string, Finish> = {
      pj: { key: tex, tint: pj }, trim: { key: 'grain', tint: 0xf6f2e8 }, brass: { key: 'white', tint: 0xf2c84b },
    };
    rig.flesh(model('kidBody'), new Anatomy(chainsFor('kid', ['torso', 'arm', 'leg'])), (role) => cloth[role]);
    rig.flesh(model('kidNeck'), new Anatomy(chainsFor('kid', ['neck'])), () => ({ key: 'white', tint: skin }));

    const flesh = () => ({ key: 'white' as const, tint: skin });
    for (const n of ['L', 'R'] as const) {
      // Mitten hands, big bare feet and, once found, the shoes.
      const open = rig.part(`hand${n}`, (b) => b.model(model(`kidHand${n}`), 0, 0, 0, 0, 1, flesh));
      const grip = rig.part(`hand${n}`, (b) => b.model(model(`kidGrip${n}`), 0, 0, 0, 0, 1, flesh));
      grip.visible = false;
      this.hands[n] = { open, grip };
      this.bare.push(rig.part(`foot${n}`, (b) => b.model(model(`kidFoot${n}`), 0, 0, 0, 0, 1, flesh)));
      const shoe = rig.part(`foot${n}`, (b) => b.model(model(`kidShoe${n}`)));
      shoe.visible = false;
      this.shoes.push(shoe);
    }

    this.buildHead(look, skin, pj, tex);
    this.colours = { hair, skin, iris: IRIS[look.hairColor] };
    patch ??= facePatch(model('kidHead'), KID_FACE);
    this.paintFace = rig.decal('head', patch, { emissive: 0.12 });
    this.show({ eyes: 2, gaze: 0, brow: 0, mouth: 'smile' });
    this.root.add(rig.finish(), blobShadow(0.3));
    const hat = KID_OPTIONS.hat[look.hat];
    this.hair = new Hair(this.root, this.head, new THREE.Vector3(0, 0.83, 0), rig.get('chest'), rig.get('hips'), KID_OPTIONS.hair[look.hair],
      hat !== 'None' && hat !== 'Antlers', { hair: { key: 'grain', tint: hair }, tie: { key: 'white', tint: TIE[look.pajamas] } }, { rim: 0.55, ...options });
  }

  private buildHead(look: KidLook, skin: number, pj: number, tex: TextureKey): void {
    const rig = this.rig;
    rig.part('head', (b) => b.model(model('kidHead'), 0, 0, 0, 0, 1, () => ({ key: 'white', tint: skin })));
    const hat = KID_OPTIONS.hat[look.hat];
    const wear = (name: string, finish: Record<string, Finish>) => (b: Batch) =>
      b.model(model(name), 0, 0, 0, 0, 1, (role) => finish[role] ?? { key: 'white', tint: 0xffffff });

    const trim: Finish = { key: 'grain', tint: 0xf6f2e8 };
    if (hat === 'Nightcap' || hat === 'Santa hat') {
      const santa = hat === 'Santa hat';
      const felt = { cloth: { key: santa ? 'grain' as const : tex, tint: santa ? 0xd0262f : pj }, trim };
      rig.part('head', wear('capBase', felt));
      this.dangle(rig.part('head', wear('capTail', felt), { pivot: [0, 1.3, 0.03] }), 70, 6);
    }
    if (hat === 'Antlers') this.dangle(rig.part('head', wear('kidAntlers', {}), { pivot: [0, 1.27, 0.03] }), 260, 14);
    if (hat === 'Bobble hat') {
      const wool = { cloth: { key: 'knit' as const, tint: pj }, trim };
      rig.part('head', wear('beanie', wool));
      this.dangle(rig.part('head', wear('beaniePom', wool), { pivot: [0, 1.38, 0.05] }), 130, 7);
    }
  }

  private dangle(group: THREE.Group, stiffness: number, damping: number): void {
    this.floppy.push({ group, x: new Spring(stiffness, damping), z: new Spring(stiffness, damping) });
  }

  setShoes(on: boolean): void {
    this.wear('L', on);
    this.wear('R', on);
  }

  /** One foot at a time, as shoes go. */
  wear(side: 'L' | 'R', on: boolean): void {
    const i = side === 'L' ? 0 : 1;
    this.shoes[i].visible = on;
    this.bare[i].visible = !on;
  }

  /** Puts something in a hand, or empties it. */
  give(side: 'L' | 'R', what: 'key' | 'shoe' | null): void {
    if (this.held[side].what === what) return;
    const held = this.held[side];
    held.thing?.removeFromParent();
    if (held.thing) disposeGroup(held.thing);
    held.what = what;
    held.thing = null;
    if (!what) return;
    const b = new Batch();
    if (what === 'shoe') b.model(model(`kidShoe${side}`));
    else {
      b.shape(CYLINDER, 0, -0.02, 0, 0.09, 0.02, 0.09, 0xf2c84b, 'white', { rx: Math.PI / 2 }).box(0, -0.19, 0, 0.022, 0.15, 0.02, 0xf2c84b);
      b.box(0.025, -0.185, 0, 0.04, 0.02, 0.018, 0xf2c84b).box(0.022, -0.15, 0, 0.032, 0.02, 0.018, 0xf2c84b);
    }
    held.thing = b.build({ emissive: what === 'key' ? 0.5 : 0.1 });
    if (what === 'shoe') held.thing.position.set(0, -0.09, -0.02);
    else held.thing.position.y = -0.07;
    this.carry(side, held.thing);
  }

  /** For looking out from inside the head. */
  behead(): void {
    this.head.scale.setScalar(0.0001);
  }

  animate(pose: KidPose): void {
    const { time, speed } = pose;
    const raw = time - this.lastTime;
    const dt = raw > 0 && raw < 0.1 ? raw : 1 / 60;
    this.lastTime = time;
    const w = this.w;
    const to = (key: keyof typeof w, goal: number | boolean | undefined, rate = 9) => (w[key] = ease(w[key], Number(goal ?? 0), dt, rate));
    const busy = pose.busy;
    to('move', busy ? 0 : Math.min(1, speed / 1.4), 12);
    to('run', !pose.sneaking && speed > 3.2);
    to('sprint', pose.sprinting && speed > 3.5, 7);
    to('sneak', pose.sneaking && !busy);
    to('scared', pose.scared && !busy, 6);
    to('pant', pose.panting && speed < 1 && !busy, 4);
    to('hold', pose.holding, 12);
    to('search', busy === 'search');
    to('sit', busy === 'shoes' || busy === 'trap');
    to('unlock', busy === 'unlock');
    to('vault', busy === 'vault', 14);

    const moved = pose.phase - this.lastPhase;
    this.lastPhase = pose.phase;
    const stride = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.15, 1.75, w.run), 0.85, w.sneak);
    if (moved > 0 && moved < 1) this.theta += (moved / stride) * Math.PI * 2;

    const { move, run, sprint, sneak, scared, pant, hold, search, sit, unlock, vault } = w;
    const still = 1 - move;
    const calm = still * (1 - sit) * (1 - search) * (1 - pant) * (1 - scared);
    const r = this.rig;
    const bone = (name: string) => r.get(name).rotation;
    const breathe = Math.sin(time * (2.2 + pant * 8 + scared * 4));
    const tremble = scared * Math.sin(time * 46) * 0.035;

    for (const [n, s, offset] of [['L', -1, 0], ['R', 1, Math.PI]] as const) {
      const sin = Math.sin(this.theta + offset);
      const cos = Math.cos(this.theta + offset);
      const swing = Math.max(0, cos);
      let thigh = sin * (0.6 + run * 0.45 - sneak * 0.1) * move;
      let knee = -0.04 - swing * (0.8 + run * 0.95 + sneak * 0.7) * move;
      // Sneaking: high, exaggerated steps on tiptoe.
      thigh += sneak * (0.55 + swing * 0.55 * move);
      knee -= sneak * 0.95;
      thigh += scared * still * 0.22 + pant * 0.25 + search * 0.4 + sit * 1.55 + vault * (0.9 + Math.sin(time * 9 + offset) * 0.5);
      knee -= scared * still * 0.45 + pant * 0.4 + search * 0.6 + sit * 2.0 + vault * 1.2;
      bone(`leg${n}`).set(thigh, 0, s * (scared * still * -0.09 + sit * 0.22) + tremble);
      bone(`shin${n}`).set(knee, 0, 0);
      bone(`foot${n}`).set(-(thigh + knee) * 0.55 - sneak * 0.45 - run * swing * 0.4 * move, 0, 0);

      let armX = -sin * (0.6 + run * 0.65) * move + Math.sin(time * 1.3 + offset) * 0.05 * calm;
      let armZ = s * (0.1 + run * 0.18 + breathe * 0.02);
      let foreX = 0.28 + run * 1.15 * move + Math.max(0, -sin) * 0.45 * move;
      let handX = -0.1 - sin * 0.3 * move;
      const blend = (k: number, x: number, z: number, fore: number, hand = 0) => {
        armX += (x - armX) * k;
        armZ += (z - armZ) * k;
        foreX += (fore - foreX) * k;
        handX += (hand - handX) * k;
      };
      // Tiptoe pose: paws up in front.
      blend(sneak, 0.75 - sin * 0.3 * move, s * 0.34, 1.25, -0.85);
      // Sprinting flat out: arms flailing overhead.
      blend(sprint, 2.55 + Math.sin(time * 17 + offset) * 0.55, s * (0.5 + Math.sin(time * 13 + offset) * 0.25), 0.5, 0.2);
      blend(scared * (1 - move), 0.95, s * -0.06, 2.0, -0.3);
      blend(pant, 0.62, s * 0.1, 0.12, -0.2);
      blend(hold, 1.12, s * -0.2, 2.15, -0.2);
      blend(search, 1.15 + Math.sin(time * 15 + offset) * 0.5, s * (0.12 + Math.cos(time * 11 + offset) * 0.12), 0.75);
      blend(sit, 1.05 + Math.sin(time * 12 + offset) * 0.14, s * 0.1, 0.65);
      blend(vault, 2.6, s * 0.35, 0.3);
      if (n === 'R') blend(unlock, 1.45, -0.12, 0.25, Math.sin(time * 11) * 0.5);
      bone(`arm${n}`).set(armX, 0, armZ + tremble);
      bone(`fore${n}`).set(foreX, 0, 0);
      bone(`hand${n}`).set(handX, 0, 0);
    }

    const bounce = Math.abs(Math.cos(this.theta));
    const hips = r.get('hips');
    hips.position.y = 0.44 + (bounce - 0.55) * (0.045 + run * 0.075) * move
      - sneak * 0.085 - pant * 0.035 - scared * still * 0.035 - search * 0.05 - sit * 0.23 + vault * 0.22;
    hips.position.x = Math.sin(time * 0.7 + this.seed) * 0.012 * calm + tremble * 0.2;
    hips.rotation.set(0, Math.sin(this.theta) * 0.16 * move, Math.cos(this.theta) * 0.05 * move);
    const lean = -(run * 0.24 + sprint * 0.08 + sneak * 0.42 + pant * 0.62 + search * 0.55 + sit * 0.62 + unlock * 0.12);
    bone('spine').set(lean * 0.6, 0, 0);
    bone('chest').set(lean * 0.4, -Math.sin(this.theta) * 0.24 * move, 0);
    r.get('chest').scale.set(1 + breathe * (0.012 + pant * 0.05), 1 + breathe * (0.015 + pant * 0.03), 1 + breathe * (0.02 + pant * 0.07));

    // Idle glances; when creeping, quick nervous ones.
    const glance = Math.sin(time * 0.5 + this.seed) + Math.sin(time * 0.23 + this.seed * 3) * 0.6;
    this.head.rotation.set(
      -lean * 0.72 + breathe * 0.015 * calm - sprint * 0.12 + search * 0.1,
      glance * 0.34 * calm + Math.sign(Math.sin(time * 1.7 + this.seed)) * 0.28 * sneak * (1 - move),
      Math.sin(time * 0.6 + this.seed) * 0.07 * calm - Math.sin(this.theta) * 0.07 * move + tremble,
    );

    // Squash and stretch through each stride and on sudden starts and stops.
    this.squash.velocity += (speed - this.lastSpeed) * 0.22;
    this.lastSpeed = speed;
    const stretch = THREE.MathUtils.clamp(this.squash.step(0, dt), -0.14, 0.14) + (bounce - 0.6) * 0.05 * run * move;
    r.get('base').scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5);

    for (const n of ['L', 'R'] as const) {
      const fist = sprint > 0.5 || run * move > 0.6;
      this.hands[n].grip.visible = fist;
      this.hands[n].open.visible = !fist;
    }
    this.face(pose, dt, glance);
    this.hair.tick(time, pose.wind);
    for (const f of this.floppy) {
      // Hats trail behind the body and bounce on each step.
      f.group.rotation.x = f.x.step(speed * 0.09 + (bounce - 0.6) * 0.55 * move - lean * 0.3, dt);
      f.group.rotation.z = f.z.step(Math.sin(this.theta) * 0.24 * move + Math.sin(time * 1.4) * 0.04 + tremble * 3, dt);
    }
  }

  /** Lays an acted pose over the last `animate`. Place the root first. */
  act(act: KidAct): void {
    const r = this.rig;
    const mix = THREE.MathUtils.lerp;
    const { k } = act;
    if (k > 0.001) {
      const hips = r.get('hips');
      hips.position.y = mix(hips.position.y, act.hips ?? 0.44, k);
      hips.position.x *= 1 - k;
      const set = (e: THREE.Euler, x: number, y: number, z: number) => e.set(mix(e.x, x, k), mix(e.y, y, k), mix(e.z, z, k));
      const { curl = 0, twist = 0 } = act;
      set(hips.rotation, act.tilt ?? 0, 0, act.roll ?? 0);
      set(r.get('spine').rotation, curl * 0.55, twist * 0.5, 0);
      set(r.get('chest').rotation, curl * 0.45, twist * 0.5, 0);
      set(this.head.rotation, act.nod ?? 0, act.look ?? 0, act.cock ?? 0);
      if (act.stretch !== undefined) {
        const n = act.stretch * k;
        r.get('base').scale.set(1 - n * 0.5, 1 + n, 1 - n * 0.5);
      }
    }
    this.root.updateWorldMatrix(true, true);
    this.root.getWorldQuaternion(turned);
    for (const n of ['L', 'R'] as const) {
      const side = n === 'L' ? -1 : 1;
      const hand = act.hands?.[n];
      const fist = !!hand?.grip && hand.k > 0.5;
      this.hands[n].grip.visible = fist;
      this.hands[n].open.visible = !fist;
      if (hand && hand.k > 0.001) {
        const upper = r.get(`arm${n}`);
        // The palm, not the wrist, is what touches things.
        if (hand.along) way.copy(hand.along).normalize();
        else way.setFromMatrixPosition(upper.matrixWorld).subVectors(hand.at, way).normalize();
        spot.copy(hand.at).addScaledVector(way, fist ? -0.075 : -0.055);
        elbow.copy(hand.pole ?? elbow.set(side * 0.55, -0.7, 0.45).applyQuaternion(turned));
        placeLimb({ upper, lower: r.get(`fore${n}`), end: r.get(`hand${n}`) }, spot, elbow, 1, hand.k);
        facing.copy(hand.face ?? facing.set(-side, -0.2, 0).applyQuaternion(turned));
        aim(r.get(`hand${n}`), DOWN, way, elbow.set(-side, 0, 0), facing, hand.k);
      }
      const foot = act.feet?.[n];
      if (foot && foot.k > 0.001) {
        const top = foot.face ?? facing.copy(UP);
        spot.copy(foot.at).addScaledVector(top, 0.08);
        elbow.copy(foot.pole ?? elbow.set(side * 0.18, 0.1, -1).applyQuaternion(turned));
        placeLimb({ upper: r.get(`leg${n}`), lower: r.get(`shin${n}`), end: r.get(`foot${n}`) }, spot, elbow, -1, foot.k);
        way.copy(foot.along ?? way.copy(AHEAD).applyQuaternion(turned));
        aim(r.get(`foot${n}`), UP, top, elbow.copy(AHEAD), way, foot.k);
      }
    }
    if (act.face && k > 0.3) this.show({ ...this.worn, ...act.face });
  }

  /** Where a hand has got to, for whatever it is holding. */
  palm(side: 'L' | 'R', out: THREE.Vector3): THREE.Vector3 {
    const bone = this.rig.get(`hand${side}`);
    bone.updateWorldMatrix(true, false);
    return out.set((side === 'L' ? -1 : 1) * 0.008, -0.062, 0).applyMatrix4(bone.matrixWorld);
  }

  /** The body as a handful of capsules, for cloth to lie over. `into` maps the world to the cloth's space. */
  capsules(into: THREE.Matrix4): { a: THREE.Vector3; b: THREE.Vector3; r: number }[] {
    const joint = (name: string, y = 0, z = 0) => new THREE.Vector3(0, y, z).applyMatrix4(this.rig.get(name).matrixWorld).applyMatrix4(into);
    this.root.updateWorldMatrix(true, true);
    const body = [{ a: joint('hips'), b: joint('chest', 0.05), r: 0.125 }, { a: joint('head', 0.2), b: joint('head', 0.26), r: 0.22 }];
    for (const n of ['L', 'R']) {
      body.push({ a: joint(`leg${n}`), b: joint(`shin${n}`), r: 0.08 }, { a: joint(`shin${n}`), b: joint(`foot${n}`, -0.03), r: 0.085 },
        { a: joint(`foot${n}`, -0.03), b: joint(`foot${n}`, -0.035, -0.11), r: 0.075 });
    }
    return body;
  }

  /** Something to carry, fixed to a hand. */
  carry(side: 'L' | 'R', thing: THREE.Object3D): void {
    this.rig.get(`hand${side}`).add(thing);
  }

  /** Picks which piece of face artwork is showing. */
  private face(pose: KidPose, dt: number, glance: number): void {
    const { time } = pose;
    const { sneak, scared, pant, hold, sprint, search, sit } = this.w;
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.6 + Math.random() * 3;
    const shut = this.blink < 0 || pant > 0.6;
    const eyes = shut ? 0 : scared > 0.5 || hold > 0.5 || sprint > 0.6 ? 3 : sneak > 0.5 || search + sit > 0.5 ? 1 : 2;
    const darting = sneak > 0.5 ? Math.sign(Math.sin(time * 2.6 + this.seed)) * 2 : glance * 1.2;
    const gaze = THREE.MathUtils.clamp(Math.round(darting * (1 - scared)), -2, 2);
    const brow = scared > 0.6 || hold > 0.5 ? 2 : sneak > 0.4 || pant > 0.4 ? 1 : sprint > 0.5 ? -1 : 0;
    const gasping = pant > 0.5 && Math.sin(time * 9) > 0;
    const mouth = hold > 0.5 ? 'pucker' : sprint > 0.4 || scared > 0.6 || gasping ? 'yell'
      : pant > 0.4 ? 'open' : sneak > 0.5 || scared > 0.3 ? 'worry' : 'smile';
    this.show({ eyes, gaze: eyes === 0 ? 0 : gaze, brow, mouth });
    // Cheeks puff out while a breath is held.
    this.head.scale.set(1 + hold * 0.07, 1 - hold * 0.02, 1);
  }

  private show(expression: KidExpression): void {
    this.worn = expression;
    const stamp = `${expression.eyes}${expression.gaze}${expression.brow}${expression.mouth}`;
    if (stamp === this.expression) return;
    this.expression = stamp;
    const key = `${stamp}|${this.colours.hair}|${this.colours.skin}|${this.colours.iris}`;
    let art = faces.get(key);
    if (!art) faces.set(key, (art = kidFace(expression, this.colours)));
    this.paintFace(art);
  }
}
