/**
 * The building's lighting as a texture: four texels per metre, one band per
 * floor. Each texel is lit by its own room plus spill through open doorways.
 */
import { lampReach } from '../sim/illumination';
import * as THREE from 'three';
import type { GameMap, Lamp } from '../sim/map';
import type { World } from '../sim/types';

const RES = 4;

type RGB = [number, number, number];
const FILL: RGB = [0.125, 0.125, 0.185];
const DARK: RGB = [0.105, 0.145, 0.285];
const MOON: RGB = [0.34, 0.42, 0.68];
const WARM: RGB = [1.0, 0.84, 0.58];

interface Spill {
  x: number;
  z: number;
  /** Door id, or -1 for a permanent hole in the wall. */
  door: number;
  other: number;
  nx: number;
  nz: number;
  width: number;
  slope: number;
}

interface Glow {
  x: number;
  z: number;
  radius: number;
  color: RGB;
}

export class LightGrid {
  readonly texture: THREE.DataTexture;
  private readonly data: Uint8Array;
  private readonly w: number;
  private readonly d: number;
  private readonly lamps: Lamp[][];
  private readonly localLamps: number[][];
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
    for (const lamp of map.overheads) this.lamps[lamp.room].push(lamp);

    this.localLamps = map.rooms.map(() => []);
    map.lamps.forEach((lamp, i) => this.localLamps[lamp.room].push(i));
    this.spills = map.rooms.map(() => []);
    for (const d of map.doors) {
      if (d.kind === 'crawl' || d.kind === 'vault') continue;
      d.rooms.forEach((room, side) => {
        const other = d.rooms[1 - side];
        if (room < 0 || other < 0 || map.rooms[room].outdoor) return;
        // Project away from the nearest fitting through the opening. Keep
        // grazing angles shallow to account for bounce inside the lit room.
        const sign = side ? 1 : -1;
        const nx = d.axis === 'v' ? sign : 0;
        const nz = d.axis === 'h' ? sign : 0;
        let nearest = Infinity;
        let slope = 0;
        for (const lamp of this.lamps[other]) {
          const dx = d.cx - lamp.x;
          const dz = d.cz - lamp.z;
          const distance = Math.hypot(dx, dz);
          if (distance >= nearest) continue;
          nearest = distance;
          const angle = (dx * nz - dz * nx) / Math.max(1, dx * nx + dz * nz);
          slope = THREE.MathUtils.clamp(angle, -0.55, 0.55);
        }
        this.spills[room].push({
          x: d.cx, z: d.cz, door: d.kind === 'open' ? -1 : d.id,
          other, nx, nz, width: d.width, slope,
        });
      });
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
      for (const s of walls) darken(s.x, s.z, s.x + (s.axis === 'h' ? 1 : 0), s.z + (s.axis === 'v' ? 1 : 0), 0.76, 0.43);
      for (const f of solid) darken(f.x - f.hw * 0.85, f.z - f.hd * 0.85, f.x + f.hw * 0.85, f.z + f.hd * 0.85, 0.49, 0.55);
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
      map.lamps.forEach((l, i) => l.floor === floor && (stamp += world.lamps[i] ? '1' : '0'));
      for (const d of map.doors) if (d.floor === floor) stamp += Math.round(world.doors[d.id].swing * 8);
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
        if (room) {
          for (const i of this.localLamps[ri]) {
            if (!world.lamps[i]) continue;
            const lamp = map.lamps[i];
            const reach = 1 - Math.hypot(x - lamp.x, z - lamp.z) / (lampReach[lamp.model] + 0.5);
            if (reach > 0) add(WARM, 0.32 * reach);
          }
        }
        if (room && !room.outdoor) {
          if (world.lights[ri]) {
            // Only the bounce; the lamps themselves are lit in lighting.ts.
            let near = 0;
            for (const l of this.lamps[ri]) near = Math.max(near, 1 - Math.hypot(x - l.x, z - l.z) / 6.5);
            // A switched room recovers its neutral fill plus warm reflected light.
            add(FILL, 1);
            add(WARM, 0.11 + 0.15 * near);
          }
          for (const s of this.spills[ri]) {
            const open = s.door < 0 ? 1 : Math.round(world.doors[s.door].swing * 8) / 8;
            if (open <= 0) continue;
            const moon = map.rooms[s.other].outdoor;
            let strength = moon ? 0.65 : world.lights[s.other] ? 0.56 : 0;
            if (!strength) {
              for (const i of this.localLamps[s.other]) {
                if (!world.lamps[i]) continue;
                const lamp = map.lamps[i];
                const reach = 1 - Math.hypot(s.x - lamp.x, s.z - lamp.z) / lampReach[lamp.model];
                strength = Math.max(strength, 0.32 * reach);
              }
            }
            if (!strength) continue;
            const dx = x - s.x;
            const dz = z - s.z;
            const depth = dx * s.nx + dz * s.nz;
            if (depth < 0 || depth >= 5) continue;
            const across = Math.abs(dx * s.nz - dz * s.nx - depth * s.slope);
            const edge = s.width * open * 0.5 + depth * 0.18;
            const penumbra = 0.16 + depth * 0.14;
            const beam = 1 - THREE.MathUtils.smoothstep(across, edge - penumbra, edge + penumbra);
            const fade = 1 - THREE.MathUtils.smoothstep(depth, 0, 5);
            add(moon ? MOON : WARM, open * beam * fade * strength);
          }
          for (const win of this.windows[ri]) {
            const reach = 1 - Math.hypot(x - win.x, z - win.z) / 2.6;
            if (reach > 0) add(MOON, 0.21 * reach);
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
