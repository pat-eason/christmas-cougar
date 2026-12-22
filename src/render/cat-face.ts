/**
 * The cougar's acting. A face pose is a handful of numbers; clips are keyframed
 * poses timed the way a PS2 platformer mascot would play them: a wind-up, a big
 * overshoot, a hold, then a settle. The eyes and brows are painted live from the
 * pose, and the muzzle, jaw, ears and skull are posed from it in cougar-model.ts.
 */
import * as THREE from 'three';
import { brush, ellipse, hex, INK, type FaceBounds } from './face';
import { EASES, type Ease } from './keys';

export interface FacePose {
  /** Upper lids: 0 shut, 0.6 sly, 1 open, 1.3 popping. */
  lid: number;
  /** Lower lids pushed up, for a smug or happy squint. */
  low: number;
  /** Size of the eyes. */
  size: number;
  /** Size of the pupil: 0.3 a startled pinprick, 1.5 huge and black. */
  dilate: number;
  /** Shape of the pupil: 0 round, 1 a needle slit. */
  slit: number;
  gx: number;
  gy: number;
  /** Height of each brow, and how hard it slants down towards the nose. */
  browL: number;
  browR: number;
  tiltL: number;
  tiltR: number;
  jaw: number;
  /** -1 a grimace, 1 an ear to ear grin. */
  grin: number;
  /** Lips drawn back off the teeth. */
  snarl: number;
  /** -1 flat, 1 pricked. */
  ears: number;
  /** Stretches the skull tall (positive) or squashes it flat. */
  squash: number;
  tongue: number;
  /** Head cocked to one side. */
  cock: number;
  /** 1 when the eyes have gone round in spirals. */
  spiral: number;
}

const REST: FacePose = {
  lid: 0.76, low: 0.1, size: 1, dilate: 0.95, slit: 0.7, gx: 0, gy: 0, browL: 0, browR: 0, tiltL: 0.4, tiltR: 0.4,
  jaw: 0, grin: 0.3, snarl: 0, ears: 0, squash: 0, tongue: 0, cock: 0, spiral: 0,
};

type Key = [time: number, pose: Partial<FacePose>, ease?: Ease];

interface Clip {
  keys: Key[];
  loop?: boolean;
}

const smug: Partial<FacePose> = { dilate: 0.95, slit: 0.7, lid: 0.62, low: 0.3, browR: 0.9, tiltR: -0.1, grin: 0.8, gx: 0.3 };
const hungry: Partial<FacePose> = { lid: 0.85, low: 0.25, dilate: 1.4, slit: 0.05, tiltL: 0.9, tiltR: 0.9, grin: 1, jaw: 0.28, snarl: 0.4, ears: 0.3 };
const shut: Partial<FacePose> = { lid: 0, low: 0.9 };

