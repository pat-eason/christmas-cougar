/**
 * The building's lighting as a texture: four texels per metre, one band per
 * floor. Each texel is lit by its own room plus spill through open doorways.
 */
import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import type { World } from '../sim/types';

const RES = 4;

type RGB = [number, number, number];
const DARK: RGB = [0.23, 0.27, 0.47];
const MOON: RGB = [0.34, 0.42, 0.68];
const WARM: RGB = [1.0, 0.84, 0.58];

interface Spill {
  x: number;
  z: number;
  /** Door id, or -1 for a permanent hole in the wall. */
  door: number;
  other: number;
}

interface Glow {
  x: number;
  z: number;
  radius: number;
  color: RGB;
}

export interface Lamp {
  room: number;
  floor: number;
  x: number;
  z: number;
}

export function roomLamps(map: GameMap): Lamp[] {
  const lamps: Lamp[] = [];
  map.rooms.forEach((room, ri) => {
    if (room.outdoor || room.noLamp) return;
    for (const [x, z, w, d] of room.rects) {
      if (w < 3 && d < 3) continue;
      const nx = Math.ceil(w / 7);
      const nz = Math.ceil(d / 7);
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) lamps.push({ room: ri, floor: room.floor, x: x + (w * (i + 0.5)) / nx, z: z + (d * (j + 0.5)) / nz });
      }
    }
  });
  return lamps;
}

export class LightGrid {
  readonly texture: THREE.DataTexture;
  private readonly data: Uint8Array;
  private readonly w: number;
  private readonly d: number;
  private readonly lamps: Lamp[][];
  private readonly spills: Spill[][];
  private readonly windows: { x: number; z: number }[][];
  private readonly glows: Glow[][];
  private stamps: string[] = [];
  /** Soft contact shadow on the floor, 0..255, kept in the texture's alpha. */
  private readonly contact: Uint8Array;

  constructor(private readonly map: GameMap) {
    this.w = map.width * RES;
    this.d = map.depth * RES;
    this.data = new Uint8Array(this.w * this.d * map.floors * 4).fill(255);
    this.texture = new THREE.DataTexture(this.data, this.w, this.d * map.floors, THREE.RGBAFormat);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;

    this.lamps = map.rooms.map(() => []);
    for (const lamp of roomLamps(map)) this.lamps[lamp.room].push(lamp);

    this.spills = map.rooms.map(() => []);
    const link = (a: number, b: number, x: number, z: number, door: number) => {
      if (a >= 0) this.spills[a].push({ x, z, door, other: b });
      if (b >= 0) this.spills[b].push({ x, z, door, other: a });
    };
    for (const d of map.doors) {
      if (d.kind === 'crawl' || d.kind === 'vault') continue;
      link(d.rooms[0], d.rooms[1], d.cx, d.cz, d.kind === 'open' ? -1 : d.id);
    }

    this.windows = map.rooms.map(() => []);
    for (const wall of map.walls) {
      if (!wall.window) continue;
      const x = wall.axis === 'h' ? wall.x + 0.5 : wall.x;
      const z = wall.axis === 'h' ? wall.z : wall.z + 0.5;
      for (const r of [wall.a, wall.b]) if (r >= 0 && !map.rooms[r].outdoor) this.windows[r].push({ x, z });
    }

    this.glows = map.rooms.map(() => []);
    for (const f of map.furniture) {
      if (f.room < 0) continue;
      if (f.kind === 'fireplace') this.glows[f.room].push({ x: f.x, z: f.z, radius: 4.5, color: [0.75, 0.34, 0.1] });
      if (f.kind === 'tree') this.glows[f.room].push({ x: f.x, z: f.z, radius: 3, color: [0.36, 0.34, 0.16] });
      if (f.kind === 'vending') this.glows[f.room].push({ x: f.x, z: f.z, radius: 2.5, color: [0.16, 0.3, 0.38] });
    }
    this.contact = this.bakeContact();
  }

