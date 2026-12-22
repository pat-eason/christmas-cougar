/** Collects shapes and merges them into one mesh per texture. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { material, type MaterialOptions } from './material';
import type { Piece } from './models';
import { textureFits, textureMetres, type TextureKey } from './textures';

interface Bucket {
  position: number[];
  normal: number[];
  uv: number[];
  vcolor: number[];
  index: number[];
}

/** Surfaces that make their own light. */
const SELF_LIT: Record<string, number> = { glow: 1, screen: 0.85 };

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const color = new THREE.Color();
const normalMatrix = new THREE.Matrix3();

export const SPHERE = new THREE.SphereGeometry(0.5, 18, 12);
export const BALL = new THREE.SphereGeometry(0.5, 10, 8);
export const CONE = new THREE.ConeGeometry(0.5, 1, 14);
export const CYLINDER = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
export const TORUS = new THREE.TorusGeometry(0.5, 0.09, 8, 20);

const rounded = new Map<string, THREE.BufferGeometry>();

function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${r.toFixed(3)}`;
  let g = rounded.get(key);
  if (!g) rounded.set(key, (g = new RoundedBoxGeometry(w, h, d, 2, r)));
  return g;
}

/** How to dress one material of a modelled piece. */
export interface Finish {
  key: TextureKey;
  tint: THREE.ColorRepresentation;
}

export interface ShapeOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  /** Scales the top relative to the bottom, for a cartoon flare or pinch. */
  taper?: number;
}

export class Batch {
  private buckets = new Map<TextureKey, Bucket>();
  private matrix = new THREE.Matrix4();

  /** Positions added after this call are relative to the given origin and heading. */
  at(x = 0, y = 0, z = 0, yaw = 0): this {
    this.matrix.makeRotationY(yaw).setPosition(x, y, z);
    return this;
  }

  private bucket(key: TextureKey): Bucket {
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { position: [], normal: [], uv: [], vcolor: [], index: [] }));
    return b;
  }

  private push(b: Bucket, p: THREE.Vector3, normal: THREE.Vector3, size: number, c: THREE.Color, uv?: [number, number]): void {
    b.position.push(p.x, p.y, p.z);
    b.normal.push(normal.x, normal.y, normal.z);
    // Project the texture along whichever axis the surface mostly faces.
    const ax = Math.abs(normal.x);
    const ay = Math.abs(normal.y);
    const az = Math.abs(normal.z);
    const [u, w] = ay > ax && ay > az ? [p.x, p.z] : ax > az ? [p.z, p.y] : [p.x, p.y];
    if (uv) b.uv.push(uv[0], uv[1]);
    else b.uv.push(u / size, w / size);
    b.vcolor.push(c.r, c.g, c.b);
  }

  /** Four corners, counter-clockwise from the front. A list of tints shades them individually. */
  quad(corners: [number, number, number][], tint: THREE.ColorRepresentation | number[] = 0xffffff, key: TextureKey = 'white'): this {
    const b = this.bucket(key);
    const start = b.position.length / 3;
    const world = corners.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(this.matrix));
    n.subVectors(world[1], world[0]).cross(v.subVectors(world[2], world[0])).normalize();
    const size = textureMetres(key);
    world.forEach((p, i) => this.push(b, p, n, size, color.set(Array.isArray(tint) ? tint[i] : tint)));
    b.index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    return this;
  }

  /** Any geometry, transformed by `local` and then by the current origin. Smooth normals are kept. */
  add(geometry: THREE.BufferGeometry, local: THREE.Matrix4, tint: THREE.ColorRepresentation = 0xffffff,
    key: TextureKey = 'white', taper = 1, gltfUV = false): this {
    const b = this.bucket(key);
    const start = b.position.length / 3;
    const size = textureMetres(key);
    const pos = geometry.getAttribute('position');
    const nor = geometry.getAttribute('normal');
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const full = this.matrix.clone().multiply(local);
    normalMatrix.getNormalMatrix(full);
    color.set(tint);
    const own = geometry.getAttribute('color');
    const uv = textureFits(key) ? geometry.getAttribute('uv') : undefined;
    const mixed = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (taper !== 1) {
        const k = 1 + (taper - 1) * ((v.y - min.y) / (max.y - min.y || 1));
        v.x *= k;
        v.z *= k;
      }
      v.applyMatrix4(full);
      n.applyMatrix3(normalMatrix).normalize();
      // glTF puts v = 0 at the top of an image; canvas textures put it at the bottom.
      const at: [number, number] | undefined = uv ? [uv.getX(i), gltfUV ? 1 - uv.getY(i) : uv.getY(i)] : undefined;
      if (own) mixed.setRGB(own.getX(i) * color.r, own.getY(i) * color.g, own.getZ(i) * color.b);
      this.push(b, v, n, size, own ? mixed : color, at);
    }
    if (geometry.index) for (const i of geometry.index.array) b.index.push(start + i);
    else for (let i = 0; i < pos.count; i++) b.index.push(start + i);
    return this;
  }

  /**
   * A modelled piece (see models.ts), standing at x/y/z relative to the origin.
   * `as` can re-texture or tint a part, or drop it by returning null.
   */
  model(pieces: readonly Piece[], x = 0, y = 0, z = 0, yaw = 0, scale = 1,
    as?: (key: string) => TextureKey | Finish | null): this {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw),
      new THREE.Vector3(scale, scale, scale),
    );
    for (const piece of pieces) {
      const finish = as ? as(piece.key) : piece.key;
      if (!finish) continue;
      if (typeof finish === 'string') this.add(piece.geometry, local, 0xffffff, finish, 1, true);
      else this.add(piece.geometry, local, finish.tint, finish.key, 1, true);
    }
    return this;
  }

  /** A box with softened edges, centred on x/z with its bottom at y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, tint: THREE.ColorRepresentation = 0xffffff,
    key: TextureKey = 'white', options: ShapeOptions & { r?: number } = {}): this {
    const small = Math.min(w, h, d);
    const r = options.r ?? (small < 0.035 ? 0 : Math.min(0.06, small * 0.32));
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + h / 2, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(options.rx ?? 0, options.ry ?? 0, options.rz ?? 0)),
      new THREE.Vector3(1, 1, 1),
    );
    if (r <= 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      this.add(g, local, tint, key, options.taper);
      g.dispose();
      return this;
    }
    return this.add(roundedBox(w, h, d, r), local, tint, key, options.taper);
  }

  /** A unit primitive (diameter 1) stretched to the given size and centred on x/y/z. */
  shape(geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    tint: THREE.ColorRepresentation = 0xffffff, key: TextureKey = 'white', options: ShapeOptions = {}): this {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(options.rx ?? 0, options.ry ?? 0, options.rz ?? 0)),
      new THREE.Vector3(sx, sy, sz),
    );
    return this.add(geometry, local, tint, key, options.taper);
  }

  /** A surface of revolution from [radius, height] pairs, listed bottom to top. */
  lathe(x: number, y: number, z: number, profile: [number, number][], tint: THREE.ColorRepresentation = 0xffffff,
    key: TextureKey = 'white', segments = 16): this {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments);
    this.add(g, new THREE.Matrix4().makeTranslation(x, y, z), tint, key);
    g.dispose();
    return this;
  }

  /** A round bar following a smooth curve through the points. */
  tube(points: [number, number, number][], radius: number, tint: THREE.ColorRepresentation = 0xffffff, key: TextureKey = 'white', sides = 8): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, Math.max(4, points.length * 8), radius, sides);
    this.add(g, new THREE.Matrix4(), tint, key);
    g.dispose();
    return this;
  }

  get empty(): boolean {
    return this.buckets.size === 0;
  }

  build(options: MaterialOptions = {}): THREE.Group {
    const group = new THREE.Group();
    for (const [key, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('vcolor', new THREE.Float32BufferAttribute(b.vcolor, 3));
      g.setIndex(b.index);
      const emissive = Math.max(options.emissive ?? 0, SELF_LIT[key] ?? 0);
      group.add(new THREE.Mesh(g, material(key, { ...options, emissive })));
    }
    return group;
  }
}

/** Frees the geometry of a group built by Batch. Materials are shared and kept. */
export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) o.geometry.dispose();
    if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
  });
}
