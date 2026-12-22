/**
 * Painted faces, the way sixth-generation consoles did them: the head is a
 * smooth shape, and eyes, brows and mouth are flat artwork laid onto it and
 * swapped to change expression. See docs/art-direction.md.
 */
import * as THREE from 'three';
import type { Piece } from './models';

/** The front-on window of a head that the artwork covers, in model units. */
export interface FaceBounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * A skin-tight sheet over the front of a head, found by looking straight at it,
 * so a flat painting wraps its curves without stretching as seen from the front.
 */
export function facePatch(head: readonly Piece[], bounds: FaceBounds, lift = 0.0035, cols = 36, rows = 32): THREE.BufferGeometry {
  const { x0, x1, y0, y1 } = bounds;
  const meshes = head.map((p) => new THREE.Mesh(p.geometry, new THREE.MeshBasicMaterial()));
  const ray = new THREE.Raycaster();
  const forward = new THREE.Vector3(0, 0, 1);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const found: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const x = x0 + ((x1 - x0) * i) / cols;
      const y = y0 + ((y1 - y0) * j) / rows;
      ray.set(new THREE.Vector3(x, y, -3), forward);
      const hit = ray.intersectObjects(meshes, false)[0];
      found.push(hit ? position.length / 3 : -1);
      if (!hit) continue;
      const n = hit.normal ?? hit.face!.normal;
      position.push(hit.point.x + n.x * lift, hit.point.y + n.y * lift, hit.point.z + n.z * lift);
      normal.push(n.x, n.y, n.z);
      // Seen from the front, the model's +x is on the viewer's left.
      uv.push((x1 - x) / (x1 - x0), (y - y0) / (y1 - y0));
    }
  }
  const index: number[] = [];
  const row = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = found[j * row + i];
      const b = found[j * row + i + 1];
      const c = found[(j + 1) * row + i];
      const d = found[(j + 1) * row + i + 1];
      if (a >= 0 && b >= 0 && c >= 0) index.push(a, c, b);
      if (b >= 0 && c >= 0 && d >= 0) index.push(b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('vcolor', new THREE.Float32BufferAttribute(new Array(position.length).fill(1), 3));
  g.setIndex(index);
  return g;
}

/** A canvas painted in model units, x running to the viewer's right and y up. */
interface Easel {
  g: CanvasRenderingContext2D;
  /** Pixels per metre, for line widths. */
  s: number;
}

export const INK = '#241018';

function easel(bounds: FaceBounds, paint: (e: Easel) => void): THREE.CanvasTexture {
  const s = 900;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((bounds.x1 - bounds.x0) * s);
  canvas.height = Math.round((bounds.y1 - bounds.y0) * s);
  const g = canvas.getContext('2d')!;
  // Model units from here on, with y pointing up.
  g.setTransform(s, 0, 0, -s, -bounds.x0 * s, bounds.y1 * s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  paint({ g, s });
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

export const hex = (color: number, k = 1) => {
  const c = new THREE.Color(color).multiplyScalar(k);
  return `#${c.getHexString()}`;
};

export function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, tilt = 0): void {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.0001, rx), Math.max(0.0001, ry), tilt, 0, Math.PI * 2);
}

/** A stroke along a quadratic curve that swells in the middle and tapers to points. */
export function brush(g: CanvasRenderingContext2D, from: [number, number], via: [number, number], to: [number, number], thick: number): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const n = Math.hypot(dx, dy) || 1;
  const ox = (-dy / n) * thick;
  const oy = (dx / n) * thick;
  g.beginPath();
  g.moveTo(...from);
  g.quadraticCurveTo(via[0] + ox, via[1] + oy, ...to);
  g.quadraticCurveTo(via[0] - ox, via[1] - oy, ...from);
  g.fill();
}

/* ---------------------------------------------------------------------- kid */

export const KID_FACE: FaceBounds = { x0: -0.19, x1: 0.19, y0: 0.89, y1: 1.2 };

export interface KidExpression {
  /** 0 shut, 1 narrowed, 2 open, 3 wide with fright. */
  eyes: 0 | 1 | 2 | 3;
  /** -2..2, where the pupils are looking. */
  gaze: number;
  /** -1 determined, 0 easy, 1 worried, 2 terrified. */
  brow: -1 | 0 | 1 | 2;
  mouth: 'smile' | 'worry' | 'open' | 'yell' | 'pucker';
}

export interface KidColours {
  hair: number;
  skin: number;
  iris: number;
}