  /** Darkening where floors meet walls and around the feet of furniture. */
  private bakeContact(): Uint8Array {
    const { map, w, d } = this;
    const out = new Uint8Array(w * d * map.floors).fill(255);
    for (let floor = 0; floor < map.floors; floor++) {
      const solid = map.furniture.filter((f) => f.floor === floor && f.spec.solid);
      const walls = map.walls.filter((s) => s.floor === floor && s.kind === 'wall');
      const shade = new Float32Array(w * d).fill(1);
      const darken = (x0: number, z0: number, x1: number, z1: number, reach: number, strength: number) => {
        for (let j = Math.max(0, Math.floor((z0 - reach) * RES)); j < Math.min(d, Math.ceil((z1 + reach) * RES)); j++) {
          for (let i = Math.max(0, Math.floor((x0 - reach) * RES)); i < Math.min(w, Math.ceil((x1 + reach) * RES)); i++) {
            const x = (i + 0.5) / RES;
            const z = (j + 0.5) / RES;
            const gap = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
            if (gap < reach) shade[j * w + i] = Math.min(shade[j * w + i], 1 - strength * (1 - gap / reach));
          }
        }
      };
      for (const s of walls) darken(s.x, s.z, s.x + (s.axis === 'h' ? 1 : 0), s.z + (s.axis === 'v' ? 1 : 0), 0.65, 0.36);
      for (const f of solid) darken(f.x - f.hw * 0.85, f.z - f.hd * 0.85, f.x + f.hw * 0.85, f.z + f.hd * 0.85, 0.45, 0.45);
      for (let k = 0; k < w * d; k++) out[floor * w * d + k] = Math.round(shade[k] * 255);
    }
    return out;
  }

  /** Repaints only the floors whose doors or switches have moved. */
  update(world: World): void {
    const { map } = this;
    let dirty = false;
    for (let floor = 0; floor < map.floors; floor++) {
      let stamp = '';
      map.rooms.forEach((r, i) => r.floor === floor && (stamp += world.lights[i] ? '1' : '0'));
      for (const d of map.doors) if (d.floor === floor) stamp += Math.round(world.doors[d.id].swing * 6);
      if (stamp === this.stamps[floor]) continue;
      this.stamps[floor] = stamp;
      this.paint(world, floor);
      dirty = true;
    }
    if (dirty) this.texture.needsUpdate = true;
  }

  private paint(world: World, floor: number): void {
    const { map, data, w, d } = this;
    const cells = map.cells[floor];
    for (let j = 0; j < d; j++) {
      const z = (j + 0.5) / RES;
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5) / RES;
        const ri = cells[Math.floor(z) * map.width + Math.floor(x)];
        const room = ri >= 0 ? map.rooms[ri] : null;
        const base = !room || room.outdoor ? MOON : DARK;
        let r = base[0];
        let g = base[1];
        let b = base[2];
        const add = (c: RGB, k: number) => {
          r += c[0] * k;
          g += c[1] * k;
          b += c[2] * k;
        };
        if (room && !room.outdoor) {
          if (world.lights[ri]) {
            // Only the bounce; the lamps themselves are lit in lighting.ts.
            let near = 0;
            for (const l of this.lamps[ri]) near = Math.max(near, 1 - Math.hypot(x - l.x, z - l.z) / 6.5);
            add(WARM, 0.035 + 0.065 * near);
          }
          for (const s of this.spills[ri]) {
            const open = s.door < 0 ? 1 : world.doors[s.door].swing;
            if (open <= 0) continue;
            const reach = 1 - Math.hypot(x - s.x, z - s.z) / 3.8;
            if (reach <= 0) continue;
            if (s.other >= 0 && world.lights[s.other]) add(WARM, 0.62 * open * reach);
            else if (s.other >= 0 && map.rooms[s.other].outdoor) add(MOON, 0.6 * open * reach);
          }
          for (const win of this.windows[ri]) {
            const reach = 1 - Math.hypot(x - win.x, z - win.z) / 2.6;
            if (reach > 0) add(MOON, 0.12 * reach);
          }
          for (const glow of this.glows[ri]) {
            const reach = 1 - Math.hypot(x - glow.x, z - glow.z) / glow.radius;
            if (reach > 0) add(glow.color, reach * 0.25);
          }
        }
        const o = ((floor * d + j) * w + i) * 4;
        data[o] = Math.min(255, (r / 1.6) * 255);
        data[o + 1] = Math.min(255, (g / 1.6) * 255);
        data[o + 2] = Math.min(255, (b / 1.6) * 255);
        data[o + 3] = this.contact[(floor * d + j) * w + i];
      }
    }
  }
}
