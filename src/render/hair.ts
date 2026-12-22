/**
 * Hair that moves. Each style is a sculpted mesh from Blender with a few short
 * strands threaded through its loose ends. The strands are simulated as weights
 * on springs, in world space, and the mesh follows them: it trails when its
 * owner runs, swings when they turn or stop, hangs when they lean and streams
 * in the wind. Under a hat, everything above the brim is tucked inside it.
 */
import * as THREE from 'three';
import { Batch, type Finish } from './batch';
import { material, type MaterialOptions } from './material';
import { model } from './models';
import { breeze } from './wind';
import { BODY_ORDER, INK_ORDER, type V3 } from './rig';

interface Strand {
  /** From the fixed root to the free tip, in model space. */
  points: V3[];
  /** How quickly it springs back, and how soon it settles. */
  stiff: number;
  damp: number;
  /** How far from the line hair still belongs to it. */
  reach: number;
}

interface Piece {
  model: string;
  strands: Strand[];
  /** Tails hang from below a hat, not through it. */
  lower?: number;
}

const both = (points: V3[]): V3[][] => [points, points.map(([x, y, z]) => [-x, y, z])];
const strands = (stiff: number, damp: number, reach: number, ...lines: V3[][]): Strand[] => lines.map((points) => ({ points, stiff, damp, reach }));

const FRINGE: V3[] = [[0, 1.295, -0.13], [0, 1.25, -0.222], [0, 1.165, -0.236]];

export const STYLES: Record<string, Piece[]> = {
  'Crew cut': [{ model: 'hairCrew', strands: [] }],
  'Side part': [{ model: 'hairSide', strands: strands(300, 11, 0.1, [[-0.06, 1.33, -0.16], [0.08, 1.335, -0.2], [0.2, 1.24, -0.15]]) }],
  Shaggy: [{
    model: 'hairShaggy',
    strands: [
      ...strands(230, 10, 0.13, FRINGE),
      ...strands(150, 8, 0.16, ...both([[0.25, 1.12, 0.0], [0.29, 1.0, 0.02], [0.315, 0.9, 0.04]]), ...both([[0.12, 1.08, 0.25], [0.15, 0.97, 0.28], [0.18, 0.88, 0.3]])),
      ...strands(200, 8, 0.12, [[0, 1.31, 0.02], [0.01, 1.36, 0.03], [0.02, 1.41, 0.05]]),
    ],
  }],
  'Mid length': [{
    model: 'hairMid',
    strands: [
      ...strands(260, 11, 0.12, FRINGE),
      ...strands(110, 7, 0.17, ...both([[0.262, 1.14, -0.05], [0.285, 1.02, -0.055], [0.245, 0.9, -0.08]]),
        ...both([[0.2, 1.12, 0.19], [0.22, 1.0, 0.21], [0.18, 0.89, 0.17]]), [[0, 1.12, 0.27], [0, 1.0, 0.29], [0, 0.89, 0.23]]),
    ],
  }],
  Curly: [{
    model: 'hairCurly',
    strands: [
      ...strands(190, 6, 0.22, [[0, 1.22, 0.02], [0, 1.3, 0.03], [0, 1.4, 0.04]]),
      ...strands(150, 5.5, 0.17, ...both([[0.2, 1.17, 0.02], [0.28, 1.1, 0.03], [0.31, 0.97, 0.04]]), [[0, 1.14, 0.2], [0, 1.06, 0.29], [0, 0.93, 0.31]]),
      ...strands(210, 7, 0.11, ...both([[0.16, 1.27, -0.12], [0.2, 1.22, -0.16], [0.21, 1.12, -0.18]])),
    ],
  }],
  Long: [{
    model: 'hairLong',
    strands: [
      ...strands(280, 11, 0.1, FRINGE),
      ...strands(48, 4.6, 0.15, ...both([[0.262, 1.08, -0.06], [0.262, 0.95, -0.06], [0.235, 0.82, -0.09], [0.2, 0.68, -0.12]]),
        ...both([[0.2, 1.06, 0.17], [0.19, 0.92, 0.19], [0.17, 0.77, 0.18], [0.14, 0.61, 0.17]]), [[0, 1.06, 0.27], [0, 0.92, 0.27], [0, 0.77, 0.235], [0, 0.6, 0.216]]),
    ],
  }],
  Ponytail: [
    { model: 'hairPony', strands: strands(280, 11, 0.1, FRINGE) },
    { model: 'tailPony', lower: 0.155, strands: strands(58, 4.2, 0.4, [[0, 1.22, 0.24], [0, 1.24, 0.34], [0, 1.1, 0.4], [0, 0.95, 0.387], [0, 0.8, 0.362]]) },
  ],
  Pigtails: [
    { model: 'hairPig', strands: strands(280, 11, 0.12, FRINGE) },
    ...(['R', 'L'] as const).map((n, i) => ({
      model: `tailPig${n}`, lower: 0.07, strands: strands(75, 4.6, 0.4, both([[0.255, 1.163, 0.045], [0.35, 1.13, 0.045], [0.385, 1.0, 0.043], [0.41, 0.85, 0.035]])[i]),
    })),
  ],
  Braids: [
    { model: 'hairBraid', strands: strands(280, 11, 0.12, FRINGE) },
    ...(['R', 'L'] as const).map((n, i) => ({
      model: `tailBraid${n}`, lower: 0.02, strands: strands(44, 3.8, 0.4, both([[0.235, 1.065, 0.06], [0.27, 0.98, 0.05], [0.268, 0.87, 0.02], [0.25, 0.76, -0.022], [0.236, 0.665, -0.05], [0.236, 0.57, -0.06]])[i]),
    })),
  ],
};

