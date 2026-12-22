/**
 * Direct light, the thing that keeps rooms from looking flat: every lamp and
 * fire is a real light with shadows, moonlight falls through the window frames
 * and hangs in the air as shafts, and everything else is left dark.
 * The soft fill underneath comes from lightgrid.ts.
 */
import * as THREE from 'three';
import { beamRoom } from '../sim/illumination';
import { FLOOR_H } from '../sim/config';
import type { GameMap } from '../sim/map';
import type { World } from '../sim/types';
import { MAX_LIGHTS, MAX_WINDOWS, shared, SHADOW_TILES, staticShadows, dynamicShadows } from './material';

/** A lamp model the level has placed, at the point its light comes from. */
export interface Fixture {
  lamp?: number;
  model: string;
  x: number;
  y: number;
  z: number;
  room: number;
}

interface Source {
  color: [number, number, number];
  radius: number;
  /** Lights that cast shadows look down, or along `facing` for a hearth. */
  shadow?: 'down' | 'out';
  flicker?: 'fire' | 'tv';
}

const WARM: [number, number, number] = [1.0, 0.82, 0.56];
const amber = (k: number): [number, number, number] => [1.0 * k, 0.72 * k, 0.4 * k];
const warm = (k: number): [number, number, number] => [WARM[0] * k, WARM[1] * k, WARM[2] * k];

const SOURCES: Record<string, Source> = {
  flushLamp: { color: warm(1.0), radius: 5.8, shadow: 'down' },
  pendantLamp: { color: warm(0.95), radius: 5.6, shadow: 'down' },
  chandelier: { color: warm(1.15), radius: 7.6, shadow: 'down' },
  floorLamp: { color: amber(0.85), radius: 4.4, shadow: 'down' },
  lampPost: { color: warm(1.3), radius: 7, shadow: 'down' },
  tableLamp: { color: amber(0.55), radius: 3.0 },
  sconce: { color: amber(0.6), radius: 3.4 },
  candelabra: { color: [0.7, 0.4, 0.16], radius: 2.8, flicker: 'fire' },
  fireplace: { color: [1.15, 0.52, 0.16], radius: 5.8, shadow: 'out', flicker: 'fire' },
  tree: { color: [0.36, 0.3, 0.15], radius: 3.0 },
  tv: { color: [0.26, 0.4, 0.9], radius: 3.8, flicker: 'tv' },
  vending: { color: [0.22, 0.62, 0.72], radius: 3.2 },
};
const CEILING = new Set(['flushLamp', 'pendantLamp', 'chandelier']);

interface Light extends Source {
  lamp?: number;
  position: THREE.Vector3;
  facing: THREE.Vector3;
  room: number;
  floor: number;
  /** Follows the room's switch. */
  switched: boolean;
  on: boolean;
  /** 1 for a ceiling fitting, which pools its light beneath it. */
  pool: number;
}

interface Window {
  x: number;
  z: number;
  floor: number;
  room: number;
  axis: 0 | 1;
  /** Direction moonlight travels, into the room and down. */
  dir: THREE.Vector3;
}

const shaftVertex = /* glsl */ `
attribute float along;
varying float vAlong;
varying vec3 vWorld;
void main() {
  vAlong = along;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const shaftFragment = /* glsl */ `
