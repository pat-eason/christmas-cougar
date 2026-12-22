/**
 * Skinned characters: sculpted bodies from Blender weighted to a skeleton, plus
 * rigid features hung on individual bones. Everything is laid out in model space
 * with the character standing at the origin, facing -z.
 */
import * as THREE from 'three';
import { Batch, type Finish } from './batch';
import { material, type MaterialOptions } from './material';
import type { Piece } from './models';
import type { Anatomy, Weights } from './skin';
import { textureMetres, type TextureKey } from './textures';

export type V3 = [number, number, number];

/** Recolours a vertex in place, e.g. for a pale belly or a dark tail tip. */
export type Paint = (p: THREE.Vector3, n: THREE.Vector3, chain: string, color: THREE.Color) => void;

interface Skin {
  position: number[];
  normal: number[];
  uv: number[];
  vcolor: number[];
  skinIndex: number[];
  skinWeight: number[];
  index: number[];
}

const color = new THREE.Color();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Draw after the scenery: every ink line first, then the bodies over them. */
export const INK_ORDER = 1;
export const BODY_ORDER = 2;

export class Rig {
  readonly root = new THREE.Group();
  private readonly bones: THREE.Bone[] = [];
  private readonly byName = new Map<string, number>();
  private readonly home: THREE.Vector3[] = [];
  private readonly skins = new Map<TextureKey, Skin>();

  constructor(private readonly options: MaterialOptions, private readonly ink = true) {}

  bone(name: string, parent: string | null, p: V3): THREE.Bone {
    const bone = new THREE.Bone();
    bone.name = name;
    const at = new THREE.Vector3(...p);
    this.byName.set(name, this.bones.length);
    this.home.push(at);
    this.bones.push(bone);
    if (parent === null) {
      bone.position.copy(at);
      this.root.add(bone);
    } else {
      const i = this.byName.get(parent)!;
      bone.position.copy(at).sub(this.home[i]);
      this.bones[i].add(bone);
    }
    return bone;
  }

  get(name: string): THREE.Bone {
    return this.bones[this.byName.get(name)!];
  }

  private skin(key: TextureKey): Skin {
    let s = this.skins.get(key);
    if (!s) this.skins.set(key, (s = { position: [], normal: [], uv: [], vcolor: [], skinIndex: [], skinWeight: [], index: [] }));
    return s;
  }

  private weigh(s: Skin, w: Weights): void {
    const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = top.reduce((n, [, v]) => n + v, 0);
    for (let i = 0; i < 4; i++) {
      s.skinIndex.push(top[i] ? this.byName.get(top[i][0])! : 0);
      s.skinWeight.push(top[i] ? top[i][1] / total : 0);
    }
  }

  /**
   * A sculpted body part that bends with the skeleton. `dress` picks the
   * texture and colour for each of its materials.
   */
  flesh(pieces: readonly Piece[], anatomy: Anatomy, dress: (role: string) => Finish, paint?: Paint): this {
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const centre = new THREE.Vector3();
    const corner = new THREE.Vector3();
    for (const { geometry, key: role } of pieces) {
      const finish = dress(role);
      const s = this.skin(finish.key);
      const size = textureMetres(finish.key);
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const shade = geometry.getAttribute('color');
      const bound = Array.from({ length: position.count }, (_, i) => anatomy.weigh(p.fromBufferAttribute(position, i)));
      const index = geometry.index!.array;
      for (let t = 0; t < index.length; t += 3) {
        // One chain per triangle, so the texture never smears between limbs.
        centre.set(0, 0, 0);
        for (let k = 0; k < 3; k++) centre.add(corner.fromBufferAttribute(position, index[t + k]));
        const chain = anatomy.weigh(centre.divideScalar(3)).nearest.chain;
        const around = anatomy.around(chain, size);
        let first = 0;
        for (let k = 0; k < 3; k++) {
          const i = index[t + k];
          p.fromBufferAttribute(position, i);
          n.fromBufferAttribute(normal, i);
          let [u, v] = anatomy.wrap(p, chain, size);
          if (k === 0) first = u;
          else u -= Math.round((u - first) / around) * around;
          color.set(finish.tint);
          paint?.(p, n, anatomy.chains[bound[i].nearest.chain].name, color);
          s.index.push(s.position.length / 3);
          s.position.push(p.x, p.y, p.z);
          s.normal.push(n.x, n.y, n.z);
          s.uv.push(u, v);
          if (shade) s.vcolor.push(color.r * shade.getX(i), color.g * shade.getY(i), color.b * shade.getZ(i));
          else s.vcolor.push(color.r, color.g, color.b);
          this.weigh(s, bound[i].weights);
        }
      }
    }
    return this;
  }

