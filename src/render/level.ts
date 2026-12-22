/** Turns a GameMap into meshes: the fixed building, plus doors and lamps that change. */
import { TREADS } from './footing';
import * as THREE from 'three';
import { FLOOR_H, WALL_T } from '../sim/config';
import { dirVec, type DoorSlot, type GameMap, type StairDef, type WallSeg } from '../sim/map';
import type { World } from '../sim/types';
import { Batch, CONE, disposeGroup, BALL, SPHERE } from './batch';
import { dress } from './dressing';
import { model } from './models';
import { halo } from './glow';
import { LightGrid, roomLamps } from './lightgrid';
import { Lighting, type Fixture } from './lighting';
import { shared } from './material';
import { PROPS } from './props';

const DOOR_H = 2.2;
const TRIM = 0xd8cfc0;

/** Where a model's light comes from, and how far its halo spreads. */
const HALOS: Record<string, { y: number; size: number; color: number }> = {
  flushLamp: { y: -0.3, size: 1.1, color: 0xffd58a },
  pendantLamp: { y: -0.55, size: 1.0, color: 0xffd58a },
  chandelier: { y: -0.45, size: 1.7, color: 0xffcf80 },
  floorLamp: { y: 1.45, size: 1.15, color: 0xffc36a },
  tableLamp: { y: 0.3, size: 0.75, color: 0xffc36a },
  candelabra: { y: 0.55, size: 0.7, color: 0xffa844 },
  candleStick: { y: 0.36, size: 0.45, color: 0xffa844 },
  sconce: { y: 1.98, size: 0.8, color: 0xffc36a },
  lampPost: { y: 2.66, size: 1.8, color: 0xffd58a },
};

interface DoorView {
  slot: DoorSlot;
  leaves: THREE.Object3D[];
}

export class Level {
  readonly root = new THREE.Group();
  readonly light: LightGrid;
  readonly lighting: Lighting;
  private readonly fixtures: Fixture[] = [];
  private readonly doors: DoorView[] = [];
  /** Per room: what shows while its lights are on, and while they are off. */
  private readonly lamps = new Map<number, { on: THREE.Group; off: THREE.Group }>();
  private readonly twinkle: THREE.Group[] = [];
  /** How hard each door is being rattled this frame, and the gouges in it so far. */
  private readonly rattled = new Map<number, number>();
  private readonly gouges = new Map<number, number>();
  /** Doors pushed open from the side they would otherwise have swung into. */
  private readonly flipped = new Set<number>();
  /** Bedclothes, by furniture id, kept apart so that a sleeper can throw them off. */
  private readonly quilts = new Map<number, THREE.Group>();
  /** Furniture and clutter, floor by floor, so distant floors can be skipped. */
  private readonly contents: THREE.Group[] = [];

  constructor(private readonly map: GameMap) {
    this.light = new LightGrid(map);
    shared.lightTex.value = this.light.texture;
    shared.grid.value.set(map.width, map.depth, map.floors);

    const batch = new Batch();
    this.floors(batch);
    for (const wall of map.walls) this.wall(batch, wall);
    for (const stair of map.stairs) this.stairs(batch, stair);
    for (const d of map.doors) this.door(batch, d);
    const floors = Array.from({ length: map.floors }, () => new Batch());
    for (const f of map.furniture) {
      const into = f.room >= 0 && !map.rooms[f.room].outdoor ? floors[f.floor] : batch;
      into.at(f.x, f.floor * FLOOR_H, f.z, (f.rot * Math.PI) / 2);
      PROPS[f.kind](into);
    }
    for (const v of map.def.vents ?? []) {
      batch.at(v.x, v.floor * FLOOR_H, v.z).box(0, 0.002, 0, 0.7, 0.02, 0.7, 0x50565e);
      for (let i = -2; i <= 2; i++) batch.box(0, 0.024, i * 0.12, 0.6, 0.006, 0.05, 0x16181c);
    }
    for (const s of map.switches) {
      batch.at(s.x, s.floor * FLOOR_H, s.z).box(s.nx * 0.01, 1.15, s.nz * 0.01, s.nx ? 0.02 : 0.12, 0.18, s.nz ? 0.02 : 0.12, 0xf2eee2);
    }
    this.dressRooms(batch, floors);
    this.root.add(batch.build());
    for (const b of floors) {
      const group = b.build();
      // Layer 1: what throws furniture shadows.
      group.traverse((o) => o.layers.enable(1));
      this.contents.push(group);
      this.root.add(group);
    }
    for (const f of map.furniture) {
      if (f.kind !== 'bed') continue;
      const quilt = new Batch().at(f.x, f.floor * FLOOR_H, f.z, (f.rot * Math.PI) / 2).model(model('bedQuilt')).build();
      this.quilts.set(f.id, quilt);
      this.contents[f.floor].add(quilt);
    }
    this.addTwinkle();
    this.lighting = new Lighting(map, this.fixtures, new Set(roomLamps(map).map((l) => l.room)));
    this.root.add(...this.lighting.shafts);
  }