export const CLIPS = {
  /** Loafing about, thoroughly pleased with itself. */
  idle: {
    loop: true,
    keys: [
      [0, {}], [1.1, {}], [1.35, smug, 'over'], [2.5, smug], [2.8, {}], [3.5, { gx: -0.8, tiltL: 0.2, dilate: 1.3, slit: 0.3, lid: 0.8 }, 'out'], [4.2, { gx: -0.8, dilate: 1.3, slit: 0.3, lid: 0.8 }],
      [4.4, { gx: 0.7, dilate: 0.75, slit: 0.95 }, 'out'], [5.1, { gx: 0.7, dilate: 0.75, slit: 0.95 }], [5.6, { lid: 0.2, low: 0.6, grin: 0.7, snarl: 0.25 }, 'io'], [6.2, {}], [7, {}],
    ],
  },
  stalk: {
    loop: true,
    keys: [
      [0, { lid: 0.46, low: 0.35, dilate: 0.8, slit: 0.95, tiltL: 0.9, tiltR: 0.9, grin: 0.5, ears: -0.35 }],
      [0.9, { lid: 0.46, low: 0.35, dilate: 0.8, slit: 0.95, tiltL: 0.9, tiltR: 0.9, grin: 0.5, ears: -0.35, gx: -0.6 }, 'out'],
      [1.8, { lid: 0.75, low: 0.3, dilate: 1.45, slit: 0, tiltL: 1, tiltR: 1, grin: 0.8, snarl: 0.3, ears: -0.35, gx: 0.6 }, 'out'],
      [2.3, { lid: 0.46, low: 0.35, dilate: 0.8, slit: 0.95, tiltL: 0.9, tiltR: 0.9, tongue: 0.5, jaw: 0.12, ears: -0.35 }],
      [2.8, { lid: 0.46, low: 0.35, dilate: 0.8, slit: 0.95, tiltL: 0.9, tiltR: 0.9, grin: 0.5, ears: -0.35 }],
    ],
  },
  hunt: {
    loop: true,
    keys: [
      [0, { lid: 0.95, dilate: 0.9, slit: 0.9, tiltL: 0.85, tiltR: 0.85, jaw: 0.35, grin: 0.7, snarl: 0.4, ears: -0.6, tongue: 0.5 }],
      [0.22, { lid: 0.9, dilate: 0.75, slit: 1, tiltL: 1, tiltR: 1, jaw: 0.55, grin: 0.6, snarl: 0.5, ears: -0.7, tongue: 0.8, squash: 0.04 }],
      [0.44, { lid: 0.95, dilate: 0.9, slit: 0.9, tiltL: 0.85, tiltR: 0.85, jaw: 0.35, grin: 0.7, snarl: 0.4, ears: -0.6, tongue: 0.5 }],
    ],
  },
  sniff: {
    loop: true,
    keys: [
      [0, { ...shut, low: 0.3, browL: 0.5, browR: 0.5, tiltL: -0.3, tiltR: -0.3, ears: 1 }],
      [0.18, { lid: 0, browL: 0.7, browR: 0.7, tiltL: -0.3, tiltR: -0.3, ears: 1, snarl: 0.35, squash: 0.05 }, 'out'],
      [0.34, { lid: 0, browL: 0.5, browR: 0.5, tiltL: -0.3, tiltR: -0.3, ears: 1 }],
      [0.52, { lid: 0, browL: 0.7, browR: 0.7, tiltL: -0.3, tiltR: -0.3, ears: 1, snarl: 0.35, squash: 0.05 }, 'out'],
      [0.9, { lid: 1.15, size: 1.1, dilate: 1.4, slit: 0, browL: 1, browR: 0.3, tiltL: -0.2, tiltR: 0.2, ears: 1, grin: 0, gx: -0.9, cock: 0.2 }, 'over'],
      [1.7, { lid: 1.15, size: 1.1, dilate: 1.4, slit: 0, browL: 1, browR: 0.3, tiltL: -0.2, tiltR: 0.2, ears: 1, grin: 0, gx: -0.9, cock: 0.2 }],
      [2.1, { lid: 1.15, size: 1.1, dilate: 1.4, slit: 0, browL: 0.3, browR: 1, tiltL: 0.2, tiltR: -0.2, ears: 1, grin: 0, gx: 0.9, cock: -0.2 }, 'over'],
      [2.9, { lid: 1.15, size: 1.1, dilate: 1.4, slit: 0, browL: 0.3, browR: 1, tiltL: 0.2, tiltR: -0.2, ears: 1, grin: 0, gx: 0.9, cock: -0.2 }],
      [3.2, { ...shut, low: 0.3, browL: 0.5, browR: 0.5, ears: 1 }],
    ],
  },
  dizzy: {
    loop: true,
    keys: [
      [0, { spiral: 1, lid: 1.1, size: 1.15, browL: 0.9, browR: -0.4, tiltL: -0.6, tiltR: 0.3, jaw: 0.35, grin: -0.3, tongue: 1, ears: -0.4, cock: 0.3 }],
      [0.55, { spiral: 1, lid: 0.9, size: 1.2, browL: -0.4, browR: 0.9, tiltL: 0.3, tiltR: -0.6, jaw: 0.45, grin: -0.5, tongue: 1, ears: -0.7, cock: -0.3, squash: -0.07 }],
      [1.1, { spiral: 1, lid: 1.1, size: 1.15, browL: 0.9, browR: -0.4, tiltL: -0.6, tiltR: 0.3, jaw: 0.35, grin: -0.3, tongue: 1, ears: -0.4, cock: 0.3 }],
    ],
  },
  /** Gritted teeth while raking a door. */
  claw: {
    loop: true,
    keys: [
      [0, { lid: 0.5, low: 0.5, dilate: 0.75, slit: 1, tiltL: 1.1, tiltR: 1.1, snarl: 1, jaw: 0.14, grin: 0.4, ears: -0.8 }],
      [0.12, { lid: 0.4, low: 0.6, dilate: 0.65, slit: 1, tiltL: 1.2, tiltR: 1.2, snarl: 1, jaw: 0.22, grin: 0.2, ears: -0.9, squash: -0.05 }],
      [0.24, { lid: 0.5, low: 0.5, dilate: 0.75, slit: 1, tiltL: 1.1, tiltR: 1.1, snarl: 1, jaw: 0.14, grin: 0.4, ears: -0.8 }],
    ],
  },
  lick: {
    loop: true,
    keys: [
      [0, { ...shut, browL: 0.4, browR: 0.4, tiltL: -0.1, tiltR: -0.1, tongue: 0.4, jaw: 0.2, grin: 0.5 }],
      [0.45, { ...shut, browL: 0.6, browR: 0.6, tiltL: -0.1, tiltR: -0.1, tongue: 1, jaw: 0.3, grin: 0.5 }],
      [0.9, { ...shut, browL: 0.4, browR: 0.4, tiltL: -0.1, tiltR: -0.1, tongue: 0.4, jaw: 0.2, grin: 0.5 }],
    ],
  },

  /** Spotted one! The double take, eyes out on stalks, then the hungry grin. */
  take: {
    keys: [
      [0, {}],
      [0.1, { lid: 0.2, low: 0.6, browL: -0.6, browR: -0.6, squash: -0.17, ears: -0.5, grin: -0.2 }, 'out'],
      [0.24, { lid: 1.2, low: 0, size: 1.3, dilate: 0.28, slit: 0, browL: 1.5, browR: 1.5, tiltL: -0.4, tiltR: -0.4, jaw: 1, grin: 0, ears: 1, squash: 0.24 }, 'over'],
      [0.62, { lid: 1.2, low: 0, size: 1.25, dilate: 0.34, slit: 0, browL: 1.35, browR: 1.35, tiltL: -0.4, tiltR: -0.4, jaw: 1.05, grin: 0, ears: 1, squash: 0.18 }],
      [0.8, { ...hungry, squash: -0.1 }, 'in'],
      [0.95, { ...hungry, squash: 0.05, tongue: 0.7 }, 'over'],
      [1.6, hungry],
    ],
  },
  roar: {
    keys: [
      [0, {}],
      [0.16, { lid: 0.15, low: 0.7, tiltL: 1.2, tiltR: 1.2, browL: -0.5, browR: -0.5, grin: -0.4, squash: -0.18, ears: -0.6 }, 'out'],
      [0.32, { lid: 0.7, size: 1.15, dilate: 0.55, slit: 0.95, tiltL: 1.3, tiltR: 1.3, jaw: 1.25, snarl: 1, grin: 0.5, ears: -1, squash: 0.2, tongue: 0.4 }, 'over'],
      [0.55, { lid: 0.45, size: 1.1, dilate: 0.6, slit: 0.95, tiltL: 1.3, tiltR: 1.3, jaw: 1.05, snarl: 1, grin: 0.4, ears: -1, squash: 0.1, tongue: 0.7, cock: 0.08 }],
      [0.75, { lid: 0.6, size: 1.15, dilate: 0.55, slit: 0.95, tiltL: 1.3, tiltR: 1.3, jaw: 1.2, snarl: 1, grin: 0.5, ears: -1, squash: 0.16, tongue: 0.4, cock: -0.08 }],
      [0.95, { lid: 0.45, size: 1.1, dilate: 0.6, slit: 0.95, tiltL: 1.3, tiltR: 1.3, jaw: 1.05, snarl: 1, grin: 0.4, ears: -1, squash: 0.1, tongue: 0.7, cock: 0.08 }],
      [1.2, { lid: 0.55, size: 1.1, dilate: 0.6, slit: 0.95, tiltL: 1.3, tiltR: 1.3, jaw: 1.2, snarl: 1, grin: 0.5, ears: -1, squash: 0.16, tongue: 0.4 }],
      [1.42, { ...smug, squash: -0.1 }, 'in'],
      [1.8, smug, 'over'],
    ],
  },
  pounce: {
    keys: [
      [0, { lid: 0.3, low: 0.6, tiltL: 1.2, tiltR: 1.2, squash: -0.15, ears: -0.5 }],
      [0.12, { lid: 1.05, size: 1.2, dilate: 1.5, slit: 0, tiltL: 1.2, tiltR: 1.2, jaw: 1.2, grin: 1, snarl: 0.9, ears: -0.9, squash: 0.18, tongue: 0.8 }, 'over'],
      [0.6, { lid: 1, size: 1.15, dilate: 1.45, slit: 0, tiltL: 1.2, tiltR: 1.2, jaw: 1.1, grin: 1, snarl: 0.8, ears: -0.9, tongue: 0.8 }],
    ],
  },
  /** Job done: a wheezy little chuckle. */
  gloat: {
    keys: [
      [0, {}],
      [0.2, { ...shut, browL: 0.8, browR: 0.8, tiltL: -0.3, tiltR: -0.3, grin: 1, jaw: 0.45, snarl: 0.3, squash: 0.12 }, 'over'],
      [0.34, { ...shut, browL: 0.5, browR: 0.5, grin: 1, jaw: 0.2, snarl: 0.3, squash: -0.09 }],
      [0.48, { ...shut, browL: 0.9, browR: 0.9, grin: 1, jaw: 0.45, snarl: 0.3, squash: 0.1 }],
      [0.62, { ...shut, browL: 0.5, browR: 0.5, grin: 1, jaw: 0.2, snarl: 0.3, squash: -0.09 }],
      [0.76, { ...shut, browL: 0.9, browR: 0.9, grin: 1, jaw: 0.45, snarl: 0.3, squash: 0.1 }],
      [1.2, { ...smug, tongue: 0.9, jaw: 0.18, browL: -0.1, browR: 1.3 }, 'over'],
      [2.1, { ...smug, browR: 1.2 }],
    ],
  },
  /** Coming round: a rattle of the head and an affronted scowl. */
  shake: {
    keys: [
      [0, { spiral: 1, lid: 1, jaw: 0.3, tongue: 0.8, cock: 0.3 }],
      [0.1, { ...shut, cock: -0.4, jaw: 0.2 }],
      [0.2, { ...shut, cock: 0.4, jaw: 0.2 }],
      [0.3, { ...shut, cock: -0.3 }],
      [0.4, { ...shut, cock: 0.2 }],
      [0.55, { dilate: 0.4, slit: 0.6, lid: 0.55, low: 0.4, tiltL: 1.3, tiltR: 1.3, browL: -0.3, browR: -0.3, grin: -0.8, snarl: 0.5, ears: -0.6 }, 'over'],
      [1.3, { dilate: 0.6, slit: 0.9, lid: 0.55, low: 0.4, tiltL: 1.3, tiltR: 1.3, browL: -0.3, browR: -0.3, grin: -0.8, snarl: 0.5, ears: -0.6 }],
    ],
  },
} satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;

