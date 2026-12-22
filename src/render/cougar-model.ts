/**
 * The cougar: all chest, paws and grin, with a long expressive tail. Walk,
 * gallop, stalk, pounce, roar and dizzy are blended smoothly together.
 */
import * as THREE from 'three';
import type { Batch } from './batch';
import { COUGAR_OPTIONS, type CougarLook } from '../cosmetics';
import anatomy from './anatomy.json';
import { BALL, CONE, SPHERE, TORUS, type Finish } from './batch';
import { angle, reach, step, wrap, type P, type Step } from './cat-gait';
import { Actor, CatEyes, CAT_FACE } from './cat-face';
import { facePatch } from './face';
import { halo } from './glow';
import { material, variant, type MaterialOptions } from './material';
import { model } from './models';
import { ease, Rig, Spring, type V3 } from './rig';
import { blobShadow } from './shadow';
import { Anatomy, chainsFor } from './skin';

const TAIL = anatomy.cougar.tail.slice(0, 7).map((r) => r.p as V3);

/** Rest positions of each leg's joints, on the right-hand side. */
const FORE = { scap: [0.13, 0.68, -0.19], shoulder: [0.175, 0.52, -0.25], elbow: [0.2, 0.31, -0.14], wrist: [0.21, 0.11, -0.25] } as const;
const HIND = { hip: [0.14, 0.53, 0.4], knee: [0.18, 0.37, 0.28], hock: [0.19, 0.21, 0.48], paw: [0.19, 0.09, 0.42] } as const;
const at = (j: readonly [number, number, number] | readonly number[], s: number): V3 => [s * j[0], j[1], j[2]];
const side = (j: readonly number[]): P => ({ y: j[1], z: j[2] });
const length = (a: readonly number[], b: readonly number[]) => Math.hypot(a[1] - b[1], a[2] - b[2]);
const MOUTH_Y = 0.8;
const MOUTH = 0x561420;
const GUM = 0xb04a58;
const TOOTH = 0xfdf8ea;
const THROAT = 0x2e0810;
/** Where the jaw swings from. */
const HINGE: V3 = [0, 0.812, -0.46];

/** The lower jaw: a shallow bowl, open at the top. */
const BOWL = new THREE.SphereGeometry(0.5, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);

export interface CougarPose {
  phase: number;
  speed: number;
  sneaking: boolean;
  time: number;
}

export interface CougarMood {
  /** 0..1 through a pounce. */
  pounce?: number;
  roar?: number;
  stunned?: boolean;
  focus?: number;
  /** Raking at a door or hiding place. */
  claw?: boolean;
  /** A child is in plain view. */
  spot?: boolean;
  /** How brightly lit the cougar is, 0..1: the pupils answer to it. */
  light?: number;
  /** The watched child, as a bearing in radians (left positive) and a height -1..1. */
  watch?: { bearing: number; height: number } | null;
  /** Freshly finished a mauling. */
  gloat?: boolean;
  act?: CougarAct | null;
  /** On stairs: how far the root is tipped, and the height of the step under a point `z` behind it. */
  slope?: number;
  ground?: (z: number) => number;
}

/** Where one paw is, side on: `z` runs backwards from the root, `y` up to the sole. */
export interface PawHold {
  y: number;
  z: number;
  k?: number;
  /** Tips the paw: negative curls the toes under. */
  curl?: number;
  /** Toes spread and claws out. */
  wide?: boolean;
}

/**
 * A pose for handling things, laid over the usual animation. Side on and in the
 * model's own scale: `y` up from the root, `z` backwards from it.
 */
export interface CougarAct {
  k: number;
  hips: { y: number; z: number; pitch: number };
  /** Bend of the back at the waist and the ribs: positive lifts the front. */
  spine?: number;
  chest?: number;
  roll?: number;
  /** Where the head points, up from level, whatever the body is doing. */
  gaze?: number;
  look?: number;
  cock?: number;
  /** Left fore, right fore, left hind, right hind. */
  paws?: (PawHold | null)[];
  /** Tail held up (positive) or down, and how hard it lashes. */
  tail?: number;
  lash?: number;
  /** Long (positive) or squashed along the body. */
  stretch?: number;
  /** 1 shrinks the head away to nothing much, for when it is inside something. */
  duck?: number;
}

let patch: THREE.BufferGeometry | null = null;
/** A touch bigger than life, so the acting reads. */
const HEAD = 1.12;

const WEIGHTS = ['move', 'run', 'sneak', 'roar', 'stun', 'focus', 'claw', 'air', 'sit', 'lick'] as const;

export class CougarModel {
  readonly root = new THREE.Group();
  private readonly rig: Rig;
  private readonly colours: (role: string) => Finish;
  private readonly painted: CatEyes;
  private readonly actor = new Actor();
  private turned = 0;
  private readonly teeth: THREE.Group;
  private readonly lowerTeeth: THREE.Group;
  private readonly fangs: THREE.Group;
  private readonly nose: THREE.Group;
  /** The Rudolph nose: a bulb that breathes, and the glow around it. */
  private readonly lamp: { bulb: THREE.ShaderMaterial; glow: THREE.Sprite } | null = null;
  /** Left fore, left hind, right fore, right hind, each relaxed and with claws out. */
  private readonly paws: { flat: THREE.Group; wide: THREE.Group }[] = [];
  private readonly pads: THREE.Group[] = [];
  private readonly cheeks: { geometry: THREE.BufferGeometry; rest: THREE.BufferAttribute }[] = [];
  private readonly padHome: number;
  private readonly noseHome: number;
  private readonly headHome: THREE.Vector3;
  private stretched = 0;
  private was = { roaring: false, pouncing: false, stunned: false, spot: false, gloat: false };
  private readonly jaw: THREE.Group;
  private readonly throat: THREE.Group;
  private readonly tongue: THREE.Group;
  private readonly ears: THREE.Group[] = [];
  private readonly floppy: { group: THREE.Group; x: Spring; z: Spring }[] = [];
  private readonly stars: THREE.Group;
  private readonly w = Object.fromEntries(WEIGHTS.map((k) => [k, 0])) as Record<(typeof WEIGHTS)[number], number>;
  private cycle = 0;
  /** How far each paw is raised or lowered to meet a step. */
  private readonly footing = [0, 0, 0, 0];
  private idle = 0;
  private readonly chain = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private lastPhase = 0;
  private lastTime = 0;
  private lastPounce = false;
  private act: CougarAct | null = null;
  private readonly squash = new Spring(220, 13);

