/**
 * The snowy street behind the menus: a low moon, real shadows, drifts, firs built
 * from painted branch cards, neighbours with their lights on, and falling snow.
 * It has its own shader because the game's one only knows about rooms.
 */
import * as THREE from 'three';
import { BALL, Batch } from './batch';
import { halo } from './glow';
import { model } from './models';
import { texture } from './textures';

/** Where the moon hangs, seen from the camera, and the way its light falls. */
const MOON = new THREE.Vector3(0.05, 0.168, -1).normalize();
const MOONLIGHT = new THREE.Vector3(-0.22, -0.5, 0.84).normalize();
const HAZE = new THREE.Color(0x2b3c72);
export const FAIRY = [0xff4a3d, 0xffc23d, 0x57d977, 0x4fa8ff, 0xff7ad0];

export const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const smooth = THREE.MathUtils.smoothstep;

/* ---- Lie of the land ------------------------------------------------------ */

const wave = (x: number, z: number) => Math.sin(x * 0.61 + z * 0.23) * 0.5 + Math.sin(z * 0.83 - x * 0.37 + 1.7) * 0.3 + Math.sin(x * 1.7 + z * 1.3) * 0.12;
/** The shovelled path from the front gate to the neighbour's porch. */
const pathX = (z: number) => 6.4 + Math.sin(z * 0.22) * 0.9 + (z + 8) * -0.08;

export function ground(x: number, z: number): number {
  // Flat where the stars of the show stand, rolling further out.
  const far = smooth(Math.hypot(x, z * 0.9), 1.9, 6);
  let y = wave(x, z) * 0.17 * far + smooth(-z, 26, 60) * 2.4;
  // Snow banks up against the fence.
  y += 0.2 * Math.exp(-(((z + 7) / 0.7) ** 2)) * (0.7 + 0.3 * Math.sin(x * 2.1));
  const path = Math.abs(x - pathX(z));
  if (z < -5.5 && z > -23) y += -0.14 * (1 - smooth(path, 0.6, 0.95)) + 0.16 * Math.exp(-(((path - 1.15) / 0.3) ** 2));
  return y;
}

/* ---- Shader --------------------------------------------------------------- */

const depthTarget = (size: number) => {
  const depth = new THREE.DepthTexture(size, size);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  return new THREE.WebGLRenderTarget(size, size, { depthTexture: depth });
};

const LAMPS = 4;

const vertexShader = /* glsl */ `
attribute vec3 vcolor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vColor = vcolor;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float value(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { return value(p) * 0.5 + value(p * 2.03 + 7.1) * 0.27 + value(p * 4.1 + 3.7) * 0.15 + value(p * 8.3) * 0.08; }`;