const FIELDS = Object.keys(REST) as (keyof FacePose)[];

function sample(clip: Clip, time: number, out: FacePose): void {
  const { keys } = clip;
  const end = keys[keys.length - 1][0];
  const t = clip.loop ? time % end : Math.min(time, end);
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < t) i++;
  const [t0, a] = keys[i - 1];
  const [t1, b, ease = 'io'] = keys[i];
  const k = EASES[ease](THREE.MathUtils.clamp((t - t0) / (t1 - t0 || 1), 0, 1));
  for (const field of FIELDS) {
    const from = a[field] ?? REST[field];
    out[field] = from + ((b[field] ?? REST[field]) - from) * k;
  }
}

/** What the eyes react to on their own, on top of whatever is being acted. */
export interface Senses {
  /** 0 pitch dark, 1 standing under a lamp. */
  light?: number;
  /** Where the prey is, -1..1 across and up, or null when there is none in view. */
  look?: { x: number; y: number } | null;
}

/** A value that overshoots and wobbles into place, as pupils and eyeballs do. */
class Bounce {
  private speed = 0;
  constructor(private value: number, private readonly stiffness: number, private readonly damping: number) {}
  step(goal: number, dt: number): number {
    this.speed += ((goal - this.value) * this.stiffness - this.speed * this.damping) * dt;
    this.value += this.speed * dt;
    return this.value;
  }
}