function kidEye(e: Easel, side: number, x: KidExpression, c: KidColours): void {
  const { g } = e;
  const cx = side * 0.079;
  const cy = 1.052;
  const rx = 0.047;
  const ry = [0.05, 0.036, 0.056, 0.063][x.eyes];
  if (x.eyes === 0) {
    g.fillStyle = INK;
    brush(g, [cx - rx, cy - 0.004], [cx, cy - 0.04], [cx + rx, cy - 0.004], 0.009);
    return;
  }
  // The white, with a shadow under the upper lid.
  g.save();
  ellipse(g, cx, cy, rx, ry);
  g.fillStyle = '#fffdf8';
  g.fill();
  g.clip();
  g.fillStyle = 'rgba(120,130,190,0.35)';
  ellipse(g, cx, cy + ry * 1.08, rx * 1.4, ry * 0.62);
  g.fill();
  // Tall iris, dark at the top and glowing below, with two catchlights.
  const scared = x.eyes === 3;
  const ix = cx - side * 0.004 + x.gaze * 0.008;
  const iy = cy - (x.eyes === 1 ? 0.004 : 0.003);
  const irx = scared ? 0.021 : 0.03;
  const iry = scared ? 0.027 : 0.042;
  const fade = g.createLinearGradient(0, iy + iry, 0, iy - iry);
  fade.addColorStop(0, hex(c.iris, 0.38));
  fade.addColorStop(0.55, hex(c.iris, 0.95));
  fade.addColorStop(1, hex(c.iris, 1.6));
  ellipse(g, ix, iy, irx, iry);
  g.fillStyle = fade;
  g.fill();
  g.lineWidth = 0.0045;
  g.strokeStyle = hex(c.iris, 0.3);
  g.stroke();
  ellipse(g, ix, iy + 0.002, irx * 0.5, iry * 0.55);
  g.fillStyle = '#120c18';
  g.fill();
  g.fillStyle = '#ffffff';
  ellipse(g, ix + irx * 0.42, iy + iry * 0.42, irx * 0.36, iry * 0.26, -0.5);
  g.fill();
  ellipse(g, ix - irx * 0.45, iy - iry * 0.48, irx * 0.17, iry * 0.12);
  g.fill();
  g.restore();
  // A heavy upper lash line with a flick at the outer corner, a faint lower one.
  g.fillStyle = INK;
  const lid = ry * 0.98;
  brush(g, [cx - side * rx * 1.02, cy + ry * 0.12], [cx, cy + lid * 2.02], [cx + side * rx * 1.08, cy + ry * 0.2], 0.0105);
  brush(g, [cx + side * rx * 0.82, cy + ry * 0.55], [cx + side * rx * 1.14, cy + ry * 0.5], [cx + side * rx * 1.3, cy + ry * 0.72], 0.004);
  g.strokeStyle = 'rgba(60,24,30,0.55)';
  g.lineWidth = 0.0032;
  g.beginPath();
  g.ellipse(cx, cy, rx * 0.93, ry, 0, Math.PI * 1.25, Math.PI * 1.75);
  g.stroke();
}

export function kidFace(x: KidExpression, c: KidColours): THREE.CanvasTexture {
  return easel(KID_FACE, (e) => {
    const { g } = e;
    for (const side of [-1, 1]) {
      // Rosy cheeks, airbrushed.
      const flush = g.createRadialGradient(side * 0.122, 0.99, 0, side * 0.122, 0.99, 0.042);
      flush.addColorStop(0, x.mouth === 'pucker' ? 'rgba(240,80,90,0.6)' : 'rgba(240,96,100,0.48)');
      flush.addColorStop(1, 'rgba(240,96,100,0)');
      g.fillStyle = flush;
      g.fillRect(side * 0.122 - 0.05, 0.94, 0.1, 0.1);
      kidEye(e, side, x, c);
      // Brows: inner end up when worried, down when determined.
      const tilt = [-0.016, 0, 0.017, 0.027][x.brow + 1];
      const lift = 1.129 + (x.eyes === 3 ? 0.012 : 0) - (x.brow < 0 ? 0.006 : 0);
      g.fillStyle = hex(c.hair, 0.6);
      brush(g, [side * 0.039, lift + tilt], [side * 0.079, lift + 0.019 + tilt * 0.3], [side * 0.126, lift - 0.003 - tilt * 0.4], 0.0085);
    }
    // A touch of shade under the little nose.
    g.fillStyle = hex(c.skin, 0.72);
    brush(g, [-0.012, 0.9925], [0, 0.985], [0.012, 0.9925], 0.0032);

    g.fillStyle = INK;
    if (x.mouth === 'smile') {
      brush(g, [-0.035, 0.958], [0.002, 0.93], [0.038, 0.961], 0.0052);
      brush(g, [0.031, 0.966], [0.038, 0.962], [0.044, 0.953], 0.0022);
    } else if (x.mouth === 'worry') {
      g.strokeStyle = INK;
      g.lineWidth = 0.0062;
      g.beginPath();
      g.moveTo(-0.032, 0.944);
      g.bezierCurveTo(-0.014, 0.964, 0.004, 0.938, 0.032, 0.95);
      g.stroke();
    } else if (x.mouth === 'pucker') {
      ellipse(g, 0, 0.945, 0.011, 0.013);
      g.fillStyle = '#7a2a36';
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 0.0048;
      g.stroke();
    } else {
      const yell = x.mouth === 'yell';
      const w = yell ? 0.044 : 0.03;
      const top = 0.966;
      const bottom = yell ? 0.905 : 0.928;
      g.save();
      g.beginPath();
      g.moveTo(-w, top - 0.008);
      g.quadraticCurveTo(0, top + 0.008, w, top - 0.008);
      g.bezierCurveTo(w * 0.95, bottom, -w * 0.95, bottom, -w, top - 0.008);
      g.fillStyle = '#571820';
      g.fill();
      g.clip();
      // Upper teeth, one of them missing, and a tongue.
      g.fillStyle = '#fffcf2';
      g.fillRect(-w, top - 0.012, w * 2, 0.022);
      g.fillStyle = '#571820';
      g.fillRect(0.006, top - 0.013, 0.012, 0.013);
      g.fillStyle = '#e4646c';
      ellipse(g, 0, bottom + 0.004, w * 0.7, (top - bottom) * 0.34);
      g.fill();
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 0.0046;
      g.stroke();
    }
  });
}