  constructor(look: CougarLook, options: MaterialOptions = {}) {
    const fur = COUGAR_OPTIONS.fur[look.fur];
    const tex = fur.name === 'Candy cane' ? 'candy' : 'fur';
    const coat = fur.color;
    const belly = new THREE.Color(coat).lerp(new THREE.Color(0xfff4e0), 0.68).getHex();
    const dark = new THREE.Color(coat).multiplyScalar(0.38).getHex();
    const eyes = COUGAR_OPTIONS.eyes[look.eyes].color;
    const rig = (this.rig = new Rig({ rim: 0.6, ...options }));

    rig.bone('base', null, [0, 0, 0]);
    rig.bone('hips', 'base', [0, 0.56, 0.4]);
    rig.bone('spine', 'hips', [0, 0.57, 0.12]);
    rig.bone('chest', 'spine', [0, 0.6, -0.18]);
    rig.bone('neck', 'chest', [0, 0.7, -0.36]);
    rig.bone('head', 'neck', [0, 0.85, -0.46]);
    TAIL.forEach((p, i) => rig.bone(`tail${i}`, i ? `tail${i - 1}` : 'hips', p));
    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      // Cats' shoulder blades float: they have their own bone and ride up under load.
      rig.bone(`scap${n}`, 'chest', at(FORE.scap, s));
      rig.bone(`shoulder${n}`, `scap${n}`, at(FORE.shoulder, s));
      rig.bone(`elbow${n}`, `shoulder${n}`, at(FORE.elbow, s));
      rig.bone(`wrist${n}`, `elbow${n}`, at(FORE.wrist, s));
      rig.bone(`hip${n}`, 'hips', at(HIND.hip, s));
      rig.bone(`knee${n}`, `hip${n}`, at(HIND.knee, s));
      rig.bone(`hock${n}`, `knee${n}`, at(HIND.hock, s));
      rig.bone(`paw${n}`, `hock${n}`, at(HIND.paw, s));
    }

    const coatFinish: Finish = { key: tex, tint: coat };
    const colours: Record<string, Finish> = {
      fur: coatFinish,
      belly: { key: 'white', tint: belly },
      dark: { key: 'white', tint: dark },
      patch: { key: 'white', tint: new THREE.Color(coat).multiplyScalar(0.3).getHex() },
      nose: { key: 'white', tint: 0x8a3848 },
      inner: { key: 'white', tint: 0xc8707a },
      claw: { key: 'white', tint: 0xfdf8ea },
    };
    this.colours = (role) => colours[role] ?? { key: 'white', tint: 0xffffff };