/** The inside of the caps and beanies: the brim's plane, and the crown over it. */
const BRIM = { y: 1.194, z: 0.022, slope: 0.22, rx: 0.216, rz: 0.206, rise: 0.112 };

/** Squeezes hair into a hat, letting it spread again gradually below the band. */
function tuck(p: THREE.Vector3): void {
  const dz = p.z - BRIM.z;
  const h = p.y - (BRIM.y - dz * BRIM.slope);
  const free = THREE.MathUtils.smoothstep(-h, 0.045, 0.27);
  const crown = h > 0 ? Math.sqrt(Math.max(0.02, 1 - (h / BRIM.rise) ** 2)) : 1;
  // Never so tight that it sinks into the head.
  const head = Math.sqrt(Math.max(0.02, 1 - ((p.y - 1.07) / 0.228) ** 2));
  const q = Math.hypot(p.x / Math.max(BRIM.rx * crown, 0.238 * head + 0.013), dz / Math.max(BRIM.rz * crown, 0.222 * head + 0.013));
  if (q > 1) {
    const k = THREE.MathUtils.lerp(1 / q, 1, free);
    p.x *= k;
    p.z = BRIM.z + dz * k;
  }
  if (h > BRIM.rise * 0.9) p.y -= h - BRIM.rise * 0.9;
}

interface Node {
  /** Where it would be if it were stiff: model space at rest, then the world now and last frame. */
  rest: THREE.Vector3;
  home: THREE.Vector3;
  was: THREE.Vector3;
  at: THREE.Vector3;
  v: THREE.Vector3;
  /** The state this frame started from. */
  at0: THREE.Vector3;
  v0: THREE.Vector3;
  long: number;
  /** Clearance from the skull and the body when at rest, which it may not go under. */
  skull: number;
  body: number;
}

interface Chain {
  nodes: Node[];
  bones: THREE.Bone[];
  stiff: number;
  damp: number;
}

