/**
 * What is over the fence. Rounds are played inside a building, but its yards,
 * balconies and roof look out on something: a moonlit sky, snow on the ground,
 * a street with cars asleep under it, neighbours with their lights on, and a
 * town (or a wood) going off into the haze. None of it can be walked on, so it
 * is one still set of meshes with a small shader of its own.
 */
import * as THREE from 'three';
import { FLOOR_H } from '../sim/config';
import type { GameMap } from '../sim/map';
import { BALL, Batch, CYLINDER, disposeGroup } from './batch';
import { halo } from './glow';
import { model } from './models';
import { FAIRY, seeded, skyShader, woodsArt } from './outdoors';
import { texture } from './textures';

/** The moon hangs low over the back of every building. */
const MOON = new THREE.Vector3(0.42, 0.3, -1).normalize();
const HAZE = new THREE.Color(0x222f63);
const LAMPS = 8;
const smooth = THREE.MathUtils.smoothstep;

const vertexShader = /* glsl */ `
attribute vec3 vcolor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = normal;
  vColor = vcolor;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D map;
uniform vec3 moon;
uniform vec3 haze;
uniform vec4 lampPos[${LAMPS}];
uniform float emissive;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(map, vUv).rgb * vColor;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 light = mix(vec3(0.15, 0.18, 0.31), vec3(0.27, 0.33, 0.5), N.y * 0.5 + 0.5);
  light += vec3(0.34, 0.39, 0.5) * clamp((dot(N, moon) + 0.15) / 1.15, 0.0, 1.0);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = lampPos[i].xyz - vWorld;
    float d = length(to);
    float fall = clamp(1.0 - d / max(lampPos[i].w, 0.01), 0.0, 1.0);
    light += vec3(1.7, 1.0, 0.45) * fall * fall * clamp((dot(N, to / d) + 0.3) / 1.3, 0.0, 1.0);
  }
  vec3 color = mix(min(base * light, vec3(0.92)), base, emissive);
  float dist = distance(cameraPosition, vWorld);
  float air = 1.0 - exp(-max(dist - 9.0, 0.0) * 0.021);
  gl_FragColor = vec4(mix(color, haze, air * (1.0 - emissive * 0.6)), 1.0);
}`;