    const pale = new THREE.Color(belly);
    const tip = new THREE.Color(dark);
    const blend = THREE.MathUtils.smoothstep;
    const body = new Anatomy(chainsFor('cougar', ['torso', 'neck', 'tail', 'scap', 'foreleg', 'hindleg']));
    rig.flesh(model('cougarBody'), body, () => coatFinish, (p, n, chain, colour) => {
      if (chain === 'torso' || chain === 'neck') {
        const under = blend(-n.y, 0.2, 0.6);
        const bib = blend(-n.z, 0.4, 0.75) * blend(-p.z, 0.2, 0.3);
        colour.lerp(pale, Math.max(under, bib));
      }
      // A slightly darker saddle down the back, and a dipped tail.
      colour.multiplyScalar(1 - 0.29 * blend(n.y, 0.38, 0.92) * blend(0.135 - Math.abs(p.x), 0, 0.09));
      if (chain === 'tail') {
        // Smoky rings that run together into a dark brush.
        const rings = blend(Math.sin(p.z * 34), 0.1, 0.7) * blend(p.z, 0.8, 1.1) * 0.6;
        colour.lerp(tip, Math.max(rings, blend(p.z, 1.15, 1.27)));
      }
      // Dusky stockings, and faint bars round the legs above them.
      if (chain === 'foreleg' || chain === 'hindleg') {
        const out = blend(Math.abs(p.x), 0.14, 0.2);
        const bars = blend(Math.sin(p.y * 62), 0.35, 0.85) * blend(p.y, 0.16, 0.22) * blend(0.5 - p.y, 0, 0.12) * 0.3;
        colour.lerp(tip, Math.max(bars * out, blend(0.17 - p.y, 0, 0.09) * 0.32));
      }
    });

    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      for (const [boneName, x, z] of [[`wrist${n}`, s * 0.21, -0.29], [`paw${n}`, s * 0.19, 0.385]] as const) {
        const flat = rig.part(boneName, (b) => b.model(model('cougarPaw'), x, 0, z, 0, 1, this.colours));
        const wide = rig.part(boneName, (b) => b.model(model('cougarPawWide'), x, 0, z, 0, 1, this.colours));
        wide.visible = false;
        this.paws.push({ flat, wide });
      }
    }

    // Head.
    rig.part('head', (b) => {
      b.model(model('cougarHead'), 0, 0, 0, 0, 1, this.colours);
      // Palate.
      b.shape(SPHERE, 0, MOUTH_Y, -0.58, 0.236, 0.018, 0.3, MOUTH);
    });
    // Upper gums, hidden behind the lip until a snarl lifts it.
    rig.part('head', (b) => b.shape(SPHERE, 0, 0.822, -0.626, 0.206, 0.062, 0.212, GUM), { ink: false });
    // Teeth as in a real cougar's skull: a canine at each front corner, small incisors in a
    // row between them, a gap, then cheek teeth growing towards the back. Roots go deep.
    const upper = (b: Batch, x: number, z: number, tip: number, wide: number, root = 0.814) =>
      b.shape(CONE, x, (root + tip) / 2, z, wide, root - tip, wide * 0.9, TOOTH, 'white', { rx: Math.PI });
    this.fangs = rig.part('head', (b) => {
      for (const s of [-1, 1]) upper(b, s * 0.06, -0.703, 0.742, 0.066, 0.86);
    }, { pivot: [0, 0.86, -0.703] });
    this.teeth = rig.part('head', (b) => {
      for (const s of [-1, 1]) {
        for (const [x, z, tip, wide] of [[0.009, -0.722, 0.777, 0.02], [0.027, -0.719, 0.774, 0.022], [0.09, -0.632, 0.768, 0.04], [0.099, -0.588, 0.758, 0.05], [0.104, -0.54, 0.768, 0.046]]) upper(b, s * x, z, tip, wide);
      }
    });

    this.nose = rig.part('head', (b) => {
      b.model(model('cougarNose'), 0, 0, 0, 0, 1, this.colours);
      b.shape(BALL, -0.022, 0.932, -0.8, 0.028, 0.016, 0.012, 0xd98a96);
    }, { pivot: [0, 0.91, -0.74] });
    if (COUGAR_OPTIONS.nose[look.nose] === 'Rudolph') this.lamp = this.lightNose(options);

    for (const [n, s] of [['L', -1], ['R', 1]] as const) {
      const pivot: V3 = [s * 0.02, 0.9, -0.7];
      const pad = rig.part('head', (b) => b.model(model(`cougarPad${n}`), 0, 0, 0, 0, 1, this.colours), { pivot });
      // Whiskers ride on the pads; they are too fine to take an ink line.
      const whiskers = rig.part('head', (b) => {
        for (const [dy, out] of [[0.03, 0.34], [-0.01, 0.36], [-0.05, 0.32]]) {
          b.tube([[s * 0.12, 0.855 + dy * 0.4, -0.75], [s * 0.23, 0.86 + dy, -0.75], [s * out, 0.84 + dy * 1.6, -0.7]], 0.004, 0xfdf8ea);
        }
      }, { ink: false, pivot });
      whiskers.position.set(0, 0, 0);
      pad.add(whiskers);
      this.pads.push(pad);
    }

    // The throat closes the back of the mouth and stretches as the jaw drops.
    this.throat = rig.part('head', (b) => b.shape(SPHERE, 0, 0.775, -0.505, 0.232, 0.1, 0.17, THROAT), { ink: false, pivot: [0, 0.81, -0.48] });

    // The jaw swings from up by the ears. Its lips are black, like a real cat's.
    const lipDark = new THREE.Color(dark).multiplyScalar(0.55).getHex();
    const along = (a: number, y: number, inset = 0): V3 => {
      // A narrow U: straight sides, round at the front.
      const bend = Math.min(Math.abs(a), 1);
      const back = Math.max(0, Math.abs(a) - 1);
      const x = Math.sin(bend * Math.PI / 2) * (0.094 - inset) + back * 0.024;
      return [Math.sign(a) * x, y, -0.62 - Math.cos(bend * Math.PI / 2) * (0.106 - inset) + back * 0.12];
    };
    const u = (y: number, inset: number, reach: number) => Array.from({ length: 17 }, (_, i) => along(((i - 8) / 8) * reach, y, inset));
    this.jaw = rig.part('head', (b) => {
      b.model(model('cougarJaw'), 0, 0, 0, 0, 1, this.colours);
      b.shape(SPHERE, 0, 0.785, -0.585, 0.176, 0.02, 0.25, MOUTH);
      // The back of the mouth, so nothing behind the jaw shows through.
      b.shape(SPHERE, 0, 0.78, -0.475, 0.246, 0.13, 0.12, THROAT);
      b.tube(u(0.786, 0.024, 1.7), 0.013, GUM);
    }, { pivot: HINGE });
    this.tongue = rig.part('head', (b) => {
      b.shape(SPHERE, 0, 0.794, -0.62, 0.108, 0.034, 0.18, 0xe8707c);
      b.shape(SPHERE, 0, 0.809, -0.62, 0.012, 0.006, 0.14, 0xc4505e);
    }, { pivot: [0, 0.792, -0.56], ink: false });
    // The tongue and lower teeth ride on the lower jaw.
    this.jaw.attach(this.tongue);
    this.lowerTeeth = rig.part('head', (b) => {
      for (const s of [-1, 1]) {
        // The lower canines close in front of the upper ones.
        for (const [a, tip, wide] of [[0.1, 0.812, 0.02], [0.27, 0.814, 0.02], [0.5, 0.856, 0.05], [1.12, 0.824, 0.04], [1.45, 0.832, 0.046]]) {
          const [x, , z] = along(s * a, 0, 0.012);
          b.shape(CONE, x, (0.782 + tip) / 2, z, wide, tip - 0.782, wide * 0.9, TOOTH);
        }
      }
    });
    this.jaw.attach(this.lowerTeeth);

    // Cheeks: skin that spans the two jaws and stretches as they part.
    for (const s of [-1, 1]) {
      const cheek = rig.part('head', (b) => b.shape(BALL, s * 0.12, 0.79, -0.535, 0.04, 0.1, 0.17, belly), { pivot: HINGE, ink: false });
      const geometry = (cheek.children[0] as THREE.Mesh).geometry;
      const rest = geometry.getAttribute('position').clone() as THREE.BufferAttribute;
      const paint = geometry.getAttribute('vcolor') as THREE.BufferAttribute;
      const ink = new THREE.Color(lipDark);
      const shade = new THREE.Color();
      const outer = new THREE.Color();
      for (let i = 0; i < rest.count; i++) {
        // Fur outside, wet lining inside, and a black lip where they meet at the front.
        const x = s * rest.getX(i) - 0.12;
        const edge = THREE.MathUtils.smoothstep(-(rest.getZ(i) + HINGE[2]), 0.575, 0.605);
        outer.set(coat).lerp(pale, THREE.MathUtils.smoothstep(-rest.getY(i), 0, 0.05));
        shade.set(MOUTH);
        if (x >= -0.004) shade.copy(outer);
        shade.lerp(ink, edge);
        paint.setXYZ(i, shade.r, shade.g, shade.b);
      }
      this.cheeks.push({ geometry, rest });
    }

    this.painted = new CatEyes(eyes, fur.name === 'Candy cane' ? 0xc0384a : coat);
    patch ??= facePatch(model('cougarHead').filter((p) => p.key === 'fur'), CAT_FACE);
    rig.decal('head', patch, { emissive: 0.3 })(this.painted.texture);

    for (const s of [-1, 1]) {
      const earAt: V3 = [s * 0.155, 1.07, -0.47];
      this.ears.push(rig.part('head', (b) => b.model(model(s < 0 ? 'cougarEarL' : 'cougarEarR'), 0, 0, 0, 0, 1, this.colours),
        { pivot: earAt }));
    }

    this.buildOutfit(look);
    this.padHome = this.pads[0].position.y;
    this.noseHome = this.nose.position.y;
    this.headHome = this.rig.get('head').position.clone();
    this.stars = rig.part('head', (b) => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const x = Math.sin(a) * 0.3;
        const z = -0.5 + Math.cos(a) * 0.3;
        b.shape(BALL, x, 1.32, z, 0.075, 0.075, 0.075, 0xffe14a);
        for (let k = 0; k < 4; k++) {
          const t = (k / 4) * Math.PI * 2;
          b.shape(CONE, x + Math.sin(t) * 0.055, 1.32 + Math.cos(t) * 0.055, z, 0.035, 0.08, 0.035, 0xffe14a, 'white', { rz: -t });
        }
      }
    }, { emissive: 0.9, ink: false, pivot: [0, 1.32, -0.5] });
    this.stars.visible = false;
    this.root.add(rig.finish(), blobShadow(0.55));
  }

  private buildOutfit(look: CougarLook): void {
    const rig = this.rig;
    const hat = COUGAR_OPTIONS.hat[look.hat];
    if (hat === 'Santa hat') {
      rig.part('head', (b) => {
        b.shape(TORUS, 0.03, 1.13, -0.47, 0.25, 0.25, 0.55, 0xf6f2e8, 'grain', { rx: Math.PI / 2 });
        b.shape(CONE, 0.05, 1.24, -0.47, 0.25, 0.24, 0.25, 0xd0262f, 'grain', { rz: -0.35 });
      });
      const tip = rig.part('head', (b) => {
        b.tube([[0.09, 1.31, -0.47], [0.18, 1.38, -0.46], [0.28, 1.33, -0.45]], 0.042, 0xd0262f, 'grain');
        b.shape(SPHERE, 0.31, 1.28, -0.45, 0.11, 0.11, 0.11, 0xf6f2e8, 'grain');
      }, { pivot: [0.06, 1.27, -0.47] });
      this.floppy.push({ group: tip, x: new Spring(80, 6), z: new Spring(80, 6) });
    }
    if (hat === 'Antlers') rig.part('head', (b) => b.model(model('cougarAntlers')));
    if (hat === 'Wreath') {
      rig.part('head', (b) => {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const x = Math.sin(a) * 0.15;
          const z = -0.49 + Math.cos(a) * 0.14;
          b.shape(BALL, x, 1.14, z, 0.1, 0.065, 0.1, i % 2 ? 0x2f7a44 : 0x256236, 'grain');
          if (i % 4 === 0) b.shape(BALL, x, 1.18, z, 0.045, 0.045, 0.045, 0xd0262f);
        }
      });
    }
    const collar = COUGAR_OPTIONS.collar[look.collar];
    if (collar === 'Jingle collar') {
      rig.part('neck', (b) => b.shape(TORUS, 0, 0.75, -0.39, 0.32, 0.32, 0.55, 0xc4232d, 'grain', { rx: Math.PI / 2 - 0.65 }));
      const bells = rig.part('neck', (b) => {
        for (const x of [-0.11, 0, 0.11]) {
          b.shape(SPHERE, x, 0.6, -0.5 + Math.abs(x) * 0.35, 0.09, 0.09, 0.09, 0xf2c84b);
          b.box(x, 0.584, -0.542 + Math.abs(x) * 0.35, 0.05, 0.011, 0.012, 0x3a2a10);
        }
      }, { pivot: [0, 0.66, -0.47] });
      this.floppy.push({ group: bells, x: new Spring(130, 7), z: new Spring(130, 7) });
    }
    if (collar === 'Striped scarf') {
      rig.part('neck', (b) => b.shape(TORUS, 0, 0.75, -0.39, 0.32, 0.32, 1.2, 0xffffff, 'candy', { rx: Math.PI / 2 - 0.65 }));
      const tail = rig.part('neck', (b) => {
        b.box(0.12, 0.38, -0.5, 0.12, 0.3, 0.05, 0xffffff, 'candy', { rz: 0.12 });
        for (const x of [0.085, 0.12, 0.155]) b.box(x - 0.012, 0.33, -0.5, 0.018, 0.06, 0.018, 0xf6f2e8);
      }, { pivot: [0.1, 0.68, -0.48] });
      this.floppy.push({ group: tail, x: new Spring(60, 6), z: new Spring(60, 6) });
    }
  }

  /** Swaps the nose for a round red bulb. */
  private lightNose(options: MaterialOptions): { bulb: THREE.ShaderMaterial; glow: THREE.Sprite } {
    for (const mesh of [...this.nose.children]) this.nose.remove(mesh);
    const ball = this.rig.part('head', (b) => b.shape(SPHERE, 0, 0.91, -0.776, 0.13, 0.124, 0.124, 0xf0141c), { pivot: [0, 0.91, -0.74] });
    const shine = this.rig.part('head', (b) => b.shape(BALL, -0.026, 0.94, -0.826, 0.032, 0.024, 0.02, 0xffd9d4), { pivot: [0, 0.91, -0.74], ink: false, emissive: 1 });
    for (const part of [ball, shine]) {
      part.position.set(0, 0, 0);
      this.nose.add(part);
    }
    const bulb = variant(material('white', { rim: 0.6, ...options }), ['emissive']);
    (ball.children[0] as THREE.Mesh).material = bulb;
    const glow = halo(0xff2a1c, 0.4);
    glow.material = glow.material.clone();
    glow.position.set(0, 0, -0.12);
    glow.renderOrder = 3;
    this.nose.add(glow);
    return { bulb, glow };
  }

  animate({ phase, speed, sneaking, time }: CougarPose, mood: CougarMood = {}): void {
    const raw = time - this.lastTime;
    const dt = raw > 0 && raw < 0.1 ? raw : 1 / 60;
    this.lastTime = time;
    const w = this.w;
    const to = (key: keyof typeof w, goal: number | boolean | undefined, rate = 9) => (w[key] = ease(w[key], Number(goal ?? 0), dt, rate));
    const pouncing = mood.pounce !== undefined;
    // Left alone, it sits down and washes a paw, as any cat would.
    const busy = speed > 0.05 || sneaking || pouncing || mood.stunned || mood.claw || (mood.roar ?? 0) > 0 || (mood.focus ?? 0) > 0;
    this.idle = busy ? 0 : this.idle + dt;
    const sitting = this.idle > 5;
    to('move', pouncing || mood.stunned ? 0 : Math.min(1, speed / 1.2), 10);
    to('run', !pouncing && speed > 4.4, 6);
    to('sneak', sneaking, 7);
    to('roar', mood.roar ?? 0, 16);
    to('stun', mood.stunned, 10);
    to('focus', mood.focus ?? 0, 6);
    to('claw', mood.claw, 12);
    to('air', pouncing, 22);
    to('sit', sitting, sitting ? 3.5 : 12);
    to('lick', sitting && (this.idle - 5) % 9 > 1.6 && (this.idle - 5) % 9 < 5.5, 5);
    // Land with a splat.
    if (this.lastPounce && !pouncing) this.squash.velocity -= 4.5;
    this.lastPounce = pouncing;

    const act = (this.act = mood.act && mood.act.k > 0.001 ? mood.act : null);
    if (act) this.idle = 0;
    const { move, run, sneak, roar, stun, focus, claw, air, sit, lick } = w;
    // One cycle covers this much ground; a planted paw covers duty's share of it.
    const span = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.3, 2.4, run), 1.05, sneak);
    const duty = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.5, 0.26, run), 0.64, sneak);
    const stride = Math.min(0.5, span * duty);
    const moved = phase - this.lastPhase;
    this.lastPhase = phase;
    if (moved > 0 && moved < 1.5) this.cycle += moved / span;
    const c = this.cycle;
    const steps = [0, 1, 2, 3].map((leg) => step(leg, c, run, duty, stride));

    const still = 1 - move;
    const r = this.rig;
    const bone = (name: string) => r.get(name).rotation;
    const breathe = Math.sin(time * 1.9);
    const reachOut = pouncing ? Math.min(1, mood.pounce! * 2.2) : 0;
    const gather = pouncing ? Math.max(0, 1 - mood.pounce! * 4) : 0;
    const leap = Math.sin(Math.min(1, mood.pounce ?? 0) * Math.PI) * 0.5 * air;
    // 1 when the gallop bunches up with the back arched, -1 at full stretch.
    const bunch = Math.cos((c - 0.93) * Math.PI * 2) * run * move;
    const sway = Math.sin(c * Math.PI * 2) * move * (1 - run);
    // Crouched and still: the haunches wiggle before a spring.
    const wiggle = sneak * still * Math.pow(Math.max(0, Math.sin(time * 1.3)), 6);

    const hips = r.get('hips');
    hips.position.y = 0.56
      + Math.sin(c * Math.PI * 4) * 0.012 * move * (1 - run)
      + Math.max(0, Math.sin((c - 0.2) * Math.PI * 4)) * 0.075 * run * move
      - sneak * 0.15 - sit * 0.3 - stun * 0.2 - gather * 0.14 + leap + wiggle * 0.03;
    hips.rotation.set(
      bunch * 0.3 + sit * 0.62 - sneak * 0.03 + air * (0.3 - reachOut * 0.5) - focus * 0.05,
      -sway * 0.07 + Math.sin(time * 11) * 0.11 * wiggle,
      sway * 0.04 + Math.sin(time * 6) * 0.12 * stun + Math.sin(time * 11) * 0.06 * wiggle,
    );
    bone('spine').set(bunch * 0.24 - air * 0.1 + roar * 0.2 - sit * 0.04, sway * 0.1, 0);
    bone('chest').set(-bunch * 0.46 - roar * 0.16 - sit * 0.08 + air * 0.08, -sway * 0.08, -sway * 0.05);
    r.get('chest').scale.setScalar(1 + breathe * 0.018 * still + roar * 0.05);

    if (act) {
      const mix = THREE.MathUtils.lerp;
      hips.position.y = mix(hips.position.y, act.hips.y, act.k);
      hips.position.z = mix(0.4, act.hips.z, act.k);
      hips.rotation.set(mix(hips.rotation.x, act.hips.pitch, act.k), hips.rotation.y * (1 - act.k), mix(hips.rotation.z, act.roll ?? 0, act.k));
      bone('spine').x = mix(bone('spine').x, act.spine ?? 0, act.k);
      bone('chest').x = mix(bone('chest').x, act.chest ?? 0, act.k);
    } else hips.position.z = 0.4;

    // The head stays level while the body works underneath it.
    const pitch = hips.rotation.x + bone('spine').x + bone('chest').x;
    const glance = Math.sin(time * 0.47) + Math.sin(time * 0.21) * 0.6;
    const calm = still * (1 - stun) * (1 - roar) * (1 - focus) * (1 - claw) * (1 - air) * (1 - lick);
    const neck = r.get('neck');
    neck.position.z = -0.18 - sneak * 0.07 - run * 0.03 - roar * 0.04;
    bone('neck').set(
      -pitch * 0.75 - sneak * 0.72 - run * 0.34 * move + focus * 0.25 - roar * 0.3 - lick * 0.6 + breathe * 0.02 * calm,
      glance * 0.2 * calm + Math.sin(time * 1.6) * 0.16 * focus,
      Math.sin(time * 5.3) * 0.34 * stun,
    );
    bone('head').set(
      sneak * 0.7 + run * 0.3 * move + focus * 0.1 + roar * 0.55 + Math.sin(time * 13) * 0.04 * focus
      + Math.sin(time * 40) * 0.03 * roar - lick * (0.28 - Math.sin(time * 7) * 0.13) + Math.sin(c * Math.PI * 4) * 0.025 * move,
      glance * 0.2 * calm + Math.cos(time * 4.6) * 0.3 * stun - lick * 0.3 + Math.sin(time * 41) * 0.035 * roar,
      Math.sin(time * 0.33) * 0.12 * calm + Math.cos(time * 5.3) * 0.22 * stun - lick * 0.18,
    );

    if (act) {
      const mix = THREE.MathUtils.lerp;
      // Shared out along the neck, so a hard look down bends it like a hook.
      const need = THREE.MathUtils.clamp((act.gaze ?? 0) - pitch, -2, 2);
      bone('neck').set(mix(bone('neck').x, need * 0.55, act.k), mix(bone('neck').y, (act.look ?? 0) * 0.45, act.k), bone('neck').z * (1 - act.k));
      bone('head').set(mix(bone('head').x, need * 0.45, act.k), mix(bone('head').y, (act.look ?? 0) * 0.55, act.k), mix(bone('head').z, act.cock ?? 0, act.k));
    }

    // On stairs it keeps its eyes on where it is going, not on the carpet.
    const { slope = 0 } = mood;
    bone('neck').x -= slope * 0.42;
    bone('head').x -= slope * 0.3;
    const paws = [FORE.wrist[2], FORE.wrist[2], HIND.paw[2], HIND.paw[2]];
    steps.forEach((s, i) => {
      const land = Math.abs(slope) > 0.01 && mood.ground && !pouncing ? mood.ground(paws[i] + s.z * move) : 0;
      this.footing[i] = ease(this.footing[i], land, dt, s.grounded ? 34 : 17);
    });
    this.legs(steps, time, { pouncing: air, reachOut, leap, gather });
    this.tail(time, pitch);

    this.squash.velocity += roar * 0.02 * Math.sin(time * 30);
    const spring = THREE.MathUtils.clamp(this.squash.step(0, dt), -0.3, 0.3);
    // The whole cat lengthens at full gallop and in mid-pounce.
    const stretch = -bunch * 0.075 + air * reachOut * 0.14 + (act?.stretch ?? 0);
    r.get('base').scale.set(1 - spring * 0.4, 1 + spring - air * reachOut * 0.05, 1 - spring * 0.4 + stretch);

    this.face(mood, time, dt);
    for (const f of this.floppy) {
      f.group.rotation.x = f.x.step(speed * 0.07 + Math.abs(sway) * 0.2 + bunch * 0.3 + roar * 0.2, dt);
      f.group.rotation.z = f.z.step(sway * 0.3 + Math.sin(time * 1.2) * 0.05, dt);
    }
  }

  /** Where a joint has ended up after the body above it has posed. */
  private joint(...names: string[]): P {
    const p = this.chain.set(0, 0, 0);
    const q = this.turn.identity();
    const offset = new THREE.Vector3();
    for (const name of names) {
      const b = this.rig.get(name);
      p.add(offset.copy(b.position).applyQuaternion(q));
      q.multiply(b.quaternion);
    }
    return { y: p.y, z: p.z };
  }

  private legs(steps: Step[], time: number, spring: { pouncing: number; reachOut: number; leap: number; gather: number }): void {
    const { move, run, sneak, stun, claw, sit, lick } = this.w;
    const { pouncing, reachOut, leap, gather } = spring;
    const r = this.rig;
    const mix = THREE.MathUtils.lerp;
    const height = mix(mix(0.14, 0.22, run), 0.11, sneak);
    const up = 0.33;

    for (const [n, s, i] of [['L', -1, 0], ['R', 1, 1]] as const) {
      const fore = steps[i];
      const hind = steps[i + 2];

      // Fore leg: the shoulder blade slides with the stride and rises under load.
      const scap = r.get(`scap${n}`);
      scap.position.set(
        s * FORE.scap[0],
        FORE.scap[1] - 0.6 + fore.load * (0.04 + sneak * 0.035) * move + sneak * 0.045 + Math.sin(time * 6 + i) * 0.004 * stun,
        FORE.scap[2] + 0.18 + fore.z * 0.22 * move - pouncing * reachOut * 0.05,
      );
      const scapPitch = -fore.z * 0.5 * move - pouncing * reachOut * 0.4;
      scap.rotation.set(scapPitch, 0, 0);

      const front: P = { y: FORE.wrist[1] + this.footing[i] + fore.lift * height * move, z: FORE.wrist[2] + fore.z * move - sneak * 0.07 - sit * 0.02 - stun * 0.2 };
      front.y = mix(front.y, FORE.wrist[1] + leap + reachOut * up - gather * 0.02, pouncing);
      front.z = mix(front.z, FORE.wrist[2] - reachOut * 0.36 + gather * 0.06, pouncing);
      let curl = fore.curl * move + pouncing * mix(-0.9, 0.55, reachOut) - stun * 0.3;
      if (n === 'R') {
        // Raking at a door, or washing this paw.
        front.y = mix(front.y, 0.6 + Math.sin(time * 17) * 0.15, claw);
        front.z = mix(front.z, -0.56 + Math.cos(time * 17) * 0.07, claw);
        front.y = mix(front.y, 0.6 + Math.sin(time * 7) * 0.035, lick);
        front.z = mix(front.z, -0.56, lick);
        curl = mix(mix(curl, -0.5 + Math.sin(time * 17) * 0.6, claw), -1.5, lick);
      }

      const hold = this.hold(i, claw > 0.5 && n === 'R' ? true : pouncing > 0.5);
      if (hold) {
        const k = hold.k ?? 1;
        front.y = mix(front.y, hold.y + FORE.wrist[1], k);
        front.z = mix(front.z, hold.z + 0.035, k);
        curl = mix(curl, hold.curl ?? 0, k);
      }

      const shoulder = this.joint('hips', 'spine', 'chest', `scap${n}`, `shoulder${n}`);
      const forePitch = r.get('hips').rotation.x + r.get('spine').rotation.x + r.get('chest').rotation.x + scapPitch;
      const arm = reach(shoulder, front, length(FORE.shoulder, FORE.elbow), length(FORE.elbow, FORE.wrist), 1);
      const upperArm = wrap(arm.upper - angle(side(FORE.shoulder), side(FORE.elbow)) - forePitch);
      const foreArm = wrap(arm.lower - angle(side(FORE.elbow), side(FORE.wrist)) - forePitch - upperArm);
      // In the air, or clawing, the elbow swings out a little.
      r.get(`shoulder${n}`).rotation.set(upperArm, 0, s * (stun * 0.55 + pouncing * 0.14));
      r.get(`elbow${n}`).rotation.set(foreArm, 0, 0);
      r.get(`wrist${n}`).rotation.set(wrap(curl - forePitch - upperArm - foreArm), 0, -s * stun * 0.3);

      // Hind leg: pick the angle of the long foot first, then reach for the hock.
      const paw: P = { y: HIND.paw[1] + this.footing[i + 2] + hind.lift * height * (0.6 - sneak * 0.2) * move, z: HIND.paw[2] + hind.z * move - sneak * 0.03 + stun * 0.22 };
      paw.y = mix(paw.y, HIND.paw[1] + leap * 0.75 + reachOut * 0.1, pouncing);
      paw.z = mix(paw.z, HIND.paw[2] + mix(-0.1, 0.34, reachOut), pouncing);
      paw.z = mix(paw.z, 0.2, sit);
      let foot = hind.grounded ? mix(0.1, -0.45, hind.k * hind.k) : mix(-0.45, 0.1, hind.k) - Math.sin(Math.PI * hind.k) * 0.55;
      foot = foot * move - sneak * 0.12;
      foot = mix(foot, mix(0.6, -0.7, reachOut), pouncing);
      // Sitting, the whole foot lies flat along the floor.
      foot = mix(foot, 1.15, sit);
      const grip = this.hold(i + 2, false);
      if (grip) {
        const k = grip.k ?? 1;
        paw.y = mix(paw.y, grip.y + HIND.paw[1], k);
        paw.z = mix(paw.z, grip.z + 0.035, k);
        foot = mix(foot, grip.curl ?? 0, k);
      }

      const rest = angle(side(HIND.hock), side(HIND.paw));
      const toes = length(HIND.hock, HIND.paw);
      const hock: P = { y: paw.y - Math.cos(rest + foot) * toes, z: paw.z - Math.sin(rest + foot) * toes };
      const hip = this.joint('hips', `hip${n}`);
      const hindPitch = r.get('hips').rotation.x;
      const leg = reach(hip, hock, length(HIND.hip, HIND.knee), length(HIND.knee, HIND.hock), -1);
      const thigh = wrap(leg.upper - angle(side(HIND.hip), side(HIND.knee)) - hindPitch);
      const shin = wrap(leg.lower - angle(side(HIND.knee), side(HIND.hock)) - hindPitch - thigh);
      r.get(`hip${n}`).rotation.set(thigh, 0, s * (stun * 0.5 + sit * 0.12 + pouncing * 0.08));
      r.get(`knee${n}`).rotation.set(shin, 0, 0);
      const ankle = wrap(foot - hindPitch - thigh - shin);
      r.get(`hock${n}`).rotation.set(ankle, 0, 0);
      r.get(`paw${n}`).rotation.set(wrap(mix(hind.curl * 0.8 * move + pouncing * reachOut * -0.6, 0, sit) - foot), 0, -s * stun * 0.3);
    }
  }

  /** The hold on a paw, if any, showing its claws when it means business. */
  private hold(leg: number, wide: boolean): PawHold | null {
    const hold = this.act?.paws?.[leg] ?? null;
    // Built left then right, fore before hind.
    const paw = this.paws[(leg % 2) * 2 + (leg > 1 ? 1 : 0)];
    paw.wide.visible = hold ? !!hold.wide : wide;
    paw.flat.visible = !paw.wide.visible;
    return hold;
  }

  /** The tail is half of a cat's acting: each joint lags the one before it. */
  private tail(time: number, pitch: number): void {
    const { move, run, sneak, roar, stun, focus, claw, air, sit } = this.w;
    const flick = Math.pow(Math.max(0, Math.sin(time * 0.8)), 8);
    const rate = 1.4 + run * 4 + claw * 5 + roar * 6 + sneak * 0.6;
    for (let i = 0; i < TAIL.length; i++) {
      const t = i / (TAIL.length - 1);
      const lag = i * 0.62;
      const rot = this.rig.get(`tail${i}`).rotation;
      // Base: lifted to balance a gallop or a pounce, dropped low to stalk.
      const base = i === 0 ? -run * 0.55 * move - air * 0.5 - roar * 0.9 + sneak * 0.22 - pitch * 0.35 - sit * 0.82 : 0;
      // Running and stalking straighten the J; anger curls it higher.
      const curl = (i >= 2 ? run * 0.09 * move + sneak * 0.075 : 0) - (i >= 4 ? roar * 0.12 + focus * 0.1 : 0) - sit * (i >= 3 ? 0.07 : 0);
      rot.x = base + curl + Math.sin(this.cycle * Math.PI * (run > 0.5 ? 2 : 4) - lag) * (0.035 + run * 0.06) * move;
      rot.y = Math.sin(time * rate - lag) * (0.05 + t * 0.15) * (1 - sneak * 0.7) * (1 - stun)
        + Math.sin(this.cycle * Math.PI * 2 - lag) * 0.09 * move * (1 - run)
        // The tip twitches by itself when the rest is still.
        + (i >= 4 ? Math.sin(time * 9 - lag) * (0.22 * flick * (1 - move) + 0.2 * sneak) : 0)
        // Sitting, it wraps round to the paws.
        + sit * 0.34 * (i > 0 ? 1 : 0);
      const act = this.act;
      if (act) {
        const lift = act.tail ?? 0;
        const lash = act.lash ?? 0.3;
        rot.x = THREE.MathUtils.lerp(rot.x, i === 0 ? -lift - pitch * 0.6 : -lift * 0.16 + (i >= 4 ? 0.1 : 0), act.k);
        rot.y += Math.sin(time * (4 + lash * 7) - lag) * lash * (0.08 + t * 0.32) * act.k;
      }
    }
  }

  /** Pulls the cheeks out between the jaws: the lower a point is, the more it goes with the jaw. */
  private stretch(open: number): void {
    if (Math.abs(open - this.stretched) < 0.002) return;
    this.stretched = open;
    for (const { geometry, rest } of this.cheeks) {
      const out = geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < rest.count; i++) {
        const y = rest.getY(i);
        const z = rest.getZ(i);
        const w = THREE.MathUtils.smoothstep(-y, -0.02, 0.055);
        const c = Math.cos(open * w);
        const n = Math.sin(open * w);
        // Taut skin sinks in and back, halfway between the two.
        const taut = 1 + 4 * w * (1 - w) * open * 0.28;
        out.setXYZ(i, rest.getX(i) * (1 + 4 * w * (1 - w) * open * 0.06), (y * c - z * n) * taut, (y * n + z * c) * taut);
      }
      out.needsUpdate = true;
    }
  }

  /** Chooses the clips to act, then poses the whole face from the result. */
  private face(mood: CougarMood, time: number, dt: number): void {
    const { move, run, sneak, stun, focus, claw, lick } = this.w;
    const roaring = (mood.roar ?? 0) > 0.4;
    const pouncing = mood.pounce !== undefined;
    const actor = this.actor;
    actor.loop(mood.stunned ? 'dizzy' : mood.claw ? 'claw' : lick > 0.5 ? 'lick' : focus > 0.3 ? 'sniff'
      : run * move > 0.5 ? 'hunt' : sneak > 0.4 ? 'stalk' : 'idle');
    const was = this.was;
    if (mood.gloat && !was.gloat) actor.play('gloat');
    if (was.stunned && !mood.stunned) actor.play('shake');
    if (mood.spot && !was.spot && !roaring) actor.play('take');
    if (pouncing && !was.pouncing) actor.play('pounce');
    if (roaring && !was.roaring) actor.play('roar');
    this.was = { roaring, pouncing, stunned: !!mood.stunned, spot: !!mood.spot, gloat: !!mood.gloat };

    const watch = mood.watch;
    const p = actor.step(dt, {
      light: mood.light,
      look: watch ? { x: THREE.MathUtils.clamp(watch.bearing / 0.5, -1, 1), y: watch.height } : null,
    });
    // The eyes get there first; the head follows.
    this.turned = ease(this.turned, watch && !mood.stunned ? THREE.MathUtils.clamp(watch.bearing, -0.7, 0.7) : 0, dt, 5);
    this.painted.paint(p, actor.blinking, time);
    // Jaw, lips and tongue.
    this.jaw.rotation.x = -(p.jaw * 0.7 + run * move * Math.sin(this.cycle * Math.PI * 2) * 0.05 + claw * Math.sin(time * 34) * 0.04);
    this.throat.scale.y = 0.7 - this.jaw.rotation.x * 0.9;
    this.throat.rotation.x = this.jaw.rotation.x * 0.35;
    this.stretch(this.jaw.rotation.x);
    this.teeth.visible = p.snarl > 0.2 || p.jaw > 0.15;
    this.lowerTeeth.visible = p.jaw > 0.15;
    // They only grow downwards, so the roots stay in the gum.
    const long = Math.min(1, p.jaw);
    this.fangs.scale.set(1, 1 + long * 0.2 + p.snarl * 0.08, 1);
    this.tongue.visible = p.jaw > 0.08 || p.tongue > 0.15;
    this.tongue.scale.set(1 + p.tongue * 0.12, 1, 1 + p.tongue * 0.55 + (stun > 0.5 ? 0.15 : 0));
    this.tongue.rotation.set(-0.02 + p.tongue * 0.24 - stun * Math.sin(time * 9) * 0.1, 0, stun * 0.3);
    // The muzzle: pads flare apart and up off the fangs, and the nose wrinkles.
    this.pads.forEach((pad, i) => {
      const s = i ? 1 : -1;
      pad.position.y = this.padHome + p.snarl * 0.03 + Math.max(0, p.grin) * 0.006;
      pad.rotation.z = s * (p.snarl * 0.2 + p.grin * 0.14);
      pad.scale.setScalar(1 + p.snarl * 0.06);
    });
    this.nose.position.y = this.noseHome + p.snarl * 0.014;
    this.nose.rotation.x = -p.snarl * 0.3;
    if (this.lamp) {
      // A slow breath, never quite out. The eased peak reads as a filament warming.
      const breath = (0.5 + 0.5 * Math.sin(time * 2.4)) ** 1.6;
      this.lamp.bulb.uniforms.emissive.value = 0.5 + breath * 0.5;
      this.lamp.glow.material.opacity = 0.16 + breath * 0.24;
      this.lamp.glow.scale.setScalar(0.34 + breath * 0.1);
    }

    this.ears.forEach((ear, i) => {
      const s = i ? 1 : -1;
      const twitch = Math.max(0, Math.sin(time * 1.1 + i * 2.6) - 0.96) * 12;
      const flat = Math.max(0, -p.ears);
      const up = Math.max(0, p.ears);
      ear.rotation.set(flat * 0.8 - up * 0.2 + run * move * 0.2, 0, -s * (flat * 0.45 + twitch * 0.25));
      ear.scale.set(1 + up * 0.1, 1 + up * 0.25 - flat * 0.1, 1);
    });
    // The skull itself stretches and squashes with the big reactions.
    const head = this.rig.get('head');
    head.scale.set(HEAD * (1 - p.squash * 0.45), HEAD * (1 + p.squash), HEAD * (1 - p.squash * 0.2));
    if (this.act?.duck) head.scale.multiplyScalar(1 - this.act.duck * 0.6);
    // A wide-open mouth throws the head back as well as dropping the jaw.
    // The roar has a toss of the head of its own.
    head.rotation.x += Math.max(0, p.jaw - 0.3) * (0.3 - 0.14 * Math.min(1, mood.roar ?? 0));
    // It also comes forward off the neck, clear of the collar.
    head.position.set(this.headHome.x, this.headHome.y + Math.max(0, p.jaw - 0.3) * 0.03, this.headHome.z - Math.max(0, p.jaw - 0.3) * 0.09);
    head.rotation.z += p.cock;
    head.rotation.y += this.turned * 0.5;
    this.rig.get('neck').rotation.y += this.turned * 0.3;
    this.stars.visible = !!mood.stunned;
    this.stars.rotation.y = time * 3.5;
  }
}