const STEP = 1 / 120;
const GRAVITY = 9.8;
/** The furthest a weight may stray, as a share of the distance to its neighbour. */
const MOST = 0.42;
const SKULL = new THREE.Vector3(0, 1.07, 0.01);
const CHEST = new THREE.Vector3(0, 0.76, 0);
const HIPS = new THREE.Vector3(0, 0.46, 0);

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const air = new THREE.Vector3();
const hang = new THREE.Vector3();
const skull = new THREE.Vector3();
const low = new THREE.Vector3();
const high = new THREE.Vector3();
const spin = new THREE.Quaternion();
const back = new THREE.Quaternion();
const scale = new THREE.Vector3();
const seam = new THREE.Line3();

export class Hair {
  private readonly chains: Chain[] = [];
  /** Hangs from the head and holds the strands' bones. */
  private readonly holder: Follower;
  private pending = 0;
  private lastTime = Number.NaN;
  private time = 0;
  private wind = 0;
  private jump = true;

  /**
   * Call while the character still stands in its rest pose. `home` is where the
   * head bone sits in model space.
   */
  constructor(root: THREE.Group, head: THREE.Bone, home: THREE.Vector3, private readonly chest: THREE.Bone, private readonly hips: THREE.Bone,
    style: string, private readonly hat: boolean, finish: Record<string, Finish>, options: MaterialOptions) {
    this.holder = new Follower(() => this.settle());
    this.holder.position.copy(home).negate();
    head.add(this.holder);
    root.updateMatrixWorld(true);
    for (const piece of STYLES[style]) this.weave(root, piece, finish, options);
  }