  /** Where the handle of a door is while it is shut, on the side nearer to `from`. */
  handle(d: DoorSlot, from: { x: number; z: number }): THREE.Vector3 {
    const leaf = d.width > 1 ? d.width / 2 - 0.07 : d.width - 0.07;
    const along = 0.035 + leaf - 0.1;
    const near = d.axis === 'h' ? Math.sign(from.z - d.z) || 1 : Math.sign(from.x - d.x) || 1;
    const y = d.floor * FLOOR_H + 1.02;
    return d.axis === 'h' ? new THREE.Vector3(d.x + along, y, d.z + near * 0.1) : new THREE.Vector3(d.x + near * 0.1, y, d.z + d.width - along);
  }

  /** Has a door swing away from whoever is about to open it. */
  push(door: DoorSlot, from: { x: number; z: number }): void {
    const positive = door.axis === 'h' ? from.z > door.z : from.x > door.x;
    if (positive) this.flipped.add(door.id);
    else this.flipped.delete(door.id);
  }

  /** Shakes a door in its frame. Call every frame it is being knocked about. */
  rattle(door: number, amount: number): void {
    this.rattled.set(door, amount);
  }

  /** Leaves another set of claw marks on the side of a door nearer to `from`. */
  gouge(door: number, from: { x: number; z: number }): void {
    const view = this.doors.find((d) => d.slot.id === door);
    const n = this.gouges.get(door) ?? 0;
    if (!view || n >= 14) return;
    this.gouges.set(door, n + 1);
    const { slot, leaves } = view;
    const i = n % leaves.length;
    const lw = slot.width / leaves.length - 0.07;
    const near = slot.axis === 'h' ? Math.sign(from.z - slot.z) || 1 : Math.sign(from.x - slot.x) || 1;
    const b = new Batch();
    const lean = (n % 2 ? 1 : -1) * 0.35;
    const x = (i ? -1 : 1) * lw * (0.32 + ((n * 0.37) % 0.4));
    for (let j = -1; j <= 1; j++) {
      const y = 0.75 + ((n * 0.29) % 0.5) - Math.abs(j) * 0.04;
      b.box(x + j * 0.075, y, near * 0.052, 0.034, 0.44, 0.012, 0xe2b98a, 'white', { rz: lean });
      b.box(x + j * 0.075 + 0.004, y + 0.01, near * 0.056, 0.02, 0.41, 0.012, 0x2a1710, 'white', { rz: lean });
    }
    leaves[i].add(b.build());
  }

  /** Takes the covers off a bed, for whoever is in it to do as they like with. */
  strip(bed: number): void {
    const quilt = this.quilts.get(bed);
    if (quilt) quilt.visible = false;
  }