  /**
   * Features that move rigidly with one bone. Build them in model space; the
   * returned group can be rotated about the bone, or about `pivot` if given.
   */
  part(bone: string, build: (b: Batch) => void, extra: MaterialOptions & { ink?: boolean; pivot?: V3 } = {}): THREE.Group {
    const home = this.home[this.byName.get(bone)!];
    const pivot = extra.pivot ? new THREE.Vector3(...extra.pivot) : home;
    const batch = new Batch().at(-pivot.x, -pivot.y, -pivot.z);
    build(batch);
    const { ink = this.ink, pivot: _unused, ...options } = extra;
    const group = batch.build({ ...this.options, ...options });
    for (const mesh of [...group.children] as THREE.Mesh[]) {
      mesh.renderOrder = BODY_ORDER;
      // Layer 2: what throws moving shadows.
      mesh.layers.enable(2);
      if (!ink) continue;
      const line = new THREE.Mesh(mesh.geometry, material('white', { ...this.options, outline: true }));
      line.renderOrder = INK_ORDER;
      group.add(line);
    }
    group.position.copy(pivot).sub(home);
    this.get(bone).add(group);
    return group;
  }

  /**
   * A painted sheet laid over a part of the body. The geometry is in model
   * space; call the returned function to swap the artwork.
   */
  decal(bone: string, geometry: THREE.BufferGeometry, options: MaterialOptions = {}): (art: THREE.Texture) => void {
    const mesh = new THREE.Mesh(geometry);
    mesh.renderOrder = BODY_ORDER + 1;
    mesh.position.copy(this.home[this.byName.get(bone)!]).negate();
    mesh.visible = false;
    this.get(bone).add(mesh);
    return (art) => {
      mesh.material = material('white', { ...this.options, ...options, decal: art });
      mesh.visible = true;
    };
  }

  /** Binds the skin. Call once, after every bone and tube has been added. */
  finish(): THREE.Group {
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    for (const [key, s] of this.skins) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(s.normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
      g.setAttribute('vcolor', new THREE.Float32BufferAttribute(s.vcolor, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(s.skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(s.skinWeight, 4));
      g.setIndex(s.index);
      const mats = [material(key, { ...this.options, skinned: true })];
      if (this.ink) mats.push(material('white', { ...this.options, skinned: true, outline: true }));
      for (const [i, mat] of mats.entries()) {
        const mesh = new THREE.SkinnedMesh(g, mat);
        mesh.renderOrder = i ? INK_ORDER : BODY_ORDER;
        mesh.frustumCulled = false;
        if (!i) mesh.layers.enable(2);
        this.root.add(mesh);
        mesh.bind(skeleton, new THREE.Matrix4());
      }
    }
    return this.root;
  }
}

/** Frame-rate independent smoothing towards a target. */
export const ease = (from: number, to: number, dt: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** A damped spring, for overshoot, wobble and follow-through. */
export class Spring {
  value = 0;
  velocity = 0;

  constructor(private readonly stiffness: number, private readonly damping: number) {}

  step(target: number, dt: number): number {
    this.velocity += ((target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}