/** Plays a looping clip for what the cougar is doing, with one-off reactions on top. */
export class Actor {
  private readonly pose: FacePose = { ...REST };
  private readonly target: FacePose = { ...REST };
  private readonly shown: FacePose = { ...REST };
  private readonly dilate = new Bounce(REST.dilate, 320, 17);
  private readonly slit = new Bounce(REST.slit, 260, 19);
  private readonly gx = new Bounce(0, 700, 36);
  private readonly gy = new Bounce(0, 700, 36);
  private base: ClipName = 'idle';
  private baseTime = 0;
  private shot: ClipName | null = null;
  private shotTime = 0;
  private blink = 3;
  private light = 0.45;
  private dazzled = 0;
  private dart = { x: 0, y: 0, wait: 1 };

  loop(name: ClipName): void {
    if (name === this.base) return;
    this.base = name;
    this.baseTime = 0;
  }

  play(name: ClipName): void {
    this.shot = name;
    this.shotTime = 0;
  }

  step(dt: number, senses: Senses = {}): FacePose {
    this.baseTime += dt;
    this.shotTime += dt;
    if (this.shot) {
      const clip: Clip = CLIPS[this.shot];
      if (this.shotTime > clip.keys[clip.keys.length - 1][0]) this.shot = null;
    }
    if (this.shot) sample(CLIPS[this.shot], this.shotTime, this.target);
    else sample(CLIPS[this.base], this.baseTime, this.target);
    // A short blend hides the join between clips without softening the snaps.
    const blend = 1 - Math.exp(-26 * dt);
    for (const field of FIELDS) this.pose[field] += (this.target[field] - this.pose[field]) * blend;
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.8 + Math.random() * 3.5;

    const out = Object.assign(this.shown, this.pose);
    const light = senses.light ?? 0.45;
    // Someone hit the switch: wince.
    if (light - this.light > 0.22) this.dazzled = 0.5;
    this.light = light;
    this.dazzled = Math.max(0, this.dazzled - dt);
    out.lid *= 1 - Math.min(0.55, this.dazzled * 1.6);

    // Wide in the dark, thin under a lamp, with a little restless flutter.
    const flutter = Math.sin(this.baseTime * 7.3) * 0.018 + Math.sin(this.baseTime * 2.1) * 0.03;
    const wide = this.pose.dilate * THREE.MathUtils.lerp(1.22, 0.74, light) * (this.dazzled > 0 ? 0.55 : 1) + flutter;
    out.dilate = Math.max(0.2, this.dilate.step(wide, dt));
    out.slit = THREE.MathUtils.clamp(this.slit.step(this.pose.slit + (light - 0.45) * 0.4, dt), 0, 1);

    // Eyes flick about rather than glide, and lock on to anything worth eating.
    this.dart.wait -= dt;
    if (this.dart.wait < 0) this.dart = { x: (Math.random() - 0.5) * 0.7, y: (Math.random() - 0.5) * 0.5, wait: 0.5 + Math.random() * 1.6 };
    const look = senses.look;
    out.gx = THREE.MathUtils.clamp(this.gx.step(look ? look.x : this.pose.gx + this.dart.x, dt), -1.1, 1.1);
    out.gy = THREE.MathUtils.clamp(this.gy.step(look ? look.y : this.pose.gy + this.dart.y, dt), -1, 1);
    return out;
  }