/** Rooftops against the sky, with a scatter of lit windows. Tiles sideways. */
function townArt(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 256;
  const g = c.getContext('2d')!;
  const r = seeded(seed);
  for (let x = 0; x < 2048;) {
    const w = 46 + r() * 90;
    const h = 60 + r() * r() * 170;
    g.fillStyle = '#5b6699';
    g.fillRect(x, 256 - h, w + 1, h);
    g.fillStyle = '#c9d4f4';
    g.fillRect(x - 2, 256 - h - 4, w + 4, 6);
    if (r() < 0.35) {
      // A water tank on legs.
      g.fillStyle = '#5b6699';
      g.fillRect(x + w * 0.4, 256 - h - 30, 22, 20);
      g.fillRect(x + w * 0.4 + 2, 256 - h - 12, 3, 12);
      g.fillRect(x + w * 0.4 + 17, 256 - h - 12, 3, 12);
    }
    for (let wy = 256 - h + 12; wy < 246; wy += 15) for (let wx = x + 8; wx < x + w - 10; wx += 14) {
      g.fillStyle = r() < 0.3 ? (r() < 0.8 ? '#ffcf7a' : '#bfe0ff') : '#46507f';
      g.fillRect(wx, wy, 6, 8);
    }
    x += w;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

type Side = '+z' | '-z' | '+x' | '-x';

interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  storeys: number;
  tint: number;
  wall?: 'brick' | 'siding';
  roof?: 'flat' | 'gable';
  /** Sides worth putting windows in. */
  faces: Side[];
  door?: Side;
  /** Iron landings zig-zagging down this side. */
  escape?: Side;
  yaw?: number;
}

export class Surroundings {
  readonly root = new THREE.Group();
  private readonly uniforms = {
    moon: { value: MOON },
    haze: { value: HAZE },
    lampPos: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  };
  private readonly time = { value: 0 };
  private readonly materials: THREE.Material[] = [];
  private readonly art: THREE.Texture[] = [];
  private readonly b = new Batch();
  private readonly random = seeded(2024);
  private lamps = 0;
  private height: (x: number, z: number) => number = () => 0;

  constructor(private readonly map: GameMap) {
    const { width: W, depth: D } = map;
    if (map.def.id === 'apartment') this.town(W, D);
    else if (map.def.id === 'mansion') this.estate(W, D);
    else this.suburb(W, D);
    this.sky(map.def.id === 'apartment');
    this.finish();
  }

  /* ---- The three neighbourhoods ------------------------------------------- */

  /** Frostwood Arms: a street in front, a courtyard behind, neighbours all round. */
  private town(W: number, D: number): void {
    this.land(0);
    this.street(D + 1.2, 7);
    // Across the road: walk-ups shoulder to shoulder, one gap with a lit tree in it.
    const far = D + 12.5;
    const tints = [0xb98a78, 0xd9c3a4, 0x9a6f68, 0xc7b8b0, 0xa98374, 0xd4b48c];
    let x = -24;
    [11, 10, 12, 9, 12, 11, 10].forEach((w, i) => {
      if (i === 3) {
        this.tree(x + 3.2, far - 2.5, 2.3, true);
        x += 6.4;
      }
      this.block({ x: x + w / 2, z: far + 4 + (i % 2) * 0.5, w: w - 0.15, d: 9, storeys: 3 + ((i * 2 + 1) % 3), tint: tints[i % 6], faces: ['-z'], door: '-z', escape: i % 3 === 1 ? '-z' : undefined });
      x += w;
    });
    this.fence(-20, far - 4.6, 54, far - 4.6, [4, 15, 26, 38, 49]);
    // Next door on either side, close enough to see who is still up.
    this.block({ x: -9.5, z: 11, w: 11, d: 17, storeys: 4, tint: 0xa87a6c, faces: ['+x', '+z', '-z'], escape: '+x' });
    this.block({ x: W + 9.5, z: 11, w: 11, d: 17, storeys: 5, tint: 0xcbb294, faces: ['-x', '+z', '-z'], escape: '-x' });
    // The courtyard, and the backs of the next street.
    this.fence(-3, -9.5, W + 3, -9.5, [8, 27]);
    this.fence(-3, -9.5, -3, 1.5);
    this.fence(W + 3, -9.5, W + 3, 1.5);
    for (const [tx, tz, s] of [[2, -4.4, 1.7], [6.5, -7.2, 2.1], [15.5, -7.6, 1.8], [21, -5, 1.5], [30, -7, 2.2], [33.5, -3.4, 1.6]] as const) this.tree(tx, tz, s);
    this.bare(11, -4.6, 2.1);
    this.bare(26, -4.8, 2.3);
    this.tree(18, -4.4, 1.9, true);
    this.shed(28.8, -8, 0xa4553f);
    this.shed(5, -3.2, 0x5b7a86);
    for (const [px, pz] of [[12.6, -8.4], [13.2, -8.2], [24, -8.6], [-1.4, 4], [W + 1.5, 6]]) this.b.model(model('trashCan'), px, 0, pz, px, 1.8);
    this.prop('snowman', 22.8, -2.6, 0.3);
    this.lampPost(9, -8.6);
    this.lampPost(24, -2.4);
    x = -20;
    [12, 13, 11, 12, 13, 12].forEach((w, i) => {
      this.block({ x: x + w / 2, z: -19 - (i % 2), w: w - 1.6, d: 9, storeys: 2 + (i % 3), tint: tints[(i + 3) % 6], wall: i % 3 ? 'brick' : 'siding', roof: i % 2 ? 'gable' : 'flat', faces: ['+z'], door: '+z', escape: i === 2 ? '+z' : undefined });
      x += w;
    });
    for (const [bx, bz, h] of [[-30, 8, 6], [-28, 30, 5], [W + 28, 4, 6], [W + 30, 26, 7], [8, -36, 6], [28, -38, 7], [6, 58, 7], [36, 57, 6]] as const) {
      this.block({ x: bx, z: bz, w: 13, d: 12, storeys: h, tint: tints[h % 6], faces: [bx < 0 ? '+x' : bx > W ? '-x' : bz < 0 ? '+z' : '-z'] });
    }
    // Lights strung over the road, sagging.
    for (const lx of [4, 17, 30]) this.garland([lx, 6.4, D - 0.4], [lx + 2, 7.4, far - 0.7], 1.5, 26);
    this.garland([-3, 4.4, -9.5], [W + 3, 4.4, -9.5], 1, 44);
  }

  /** Maple Court: a house on a slope, a road at the bottom, back gardens behind. */
  private suburb(W: number, D: number): void {
    const yard = FLOOR_H;
    this.height = (x, z) => {
      const drive = smooth(x, 16, 17.2) * (1 - smooth(x, 30, 33)) * smooth(z, 18, 19);
      return yard * (1 - smooth(z, D, D + 4)) * (1 - drive);
    };
    this.land(1);
    this.street(D + 5, 6.5);
    const far = D + 18;
    const homes = [0xc9d4e2, 0xd8c4bc, 0xd9cdb4, 0xb9c4d6, 0xc7d6c2];
    [-20, -5, 10, 25, 41].forEach((x, i) => {
      this.block({ x, z: far + 3 + (i % 2), w: 9.5, d: 7, storeys: 2, tint: homes[i], wall: i === 1 ? 'brick' : 'siding', roof: 'gable', faces: ['-z'], door: '-z' });
      if (i < 4) this.tree(x + 7.4, far + 1 + (i % 2) * 2, 2 + (i % 3) * 0.3);
      this.bare(x + 6.2, far - 3.4, 1.6);
    });
    this.fence(-26, far - 5, 52, far - 5, [-20, -5, 10, 25, 41]);
    [[-13, 10], [W + 13, 9]].forEach(([x, z], i) => this.block({ x, z, w: 9, d: 10, storeys: 2, tint: homes[i + 3], wall: 'siding', roof: 'gable', faces: [i ? '-x' : '+x', '+z', '-z'], door: '+z' }));
    [-18, -2, 14, 30, 46].forEach((x, i) => this.block({ x, z: -21 - (i % 2) * 2, w: 9.5, d: 7, storeys: 2, tint: homes[(i + 2) % 5], wall: i === 3 ? 'brick' : 'siding', roof: 'gable', faces: ['+z'] }));
    this.fence(-26, -9, 56, -9);
    for (let i = 0; i < 13; i++) this.tree(-18 + i * 5.4 + this.random() * 2, -5.5 - this.random() * 6.5, 1.5 + this.random() * 1);
    this.bare(5, -4.5, 2.2);
    this.bare(23, -5, 2);
    this.shed(12, -6.8, 0xa4553f);
    for (const [x, z] of [[-4, 3], [-5, 16], [W + 4, 4], [W + 5, 15]]) this.tree(x, z, 2);
    this.prop('snowman', 18, -3.4, 0.2);
    this.garland([-26, yard + 0.95, -8.9], [56, yard + 0.95, -8.9], 0.05, 90);
  }

  /** Hollyhock Manor: walled grounds, black woods, and a village down the hill. */
  private estate(W: number, D: number): void {
    this.height = (x, z) => {
      const out = Math.max(-x - 8, x - W - 8, -z - 10, z - D - 12, 0);
      return Math.sin(x * 0.21 + z * 0.13) * 0.25 * smooth(out, 0, 6) - smooth(z, D + 14, D + 44) * 2;
    };
    this.land(0);
    const gate = W / 2;
    this.path(gate, D - 0.5, D + 12, 3.4);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) this.hedge(gate + s * 3.4, D + 1.6 + i * 1.7);
    this.wall(-7, D + 11, gate - 2.4, D + 11);
    this.wall(gate + 2.4, D + 11, W + 7, D + 11);
    this.wall(-7, -9, W + 7, -9);
    this.wall(-7, -9, -7, D + 11);
    this.wall(W + 7, -9, W + 7, D + 11);
    this.gates(gate, D + 11, 2.4);
    for (const s of [-1, 1]) this.lampPost(gate + s * 3.6, D + 9.8);
    for (const x of [6, 33]) this.lampPost(x, -3);
    for (let i = 0; i < 9; i++) this.hedge(4 + i * 4, -2.2, 1.5);
    this.fountain(gate, -5.4);
    for (const [x, z, s] of [[-3, 4, 2.2], [-4, 14, 2.6], [-3.4, 23, 2.2], [W + 3, 6, 2.4], [W + 4, 17, 2.7], [W + 3.4, 26, 2.2], [6, D + 7, 2.3], [34, D + 7.4, 2.5]]) this.tree(x, z, s);
    this.tree(12, D + 6, 2.6, true);
    this.bare(28, D + 5.5, 2.6);
    this.bare(9, -6, 2.3);
    this.bare(32, -6.2, 2.5);
    for (let i = 0; i < 58; i++) {
      const a = (i / 58) * Math.PI * 2;
      const r = 1 + this.random() * 0.45;
      const x = W / 2 + Math.sin(a) * 38 * r;
      const z = D / 2 + Math.cos(a) * 33 * r;
      // Leave the view down the drive open.
      if (z > D && Math.abs(x - gate) < 12) continue;
      this.tree(x, z, 2.4 + this.random() * 1.6);
    }
    [[10, 58, 2], [20, 63, 2], [31, 58, 2], [2, 64, 2]].forEach(([x, z, storeys], i) => this.block({ x, z, w: 8, d: 6, storeys, tint: [0xd8c4bc, 0xc9d4e2, 0xd9cdb4, 0xb98a78][i], wall: i % 2 ? 'siding' : 'brick', roof: 'gable', faces: ['-z'] }));
  }

  /* ---- Ground ------------------------------------------------------------- */

  /** Snow from here to the haze, leaving out whatever the building already covers. */
  private land(ground: number): void {
    const { width: W, depth: D } = this.map;
    const line = (size: number) => {
      const at: number[] = [];
      for (let v = -5; v <= size + 5; v++) at.push(v);
      for (let v = 5, step = 1.6; v < 74; step *= 1.35) {
        v += step;
        at.unshift(-v);
        at.push(size + v);
      }
      return at;
    };
    const xs = line(W);
    const zs = line(D);
    const covered = (x: number, z: number) => {
      if (x < 0 || z < 0 || x >= W || z >= D) return false;
      const i = Math.floor(z) * W + Math.floor(x);
      for (let f = 0; f <= ground; f++) if (this.map.cells[f][i] >= 0) return true;
      return false;
    };
    const lump = (x: number, z: number) => (Math.sin(x * 0.9 + z * 0.4) * 0.5 + Math.sin(z * 1.3 - x * 0.5) * 0.3) * 0.1 - 0.1;
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
      if (covered((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      const y = (x: number, z: number) => this.height(x, z) + lump(x, z);
      this.b.quad([[x0, y(x0, z1), z1], [x1, y(x1, z1), z1], [x1, y(x1, z0), z0], [x0, y(x0, z0), z0]], 0xffffff, 'snow');
    }
  }

  /** A road running left to right, ploughed, with cars down both kerbs. */
  private street(z: number, wide: number): void {
    const [a, c] = [-60, 95];
    const flat = (z0: number, z1: number, y: number, tint: number, key: string) => {
      for (let x = a; x < c; x += 6) this.b.quad([[x, y, z1], [x + 6, y, z1], [x + 6, y, z0], [x, y, z0]], tint, key);
    };
    flat(z, z + wide, 0.03, 0x6d7488, 'concrete');
    // Slush between the wheel tracks.
    for (const t of [0.16, 0.42, 0.62, 0.88]) flat(z + wide * t - 0.28, z + wide * t + 0.28, 0.05, 0xc3cde6, 'snow');
    for (const side of [z - 0.35, z + wide + 0.35]) for (let x = a; x < c; x += 3.1) {
      this.b.shape(BALL, x + this.random(), 0.02, side, 3.9, 0.7 + this.random() * 0.45, 1.1, 0xffffff, 'snow');
    }
    const paint = [0xb8443c, 0x4d74a8, 0xd8c08a, 0x4f7f62, 0xc9ccd6];
    [-19, -6, 4.5, 13, 27, 36, 49].forEach((x, i) => {
      const near = i % 3 === 0;
      const cz = near ? z + 1.15 : z + wide - 1.15;
      this.b.model(model('car'), x, 0.03, cz, Math.PI / 2 + (i % 2) * Math.PI, 1, (key) => (key === 'gloss' ? { key, tint: paint[i % paint.length] } : key));
      // What has settled on it since it was parked.
      this.b.box(x, 1.4, cz, 1.3, 0.15, 1.15, 0xffffff, 'snow');
    });
    for (const x of [-12, 9, 22, 43]) this.lampPost(x, z + wide + 1);
  }

  private path(x: number, z0: number, z1: number, w: number): void {
    for (let z = z0; z < z1; z += 2) this.b.quad([[x - w / 2, 0.03, z + 2], [x + w / 2, 0.03, z + 2], [x + w / 2, 0.03, z], [x - w / 2, 0.03, z]], 0x9aa2b8, 'concrete');
  }

  /* ---- Things ------------------------------------------------------------- */

  private block({ x, z, w, d, storeys, tint, wall = 'brick', roof = 'flat', faces, door, escape, yaw = 0 }: Block): void {
    const { b } = this;
    const h = storeys * 3 + 0.7;
    const y = this.height(x, z) - 0.15;
    const trim = 0xe3dccd;
    const size = { '+z': [w, d / 2, 0], '-z': [w, d / 2, Math.PI], '+x': [d, w / 2, Math.PI / 2], '-x': [d, w / 2, -Math.PI / 2] } as const;
    b.at(x, y, z, yaw);
    b.box(0, 0, 0, w, h, d, tint, wall, { r: 0 });
    b.box(0, 0, 0, w + 0.14, 0.6, d + 0.14, 0x8c8780, 'concrete', { r: 0 });
    if (roof === 'flat') {
      b.box(0, h - 0.1, 0, w + 0.4, 0.34, d + 0.4, trim, 'concrete', { r: 0 });
      b.box(0, h + 0.24, 0, w + 0.3, 0.2, d + 0.3, 0xffffff, 'snow');
      if (storeys > 3) {
        // A water tank, as on every roof in town.
        const [tx, tz] = [w * 0.22, -d * 0.12];
        for (const [i, k] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(tx + i * 0.7, h, tz + k * 0.7, 0.12, 1.5, 0.12, 0x4b4048, 'oak', { r: 0 });
        b.shape(CYLINDER, tx, h + 2.4, tz, 2.1, 1.9, 2.1, 0x8d6a52, 'oak');
        b.lathe(tx, h + 3.35, tz, [[1.2, 0], [0.7, 0.45], [0, 0.8]], 0xffffff, 'snow', 12);
      } else b.box(-w * 0.25, h, d * 0.1, 1, 1.3, 1, 0xb58a7c, 'brick', { r: 0 });
    } else {
      const top = h + w * 0.3;
      for (const [dy, out, key, colour] of [[0, 0.5, 'roof', 0xaab4cc], [0.2, 0.42, 'snow', 0xffffff]] as const) {
        const [e, p, q, r] = [h - 0.15 + dy, top + dy, d / 2 + out, w / 2 + out];
        b.quad([[-r, e, q], [r, e, q], [r, p, 0], [-r, p, 0]], colour, key);
        b.quad([[r, e, -q], [-r, e, -q], [-r, p, 0], [r, p, 0]], colour, key);
        for (const s of [1, -1]) b.quad([[-r * s, e - 0.2, q * s], [r * s, e - 0.2, q * s], [r * s, e, q * s], [-r * s, e, q * s]], dy ? 0xffffff : trim, dy ? 'white' : 'oak');
      }
      for (const s of [-1, 1]) {
        const px = (s * w) / 2;
        b.quad([[px, h, (s * d) / 2], [px, h, (-s * d) / 2], [px, top, 0], [px, top, 0]], tint, wall);
      }
      b.box(w * 0.26, h, -0.6, 0.9, w * 0.3 + 0.9, 0.9, 0xb58a7c, 'brick', { r: 0 });
      b.box(w * 0.26, top + 0.9, -0.6, 1.1, 0.16, 1.1, 0xffffff, 'snow');
    }
    for (const face of faces) {
      const [span, out, turn] = size[face];
      const [cx, cz] = [Math.sin(turn), Math.cos(turn)];
      b.at(x + cx * out, y, z + cz * out, turn + yaw);
      const count = Math.max(2, Math.floor((span - 0.8) / 2.3));
      for (let s = 1; s < storeys; s++) b.box(0, s * 3 + 0.25, 0, span + 0.06, 0.12, 0.14, trim, 'concrete', { r: 0 });
      for (let i = 0; i < count; i++) {
        const u = (i - (count - 1) / 2) * ((span - 0.6) / count);
        for (let s = 0; s < storeys; s++) {
          if (!s && face === door && i === Math.floor(count / 2)) this.doorway(u);
          else this.window(u, s * 3 + 1.05, this.random());
        }
      }
      if (face === escape) this.fireEscape(span * 0.24, storeys);
    }
    b.at();
  }

  /** A few flat pieces: surround, glass or lamplight, glazing bars, and snow on the sill. */
  private window(u: number, y: number, dice: number): void {
    const { b } = this;
    const lit = dice < 0.36;
    b.box(u, y - 0.09, 0.02, 1.16, 1.66, 0.1, 0xe3dccd, 'white', { r: 0 });
    const pane: [number, number, number][] = [[u - 0.48, y, 0.08], [u + 0.48, y, 0.08], [u + 0.48, y + 1.46, 0.08], [u - 0.48, y + 1.46, 0.08]];
    if (lit) {
      // Brighter towards the bottom, where the lamp is.
      const warm = dice < 0.05 ? [0.55, 0.78, 1] : dice < 0.1 ? [1, 0.5, 0.42] : [1, 0.76, 0.36];
      b.quad(pane, new THREE.Color(...(warm as [number, number, number])), 'glow');
      if (dice > 0.22) for (const s of [-1, 1]) b.quad([[u + s * 0.33 - 0.15, y, 0.09], [u + s * 0.33 + 0.15, y, 0.09], [u + s * 0.4 + 0.08, y + 1.46, 0.09], [u + s * 0.4 - 0.08, y + 1.46, 0.09]], dice > 0.29 ? 0xb8483f : 0x5f7f58, 'fabric');
    } else b.quad(pane, 0x26345f, 'gloss');
    b.box(u, y + 0.68, 0.08, 0.98, 0.06, 0.04, 0xe3dccd, 'white', { r: 0 });
    b.box(u, y, 0.08, 0.05, 1.46, 0.04, 0xe3dccd, 'white', { r: 0 });
    b.box(u, y - 0.14, 0.12, 1.3, 0.13, 0.24, 0xffffff, 'snow', { r: 0 });
  }

  private doorway(u: number): void {
    const { b } = this;
    b.box(u, 0.1, 0.02, 1.7, 2.75, 0.12, 0xe3dccd, 'white', { r: 0 });
    b.box(u, 0.1, 0.06, 1.1, 2.25, 0.12, [0xa8322c, 0x2f5f4a, 0x2f4a80][Math.floor(this.random() * 3)], 'oak', { r: 0 });
    b.quad([[u - 0.45, 2.45, 0.1], [u + 0.45, 2.45, 0.1], [u + 0.45, 2.75, 0.1], [u - 0.45, 2.75, 0.1]], 0xffc76a, 'glow');
    b.box(u, 2.9, 0.45, 2.1, 0.14, 1, 0x5b6170, 'metal', { r: 0 });
    b.box(u, 3.03, 0.45, 2.1, 0.16, 1, 0xffffff, 'snow');
    for (let i = 0; i < 3; i++) b.box(u, 0, 0.9 - i * 0.28, 1.8, 0.15 + i * 0.15, 0.3, 0x9aa0ac, 'concrete', { r: 0 });
  }

  private fireEscape(u: number, storeys: number): void {
    const { b } = this;
    const iron = 0x3a3f4c;
    for (let s = 1; s < storeys; s++) {
      const y = s * 3 + 0.5;
      b.box(u, y, 0.6, 3.2, 0.07, 1.1, iron, 'metal', { r: 0 });
      b.box(u, y + 0.07, 0.6, 3.1, 0.07, 1, 0xffffff, 'snow', { r: 0 });
      for (const [px, pz, w, d] of [[0, 1.13, 3.2, 0.05], [-1.58, 0.6, 0.05, 1.1], [1.58, 0.6, 0.05, 1.1]]) for (const up of [0.5, 0.95]) b.box(u + px, y + up, pz, w, 0.05, d, iron, 'metal', { r: 0 });
      for (let i = 0; i <= 8; i++) b.box(u - 1.6 + i * 0.4, y, 1.13, 0.04, 1, 0.04, iron, 'metal', { r: 0 });
      if (s > 1) for (let i = 0; i < 9; i++) b.box(u + (s % 2 ? -1 : 1) * (1.1 - i * 0.27), y - 3 + 0.33 * (i + 0.4), 0.72, 0.3, 0.05, 0.6, iron, 'metal', { r: 0 });
    }
  }

  private tree(x: number, z: number, scale: number, lit = false): void {
    const y = this.height(x, z) - 0.12;
    const yaw = this.random() * 6;
    this.b.model(model('pineTree'), x, y, z, yaw, scale);
    if (!lit) return;
    for (let i = 0; i < 46; i++) {
      const t = (i + 0.5) / 46;
      const r = (1 - t) * 0.82 * scale + 0.06;
      const a = i * 2.4;
      this.bulb(x + Math.sin(a) * r, y + (0.5 + t * 2.25) * scale, z + Math.cos(a) * r, 0.17, i);
    }
    this.glow(x, y + 1.5 * scale, z, 0xffb45a, 4.4 * scale, 0.2);
    this.shine(x, y + 1.6 * scale, z + 1.6, 7);
  }

  /** An old maple in winter, snow along its limbs. */
  private bare(x: number, z: number, length: number): void {
    const { b, random: r } = this;
    const limb = (from: THREE.Vector3, heading: THREE.Vector3, long: number, radius: number, depth: number) => {
      const next = heading.clone().add(new THREE.Vector3((r() - 0.5) * 0.5, 0.16, (r() - 0.5) * 0.5)).normalize();
      const end = from.clone().addScaledVector(next, long);
      const mid = from.clone().lerp(end, 0.5);
      const roll = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, next));
      const turn = { rx: roll.x, ry: roll.y, rz: roll.z, taper: 0.66 };
      b.shape(CYLINDER, mid.x, mid.y, mid.z, radius * 2, long * 1.04, radius * 2, 0x54474c, 'oak', turn);
      if (Math.abs(next.y) < 0.85) b.shape(CYLINDER, mid.x, mid.y + radius * 0.7, mid.z, radius * 1.4, long, radius * 1.4, 0xf2f6ff, 'white', turn);
      if (depth) for (let i = 0; i < (depth > 2 ? 3 : 2); i++) {
        const a = r() * Math.PI * 2;
        const spread = 0.55 + r() * 0.4;
        limb(end, next.clone().add(new THREE.Vector3(Math.sin(a) * spread, 0.1, Math.cos(a) * spread)).normalize(), long * (0.66 + r() * 0.16), radius * 0.64, depth - 1);
      }
    };
    limb(new THREE.Vector3(x, this.height(x, z) - 0.2, z), new THREE.Vector3(0.04, 1, 0.03).normalize(), length, length * 0.085, 3);
  }

  private fence(x0: number, z0: number, x1: number, z1: number, gaps: number[] = []): void {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < Math.floor(long); i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / long;
      const z = z0 + ((z1 - z0) * (i + 0.5)) / long;
      if (gaps.some((g) => Math.abs(g - x) < 0.8)) continue;
      this.b.model(model('fence'), x, this.height(x, z) - 0.12, z, turn, 1);
    }
  }

  private wall(x0: number, z0: number, x1: number, z1: number): void {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const across = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    this.b.box(x, -0.4, z, across ? long : 0.4, 2.5, across ? 0.4 : long, 0x9a8f8c, 'brick', { r: 0 });
    this.b.box(x, 2.1, z, across ? long : 0.56, 0.2, across ? 0.56 : long, 0xffffff, 'snow');
    for (let i = 0; i <= long; i += long / Math.ceil(long / 5)) {
      const [px, pz] = [x0 + ((x1 - x0) * i) / long, z0 + ((z1 - z0) * i) / long];
      this.b.box(px, -0.4, pz, 0.62, 2.95, 0.62, 0xb3a8a2, 'brick', { r: 0 });
      this.b.box(px, 2.55, pz, 0.76, 0.22, 0.76, 0xffffff, 'snow');
    }
  }

  private gates(x: number, z: number, half: number): void {
    const iron = 0x2d313d;
    for (const s of [-1, 1]) {
      this.b.at(x + s * half, 0, z, s > 0 ? Math.PI - 0.7 : 0.7);
      for (let i = 0; i <= 10; i++) {
        const u = 0.12 + (i / 10) * (half - 0.3);
        const tall = 1.9 + Math.sin((i / 10) * Math.PI * 0.5) * 0.9;
        this.b.box(u, 0.1, 0, 0.05, tall, 0.05, iron, 'metal', { r: 0 });
        this.b.shape(BALL, u, tall + 0.14, 0, 0.1, 0.16, 0.1, 0xd9b45a, 'metal');
      }
      for (const y of [0.25, 1.15, 1.9]) this.b.box(half / 2, y, 0, half - 0.1, 0.07, 0.07, iron, 'metal', { r: 0 });
    }
    this.b.at();
  }

  private hedge(x: number, z: number, long = 1.1): void {
    const y = this.height(x, z) - 0.1;
    this.b.box(x, y, z, long, 0.95, 0.9, 0x5f8a68, 'needles');
    this.b.box(x, y + 0.85, z, long + 0.06, 0.24, 0.96, 0xffffff, 'snow');
  }

  private fountain(x: number, z: number): void {
    this.b.lathe(x, -0.1, z, [[1.9, 0], [2, 0.5], [1.8, 0.55], [1.7, 0.35], [0.4, 0.35], [0.28, 1.1], [0.9, 1.35], [0.85, 1.42], [0.2, 1.4], [0.14, 1.9], [0, 2.1]], 0xb9bcc8, 'concrete', 20);
    this.b.lathe(x, 0.3, z, [[1.72, 0], [1.1, 0.16], [0, 0.2]], 0xffffff, 'snow', 20);
    this.b.lathe(x, 1.28, z, [[0.88, 0], [0.5, 0.18], [0, 0.22]], 0xffffff, 'snow', 16);
  }

  private shed(x: number, z: number, tint: number): void {
    const { b } = this;
    b.at(x, this.height(x, z) - 0.1, z);
    b.box(0, 0, 0, 2.6, 2.1, 2, tint, 'siding', { r: 0 });
    b.box(-0.3, 0, 1, 0.9, 1.75, 0.08, 0xe3dccd, 'oak', { r: 0 });
    for (const s of [-1, 1]) b.quad([[-1.5 * s, 2.02, 1.25 * s], [1.5 * s, 2.02, 1.25 * s], [1.5 * s, 3, 0], [-1.5 * s, 3, 0]], 0xffffff, 'snow');
    for (const s of [-1, 1]) b.quad([[1.3 * s, 2.1, s], [1.3 * s, 2.1, -s], [1.3 * s, 2.96, 0], [1.3 * s, 2.96, 0]], tint, 'siding');
    b.at();
  }

  private prop(name: string, x: number, z: number, yaw: number): void {
    this.b.model(model(name), x, this.height(x, z) - 0.08, z, yaw);
  }

  /* ---- Light -------------------------------------------------------------- */

  private lampPost(x: number, z: number): void {
    const y = this.height(x, z) - 0.05;
    this.b.model(model('lampPost'), x, y, z, 0, 1.25);
    this.glow(x, y + 3.33, z, 0xffc774, 4.2, 0.42);
    this.glow(x, y + 3.33, z, 0xffdfa4, 1.3, 0.6);
    this.shine(x, y + 3.2, z + 0.1, 9.5);
  }

  private shine(x: number, y: number, z: number, reach: number): void {
    if (this.lamps < LAMPS) this.uniforms.lampPos.value[this.lamps++].set(x, y, z, reach);
  }

  private glow(x: number, y: number, z: number, colour: number, size: number, strength: number): void {
    const sprite = halo(colour, size, strength);
    sprite.position.set(x, y, z);
    this.root.add(sprite);
  }

  private bulb(x: number, y: number, z: number, size: number, i: number): void {
    this.b.shape(BALL, x, y, z, size, size * 1.35, size, FAIRY[i % FAIRY.length], 'glow');
  }

  private garland(from: [number, number, number], to: [number, number, number], sag: number, count: number): void {
    const at = (t: number): [number, number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t];
    this.b.tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.018, 0x20242e, 'metal', 3);
    for (let i = 1; i < count; i++) this.bulb(...at(i / count), 0.13, i);
  }

  /* ---- Beyond ------------------------------------------------------------- */

  private sky(town: boolean): void {
    const material = new THREE.ShaderMaterial({
      // Always as far away as it can be, and never any nearer.
      vertexShader: 'varying vec3 vWorld; void main() { vWorld = position + cameraPosition; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
      fragmentShader: skyShader,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { moon: { value: MOON }, haze: { value: HAZE }, time: this.time },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), material);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    this.root.add(dome);
    this.materials.push(material);
    const { width: W, depth: D } = this.map;
    for (const [radius, tall, colour, seed] of town ? [[66, 25, 0x4a5792, 7], [57, 15, 0x6572a8, 23]] as const : [[66, 13, 0x26376a, 5], [57, 10, 0x1b2850, 17]] as const) {
      const art = town ? townArt(seed) : woodsArt(seed);
      art.repeat.x = town ? 3 : 7;
      const paint = new THREE.MeshBasicMaterial({ map: art, color: colour, alphaTest: 0.5, side: THREE.BackSide });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, tall, 48, 1, true), paint);
      ring.position.set(W / 2, tall / 2 - 1.5, D / 2);
      ring.renderOrder = -9;
      this.root.add(ring);
      this.materials.push(paint);
      this.art.push(art);
    }
  }

  private finish(): void {
    const group = this.b.build();
    for (const mesh of group.children as THREE.Mesh[]) {
      const { map, emissive } = (mesh.material as THREE.ShaderMaterial).uniforms;
      const material = new THREE.ShaderMaterial({
        vertexShader, fragmentShader, side: THREE.DoubleSide,
        uniforms: { ...this.uniforms, map: { value: map.value ?? texture('white') }, emissive: { value: emissive.value } },
      });
      mesh.material = material;
      this.materials.push(material);
    }
    this.root.add(group);
  }

  update(time: number): void {
    this.time.value = time;
  }

  dispose(): void {
    disposeGroup(this.root);
    for (const m of this.materials) m.dispose();
    for (const t of this.art) t.dispose();
  }
}