  /** Draws this frame's shadows. `selves` cast one even though the camera hides them. */
  shadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, selves: readonly THREE.Object3D[]): void {
    this.lighting.render(renderer, scene, camera, this.contents, selves);
  }

  private floors(batch: Batch): void {
    const { map } = this;
    const inStair = (floor: number, x: number, z: number) =>
      map.stairs.some((s) => s.floor === floor && x > s.x && x < s.x + s.w && z > s.z && z < s.z + s.d);
    batch.at();
    for (let f = 0; f < map.floors; f++) {
      const y = f * FLOOR_H;
      for (let z = 0; z < map.depth; z++) {
        for (let x = 0; x < map.width; x++) {
          const ri = map.cells[f][z * map.width + x];
          if (ri < 0) continue;
          const room = map.rooms[ri];
          if (!inStair(f - 1, x + 0.5, z + 0.5)) {
            const tex = map.def.id === 'mansion' && room.floorTex === 'wood' ? 'parquet' : room.floorTex;
            batch.quad([[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y, z], [x, y, z]], 0xffffff, tex);
          }
          if (!room.outdoor && !inStair(f, x + 0.5, z + 0.5)) {
            const c = y + FLOOR_H - 0.01;
            batch.quad([[x, c, z], [x + 1, c, z], [x + 1, c, z + 1], [x, c, z + 1]], 0x8b847c, 'ceiling');
          }
        }
      }
    }
  }

  /** One side of a wall piece, given in wall-local coordinates (x runs along it). */
  private slab(batch: Batch, w: WallSeg, side: 0 | 1, y: number, h: number, from = 0, to = 1): void {
    const ri = side ? w.b : w.a;
    const tex = ri >= 0 && !this.map.rooms[ri].outdoor ? this.map.rooms[ri].wallTex : 'siding';
    const off = (side ? 1 : -1) * WALL_T / 4;
    batch.box((from + to) / 2, y, off, to - from, h, WALL_T / 2, 0xffffff, tex, { r: 0 });
  }

  private wallOrigin(batch: Batch, floor: number, x: number, z: number, axis: 'h' | 'v'): void {
    // Local +z is the "high" side for both orientations.
    if (axis === 'h') batch.at(x, floor * FLOOR_H, z, 0);
    else batch.at(x, floor * FLOOR_H, z + 1, Math.PI / 2);
  }

  private wall(batch: Batch, w: WallSeg): void {
    this.wallOrigin(batch, w.floor, w.x, w.z, w.axis);
    if (w.kind === 'rail' || w.kind === 'vault') {
      const h = w.kind === 'vault' ? 0.65 : 1.05;
      batch.box(0.5, h - 0.08, 0, 1, 0.08, 0.1, 0x2c2f36);
      for (let i = 0; i < 4; i++) batch.box(0.125 + i * 0.25, 0, 0, 0.045, h - 0.08, 0.045, 0x2c2f36);
      return;
    }
    for (const side of [0, 1] as const) {
      if (w.kind === 'crawl') {
        this.slab(batch, w, side, 0.95, FLOOR_H - 0.95);
        this.slab(batch, w, side, 0, 0.95, 0, 0.1);
        this.slab(batch, w, side, 0, 0.95, 0.9, 1);
      } else {
        this.slab(batch, w, side, 0, FLOOR_H);
        const ri = side ? w.b : w.a;
        if (ri >= 0 && !this.map.rooms[ri].outdoor) this.trim(batch, ri, side);
      }
    }
    if (w.kind === 'crawl') batch.box(0.5, 0.9, 0, 0.86, 0.07, WALL_T + 0.05, TRIM);
    if (w.window) {
      for (const side of [-1, 1]) {
        const z = side * (WALL_T / 2 + 0.012);
        batch.box(0.5, 1.0, z, 0.78, 1.1, 0.014, TRIM).box(0.5, 1.06, z + side * 0.01, 0.66, 0.98, 0.008, 0x4c6da8);
        batch.box(0.5, 1.06, z + side * 0.016, 0.03, 0.98, 0.006, TRIM).box(0.5, 1.53, z + side * 0.016, 0.66, 0.03, 0.006, TRIM);
      }
    }
  }

  /** Skirting, cornice and, in grander rooms, wainscot along one wall face. */
  private trim(batch: Batch, ri: number, side: 0 | 1): void {
    const { wallTex, id } = this.map.rooms[ri];
    if (wallTex === 'concreteWall' || wallTex === 'brick' || wallTex === 'bathTile') return;
    const manor = this.map.def.id === 'mansion';
    const wood = manor || wallTex === 'panel';
    const paint = wood ? 0x6b3f26 : 0xe6dcc6;
    const face = (depth: number) => (side ? 1 : -1) * (WALL_T / 2 + depth / 2);
    const run = (y: number, h: number, depth: number, tint: number, key = 'oak') =>
      batch.box(0.5, y, face(depth), 1, h, depth, tint, key, { r: 0 });
    run(0, 0.15, 0.03, paint);
    run(FLOOR_H - 0.12, 0.11, 0.05, paint);
    run(FLOOR_H - 0.15, 0.03, 0.025, manor ? 0xc99b4a : paint);
    const panelled = wallTex.startsWith('wallpaper') && (manor || id === 'dining' || id === 'hall');
    if (!panelled) return;
    const lower = manor ? 0x7a4a2c : 0xd9ceb4;
    run(0.15, 0.78, 0.012, lower);
    batch.box(0.5, 0.26, face(0.026), 0.7, 0.56, 0.014, manor ? 0x8c5a36 : 0xe6dcc6, 'oak', { r: 0.006 });
    run(0.93, 0.06, 0.038, paint);
  }

  private stairs(batch: Batch, s: StairDef): void {
    const [dx, dz] = dirVec(s.dir);
    const length = dx ? s.w : s.d;
    const width = dx ? s.d : s.w;
    // Local +z climbs the flight.
    batch.at(s.x + s.w / 2 - (dx * s.w) / 2, s.floor * FLOOR_H, s.z + s.d / 2 - (dz * s.d) / 2, Math.atan2(dx, dz));
    const steps = TREADS;
    for (let i = 0; i < steps; i++) {
      const rise = (FLOOR_H / steps) * (i + 1);
      const z = (length / steps) * (i + 0.5);
      batch.box(0, rise - 0.16, z, width - 0.1, 0.16, length / steps + 0.02, 0xc08a58, 'oak');
      // Boxed in underneath, so the flight never looks like it is floating.
      if (rise > 0.16) batch.box(0, 0, z, width - 0.18, rise - 0.16, length / steps, 0x7a4a2c, 'oak', { r: 0 });
      batch.box(0, rise, z, width * 0.55, 0.012, length / steps, 0x8e2f35, 'grain');
      for (const side of [-1, 1]) {
        batch.box((side * width) / 2 - side * 0.05, rise, z, 0.035, 0.86, 0.035, 0xe6dcc6, 'oak', { r: 0 });
      }
    }
    const going = length / steps;
    for (const side of [-1, 1]) {
      const x = (side * width) / 2 - side * 0.05;
      const rail = (z: number): [number, number, number] => [x, (FLOOR_H / steps) * (z / going + 0.5) + 0.88, z];
      batch.tube([rail(going / 2), rail(length / 2), rail(length - going / 2)], 0.045, 0x6e4529, 'oak');
      for (const z of [going / 2, length - going / 2]) {
        const [, top] = rail(z);
        batch.box(x, top - 0.98, z, 0.11, 1.04, 0.11, 0x6e4529, 'oak');
        batch.shape(SPHERE, x, top + 0.13, z, 0.15, 0.15, 0.15, 0x6e4529, 'oak');
      }
    }
  }

  private door(batch: Batch, d: DoorSlot): void {
    if (d.kind === 'crawl' || d.kind === 'vault') return;
    const y = d.floor * FLOOR_H;
    if (d.axis === 'h') batch.at(d.x, y, d.z, 0);
    else batch.at(d.x, y, d.z + d.width, Math.PI / 2);
    // Lintel above the opening, painted for the room on each side.
    const head = d.kind === 'open' ? 2.5 : DOOR_H;
    const rooms: [number, number] = [d.rooms[0], d.rooms[1]];
    rooms.forEach((ri, side) => {
      const tex = ri >= 0 && !this.map.rooms[ri].outdoor ? this.map.rooms[ri].wallTex : 'siding';
      batch.box(d.width / 2, head, ((side ? 1 : -1) * WALL_T) / 4, d.width, FLOOR_H - head, WALL_T / 2, 0xffffff, tex, { r: 0 });
      if (tex !== 'siding' && tex !== 'brick' && tex !== 'concreteWall' && tex !== 'bathTile') {
        const paint = this.map.def.id === 'mansion' || tex === 'panel' ? 0x6b3f26 : 0xe6dcc6;
        batch.box(d.width / 2, FLOOR_H - 0.12, (side ? 1 : -1) * (WALL_T / 2 + 0.025), d.width, 0.11, 0.05, paint, 'oak', { r: 0 });
      }
    });
    for (const x of [0.025, d.width - 0.025]) batch.box(x, 0, 0, 0.07, head, WALL_T + 0.05, TRIM);
    batch.box(d.width / 2, head - 0.02, 0, d.width, 0.07, WALL_T + 0.05, TRIM);
    if (d.kind === 'open') return;

    const view: DoorView = { slot: d, leaves: [] };
    const base = new THREE.Group();
    base.position.set(d.axis === 'h' ? d.x : d.x, y, d.axis === 'h' ? d.z : d.z + d.width);
    base.rotation.y = d.axis === 'h' ? 0 : Math.PI / 2;
    const make = (build: (b: Batch) => void, x: number) => {
      const b = new Batch();
      build(b);
      const leaf = b.build();
      leaf.position.x = x;
      base.add(leaf);
      view.leaves.push(leaf);
    };

    if (d.kind === 'garage') {
      make((b) => {
        for (let i = 0; i < 4; i++) b.box(d.width / 2, i * 0.55, 0, d.width - 0.1, 0.53, 0.08, 0xc9cfd6, 'grain');
        b.box(d.width / 2, 0.3, 0.06, 0.3, 0.06, 0.05, 0x333740);
      }, 0);
    } else {
      const count = d.width > 1 ? 2 : 1;
      const lw = d.width / count - 0.07;
      const tint = d.kind === 'exit' ? 0x8e2f35 : d.kind === 'elevator' ? 0x9aa3ad : d.lockable ? 0x4f6a7a : 0x8d6440;
      for (let i = 0; i < count; i++) {
        const sign = i ? -1 : 1;
        make((b) => {
          b.box((sign * lw) / 2, 0.01, 0, lw, DOOR_H - 0.06, 0.07, tint, 'grain');
          if (d.kind === 'elevator') return;
          for (const z of [-0.042, 0.042]) {
            b.box((sign * lw) / 2, 0.25, z, lw * 0.65, 0.7, 0.014, tint + 0x0c0c08, 'grain');
            b.box((sign * lw) / 2, 1.15, z, lw * 0.65, 0.75, 0.014, tint + 0x0c0c08, 'grain');
            b.shape(SPHERE, sign * (lw - 0.1), 1.02, z * 1.8, 0.09, 0.09, 0.09, 0xd9b45a);
          }
          if (d.kind !== 'exit') return;
          // A wreath on the side that faces the snow.
          const outer = d.rooms[1] < 0 || this.map.rooms[d.rooms[1]].outdoor ? 1 : -1;
          b.model(model('wreath'), (sign * lw) / 2, 0.5, 0, outer > 0 ? 0 : Math.PI, 0.7);
        }, i ? d.width - 0.035 : 0.035);
      }
    }
    this.root.add(base);
    this.doors.push(view);
  }

  /**
   * Fittings, pictures and clutter. Anything that glows indoors is drawn twice,
   * lit and unlit, so it follows the room's light switch.
   */
  private dressRooms(outside: Batch, floors: Batch[]): void {
    const switched = new Set(roomLamps(this.map).map((l) => l.room));
    const rooms = new Map<number, { on: Batch; off: Batch; halos: THREE.Sprite[] }>();
    for (const b of floors) b.at();
    outside.at();
    for (const p of dress(this.map)) {
      const room = this.map.rooms[p.room];
      const batch = room.outdoor ? outside : floors[room.floor];
      const pieces = model(p.model);
      const spread = HALOS[p.model];
      const glow = spread ? halo(spread.color, spread.size) : null;
      glow?.position.set(p.x, p.y + spread.y, p.z);
      if (spread) this.fixtures.push({ model: p.model, x: p.x, y: p.y + spread.y, z: p.z, room: p.room });
      if (!switched.has(p.room)) {
        batch.model(pieces, p.x, p.y, p.z, p.yaw);
        if (glow) this.root.add(glow);
        continue;
      }
      batch.model(pieces, p.x, p.y, p.z, p.yaw, 1, (key) => (key === 'glow' ? null : key));
      if (!pieces.some((piece) => piece.key === 'glow')) continue;
      let lamp = rooms.get(p.room);
      if (!lamp) rooms.set(p.room, (lamp = { on: new Batch(), off: new Batch(), halos: [] }));
      lamp.on.model(pieces, p.x, p.y, p.z, p.yaw, 1, (key) => (key === 'glow' ? key : null));
      lamp.off.model(pieces, p.x, p.y, p.z, p.yaw, 1, (key) => (key === 'glow' ? 'grain' : null));
      if (glow) lamp.halos.push(glow);
    }
    for (const [ri, room] of rooms) {
      const on = room.on.build();
      if (room.halos.length) on.add(...room.halos);
      const off = room.off.build();
      this.lamps.set(ri, { on, off });
      this.root.add(on, off);
    }
  }

  /** Fairy lights and flames, split into two sets that blink alternately. */
  private addTwinkle(): void {
    const sets = [new Batch(), new Batch()];
    const colors = [0xff3b30, 0x34e06a, 0x39a0ff, 0xffd23d];
    for (const f of this.map.furniture) {
      if (f.kind === 'tree') {
        for (let i = 0; i < 24; i++) {
          const t = i / 24;
          const r = 0.64 - t * 0.55;
          const a = i * 2.4;
          sets[i % 2].at(f.x, f.floor * FLOOR_H, f.z).shape(BALL, Math.sin(a) * r, 0.45 + t * 1.7, Math.cos(a) * r, 0.06, 0.075, 0.06, colors[i % 4], 'glow');
        }
      } else if (f.kind === 'fireplace') {
        for (let i = 0; i < 6; i++) {
          const tall = 0.2 + (i % 3) * 0.09;
          sets[i % 2].at(f.x, f.floor * FLOOR_H, f.z, (f.rot * Math.PI) / 2)
            .shape(CONE, -0.25 + i * 0.1, 0.17 + tall / 2, -0.04 + (i % 2) * 0.07, 0.13, tall, 0.1, i % 2 ? 0xff8a1f : 0xffc23a, 'glow');
        }
      }
    }
    for (const set of sets) {
      const group = set.build({ emissive: 1 });
      this.twinkle.push(group);
      this.root.add(group);
    }
    for (const f of this.map.furniture) {
      const lit = f.kind === 'fireplace' ? halo(0xff8a2a, 1.8, 0.45) : f.kind === 'tree' ? halo(0xffd27a, 2.4, 0.22) : null;
      if (!lit) continue;
      lit.position.set(f.x + Math.sin((f.rot * Math.PI) / 2) * 0.25, f.floor * FLOOR_H + (f.kind === 'tree' ? 1.4 : 0.45), f.z + Math.cos((f.rot * Math.PI) / 2) * 0.25);
      this.root.add(lit);
    }
  }

  /** `eye` is the camera's height; without it every floor is drawn. */
  update(world: World, time: number, eye?: number): void {
    this.light.update(world);
    this.lighting.sync(world, time);
    const floor = eye === undefined ? undefined : Math.floor(eye / FLOOR_H);
    this.contents.forEach((group, f) => (group.visible = floor === undefined || Math.abs(f - floor) <= 1));
    this.lighting.shafts.forEach((group, f) => (group.visible = floor === undefined || Math.abs(f - floor) <= 1));
    for (const { slot, leaves } of this.doors) {
      const swing = world.doors[slot.id].swing;
      if (slot.kind === 'garage') {
        leaves[0].position.y = swing * 2.05;
        leaves[0].scale.y = 1 - swing * 0.85;
      } else if (slot.kind === 'elevator') {
        leaves.forEach((leaf, i) => leaf.scale.setX(1 - swing * 0.92) && (leaf.position.x = i ? slot.width - 0.035 : 0.035));
      } else {
        const shake = this.rattled.get(slot.id) ?? 0;
        leaves.forEach((leaf, i) => {
          leaf.rotation.y = (i ? 1 : -1) * (this.flipped.has(slot.id) ? -1 : 1) * (swing * 1.65 + shake * Math.abs(Math.sin(time * 41)) * 0.05);
          leaf.rotation.x = shake * Math.sin(time * 57) * 0.012;
        });
      }
    }
    this.rattled.clear();
    for (const [room, { on, off }] of this.lamps) {
      on.visible = world.lights[room];
      off.visible = !on.visible;
    }
    this.twinkle.forEach((g, i) => (g.visible = (Math.floor(time * 1.6) + i) % 2 === 0 || (time * 7 + i) % 1 < 0.3));
  }

  dispose(): void {
    this.lighting.dispose();
    disposeGroup(this.root);
    this.light.texture.dispose();
  }
}