  private weave(root: THREE.Group, piece: Piece, finish: Record<string, Finish>, options: MaterialOptions): void {
    const drop = this.hat ? piece.lower ?? 0 : 0;
    const still = new THREE.Bone();
    this.holder.add(still);
    const bones: THREE.Bone[] = [still];
    const lines: { points: THREE.Vector3[]; first: number; reach: number }[] = [];
    for (const s of piece.strands) {
      // Fringes and crowns held down by a hat cannot blow about.
      if (this.hat && s.points[0][1] > 1.19 && !piece.lower) continue;
      const points = s.points.map(([x, y, z]) => new THREE.Vector3(x, y - drop, z));
      const first = bones.length;
      const own: THREE.Bone[] = [];
      for (let i = 0; i < points.length - 1; i++) {
        const bone = new THREE.Bone();
        bone.position.copy(points[i]);
        if (i) bone.position.sub(points[i - 1]);
        (i ? own[i - 1] : this.holder).add(bone);
        own.push(bone);
      }
      bones.push(...own);
      lines.push({ points, first, reach: s.reach });
      this.chains.push({
        bones: own, stiff: s.stiff, damp: s.damp,
        nodes: points.map((rest, i) => ({
          rest, home: new THREE.Vector3(), was: new THREE.Vector3(), at: new THREE.Vector3(), v: new THREE.Vector3(), at0: new THREE.Vector3(), v0: new THREE.Vector3(),
          long: i ? rest.distanceTo(points[i - 1]) : 0,
          skull: Math.min(0.262, rest.distanceTo(SKULL)),
          body: Math.min(0.165, seam.set(CHEST, HIPS).closestPointToPoint(rest, true, a).distanceTo(rest)),
        })),
      });
    }
    this.holder.updateMatrixWorld();

    const group = new Batch().model(model(piece.model), 0, -drop, 0, 0, 1, (role) => finish[role]).build(options);
    const skeleton = new THREE.Skeleton(bones);
    for (const { geometry, material: flat } of [...group.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      this.weigh(geometry, lines, this.hat && !piece.lower);
      const key = keyOf(finish, flat, options);
      const mats = [material(key, { ...options, skinned: true }), material('white', { ...options, skinned: true, outline: true })];
      for (const [i, mat] of mats.entries()) {
        const mesh = new THREE.SkinnedMesh(geometry, mat);
        mesh.renderOrder = i ? INK_ORDER : BODY_ORDER;
        mesh.frustumCulled = false;
        if (!i) mesh.layers.enable(2);
        root.add(mesh);
        mesh.bind(skeleton, new THREE.Matrix4());
      }
    }
  }

  /** Ties every vertex to the strands near it, and tucks it under the hat. */
  private weigh(g: THREE.BufferGeometry, lines: { points: THREE.Vector3[]; first: number; reach: number }[], hat: boolean): void {
    const position = g.getAttribute('position') as THREE.BufferAttribute;
    const index = new Uint16Array(position.count * 4);
    const weight = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      a.fromBufferAttribute(position, i);
      const pull = new Map<number, number>();
      let total = 0;
      let nearest = 0;
      for (const { points, first, reach } of lines) {
        let best = Infinity;
        let along = 0;
        for (let k = 0; k < points.length - 1; k++) {
          const t = seam.set(points[k], points[k + 1]).closestPointToPointParameter(a, true);
          const d = seam.at(t, b).distanceTo(a);
          if (d < best) [best, along] = [d, k + t];
        }
        const near = Math.exp(-((best / (reach * 0.55)) ** 2));
        const held = 1 - THREE.MathUtils.smoothstep(best, reach * 0.75, reach * 1.35);
        nearest = Math.max(nearest, held);
        if (near < 0.002) continue;
        total += near;
        const k = Math.min(points.length - 2, Math.floor(along));
        const f = along - k;
        // Bends are spread either side of each joint, and fade in from the root.
        const mine = k === 0 ? THREE.MathUtils.smoothstep(f, 0, 0.7) : THREE.MathUtils.smoothstep(f, -0.45, 0.45);
        pull.set(first + k, (pull.get(first + k) ?? 0) + near * mine);
        const before = k === 0 ? 0 : first + k - 1;
        pull.set(before, (pull.get(before) ?? 0) + near * (1 - mine));
      }
      const top = [...pull].map(([bone, w]) => [bone, (w / Math.max(total, 1e-6)) * nearest] as [number, number]);
      const loose = top.reduce((n, [, w]) => n + w, 0);
      const fixed = top.find(([bone]) => bone === 0);
      if (fixed) fixed[1] += 1 - loose;
      else top.push([0, 1 - loose]);
      top.sort((m, n) => n[1] - m[1]).length = Math.min(4, top.length);
      const sum = top.reduce((n, [, w]) => n + w, 0);
      top.forEach(([bone, w], k) => {
        index[i * 4 + k] = bone;
        weight[i * 4 + k] = w / sum;
      });
      if (hat) {
        tuck(a);
        position.setXYZ(i, a.x, a.y, a.z);
      }
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  }

  /** Once a frame. The strands themselves move when the character's final pose is known. */
  tick(time: number, wind = 0): void {
    const dt = time - this.lastTime;
    this.lastTime = time;
    this.time = time;
    this.wind = wind;
    // A jump in time or place is a cut, not a movement.
    this.jump = !(dt >= 0 && dt < 0.25);
    this.pending = Math.min(dt > 0 ? dt : 0, 0.05);
    for (const { nodes } of this.chains) {
      for (const n of nodes) {
        n.was.copy(n.home);
        n.at0.copy(n.at);
        n.v0.copy(n.v);
      }
    }
  }

  /**
   * Runs as the head's place in the world is worked out. A frame may pose the
   * character more than once, so each time starts again from the last frame.
   */
  private settle(): void {
    if (!this.chains.length) return;
    const { holder } = this;
    holder.matrixWorld.decompose(a, spin, scale);
    if (scale.x < 0.01) return;
    back.copy(spin).invert();
    breeze(this.time, this.wind, air);
    skull.copy(SKULL).applyMatrix4(holder.matrixWorld);
    high.set(0, 0.06, 0).applyMatrix4(this.chest.matrixWorld);
    low.setFromMatrixPosition(this.hips.matrixWorld);
    // Gravity is already in the sculpt, so only its change of direction counts.
    hang.set(0, 1, 0).applyQuaternion(spin).add(b.set(0, -1, 0)).multiplyScalar(GRAVITY);
    const steps = Math.max(1, Math.round(this.pending / STEP));
    const dt = this.pending / steps;
    for (const chain of this.chains) {
      for (const n of chain.nodes) {
        n.home.copy(n.rest).applyMatrix4(holder.matrixWorld);
        if (this.jump || n.home.distanceToSquared(n.was) > 0.36) {
          n.was.copy(n.home);
          n.at0.copy(n.home);
          n.v0.set(0, 0, 0);
        }
        n.at.copy(n.at0);
        n.v.copy(n.v0);
      }
      if (dt > 0) for (let i = 1; i <= steps; i++) this.swing(chain, dt, i / steps);
      this.bend(chain);
    }
  }

  private swing({ nodes, stiff, damp }: Chain, dt: number, k: number): void {
    nodes[0].at.lerpVectors(nodes[0].was, nodes[0].home, k);
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i];
      const up = nodes[i - 1];
      const free = i / (nodes.length - 1);
      // Where it would hang from its neighbour if nothing were going on.
      a.subVectors(n.home, up.home).add(up.at);
      b.subVectors(a, n.at).multiplyScalar(stiff * (1.25 - free * 0.45));
      b.addScaledVector(hang, 0.8);
      // Dragged along by the head, and by the air it moves through.
      c.subVectors(n.home, n.was).divideScalar(Math.max(this.pending, 1e-4));
      b.addScaledVector(c.sub(n.v), damp);
      b.addScaledVector(c.subVectors(air, n.v), 1.3 * (0.5 + free * 0.5));
      n.v.addScaledVector(b, dt);
      n.v.clampLength(0, 14);
      n.at.addScaledVector(n.v, dt);
      // It gives, but never folds: this is a bob and a sway, not a flag.
      b.subVectors(n.at, a);
      if (b.length() > n.long * MOST) {
        b.setLength(n.long * MOST);
        n.at.addVectors(a, b);
        n.v.multiplyScalar(0.82);
      }
      this.keepOff(n, skull, n.skull * scale.x);
      seam.set(high, low).closestPointToPoint(n.at, true, c);
      this.keepOff(n, c, n.body * scale.x);
      b.subVectors(n.at, up.at);
      const long = b.length() || 1;
      n.at.copy(up.at).addScaledVector(b, (n.long * scale.y) / long);
    }
  }

  private keepOff(n: Node, centre: THREE.Vector3, room: number): void {
    a.subVectors(n.at, centre);
    const d = a.length();
    if (d >= room || d < 1e-5) return;
    a.divideScalar(d);
    n.at.addScaledVector(a, room - d);
    const into = n.v.dot(a);
    if (into < 0) n.v.addScaledVector(a, -into);
  }

  /** Points each bone at the next weight along. */
  private bend({ nodes, bones }: Chain): void {
    const world = spin.clone();
    for (let i = 0; i < bones.length; i++) {
      a.subVectors(nodes[i + 1].rest, nodes[i].rest).normalize();
      b.subVectors(nodes[i + 1].at, nodes[i].at).applyQuaternion(back.copy(world).invert());
      if (b.lengthSq() < 1e-10) continue;
      bones[i].quaternion.setFromUnitVectors(a, b.normalize());
      world.multiply(bones[i].quaternion);
    }
    back.copy(spin).invert();
  }
}

const keyOf = (finish: Record<string, Finish>, flat: THREE.Material, options: MaterialOptions) =>
  Object.values(finish).find((f) => material(f.key, { ...options, emissive: options.emissive ?? 0 }) === flat)?.key ?? 'white';

/** A group that tells someone the moment its own place in the world is known. */
class Follower extends THREE.Group {
  constructor(private readonly moved: () => void) {
    super();
  }

  override updateMatrixWorld(): void {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    else this.matrixWorld.copy(this.matrix);
    this.matrixWorldNeedsUpdate = false;
    this.moved();
    for (const child of this.children) child.updateMatrixWorld(true);
  }
}
