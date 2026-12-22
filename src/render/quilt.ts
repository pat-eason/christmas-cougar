/**
 * Bedclothes that behave: a small cloth simulation that drapes over whoever is
 * asleep underneath, follows the hands that grab it and lands where it is flung.
 * It works in the bed's own space, with the pillow towards +z.
 */
import * as THREE from 'three';
import { material } from './material';

const COLS = 17;
const ROWS = 17;
const WIDTH = 1.62;
const LENGTH = 1.5;
/** How finely each square of the simulation is drawn. */
const FINE = 2;
const U = (COLS - 1) * FINE + 1;
const V = (ROWS - 1) * FINE + 1;
const THICK = 0.03;

/** Half the width and length of the mattress, and its top. */
export const BED = { x: 0.6, z: 1.02, top: 0.61, foot: 0.7 };

export interface Capsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}

/** A corner or edge of the quilt held in a fist. */
export interface Pin {
  col: number;
  row: number;
  at: THREE.Vector3;
}

const DT = 1 / 60;
const p = new THREE.Vector3();
const q = new THREE.Vector3();
const n = new THREE.Vector3();

export class Quilt {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(COLS * ROWS * 3);
  private readonly old = new Float32Array(COLS * ROWS * 3);
  private readonly links: { a: number; b: number; rest: number; k: number }[] = [];
  private readonly held = new Uint8Array(COLS * ROWS);
  private readonly fine = new Float32Array(U * V * 3);