const fragmentShader = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2D map;
uniform sampler2DShadow still;
uniform sampler2DShadow moving;
uniform mat4 stillMatrix;
uniform mat4 movingMatrix;
uniform vec3 moonlight;
uniform vec3 haze;
uniform vec4 lampPos[${LAMPS}];
uniform vec3 lampColor[${LAMPS}];
uniform float emissive;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
${noise}
float shadow(sampler2DShadow tex, mat4 m, float texel, float bias) {
  vec3 s = (m * vec4(vWorld, 1.0)).xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;
  s.z -= bias;
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.047 + hash(gl_FragCoord.xy) * 0.6;
    sum += texture(tex, vec3(s.xy + vec2(cos(a), sin(a)) * texel * (i % 2 == 0 ? 0.8 : 1.9), s.z));
  }
  return sum / 6.0;
}
void main() {
  vec4 paint = texture2D(map, vUv);
  #ifdef CARD
  if (paint.a < 0.42) discard;
  #endif
  vec3 base = paint.rgb * vColor;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  float white = 0.0;
  #ifdef GROUND
  // Wind ripples and soft lumps, too fine for the mesh.
  float near = 1.0 - smoothstep(4.0, 22.0, dist);
  vec2 q = vWorld.xz * vec2(1.15, 1.5);
  float e = 0.12;
  float h0 = fbm(q);
  N = normalize(N + vec3(h0 - fbm(q + vec2(e, 0.0)), 0.0, h0 - fbm(q + vec2(0.0, e))) * 0.85 + (vec3(hash(floor(vWorld.xz * 60.0)), 0.5, hash(floor(vWorld.zx * 60.0))) - 0.5) * 0.1 * near);
  base = mix(vec3(0.8, 0.86, 0.95), vec3(0.95, 0.97, 1.0), h0) * vColor;
  white = 1.0;
  #endif
  float ndl = dot(N, -moonlight);
  float lit = shadow(still, stillMatrix, 1.0 / 2048.0, 0.0011) * shadow(moving, movingMatrix, 1.0 / 1024.0, 0.002);
  // Sky from above, a little bounce from the snow below.
  vec3 light = mix(vec3(0.13, 0.16, 0.28), vec3(0.24, 0.3, 0.5), N.y * 0.5 + 0.5);
  #ifdef CARD
  // Needles let some moonlight through.
  float facing = 0.35 + 0.65 * abs(ndl);
  #else
  float facing = clamp((ndl + 0.12) / 1.12, 0.0, 1.0);
  #endif
  light += vec3(0.8, 0.86, 1.04) * facing * lit;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = lampPos[i].xyz - vWorld;
    float d = length(to);
    float fall = clamp(1.0 - d / lampPos[i].w, 0.0, 1.0);
    light += lampColor[i] * fall * fall * clamp((dot(N, to / d) + 0.25) / 1.25, 0.0, 1.0);
  }
  vec3 color = base * light;
  #ifdef GROUND
  // The crust catches the moon, and single crystals wink.
  vec3 H = normalize(V - moonlight);
  color += vec3(0.7, 0.8, 1.0) * pow(max(dot(N, H), 0.0), 22.0) * 0.14 * lit;
  vec2 cell = floor(vWorld.xz * 95.0);
  float wink = hash(cell) * hash(cell + floor((cameraPosition.xz + V.xz) * 9.0));
  color += vec3(0.9, 0.95, 1.0) * smoothstep(0.93, 0.99, wink) * (1.0 - smoothstep(3.0, 11.0, dist)) * (0.25 + 0.75 * lit);
  #endif
  // The moon draws a silver edge on everything standing against it.
  float edge = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * (1.0 - white);
  color += vec3(0.3, 0.42, 0.75) * edge * (0.25 + 0.75 * lit) * 0.6;
  vec3 over = max(color - 0.72, 0.0);
  color = min(color, vec3(0.72)) + over / (1.0 + over * 3.0);
  color = mix(color, base, emissive);
  // Thicker air low down and far away.
  float air = (1.0 - exp(-max(dist - 7.0, 0.0) * 0.026)) * mix(1.0, 0.62, clamp(vWorld.y / 9.0, 0.0, 1.0));
  gl_FragColor = vec4(mix(color, haze, air * (1.0 - emissive * 0.65)), 1.0);
}`;

export const skyShader = /* glsl */ `
uniform vec3 moon;
uniform vec3 haze;
uniform float time;
varying vec3 vWorld;
${noise}
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  float up = max(d.y, 0.0);
  vec3 color = mix(haze * 1.25, vec3(0.055, 0.085, 0.24), smoothstep(0.0, 0.26, up));
  color = mix(color, vec3(0.02, 0.03, 0.1), smoothstep(0.2, 0.9, up));
  // The town's glow behind the rooftops.
  color += vec3(0.3, 0.16, 0.08) * exp(-up * 17.0) * (0.55 + 0.45 * smoothstep(-0.4, 0.5, d.x));
  float gap = acos(clamp(dot(d, moon), -1.0, 1.0));
  vec2 p = d.xz / (up + 0.16);
  float cloud = smoothstep(0.42, 0.86, fbm(p * vec2(0.9, 1.7) + vec2(time * 0.006, 4.0))) * smoothstep(0.01, 0.12, up);
  // Stars: one per cell, mostly faint.
  vec2 s = vec2(atan(d.x, -d.z), d.y) * 105.0;
  vec2 c = floor(s);
  float bright = pow(hash(c), 22.0);
  float star = bright * smoothstep(0.32, 0.0, length(fract(s) - 0.5 - (vec2(hash(c + 3.1), hash(c + 9.7)) - 0.5) * 0.4));
  color += vec3(0.85, 0.92, 1.0) * star * 1.4 * (0.75 + 0.25 * sin(time * 2.0 + hash(c) * 40.0)) * (1.0 - cloud) * smoothstep(0.02, 0.1, up);
  // The moon, with seas and a soft edge, behind thin cloud lit from within.
  float disc = 1.0 - smoothstep(0.041, 0.0425, gap);
  vec3 face = vec3(1.0, 0.97, 0.88) * (1.0 - 0.3 * smoothstep(0.4, 0.68, fbm(d.xy * 38.0 + 2.0)) - 0.12 * smoothstep(0.022, 0.042, gap));
  color = mix(color, face, disc);
  color += vec3(0.5, 0.62, 0.95) * (exp(-gap * 21.0) * 0.55 + exp(-gap * 6.0) * 0.22) * (1.0 - disc);
  vec3 silver = mix(vec3(0.16, 0.2, 0.38), vec3(0.72, 0.78, 0.95), exp(-gap * 7.5));
  color = mix(color, silver, cloud * 0.55);
  gl_FragColor = vec4(color, 1.0);
}`;

/* ---- Painted cards -------------------------------------------------------- */

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
};

function cardTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

/** One fir bough seen from above, stem at the bottom, snow lying along the twigs. */
function boughArt(): THREE.CanvasTexture {
  const { c, g } = canvas(256, 256);
  const r = seeded(91);
  g.lineCap = 'round';
  const needles = (x0: number, y0: number, x1: number, y1: number, size: number) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.6);
    const along = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      for (const s of [-1, 1]) {
        const a = along + s * (0.75 + r() * 0.5);
        const l = size * (0.7 + r() * 0.5) * (1 - t * 0.35);
        const v = r();
        g.strokeStyle = `rgb(${26 + v * 34},${62 + v * 52},${50 + v * 34})`;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    }
  };
  const twigs: [number, number, number, number][] = [];
  for (let y = 236; y > 24; y -= 13) {
    const wide = Math.sin(((y - 10) / 246) * Math.PI * 0.82 + 0.1) * 112;
    for (const s of [-1, 1]) twigs.push([128, y, 128 + s * wide * (0.86 + r() * 0.2), y - wide * (0.42 + r() * 0.16)]);
  }
  for (const t of twigs) needles(...t, 13);
  needles(128, 250, 128, 10, 15);
  g.strokeStyle = '#4a3527';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(128, 256);
  g.lineTo(128, 40);
  g.stroke();
  // Snow sits in clumps, thickest towards the middle of the bough.
  for (const [x0, y0, x1, y1] of twigs) {
    for (let t = 0.05; t < 0.92; t += 0.07) {
      if (r() < 0.2 + t * 0.32) continue;
      const w = (9.5 - t * 5) * (0.7 + r() * 0.6);
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      g.fillStyle = `rgba(${206 + r() * 30},${220 + r() * 24},${246},0.96)`;
      g.beginPath();
      g.ellipse(x, y, w, w * 0.62, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  return cardTexture(c);
}

/** A ragged line of distant treetops, tiling sideways. */
export function woodsArt(seed: number): THREE.CanvasTexture {
  const { c, g } = canvas(1024, 128);
  const r = seeded(seed);
  g.fillStyle = '#fff';
  for (let i = 0; i < 95; i++) {
    const x = r() * 1024;
    const h = 38 + r() * 72;
    const w = h * (0.2 + r() * 0.1);
    for (const o of [-1024, 0, 1024]) {
      g.beginPath();
      g.moveTo(x + o, 128 - h);
      for (let k = 1; k <= 7; k++) {
        const y = 128 - h + (h * k) / 7;
        g.lineTo(x + o + (w * k) / 7, y);
        g.lineTo(x + o + ((w * k) / 7) * 0.6, y - 2);
      }
      for (let k = 7; k >= 1; k--) {
        const y = 128 - h + (h * k) / 7;
        g.lineTo(x + o - ((w * k) / 7) * 0.6, y - 2);
        g.lineTo(x + o - (w * k) / 7, y);
      }
      g.fill();
    }
  }
  g.fillRect(0, 108, 1024, 20);
  const t = cardTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function soft(): THREE.CanvasTexture {
  const { c, g } = canvas(64, 64);
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Prints pressed into the snow: a big paw on the left half, a bare foot on the right. */
function printArt(): THREE.CanvasTexture {
  const { c, g } = canvas(256, 128);
  const dent = (x: number, y: number, rx: number, ry: number) => {
    for (const [dy, colour, k] of [[4, 'rgba(214,228,255,0.5)', 1.16], [0, 'rgba(38,52,108,0.6)', 1], [-2, 'rgba(24,34,80,0.45)', 0.7]] as const) {
      g.fillStyle = colour;
      g.beginPath();
      g.ellipse(x, y + dy, rx * k, ry * k, 0, 0, Math.PI * 2);
      g.fill();
    }
  };
  dent(64, 78, 27, 21);
  for (const [x, y] of [[28, 48], [51, 30], [77, 30], [100, 48]]) dent(x, y, 11, 14);
  dent(192, 92, 13, 17);
  dent(190, 58, 17, 20);
  for (let i = 0; i < 5; i++) dent(174 + i * 8.5, 30 + i * 2.2 - (i === 0 ? 2 : 0), i ? 4 : 6.5, i ? 5 : 8);
  return new THREE.CanvasTexture(c);
}

/** Lets the whole street be turned down together. */
const dimmable = (shader: string) => `uniform float dusk;\n${shader.trimEnd().replace(/}$/, '  gl_FragColor.rgb *= dusk;\n}')}`;

/* ---- The street ----------------------------------------------------------- */

export class Outdoors {
  readonly root = new THREE.Group();
  private readonly still = depthTarget(2048);
  private readonly moving = depthTarget(1024);
  private readonly camera = new THREE.OrthographicCamera(-15, 15, 11, -11, 1, 60);
  private readonly depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private readonly bulbs: THREE.Mesh[] = [];
  private readonly smoke: THREE.Sprite[] = [];
  private readonly materials = new Map<string, THREE.ShaderMaterial>();
  private drawn = false;
  private readonly woodland: { material: THREE.MeshBasicMaterial; colour: THREE.Color }[] = [];
  private readonly time = { value: 0 };
  private readonly uniforms = {
    still: { value: this.still.depthTexture },
    moving: { value: this.moving.depthTexture },
    stillMatrix: { value: new THREE.Matrix4() },
    movingMatrix: { value: new THREE.Matrix4() },
    moonlight: { value: MOONLIGHT },
    haze: { value: HAZE },
    lampPos: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -50, 0, 1)) },
    lampColor: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
    dusk: { value: 1 },
  };

  constructor() {
    this.sky();
    this.land();
    this.woods();
    this.street();
    this.snowfall();
  }

  private material(map: THREE.Texture, emissive = 0, define?: 'CARD' | 'GROUND'): THREE.ShaderMaterial {
    const id = `${map.uuid}|${emissive}|${define ?? ''}`;
    let mat = this.materials.get(id);
    if (!mat) {
      this.materials.set(id, (mat = new THREE.ShaderMaterial({
        vertexShader, fragmentShader: dimmable(fragmentShader),
        defines: define ? { [define]: '' } : {},
        side: define === 'CARD' ? THREE.DoubleSide : THREE.FrontSide,
        uniforms: { ...this.uniforms, map: { value: map }, emissive: { value: emissive } },
      })));
    }
    return mat;
  }

  /** Takes a finished batch and relights it for the night air. */
  private add(batch: Batch): void {
    const group = batch.build();
    for (const mesh of group.children as THREE.Mesh[]) {
      const { map, emissive } = (mesh.material as THREE.ShaderMaterial).uniforms;
      mesh.material = this.material(map.value, emissive.value);
    }
    this.root.add(group);
  }

  private lamp(i: number, at: [number, number, number], reach: number, colour: [number, number, number]): void {
    this.uniforms.lampPos.value[i].set(...at, reach);
    this.uniforms.lampColor.value[i].set(...colour);
  }

  private sky(): void {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }',
      fragmentShader: dimmable(skyShader),
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { moon: { value: MOON }, haze: { value: HAZE }, time: this.time, dusk: this.uniforms.dusk },
    }));
    dome.renderOrder = -10;
    dome.userData.noShadow = true;
    this.root.add(dome);
    // Two ranks of forest on the hills, paler the further off.
    for (const [z, h, colour, seed] of [[-68, 8, 0x26376a, 5], [-54, 7, 0x1a2852, 17]] as const) {
      const g = new THREE.PlaneGeometry(150, h);
      const art = woodsArt(seed);
      art.repeat.x = 3;
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: art, color: colour, alphaTest: 0.5 }));
      this.woodland.push({ material: mesh.material, colour: new THREE.Color(colour) });
      mesh.position.set(seed, h / 2 + 1.4, z);
      mesh.userData.noShadow = true;
      this.root.add(mesh);
    }
  }

  private land(): void {
    // Rows crowd together near the camera, where the drifts are seen up close.
    const cols = 150;
    const rows = 130;
    const position: number[] = [];
    const colour: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const z = 7 - 78 * v ** 1.9;
      const half = 9 + 62 * v ** 1.3;
      for (let i = 0; i <= cols; i++) {
        const x = (i / cols - 0.5) * 2 * half;
        position.push(x, ground(x, z), z);
        // Hollows are a shade darker, and so is the trodden path.
        const path = z < -5.5 && z > -23 ? 1 - smooth(Math.abs(x - pathX(z)), 0.55, 0.95) : 0;
        const k = 0.94 + smooth(ground(x, z), -0.15, 0.2) * 0.06 - path * 0.3;
        colour.push(k, k, k);
        uv.push(x / 3, z / 3);
        if (i < cols && j < rows) {
          const a = j * (cols + 1) + i;
          index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('vcolor', new THREE.Float32BufferAttribute(colour, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.material(texture('snow'), 0, 'GROUND'));
    mesh.userData.noShadow = true;
    this.root.add(mesh);

    // Who has been walking here: a big cat out of the trees, bare feet from the house.
    const prints = new THREE.BufferGeometry();
    const p: number[] = [];
    const t: number[] = [];
    const k: number[] = [];
    const stamp = (x: number, z: number, heading: number, size: number, foot: boolean, flip: boolean) => {
      const s = Math.sin(heading) * size;
      const c = Math.cos(heading) * size;
      const at = p.length / 3;
      for (const [u, w] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
        const px = x + u * c + w * s;
        const pz = z - u * s + w * c;
        p.push(px, ground(px, pz) + 0.012, pz);
        const across = (flip ? -u : u) * 0.25 + 0.25;
        t.push(across + (foot ? 0.5 : 0), 0.5 - w * 0.5);
      }
      k.push(at, at + 1, at + 2, at, at + 2, at + 3);
    };
    for (let i = 0; i < 26; i++) {
      const d = i / 25;
      const side = i % 2 ? 1 : -1;
      const x = 0.2 - d * 4.4;
      const z = -0.7 - d * 5.4 - Math.sin(d * 3) * 0.35;
      stamp(x + side * 0.13, z, 0.72 + Math.PI * 2, 0.15, false, side > 0);
    }
    for (let i = 0; i < 20; i++) {
      const d = i / 19;
      const side = i % 2 ? 1 : -1;
      stamp(-0.45 + d * 6.3 + side * 0.03, -0.5 - d * 6.2 - side * 0.1, -0.78, 0.1, true, side > 0);
    }
    prints.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    prints.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
    prints.setIndex(k);
    const tracks = new THREE.Mesh(prints, new THREE.MeshBasicMaterial({ map: printArt(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    tracks.userData.noShadow = true;
    this.root.add(tracks);
  }

  private woods(): void {
    const position: number[] = [];
    const normal: number[] = [];
    const colour: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const wood = new Batch();
    const r = seeded(4242);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();

    /** A fir: rings of drooping boughs, each a creased, bent card. */
    const fir = (x: number, z: number, tall: number, wide: number) => {
      const y0 = ground(x, z) - 0.05;
      wood.lathe(x, y0, z, [[wide * 0.1, 0], [wide * 0.07, tall * 0.3], [0.01, tall * 0.96]], 0x5a4334, 'oak', 7);
      const rings = Math.round(tall * 3.6);
      for (let k = 0; k < rings; k++) {
        const up = k / (rings - 1);
        const reach = wide * (1 - up) ** 0.86 * (0.9 + r() * 0.2) + 0.1;
        const count = Math.max(4, Math.round(9 - up * 5));
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + k * 2.4 + r() * 0.4;
          const y = y0 + tall * (0.1 + up * 0.86) + (r() - 0.5) * 0.12;
          const l = reach * (0.85 + r() * 0.3);
          const lift = 0.25 * up - 0.12;
          const droop = 0.42 + r() * 0.16 - up * 0.2;
          const shade = 0.78 + r() * 0.34;
          const start = position.length / 3;
          for (let s = 0; s <= 3; s++) {
            const t = s / 3;
            const out = l * t;
            const down = l * (lift * t - droop * t * t);
            for (const c of [-1, 0, 1]) {
              const half = l * 0.44 * c;
              p.set(Math.sin(a) * out + Math.cos(a) * half, y + down - Math.abs(c) * l * 0.1, Math.cos(a) * out - Math.sin(a) * half);
              position.push(x + p.x, p.y, z + p.z);
              // Lit as one soft cone, not as a stack of flat cards.
              n.set(Math.sin(a) * 0.75 + Math.cos(a) * c * 0.35, 0.75, Math.cos(a) * 0.75 - Math.sin(a) * c * 0.35).normalize();
              normal.push(n.x, n.y, n.z);
              const k2 = shade * (0.5 + 0.5 * t);
              colour.push(k2, k2, k2);
              uv.push(c * 0.5 + 0.5, t);
            }
          }
          for (let s = 0; s < 3; s++) for (const c of [0, 1]) {
            const q = start + s * 3 + c;
            index.push(q, q + 1, q + 4, q, q + 4, q + 3);
          }
        }
      }
    };
    for (const [x, z, tall, wide] of [[-5.2, -5.6, 4.4, 1.5], [-3.5, -9.5, 5.6, 1.8], [-7.4, -8, 6, 2], [-2.6, -13, 5.2, 1.7], [-6, -14, 7, 2.2], [-10.5, -11, 6.6, 2.1],
      [3.4, -19.5, 5.6, 1.7], [-5, -19.5, 7.4, 2.3], [-13, -17, 7.6, 2.3], [15.5, -15, 6.8, 2.1], [17.5, -21, 7.6, 2.3], [-9, -23, 8, 2.5], [-2.6, -27, 7.2, 2.3], [21, -27, 8.4, 2.5],
      [-18, -26, 8.4, 2.6], [3.4, -36, 5.4, 1.8], [-5, -34, 8.6, 2.6], [12.6, -34, 8.4, 2.6], [7.6, -5.6, 3.6, 1.25]] as const) fir(x, z, tall, wide);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('vcolor', new THREE.Float32BufferAttribute(colour, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    const art = boughArt();
    const boughs = new THREE.Mesh(g, this.material(art, 0, 'CARD'));
    boughs.userData.shadow = new THREE.MeshDepthMaterial({ map: art, alphaTest: 0.42, side: THREE.DoubleSide });
    this.root.add(boughs);

    /** A bare old maple, with snow along the top of every limb. */
    const limb = (from: THREE.Vector3, heading: THREE.Vector3, length: number, radius: number, depth: number) => {
      const bend = new THREE.Vector3((r() - 0.5) * 0.5, 0.16, (r() - 0.5) * 0.5);
      const mid = from.clone().addScaledVector(heading, length * 0.5);
      const next = heading.clone().add(bend).normalize();
      const end = mid.clone().addScaledVector(next, length * 0.5);
      const pts = [from, mid, end].map((q) => q.toArray() as [number, number, number]);
      wood.tube(pts, radius, 0x4b4048, 'oak', 5);
      if (Math.abs(next.y) < 0.86) wood.tube(pts.map(([x, y, z]) => [x, y + radius * 0.75, z] as [number, number, number]), radius * 0.72, 0xeaf1ff, 'white', 4);
      if (!depth) return;
      for (let i = 0; i < (depth > 2 ? 3 : 2); i++) {
        const a = r() * Math.PI * 2;
        const spread = 0.55 + r() * 0.4;
        limb(end, next.clone().add(new THREE.Vector3(Math.sin(a) * spread, 0.1, Math.cos(a) * spread)).normalize(), length * (0.66 + r() * 0.16), radius * 0.62, depth - 1);
      }
    };
    limb(new THREE.Vector3(3.5, ground(3.5, -10.5) - 0.1, -10.5), new THREE.Vector3(-0.06, 1, 0.05).normalize(), 1.9, 0.17, 4);
    this.add(wood);
  }

  /** A two-storey house with snow on the roof and somebody still up. */
  private house(b: Batch, bulbs: Batch[], x: number, z: number, yaw: number, s: number, wall: 'siding' | 'brick', tint: number, lit: number, near: boolean): void {
    const y = ground(x, z) - 0.1;
    const w = 8.4 * s;
    const d = 6 * s;
    const h = 5.2 * s;
    const top = h + 3 * s;
    const o = 0.55 * s;
    const c = Math.cos(yaw);
    const n = Math.sin(yaw);
    const at = (px: number, pz: number): [number, number] => [x + px * c + pz * n, z - px * n + pz * c];
    b.at(x, y, z, yaw);
    b.box(0, 0, 0, w, h, d, tint, wall, { r: 0 });
    b.box(0, 0, 0, w + 0.12, 0.5, d + 0.12, 0x8c8780, 'concrete', { r: 0 });
    b.box(0, h * 0.5, 0, w + 0.1, 0.14, d + 0.1, 0xe9e2d2, 'oak', { r: 0 });
    for (const px of [-1, 1]) for (const pz of [-1, 1]) b.box((px * w) / 2, 0, (pz * d) / 2, 0.22, h, 0.22, 0xe9e2d2, 'oak', { r: 0 });
    // Snow lies thick on the roof, over an edge of shingle.
    for (const [dy, out, key, colour] of [[0, o, 'roof', 0xaab4cc], [0.2 * s, o - 0.07, 'snow', 0xffffff]] as const) {
      const e = h - 0.1 + dy;
      const p = top + dy;
      const q = d / 2 + out;
      const r = w / 2 + out;
      b.quad([[-r, e, q], [r, e, q], [r, p, 0], [-r, p, 0]], colour, key);
      b.quad([[r, e, -q], [-r, e, -q], [-r, p, 0], [r, p, 0]], colour, key);
      b.quad([[-r, e - 0.2 * s, q], [r, e - 0.2 * s, q], [r, e, q], [-r, e, q]], dy ? 0xffffff : 0xe9e2d2, dy ? 'white' : 'oak');
    }
    for (const side of [-1, 1]) {
      const q = d / 2;
      const px = (side * w) / 2;
      b.quad(side > 0 ? [[px, h, q], [px, h, -q], [px, top, 0], [px, top, 0]] : [[px, h, -q], [px, h, q], [px, top, 0], [px, top, 0]], tint, wall);
    }
    b.box(w * 0.26, top - 1.3 * s, -0.4 * s, 0.9 * s, 2.2 * s, 0.9 * s, 0xb58a7c, 'brick', { r: 0 });
    b.box(w * 0.26, top + 0.9 * s, -0.4 * s, 1.1 * s, 0.16, 1.1 * s, 0xffffff, 'snow');
    const front = d / 2 + 0.01;
    b.model(model('porch'), -w * 0.08, 0, front, 0, s);
    [-0.37, -0.08, 0.16, 0.37].forEach((u, i) => {
      for (const floor of [0, 1]) {
        if (!floor && i === 1) continue;
        const on = (lit >> (i * 2 + floor)) & 1;
        b.model(model(on ? 'extWindowLit' : 'extWindowDark'), u * w, (floor * 2.6 + 0.85) * s, front, 0, s);
        if (on && near) {
          const [gx, gz] = at(u * w, front + 0.25);
          this.glow(gx, y + (floor * 2.6 + 1.5) * s, gz, 0xffb45a, 2.6 * s, 0.32);
        }
      }
    });
    b.at();
    // Fairy lights along the eaves and up the gable.
    const string = (from: [number, number, number], to: [number, number, number], count: number) => {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const sag = Math.abs(Math.sin(t * count * 0.45)) * 0.09;
        const [bx, bz] = at(from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t);
        bulbs[i % 2].shape(BALL, bx, y + from[1] + (to[1] - from[1]) * t - sag, bz, 0.12 * s, 0.17 * s, 0.12 * s, FAIRY[i % FAIRY.length], 'glow');
      }
    };
    const r = w / 2 + o;
    string([-r, h - 0.34, d / 2 + o + 0.06], [r, h - 0.34, d / 2 + o + 0.06], 26);
    if (near) {
      const [cx, cz] = at(w * 0.26, -0.4 * s);
      for (let i = 0; i < 7; i++) {
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), color: 0x8e9cc8, transparent: true, depthWrite: false, opacity: 0 }));
        puff.userData = { x: cx, y: y + top + 1.1 * s, z: cz, at: i / 7, noShadow: true };
        this.smoke.push(puff);
        this.root.add(puff);
      }
    }
  }

  private glow(x: number, y: number, z: number, colour: number, size: number, strength: number): void {
    const sprite = halo(colour, size, strength);
    sprite.position.set(x, y, z);
    sprite.userData.noShadow = true;
    this.root.add(sprite);
  }

  private street(): void {
    const b = new Batch();
    const bulbs = [new Batch(), new Batch()];
    this.house(b, bulbs, 9.4, -25, -0.22, 0.95, 'siding', 0xc9d4e2, 0b01100111, true);
    this.house(b, bulbs, -12.5, -31, 0.35, 0.95, 'brick', 0xd8c4bc, 0b00100100, true);
    this.house(b, bulbs, 24, -36, -0.45, 1, 'siding', 0xd9cdb4, 0b10010010, false);
    this.house(b, bulbs, -8.5, -48, 0.12, 1, 'siding', 0xb9c4d6, 0b01000110, false);

    // The fence leans a little and wears its share of the drift.
    for (let x = -11; x < 14; x++) {
      if (Math.abs(x + 0.5 - pathX(-7)) < 1.1) continue;
      const y = Math.min(ground(x + 0.1, -7), ground(x + 0.9, -7)) - 0.2;
      b.model(model('fence'), x + 0.5, y, -7, Math.sin(x * 3.7) * 0.03);
    }
    for (let i = 0; i <= 66; i++) {
      const x = -11 + i * 0.37;
      if (Math.abs(x - pathX(-7)) < 1.2) continue;
      bulbs[i % 2].shape(BALL, x, ground(x, -7) + 0.56 - Math.abs(Math.sin(i * 0.52)) * 0.13, -6.93, 0.06, 0.085, 0.06, FAIRY[i % FAIRY.length], 'glow');
    }
    const lamps: [number, number][] = [[4.1, -5.6], [-7.6, -12.5], [10.4, -10.5]];
    for (const [x, z] of lamps) {
      const y = ground(x, z) - 0.04;
      b.model(model('lampPost'), x, y, z);
      this.glow(x, y + 2.66, z, 0xffc774, 3.4, 0.5);
      this.glow(x, y + 2.66, z, 0xffdfa4, 1.1, 0.7);
    }
    this.lamp(0, [4.1, 2.6, -5.5], 9, [1.9, 1.15, 0.5]);
    this.lamp(1, [-7.6, 2.6, -12.4], 8, [1.7, 1.02, 0.46]);
    this.lamp(2, [8.6, 2.4, -20.6], 9, [1.8, 1.0, 0.42]);
    this.lamp(3, [10.4, 2.6, -10.4], 8, [1.6, 0.96, 0.44]);

    b.model(model('snowman'), -1.35, ground(-1.35, -4.9) - 0.04, -4.9, 0.15, 1);
    b.model(model('postbox'), 5, ground(5, -6.4) - 0.05, -6.4, -0.5);
    for (const [x, z, s, i] of [[2.6, -5.9, 0.85, 1], [-3.2, -6.2, 0.95, 0], [9.6, -7.9, 1, 3], [4.8, -21.8, 1.2, 4], [6.6, -21.6, 1.1, 2], [12.4, -22, 1.2, 5], [-9, -7.9, 1, 6]] as const) {
      b.model(model('snowyBush'), x, ground(x, z) - 0.06, z, i, s);
    }
    this.add(b);
    for (const set of bulbs) {
      const group = set.build({ emissive: 1 });
      for (const mesh of group.children as THREE.Mesh[]) {
        // Each string has its own material so the two can take turns.
        mesh.material = this.material(texture('glow'), 1).clone();
        const { uniforms } = mesh.material as THREE.ShaderMaterial;
        for (const [name, u] of Object.entries(this.uniforms)) uniforms[name] = u;
        this.bulbs.push(mesh);
      }
      group.userData.noShadow = true;
      this.root.add(group);
    }
  }

  private snowfall(): void {
    const count = 900;
    const r = seeded(77);
    const seed: number[] = [];
    for (let i = 0; i < count; i++) seed.push(r(), r(), r());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(seed, 3));
    const flakes = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: this.time, map: { value: SOFT() }, tall: { value: 1 } },
      vertexShader: /* glsl */ `
