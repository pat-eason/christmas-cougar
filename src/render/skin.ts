/**
 * Fits a modelled body to its skeleton. The anatomy file describes each limb as
 * a chain of cross-sections with bone weights; every vertex borrows the weights
 * of the chains it lies closest to, and its texture wraps around the nearest.
 */
import * as THREE from 'three';
import anatomy from './anatomy.json';

export type Weights = Record<string, number>;

export interface Chain {
  name: string;
  /** -1 or 1 for a limb on one side of the body, 0 for the middle. */
  side: number;
  points: THREE.Vector3[];
  radii: number[];
  weights: Weights[];
}

interface Ring {
  p: number[];
  rx: number;
  rz?: number;
  w: Record<string, number | undefined>;
}

export function chainsFor(who: 'kid' | 'cougar', names: string[]): Chain[] {
  const table = anatomy[who] as unknown as Record<string, Ring[]>;
  return names.flatMap((name) => (anatomy.mirrored.includes(name) ? [-1, 1] : [0]).map((side) => ({
    name, side,
    points: table[name].map((r) => new THREE.Vector3((side || 1) * r.p[0], r.p[1], r.p[2])),
    radii: table[name].map((r) => (r.rx + (r.rz ?? r.rx)) / 2),
    weights: table[name].map((r) => Object.fromEntries(
      Object.entries(r.w).map(([bone, v]) => [bone.replace('?', side < 0 ? 'L' : 'R'), v!]))),
  })));
}

interface Frame {
  side: THREE.Vector3;
  other: THREE.Vector3;
  tangent: THREE.Vector3;
  start: number;
  length: number;
}

/** A steady frame for each segment, carried along the chain so wraps never twist. */
function frames(chain: Chain): Frame[] {
  const side = new THREE.Vector3();
  let start = 0;
  return chain.points.slice(1).map((b, i) => {
    const a = chain.points[i];
    const tangent = b.clone().sub(a);
    const length = tangent.length();
    tangent.normalize();
    if (i === 0) side.crossVectors(tangent, Math.abs(tangent.y) > 0.7 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
    side.addScaledVector(tangent, -side.dot(tangent)).normalize();
    const frame = { side: side.clone(), other: side.clone().cross(tangent).normalize(), tangent, start, length };
    start += length;
    return frame;
  });
}

export interface Nearest {
  chain: number;
  segment: number;
  t: number;
  /** Distance from the chain's surface; negative inside it. */
  distance: number;
}

export class Anatomy {
  private readonly frames: Frame[][];
  private readonly point = new THREE.Vector3();

  constructor(readonly chains: Chain[]) {
    this.frames = chains.map(frames);
  }

  private closest(p: THREE.Vector3, index: number): Nearest {
    const chain = this.chains[index];
    const best: Nearest = { chain: index, segment: 0, t: 0, distance: Infinity };
    this.frames[index].forEach((f, i) => {
      const a = chain.points[i];
      const t = THREE.MathUtils.clamp(this.point.subVectors(p, a).dot(f.tangent) / f.length, 0, 1);
      const reach = this.point.copy(a).addScaledVector(f.tangent, t * f.length).distanceTo(p);
      const distance = reach - THREE.MathUtils.lerp(chain.radii[i], chain.radii[i + 1], t);
      if (distance < best.distance) Object.assign(best, { segment: i, t, distance });
    });
    return best;
  }

  /** The bone weights at a point, and the chain it most belongs to. */
  weigh(p: THREE.Vector3): { weights: Weights; nearest: Nearest } {
    const all = this.chains.map((_, i) => this.closest(p, i));
    // A limb never drags the far side of the body with it.
    const own = all.map((n) => {
      const side = this.chains[n.chain].side;
      return side ? THREE.MathUtils.clamp((side * p.x + 0.018) / 0.036, 0, 1) : 1;
    });
    let low = Infinity;
    let nearest = all[0];
    all.forEach((n, i) => {
      if (own[i] > 0.4 && n.distance < low) {
        low = n.distance;
        nearest = n;
      }
    });
    const weights: Weights = {};
    all.forEach((n, i) => {
      const share = own[i] * Math.exp(-Math.max(0, n.distance - low) / 0.016);
      if (share < 0.02) return;
      const chain = this.chains[n.chain];
      const a = chain.weights[n.segment];
      const b = chain.weights[n.segment + 1];
      for (const [bone, v] of Object.entries(a)) weights[bone] = (weights[bone] ?? 0) + v * (1 - n.t) * share;
      for (const [bone, v] of Object.entries(b)) weights[bone] = (weights[bone] ?? 0) + v * n.t * share;
    });
    return { weights, nearest };
  }

  /** How many times a texture of this size goes around a chain. */
  around(index: number, size: number): number {
    return Math.max(1, Math.round((2 * Math.PI * Math.max(...this.chains[index].radii)) / size));
  }

  /** Texture coordinates for a point wrapped around one chain. */
  wrap(p: THREE.Vector3, index: number, size: number): [number, number] {
    const n = this.closest(p, index);
    const f = this.frames[index][n.segment];
    this.point.subVectors(p, this.chains[index].points[n.segment]);
    const angle = Math.atan2(this.point.dot(f.other), this.point.dot(f.side));
    const along = f.start + this.point.dot(f.tangent);
    return [(angle / (Math.PI * 2)) * this.around(index, size), along / size];
  }
}