  /** How shut the eyes are from blinking, 0..1. */
  get blinking(): number {
    return this.blink < 0 ? Math.sin((-this.blink / 0.13) * Math.PI) : 0;
  }
}

/* -------------------------------------------------------------- the artwork */

export const CAT_FACE: FaceBounds = { x0: -0.225, x1: 0.225, y0: 0.86, y1: 1.135 };

/** Repaints the eyes and brows whenever the pose has visibly changed. */
export class CatEyes {
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private stamp = '';

  constructor(private readonly iris: number, private readonly fur: number) {
    const s = 760;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((CAT_FACE.x1 - CAT_FACE.x0) * s);
    canvas.height = Math.round((CAT_FACE.y1 - CAT_FACE.y0) * s);
    this.g = canvas.getContext('2d')!;
    this.g.setTransform(s, 0, 0, -s, -CAT_FACE.x0 * s, CAT_FACE.y1 * s);
    this.g.lineCap = this.g.lineJoin = 'round';
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.anisotropy = 4;
  }

  paint(p: FacePose, blink: number, time: number): void {
    const lid = Math.max(0, p.lid * (1 - blink));
    const stamp = [lid, p.low, p.size, p.dilate, p.slit, p.gx, p.gy, p.browL, p.browR, p.tiltL, p.tiltR, p.spiral]
      .map((v) => Math.round(v * 40)).join() + (p.spiral > 0.5 ? Math.floor(time * 30) : '');
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    const g = this.g;
    g.clearRect(CAT_FACE.x0, CAT_FACE.y0, CAT_FACE.x1 - CAT_FACE.x0, CAT_FACE.y1 - CAT_FACE.y0);
    const dark = hex(this.fur, 0.3);
    // Screen right is the cougar's left, so the two sides swap here.
    for (const side of [-1, 1]) {
      const brow = side < 0 ? p.browR : p.browL;
      const tilt = side < 0 ? p.tiltR : p.tiltL;
      const k = p.size * 1.14;
      const cx = side * 0.092;
      const cy = 0.984;

      // Pale fur under the eye and the tear line beside the muzzle.
      g.fillStyle = 'rgba(255,240,214,0.6)';
      ellipse(g, cx, cy - 0.03 * k, 0.062 * k, 0.026 * k, side * 0.25);
      g.fill();
      g.fillStyle = dark;
      brush(g, [cx - side * 0.052 * k, cy - 0.02], [side * 0.044, 0.93], [side * 0.072, 0.884], 0.0072);

      const inner: [number, number] = [cx - side * 0.063 * k, cy - 0.012 * k];
      const outer: [number, number] = [cx + side * 0.068 * k, cy + 0.02 * k];
      // How high the upper lid arches; a scowl drags its inner half down.
      const top = (lid * 0.094 - 0.014) * k;
      const floor = (0.052 - p.low * 0.05) * k;
      const c1: [number, number] = [cx - side * 0.048 * k, cy + Math.max(-0.01, top - tilt * 0.03 * k)];
      const c2: [number, number] = [cx + side * 0.032 * k, cy + top + 0.012 * k];
      const c3: [number, number] = [cx + side * 0.006 * k, cy - floor * 1.15];
      const almond = () => {
        g.beginPath();
        g.moveTo(...inner);
        g.bezierCurveTo(...c1, ...c2, ...outer);
        g.quadraticCurveTo(...c3, ...inner);
      };

      if (lid > 0.08 && top + floor > 0.014) {
        // A heavy lid of darker fur above the eye gives it depth.
        g.fillStyle = hex(this.fur, 0.66);
        g.beginPath();
        g.moveTo(...inner);
        g.bezierCurveTo(c1[0], c1[1] + 0.026, c2[0], c2[1] + 0.026, ...outer);
        g.bezierCurveTo(...c2, ...c1, ...inner);
        g.fill();

        g.save();
        almond();
        g.fillStyle = '#fffaee';
        g.fill();
        g.clip();
        const ix = cx - side * 0.004 + p.gx * 0.022 * k;
        const iy = cy + 0.004 + p.gy * 0.016 * k;
        const ir = 0.0365 * k;
        if (p.spiral > 0.5) {
          g.strokeStyle = INK;
          g.lineWidth = 0.0062;
          g.beginPath();
          for (let i = 0; i < 80; i++) {
            const a = (i / 80) * Math.PI * 5.5 * side + time * 9 * side;
            const r = 0.002 + (i / 80) * 0.046 * k;
            if (i) g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            else g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          }
          g.stroke();
        } else {
          const shade = g.createLinearGradient(0, iy + ir, 0, iy - ir);
          shade.addColorStop(0, hex(this.iris, 0.5));
          shade.addColorStop(0.5, hex(this.iris, 0.98));
          shade.addColorStop(1, hex(this.iris, 1.5));
          ellipse(g, ix, iy, ir, ir * 1.04);
          g.fillStyle = shade;
          g.fill();
          g.strokeStyle = hex(this.iris, 0.3);
          g.lineWidth = 0.0055;
          g.stroke();
          // The pupil: round and huge when excited, a needle when it means it.
          const r = ir * 0.66 * p.dilate;
          const wide = r * THREE.MathUtils.lerp(1, 0.24, p.slit);
          const tall = Math.min(ir * 0.96, r * THREE.MathUtils.lerp(1, 1.6, p.slit));
          g.fillStyle = '#100a12';
          ellipse(g, ix, iy, wide, tall);
          g.fill();
          // Catchlights stay put while the eye moves under them.
          g.fillStyle = '#ffffff';
          ellipse(g, ix + ir * 0.36, iy + ir * 0.4, ir * 0.27, ir * 0.3, -0.4);
          g.fill();
          ellipse(g, ix - ir * 0.42, iy - ir * 0.44, ir * 0.11, ir * 0.11);
          g.fill();
        }
        // Shadow cast by the upper lid.
        g.fillStyle = 'rgba(70,40,90,0.28)';
        g.beginPath();
        g.moveTo(...inner);
        g.bezierCurveTo(...c1, ...c2, ...outer);
        g.bezierCurveTo(c2[0], c2[1] - 0.026, c1[0], c1[1] - 0.026, ...inner);
        g.fill();
        g.restore();

        g.strokeStyle = INK;
        g.fillStyle = INK;
        g.lineWidth = 0.0118;
        g.beginPath();
        g.moveTo(...inner);
        g.bezierCurveTo(...c1, ...c2, ...outer);
        g.stroke();
        brush(g, inner, c3, outer, 0.0038);
      } else {
        // Shut: a smiling arch when the lower lids are up, else a lowered curve.
        g.fillStyle = INK;
        brush(g, inner, [cx, cy + (p.low > 0.5 ? 0.056 : -0.044) * k], outer, 0.0112);
      }
      // A flick of liner past the corner.
      g.fillStyle = INK;
      brush(g, [outer[0] - side * 0.012, outer[1]], [outer[0] + side * 0.014, outer[1] - 0.002], [outer[0] + side * 0.034, outer[1] - 0.026], 0.0068);

      // The brow: a dark wedge of fur that does most of the talking.
      const lift = brow * 0.026 + (p.size - 1) * 0.07;
      g.fillStyle = dark;
      brush(g,
        [side * 0.026, 1.058 + lift - tilt * 0.032],
        [side * 0.09, 1.094 + lift * 1.15],
        [side * 0.168, 1.07 + lift * 0.8 + tilt * 0.012],
        0.0135);
    }
    this.texture.needsUpdate = true;
  }
}