uniform float time; uniform float tall; varying float vFade;
void main() {
  // Each flake drifts through a box in front of the camera and wraps round.
  vec3 box = vec3(15.0, 7.5, 17.0);
  float slow = 0.55 + position.x * 0.5;
  vec3 p = position * box;
  p.y = mod(p.y - time * slow, box.y);
  p.x = mod(p.x + sin(time * 0.6 + position.z * 40.0) * 0.35 + time * 0.22, box.x);
  vec3 w = p + vec3(-8.0, -0.2, -12.6);
  vec4 view = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = clamp(tall * (0.02 + position.z * 0.022) / max(-view.z, 0.3), 1.0, tall * 0.02);
  vFade = smoothstep(0.35, 1.6, -view.z) * smoothstep(0.0, 0.4, p.y) * (0.5 + 0.5 * position.x);
}`,
      fragmentShader: 'uniform sampler2D map; varying float vFade; void main() { gl_FragColor = vec4(vec3(0.86, 0.92, 1.0), texture2D(map, gl_PointCoord).a * vFade); }',
    }));
    flakes.frustumCulled = false;
    flakes.renderOrder = 5;
    flakes.userData.noShadow = true;
    flakes.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      (flakes.material as THREE.ShaderMaterial).uniforms.tall.value = (target?.height ?? 720) * 1.5;
    };
    this.root.add(flakes);
  }

  /** `dusk` is how much of the street's light is left on, 1 for all of it. */
  update(time: number, dusk = 1): void {
    this.time.value = time;
    this.uniforms.dusk.value = dusk;
    for (const { material, colour } of this.woodland) material.color.copy(colour).multiplyScalar(dusk);
    this.bulbs.forEach((mesh, i) => {
      const k = Math.sin(time * 2.2 + i * Math.PI) > -0.25 ? 1 : 0.3;
      (mesh.material as THREE.ShaderMaterial).uniforms.emissive.value = k;
    });
    for (const puff of this.smoke) {
      const { x, y, z, at } = puff.userData as { x: number; y: number; z: number; at: number };
      const t = (at + time * 0.06) % 1;
      puff.position.set(x + t * 1.9 + Math.sin(t * 7 + at * 9) * 0.18, y + t * 3.4, z);
      puff.scale.setScalar(0.7 + t * 2.3);
      puff.material.opacity = 0.34 * smooth(t, 0, 0.12) * (1 - t);
    }
  }

  /** Draws the shadow maps: the street once, whoever is standing in it every frame. */
  prepare(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const camera = this.camera;
    const aim = (target: THREE.WebGLRenderTarget, matrix: THREE.Matrix4, half: [number, number], centre: THREE.Vector3) => {
      [camera.left, camera.right, camera.top, camera.bottom] = [-half[0], half[0], half[1], -half[1]];
      camera.position.copy(centre).addScaledVector(MOONLIGHT, -30);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    };
    if (!this.drawn) {
      this.drawn = true;
      const hidden: THREE.Object3D[] = scene.children.filter((o) => o !== this.root && o.visible);
      const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
      this.root.traverse((o) => {
        if (o.userData.noShadow && o.visible) hidden.push(o);
        else if (o instanceof THREE.Mesh) {
          swapped.push([o, o.material]);
          o.material = o.userData.shadow ?? this.depth;
        }
      });
      for (const o of hidden) o.visible = false;
      camera.layers.set(0);
      aim(this.still, this.uniforms.stillMatrix.value, [19, 13], new THREE.Vector3(1, 0, -9));
      for (const o of hidden) o.visible = true;
      for (const [mesh, mat] of swapped) mesh.material = mat;
    }
    // Layer 2 holds the characters' solid parts, without their ink.
    const { visible } = this.root;
    this.root.visible = false;
    scene.overrideMaterial = this.depth;
    camera.layers.set(2);
    aim(this.moving, this.uniforms.movingMatrix.value, [3.2, 2.6], new THREE.Vector3(0.1, 0.3, 0.3));
    scene.overrideMaterial = null;
    this.root.visible = visible;
  }
}

let softDot: THREE.CanvasTexture | null = null;
const SOFT = () => (softDot ??= soft());