  constructor(tint = 0xc0323a) {
    const dx = WIDTH / (COLS - 1);
    const dz = LENGTH / (ROWS - 1);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // Row 0 is the hem under the chin.
        this.pos.set([(c - (COLS - 1) / 2) * dx, 1.0, 0.48 - r * dz], (r * COLS + c) * 3);
      }
    }
    this.old.set(this.pos);
    const link = (r: number, c: number, r2: number, c2: number, k: number) => {
      if (r2 >= ROWS || c2 >= COLS || c2 < 0) return;
      this.links.push({ a: r * COLS + c, b: r2 * COLS + c2, rest: Math.hypot((c2 - c) * dx, (r2 - r) * dz), k });
    };
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        link(r, c, r, c + 1, 1);
        link(r, c, r + 1, c, 1);
        link(r, c, r + 1, c + 1, 0.6);
        link(r, c, r + 1, c - 1, 0.6);
        // Wadding does not like to fold sharply.
        link(r, c, r, c + 2, 0.22);
        link(r, c, r + 2, c, 0.22);
      }
    }
    this.mesh = new THREE.Mesh(this.skin(tint), material('knit', { rim: 0.12 }));
    this.mesh.layers.enable(2);
    this.mesh.frustumCulled = false;
  }

  private skin(tint: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const count = U * V * 2;
    const uv = new Float32Array(count * 2);
    const colour = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const under = i >= U * V;
      const u = i % U;
      const v = Math.floor((i % (U * V)) / U);
      uv.set([(u / (U - 1)) * WIDTH * 1.4, (v / (V - 1)) * LENGTH * 1.4], i * 2);
      const at = v / (V - 1);
      // The turned-down sheet, then red with a band of stripes near the foot.
      c.set(under || at < 0.1 ? 0xefe3c4 : (at > 0.3 && at < 0.35) || (at > 0.72 && at < 0.76) || (at > 0.84 && at < 0.88) ? 0xefe3c4 : at > 0.75 && at < 0.85 ? 0x2f7a4c : tint);
      // Stitched seams sit in shadow.
      const seam = Math.min(1, Math.abs(Math.sin((u / (U - 1)) * Math.PI * 6)) * 2.2) * Math.min(1, Math.abs(Math.sin(at * Math.PI * 6)) * 2.2);
      c.multiplyScalar(under ? 0.86 : 0.74 + 0.26 * seam);
      colour.set([c.r, c.g, c.b], i * 3);
    }
    const index: number[] = [];
    const face = (a: number, b: number, d: number, e: number) => index.push(a, b, d, a, d, e);
    for (let v = 0; v < V - 1; v++) {
      for (let u = 0; u < U - 1; u++) {
        const a = v * U + u;
        face(a, a + 1, a + U + 1, a + U);
        const o = a + U * V;
        face(o, o + U, o + U + 1, o + 1);
      }
    }
    // Close the edges.
    const m = U * V;
    for (let u = 0; u < U - 1; u++) {
      face(u, u + m, u + m + 1, u + 1);
      const e = (V - 1) * U + u;
      face(e, e + 1, e + m + 1, e + m);
    }
    for (let v = 0; v < V - 1; v++) {
      const a = v * U;
      face(a, a + U, a + U + m, a + m);
      const e = a + U - 1;
      face(e, e + m, e + U + m, e + U);
    }
    g.setIndex(index);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('vcolor', new THREE.BufferAttribute(colour, 3));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    return g;
  }

  /** Where the hem is, to reach for it. */
  point(col: number, row: number, out: THREE.Vector3): THREE.Vector3 {
    return out.fromArray(this.pos, (row * COLS + col) * 3);
  }

  /** Throws the whole quilt. */
  fling(v: THREE.Vector3, share = 0.6): void {
    for (let i = 0; i < COLS * ROWS; i++) {
      const o = i * 3;
      for (const [k, s] of [[0, v.x], [1, v.y], [2, v.z]] as const) {
        const now = this.pos[o + k] - this.old[o + k];
        this.old[o + k] = this.pos[o + k] - (now + (s * DT - now) * share);
      }
    }
  }

  step(bodies: readonly Capsule[], pins: readonly Pin[]): void {
    const { pos, old, held } = this;
    held.fill(0);
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = (pos[i + k] - old[i + k]) * 0.985;
        old[i + k] = pos[i + k];
        pos[i + k] += v - (k === 1 ? 9.5 * DT * DT : 0);
      }
    }
    // A fist gathers the cloth either side of it too.
    for (const pin of pins) {
      const i = pin.row * COLS + pin.col;
      pos.set([pin.at.x, pin.at.y, pin.at.z], i * 3);
      held[i] = 1;
    }
    for (let pass = 0; pass < 9; pass++) {
      for (const { a, b, rest, k } of this.links) {
        const wa = held[a] ? 0 : 1;
        const wb = held[b] ? 0 : 1;
        if (!wa && !wb) continue;
        const i = a * 3;
        const j = b * 3;
        const dx = pos[j] - pos[i];
        const dy = pos[j + 1] - pos[i + 1];
        const dz = pos[j + 2] - pos[i + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const push = ((d - rest) / d) * k / (wa + wb);
        pos[i] += dx * push * wa;
        pos[i + 1] += dy * push * wa;
        pos[i + 2] += dz * push * wa;
        pos[j] -= dx * push * wb;
        pos[j + 1] -= dy * push * wb;
        pos[j + 2] -= dz * push * wb;
      }
      if (pass % 3 === 2) this.collide(bodies);
    }
  }

  private collide(bodies: readonly Capsule[]): void {
    const { pos, old, held } = this;
    const rub = (i: number, f: number) => {
      for (let k = 0; k < 3; k++) old[i + k] += (pos[i + k] - old[i + k]) * f;
    };
    for (let c = 0; c < COLS * ROWS; c++) {
      if (held[c]) continue;
      const i = c * 3;
      p.fromArray(pos, i);
      for (const { a, b, r } of bodies) {
        q.subVectors(b, a);
        const t = THREE.MathUtils.clamp(n.subVectors(p, a).dot(q) / (q.lengthSq() || 1), 0, 1);
        n.copy(a).addScaledVector(q, t);
        n.subVectors(p, n);
        const d = n.length();
        if (d >= r + THICK || d < 1e-5) continue;
        p.addScaledVector(n, (r + THICK - d) / d);
        p.toArray(pos, i);
        rub(i, 0.12);
      }
      // The mattress and the footboard, pushed out of by the shortest way.
      const board = p.z < -BED.z + 0.06;
      const top = (board ? BED.foot : BED.top) + THICK * 0.6;
      const side = BED.x + THICK - Math.abs(p.x);
      const end = BED.z + 0.06 + THICK + p.z;
      if (side > 0 && end > 0 && p.z < BED.z && p.y < top) {
        const up = top - p.y;
        if (up <= side && up <= end) pos[i + 1] = top;
        else if (side < end) pos[i] += Math.sign(p.x) * side;
        else pos[i + 2] -= end;
        rub(i, 0.45);
      }
      if (pos[i + 1] < THICK) {
        pos[i + 1] = THICK;
        rub(i, 0.6);
      }
    }
  }

  /** Copies the simulation into the mesh: smoothed, thickened and quilted. */
  draw(): void {
    const { pos, fine } = this;
    const at = (r: number, c: number, k: number) => pos[(r * COLS + c) * 3 + k];
    for (let v = 0; v < V; v++) {
      const r = Math.min(ROWS - 2, Math.floor(v / FINE));
      const fr = v / FINE - r;
      for (let u = 0; u < U; u++) {
        const c = Math.min(COLS - 2, Math.floor(u / FINE));
        const fc = u / FINE - c;
        for (let k = 0; k < 3; k++) {
          fine[(v * U + u) * 3 + k] = (at(r, c, k) * (1 - fc) + at(r, c + 1, k) * fc) * (1 - fr)
            + (at(r + 1, c, k) * (1 - fc) + at(r + 1, c + 1, k) * fc) * fr;
        }
      }
    }
    const position = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const get = (u: number, v: number, out: THREE.Vector3) => out.fromArray(fine, (THREE.MathUtils.clamp(v, 0, V - 1) * U + THREE.MathUtils.clamp(u, 0, U - 1)) * 3);
    const e = new THREE.Vector3();
    for (let v = 0; v < V; v++) {
      for (let u = 0; u < U; u++) {
        const i = v * U + u;
        get(u + 2, v, p).sub(get(u - 2, v, q));
        get(u, v - 2, e).sub(get(u, v + 2, q));
        n.crossVectors(e, p).normalize();
        get(u, v, p);
        const plump = Math.abs(Math.sin((u / (U - 1)) * Math.PI * 6) * Math.sin((v / (V - 1)) * Math.PI * 6)) ** 0.5;
        const edge = Math.min(1, Math.min(u, U - 1 - u, v, V - 1 - v) / 2);
        const lift = 0.006 + (0.008 + plump * 0.022) * edge;
        position.setXYZ(i, p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift);
        normal.setXYZ(i, n.x, n.y, n.z);
        position.setXYZ(i + U * V, p.x - n.x * 0.012, p.y - n.y * 0.012, p.z - n.z * 0.012);
        normal.setXYZ(i + U * V, -n.x, -n.y, -n.z);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}