uniform sampler2D roomTex;
uniform vec3 grid;
uniform float room;
uniform float level;
uniform float time;
uniform float strength;
varying float vAlong;
varying vec3 vWorld;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec2 st = vec2(vWorld.x / grid.x, (level + clamp(vWorld.z / grid.y, 0.001, 0.999)) / grid.z);
  if (abs(floor(texture2D(roomTex, st).r * 255.0 + 0.5) - room) > 0.5) discard;
  // Dust drifting through the beam.
  float dust = noise(vWorld * 2.2 + vec3(time * 0.07, -time * 0.11, time * 0.05));
  float motes = smoothstep(0.82, 0.95, noise(vWorld * 17.0 + vec3(time * 0.3, -time * 0.5, 0.0)));
  float fade = (1.0 - vAlong) * smoothstep(0.0, 0.08, vAlong);
  float a = strength * fade * (0.55 + 0.9 * dust + motes * 1.6);
  gl_FragColor = vec4(vec3(0.45, 0.6, 1.0) * a, 1.0);
}`;

/** How many tiles of furniture shadow may be drawn in one frame. */
const BAKES_PER_FRAME = 3;

export class Lighting {
  /** Moonbeams, one group per floor so hidden floors can be skipped. */
  readonly shafts: THREE.Group[] = [];
  private readonly lights: Light[] = [];
  private readonly windows: Window[] = [];
  private readonly rooms: THREE.DataTexture;
  private time = 0;
  private frame = 0;
  private readonly tiles = new Map<Light, { tile: number; used: number }>();
  private readonly shadowCamera = new THREE.PerspectiveCamera();
  private readonly depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private readonly shaftMaterials: THREE.ShaderMaterial[] = [];

  constructor(private readonly map: GameMap, fixtures: readonly Fixture[], switched: ReadonlySet<number>) {
    const { width, depth, floors } = map;
    const ids = new Uint8Array(width * depth * floors * 4);
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < width * depth; i++) ids[(f * width * depth + i) * 4] = map.cells[f][i] + 1;
    }
    this.rooms = new THREE.DataTexture(ids, width, depth * floors, THREE.RGBAFormat);
    this.rooms.needsUpdate = true;
    shared.roomTex.value = this.rooms;

    const add = (kind: string, x: number, y: number, z: number, room: number, floor: number, follows: boolean, facing?: THREE.Vector3, lamp?: number) => {
      const source = SOURCES[kind];
      if (!source || room < 0) return;
      this.lights.push({
        ...source, lamp, position: new THREE.Vector3(x, y, z), facing: facing ?? new THREE.Vector3(0, -1, 0),
        room, floor, switched: follows, on: true, pool: CEILING.has(kind) ? 1 : 0,
      });
    };
    for (const f of fixtures) {
      const floor = map.rooms[f.room].floor;
      // Hang the light clear of the fitting, or its own shade would shadow the room.
      const y = CEILING.has(f.model) ? floor * FLOOR_H + FLOOR_H - 0.55 : f.y;
      add(f.model, f.x, y, f.z, f.room, floor, switched.has(f.room), undefined, f.lamp);
    }
    // A big room's several lamps share the job, so it is not several times as bright.
    const ceiling = new Map<number, number>();
    for (const l of this.lights) if (l.pool) ceiling.set(l.room, (ceiling.get(l.room) ?? 0) + 1);
    for (const l of this.lights) {
      if (!l.pool) continue;
      const share = 1 / (1 + 0.28 * (ceiling.get(l.room)! - 1));
      l.color = [l.color[0] * share, l.color[1] * share, l.color[2] * share];
    }
    for (const f of map.furniture) {
      const facing = new THREE.Vector3(Math.sin((f.rot * Math.PI) / 2), 0, Math.cos((f.rot * Math.PI) / 2));
      const base = f.floor * FLOOR_H;
      const out = (d: number, y: number) => [f.x + facing.x * d, base + y, f.z + facing.z * d] as const;
      if (f.kind === 'fireplace') add('fireplace', ...out(0.45, 0.6), f.room, f.floor, false, facing.clone().setY(0.05).normalize());
      else if (f.kind === 'tree') add('tree', ...out(0.7, 1.3), f.room, f.floor, false);
      else if (f.kind === 'tv') add('tv', ...out(0.55, 0.95), f.room, f.floor, false);
      else if (f.kind === 'vending') add('vending', ...out(0.65, 1.2), f.room, f.floor, false);
    }

    for (const wall of map.walls) {
      if (!wall.window) continue;
      const h = wall.axis === 'h';
      const x = h ? wall.x + 0.5 : wall.x;
      const z = h ? wall.z : wall.z + 0.5;
      for (const [room, other, sign] of [[wall.a, wall.b, -1], [wall.b, wall.a, 1]] as const) {
        if (room < 0 || map.rooms[room].outdoor || (other >= 0 && !map.rooms[other].outdoor)) continue;
        const inward = new THREE.Vector3(h ? 0 : sign, 0, h ? sign : 0);
        const slant = new THREE.Vector3(h ? 0.35 : 0, 0, h ? 0 : 0.35);
        this.windows.push({ x, z, floor: wall.floor, room, axis: h ? 0 : 1, dir: inward.add(slant).setY(-0.68).normalize() });
      }
    }
    this.buildShafts();
  }

  /** Moonbeams from each window down to the floor it lights. */
  private buildShafts(): void {
    for (let floor = 0; floor < this.map.floors; floor++) this.shafts.push(new THREE.Group());
    for (const w of this.windows) {
      const base = w.floor * FLOOR_H;
      const corner = (s: number, y: number) => new THREE.Vector3(w.x + (w.axis === 0 ? s : 0), base + y, w.z + (w.axis === 1 ? s : 0))
        .addScaledVector(w.dir, 0.08);
      const pane = [corner(-0.33, 1.08), corner(0.33, 1.08), corner(0.33, 2.02), corner(-0.33, 2.02)];
      const ground = pane.map((p) => p.clone().addScaledVector(w.dir, (p.y - base - 0.02) / -w.dir.y));
      const position: number[] = [];
      const along: number[] = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        for (const [p, t] of [[pane[i], 0], [pane[j], 0], [ground[j], 1], [pane[i], 0], [ground[j], 1], [ground[i], 1]] as const) {
          position.push(p.x, p.y, p.z);
          along.push(t);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
      const material = new THREE.ShaderMaterial({
        vertexShader: shaftVertex,
        fragmentShader: shaftFragment,
        uniforms: {
          roomTex: shared.roomTex, grid: shared.grid, time: { value: 0 },
          room: { value: w.room + 1 }, level: { value: w.floor }, strength: { value: 0.034 },
        },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      this.shaftMaterials.push(material);
      this.shafts[w.floor].add(new THREE.Mesh(geometry, material));
    }
  }

  /** Follows the light switches. */
  sync(world: World, time: number): void {
    this.time = time;
    shared.beamCount.value = 0;
    for (const kid of world.kids) {
      const room = beamRoom(world, kid);
      if (room < 0 || shared.beamCount.value >= shared.beamPos.value.length) continue;
      const i = shared.beamCount.value++;
      shared.beamPos.value[i].set(kid.x, kid.y + 0.85, kid.z, room + 1);
      shared.beamDir.value[i].set(-Math.sin(kid.yaw), Math.tan(THREE.MathUtils.clamp(kid.pitch, -1, 1)), -Math.cos(kid.yaw)).normalize();
    }
    for (const light of this.lights) light.on = light.lamp === undefined ? !light.switched || world.lights[light.room] : world.lamps[light.lamp];
    for (const m of this.shaftMaterials) m.uniforms.time.value = time;
  }

  /** How brightly lit a spot is, 0..1. */
  brightness(floor: number, x: number, z: number): number {
    const room = this.map.cells[floor]?.[Math.floor(z) * this.map.width + Math.floor(x)] ?? -1;
    let sum = 0;
    for (const l of this.lights) {
      if (!l.on || l.room !== room) continue;
      const reach = 1 - ((l.position.x - x) ** 2 + (l.position.z - z) ** 2) / l.radius ** 2;
      if (reach > 0) sum += reach * reach * (l.color[0] + l.color[1]) * 0.5;
    }
    return Math.min(1, sum);
  }

  /** Chooses the lights that matter to this camera and draws their shadows. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
    contents: readonly THREE.Object3D[], selves: readonly THREE.Object3D[]): void {
    this.frame++;
    camera.updateMatrixWorld();
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const look = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const focus = eye.clone().addScaledVector(look, 3.5);
    const floor = Math.floor(eye.y / FLOOR_H);
    const rank = (x: number, z: number, f: number) => Math.hypot(x - focus.x, z - focus.z) + Math.abs(f - floor) * 7;

    const near = this.lights.filter((l) => l.on && Math.abs(l.floor - floor) <= 1)
      .map((light) => ({ light, score: rank(light.position.x, light.position.z, light.floor) - (light.shadow ? 1 : 0) }))
      .sort((a, b) => a.score - b.score);
    const chosen = near.slice(0, MAX_LIGHTS);
    const edge = near[MAX_LIGHTS]?.score ?? Infinity;

    let bakes = BAKES_PER_FRAME;
    let moving = 0;
    const background = scene.background;
    const visible = contents.map((g) => g.visible);
    const hidden = selves.filter((s) => !s.visible);
    scene.background = null;
    scene.overrideMaterial = this.depth;
    for (const g of contents) g.visible = true;
    for (const s of hidden) s.visible = true;

    chosen.forEach(({ light, score }, i) => {
      // Ease the furthest ones out so nothing pops as you walk.
      const fade = THREE.MathUtils.clamp((edge - score) / 1.5, 0, 1) * this.flicker(light, i);
      shared.lightPos.value[i].set(light.position.x, light.position.y, light.position.z, light.radius);
      shared.lightColor.value[i].set(light.color[0] * fade, light.color[1] * fade, light.color[2] * fade, light.room + 1);
      let still = -1;
      let live = -1;
      if (light.shadow) {
        this.aim(light);
        shared.lightMatrix.value[i].multiplyMatrices(this.shadowCamera.projectionMatrix, this.shadowCamera.matrixWorldInverse);
        let slot = this.tiles.get(light);
        if (!slot && bakes > 0) {
          const tile = this.freeTile();
          if (tile >= 0) {
            bakes--;
            this.draw(renderer, scene, staticShadows, tile, SHADOW_TILES.static, 1);
            this.tiles.set(light, (slot = { tile, used: this.frame }));
          }
        }
        if (slot) {
          slot.used = this.frame;
          still = slot.tile;
        }
        if (moving < SHADOW_TILES.dynamic.x * SHADOW_TILES.dynamic.y) {
          live = moving++;
          this.draw(renderer, scene, dynamicShadows, live, SHADOW_TILES.dynamic, 2);
        }
      }
      shared.lightTile.value[i].set(still, live, light.pool, 0);
    });
    shared.lightCount.value = chosen.length;

    scene.background = background;
    scene.overrideMaterial = null;
    contents.forEach((g, i) => (g.visible = visible[i]));
    for (const s of hidden) s.visible = false;

    const windows = this.windows.filter((w) => Math.abs(w.floor - floor) <= 1)
      .sort((a, b) => rank(a.x, a.z, a.floor) - rank(b.x, b.z, b.floor))
      .slice(0, MAX_WINDOWS);
    windows.forEach((w, i) => {
      shared.windowPos.value[i].set(w.x, w.floor * FLOOR_H, w.z, w.room + 1);
      shared.windowDir.value[i].set(w.dir.x, w.dir.y, w.dir.z, w.axis);
    });
    shared.windowCount.value = windows.length;
  }

  private flicker(light: Light, seed: number): number {
    const t = this.time + seed * 1.7;
    if (light.flicker === 'fire') return 0.86 + Math.sin(t * 11) * 0.07 + Math.sin(t * 23.7) * 0.05 + Math.sin(t * 3.1) * 0.06;
    if (light.flicker === 'tv') return 0.7 + 0.3 * Math.abs(Math.sin(Math.floor(t * 7) * 12.9));
    return 1;
  }

  private aim(light: Light): void {
    const camera = this.shadowCamera;
    camera.fov = light.shadow === 'out' ? 128 : 142;
    camera.near = light.shadow === 'out' ? 0.3 : 0.36;
    camera.far = light.radius + 1;
    camera.position.copy(light.position);
    camera.up.set(0, light.shadow === 'out' ? 1 : 0, light.shadow === 'out' ? 0 : -1);
    camera.lookAt(light.position.clone().add(light.facing));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, atlas: THREE.WebGLRenderTarget, tile: number,
    grid: THREE.Vector2, layer: number): void {
    const w = atlas.width / grid.x;
    const h = atlas.height / grid.y;
    atlas.viewport.set((tile % grid.x) * w, Math.floor(tile / grid.x) * h, w, h);
    atlas.scissor.copy(atlas.viewport);
    atlas.scissorTest = true;
    this.shadowCamera.layers.set(layer);
    renderer.setRenderTarget(atlas);
    renderer.render(scene, this.shadowCamera);
  }

  /** An unused tile, or the one that has gone longest without being looked at. */
  private freeTile(): number {
    const total = SHADOW_TILES.static.x * SHADOW_TILES.static.y;
    const taken = new Set([...this.tiles.values()].map((s) => s.tile));
    for (let i = 0; i < total; i++) if (!taken.has(i)) return i;
    let oldest: Light | null = null;
    let age = this.frame;
    for (const [light, slot] of this.tiles) {
      if (slot.used < age) {
        age = slot.used;
        oldest = light;
      }
    }
    if (!oldest) return -1;
    const { tile } = this.tiles.get(oldest)!;
    this.tiles.delete(oldest);
    return tile;
  }

  dispose(): void {
    this.rooms.dispose();
    this.depth.dispose();
    for (const g of this.shafts) for (const m of g.children) (m as THREE.Mesh).geometry.dispose();
    for (const m of this.shaftMaterials) m.dispose();
    shared.beamCount.value = 0;
    shared.lightCount.value = 0;
    shared.windowCount.value = 0;
  }
}
