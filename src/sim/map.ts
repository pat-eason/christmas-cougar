/**
 * Map format and builder. A map is a stack of floors on a 1 m grid. Rooms are
 * unions of rectangles; walls are generated wherever two different rooms (or a
 * room and the void) touch, and doors punch holes in those walls.
 */
import { WALL_T } from './config';
import { FURNITURE, type FurnitureKind, type FurnitureSpec } from './furniture';

export type Rect = [x: number, z: number, w: number, d: number];

export type FloorTex = 'wood' | 'carpetRed' | 'carpetBlue' | 'carpetGreen' | 'tile' | 'checker' | 'concrete' | 'snow' | 'roof' | 'marble';
export type WallTex = 'wallpaperGreen' | 'wallpaperRed' | 'wallpaperBlue' | 'plaster' | 'panel' | 'brick' | 'bathTile' | 'concreteWall' | 'siding';

export interface RoomDef {
  id: string;
  name: string;
  floor: number;
  rects: Rect[];
  floorTex: FloorTex;
  wallTex: WallTex;
  /** No ceiling, moonlit, walls between two outdoor areas are railings. */
  outdoor?: boolean;
  /** A kid with shoes on who reaches this room has escaped. */
  escape?: boolean;
  noLamp?: boolean;
}

/** 'h' doors sit in a wall running along X at line z; 'v' along Z at line x. */
export type Axis = 'h' | 'v';
export type DoorKind = 'door' | 'exit' | 'garage' | 'open' | 'crawl' | 'vault' | 'elevator';

export interface DoorDef {
  floor: number;
  x: number;
  z: number;
  axis: Axis;
  width?: number;
  kind?: DoorKind;
  /** Can be locked from the inside (apartment front doors). */
  lockable?: boolean;
}

export type Dir = '+x' | '-x' | '+z' | '-z';

/** A straight flight from `floor` up to `floor + 1`, climbing towards `dir`. */
export interface StairDef {
  floor: number;
  x: number;
  z: number;
  w: number;
  d: number;
  dir: Dir;
}

export interface FurnitureDef {
  kind: FurnitureKind;
  floor: number;
  x: number;
  z: number;
  /** Quarter turns; the front faces +z, +x, -z, -x for 0..3. */
  rot?: number;
}

export interface Point {
  floor: number;
  x: number;
  z: number;
}

export interface MapDef {
  floorLamps?: [floor: number, x: number, z: number][];
  id: string;
  name: string;
  blurb: string;
  width: number;
  depth: number;
  floorNames: string[];
  rooms: RoomDef[];
  doors: DoorDef[];
  stairs: StairDef[];
  furniture: FurnitureDef[];
  kidSpawns: Point[];
  cougarSpawn: Point;
  vents?: Point[];
  /** Floors served by the elevator car, which occupies the room `elevator<floor>`. */
  elevatorFloors?: number[];
  roofStyle: 'gable' | 'flat' | 'hip';
}

export interface DoorSlot {
  id: number;
  floor: number;
  x: number;
  z: number;
  axis: Axis;
  width: number;
  kind: DoorKind;
  lockable: boolean;
  cx: number;
  cz: number;
  /** Room indices on the low and high side; -1 is outside the building. */
  rooms: [number, number];
}

export type WallKind = 'wall' | 'rail' | 'crawl' | 'vault';

export interface WallSeg {
  floor: number;
  x: number;
  z: number;
  axis: Axis;
  kind: WallKind;
  /** Room on the low-coordinate side, then the high side. */
  a: number;
  b: number;
  window: boolean;
}

export interface Furniture {
  id: number;
  kind: FurnitureKind;
  spec: FurnitureSpec;
  floor: number;
  x: number;
  z: number;
  rot: number;
  /** Half extents after rotation. */
  hw: number;
  hd: number;
  room: number;
}

export interface Collider {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  block: 'all' | 'cougar';
  sight: boolean;
  /** When set, the collider only exists while that door is closed. */
  door?: number;
}

export interface Lamp {
  room: number;
  floor: number;
  x: number;
  z: number;
}

function roomLamps(map: MapDef): Lamp[] {
  const lamps: Lamp[] = [];
  map.rooms.forEach((room, ri) => {
    if (room.outdoor || room.noLamp) return;
    // The two flights cut through the foyer ceiling. Hang the rear fitting
    // over the strip of intact ceiling between them.
    if (map.id === 'mansion' && room.id === 'foyer') {
      for (const [x, z] of [[20, 15], [18, 21], [22, 21]]) lamps.push({ room: ri, floor: room.floor, x, z });
      return;
    }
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

export interface LightSwitch {
  room: number;
  floor: number;
  x: number;
  z: number;
  /** Unit normal pointing out of the wall into the room. */
  nx: number;
  nz: number;
}

const BUCKET = 2;

export interface GameMap {
  overheads: Lamp[];
  lamps: (Lamp & { model: 'floorLamp' | 'tableLamp'; height: number; furniture?: number })[];
  def: MapDef;
  width: number;
  depth: number;
  floors: number;
  rooms: RoomDef[];
  cells: Int16Array[];
  walls: WallSeg[];
  doors: DoorSlot[];
  stairs: StairDef[];
  furniture: Furniture[];
  switches: LightSwitch[];
  colliders: Collider[][];
  buckets: number[][][];
  bucketCols: number;
}

export function roomAt(map: GameMap, floor: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (floor < 0 || floor >= map.floors || ix < 0 || iz < 0 || ix >= map.width || iz >= map.depth) return -1;
  return map.cells[floor][iz * map.width + ix];
}

export function dirVec(dir: Dir): [number, number] {
  return dir === '+x' ? [1, 0] : dir === '-x' ? [-1, 0] : dir === '+z' ? [0, 1] : [0, -1];
}

/** Progress 0 (foot) to 1 (top) of a point on a flight, or null when outside it. */
export function stairProgress(s: StairDef, x: number, z: number): number | null {
  if (x < s.x || x > s.x + s.w || z < s.z || z > s.z + s.d) return null;
  if (s.dir === '+x') return (x - s.x) / s.w;
  if (s.dir === '-x') return (s.x + s.w - x) / s.w;
  if (s.dir === '+z') return (z - s.z) / s.d;
  return (s.z + s.d - z) / s.d;
}

export function doorAabb(d: { x: number; z: number; axis: Axis; width: number }) {
  const t = WALL_T / 2;
  return d.axis === 'h'
    ? { x0: d.x, z0: d.z - t, x1: d.x + d.width, z1: d.z + t }
    : { x0: d.x - t, z0: d.z, x1: d.x + t, z1: d.z + d.width };
}

export function buildMap(def: MapDef): GameMap {
  const { width, depth } = def;
  const floors = def.floorNames.length;
  const cells = Array.from({ length: floors }, () => new Int16Array(width * depth).fill(-1));

  def.rooms.forEach((room, index) => {
    for (const [rx, rz, rw, rd] of room.rects) {
      for (let z = rz; z < rz + rd; z++) {
        for (let x = rx; x < rx + rw; x++) {
          if (x < 0 || z < 0 || x >= width || z >= depth) throw new Error(`${def.id}: room ${room.id} leaves the grid`);
          const prev = cells[room.floor][z * width + x];
          if (prev !== -1 && prev !== index) {
            throw new Error(`${def.id}: rooms ${def.rooms[prev].id} and ${room.id} overlap at ${x},${z}`);
          }
          cells[room.floor][z * width + x] = index;
        }
      }
    }
  });

  const at = (f: number, x: number, z: number) =>
    x < 0 || z < 0 || x >= width || z >= depth ? -1 : cells[f][z * width + x];

  const doors: DoorSlot[] = [];
  const doorAt = new Map<string, DoorSlot>();
  for (const d of def.doors) {
    const w = d.width ?? 1;
    const slot: DoorSlot = {
      id: doors.length,
      floor: d.floor,
      x: d.x,
      z: d.z,
      axis: d.axis,
      width: w,
      kind: d.kind ?? 'door',
      lockable: d.lockable ?? false,
      cx: d.axis === 'h' ? d.x + w / 2 : d.x,
      cz: d.axis === 'h' ? d.z : d.z + w / 2,
      rooms: d.axis === 'h'
        ? [at(d.floor, d.x, d.z - 1), at(d.floor, d.x, d.z)]
        : [at(d.floor, d.x - 1, d.z), at(d.floor, d.x, d.z)],
    };
    for (let i = 0; i < w; i++) {
      const x = d.axis === 'h' ? d.x + i : d.x;
      const z = d.axis === 'h' ? d.z : d.z + i;
      const a = d.axis === 'h' ? at(d.floor, x, z - 1) : at(d.floor, x - 1, z);
      const b = at(d.floor, x, z);
      if (a === b) throw new Error(`${def.id}: door at floor ${d.floor} ${d.x},${d.z},${d.axis} is not on a wall`);
      doorAt.set(`${d.floor}:${d.axis}:${x}:${z}`, slot);
    }
    doors.push(slot);
  }

  const walls: WallSeg[] = [];
  const addEdge = (floor: number, x: number, z: number, axis: Axis, a: number, b: number) => {
    if (a === b) return;
    const ra = a >= 0 ? def.rooms[a] : null;
    const rb = b >= 0 ? def.rooms[b] : null;
    if (ra?.escape && rb?.escape) return;
    const door = doorAt.get(`${floor}:${axis}:${x}:${z}`);
    let kind: WallKind = 'wall';
    if ((!ra || ra.outdoor) && (!rb || rb.outdoor)) kind = 'rail';
    if (door) {
      if (door.kind !== 'crawl' && door.kind !== 'vault') return;
      kind = door.kind;
    }
    const exterior = !ra || !rb || !!ra.outdoor !== !!rb.outdoor;
    const glasshouse = def.id === 'mansion' && floor === 0 && axis === 'h' && z === 4 && x >= 13 && x < 20;
    const window = kind === 'wall' && exterior && floor > (def.id === 'house' ? 0 : -1) && (glasshouse || (x * 7 + z * 5 + floor) % 4 === 1);
    walls.push({ floor, x, z, axis, kind, a, b, window });
  };

  for (let f = 0; f < floors; f++) {
    for (let z = 0; z <= depth; z++) for (let x = 0; x < width; x++) addEdge(f, x, z, 'h', at(f, x, z - 1), at(f, x, z));
    for (let z = 0; z < depth; z++) for (let x = 0; x <= width; x++) addEdge(f, x, z, 'v', at(f, x - 1, z), at(f, x, z));
  }

  const furniture: Furniture[] = def.furniture.map((f, id) => {
    const s: FurnitureSpec = FURNITURE[f.kind];
    const rot = f.rot ?? 0;
    const room = at(f.floor, Math.floor(f.x), Math.floor(f.z));
    return {
      id, kind: f.kind, spec: s, floor: f.floor, x: f.x, z: f.z, rot, room,
      hw: (rot % 2 ? s.d : s.w) / 2,
      hd: (rot % 2 ? s.w : s.d) / 2,
    };
  });

  const colliders: Collider[][] = Array.from({ length: floors }, () => []);
  const t = WALL_T / 2;
  for (const w of walls) {
    const box = w.axis === 'h'
      ? { x0: w.x, z0: w.z - t, x1: w.x + 1, z1: w.z + t }
      : { x0: w.x - t, z0: w.z, x1: w.x + t, z1: w.z + 1 };
    colliders[w.floor].push({
      ...box,
      block: w.kind === 'crawl' ? 'cougar' : 'all',
      sight: w.kind === 'wall' || w.kind === 'crawl',
    });
  }
  for (const d of doors) {
    if (d.kind === 'open' || d.kind === 'crawl' || d.kind === 'vault') continue;
    colliders[d.floor].push({ ...doorAabb(d), block: 'all', sight: true, door: d.id });
  }
  for (const f of furniture) {
    if (!f.spec.solid) continue;
    colliders[f.floor].push({
      x0: f.x - f.hw, z0: f.z - f.hd, x1: f.x + f.hw, z1: f.z + f.hd,
      block: 'all', sight: f.spec.h >= 1.7,
    });
  }
  // Banisters: a flight can only be entered from its foot or its head.
  for (const s of def.stairs) {
    const along = s.dir[1] === 'x';
    const rail = (floor: number, x0: number, z0: number, x1: number, z1: number) =>
      colliders[floor].push({ x0: x0 - t / 2, z0: z0 - t / 2, x1: x1 + t / 2, z1: z1 + t / 2, block: 'all', sight: false });
    for (const floor of [s.floor, s.floor + 1]) {
      if (along) {
        rail(floor, s.x, s.z, s.x + s.w, s.z);
        rail(floor, s.x, s.z + s.d, s.x + s.w, s.z + s.d);
      } else {
        rail(floor, s.x, s.z, s.x, s.z + s.d);
        rail(floor, s.x + s.w, s.z, s.x + s.w, s.z + s.d);
      }
    }
    const [dx, dz] = dirVec(s.dir);
    const end = (floor: number, high: boolean) => {
      if (along) {
        const x = (dx > 0) === high ? s.x + s.w : s.x;
        rail(floor, x, s.z, x, s.z + s.d);
      } else {
        const z = (dz > 0) === high ? s.z + s.d : s.z;
        rail(floor, s.x, z, s.x + s.w, z);
      }
    };
    end(s.floor, true);
    end(s.floor + 1, false);
  }

  const bucketCols = Math.ceil(width / BUCKET) + 1;
  const bucketRows = Math.ceil(depth / BUCKET) + 1;
  const buckets = colliders.map((list) => {
    const grid: number[][] = Array.from({ length: bucketCols * bucketRows }, () => []);
    list.forEach((c, i) => {
      for (let bz = Math.max(0, Math.floor(c.z0 / BUCKET)); bz <= Math.min(bucketRows - 1, Math.floor(c.z1 / BUCKET)); bz++) {
        for (let bx = Math.max(0, Math.floor(c.x0 / BUCKET)); bx <= Math.min(bucketCols - 1, Math.floor(c.x1 / BUCKET)); bx++) {
          grid[bz * bucketCols + bx].push(i);
        }
      }
    });
    return grid;
  });

  const switches: LightSwitch[] = [];
  def.rooms.forEach((room, ri) => {
    if (room.outdoor || room.noLamp) return;
    for (const d of doors) {
      if (d.floor !== room.floor || d.kind === 'crawl' || d.kind === 'vault' || d.kind === 'elevator') continue;
      const side = d.rooms.indexOf(ri);
      if (side < 0) continue;
      const inward = side === 0 ? -1 : 1;
      for (const off of [-0.3, d.width + 0.3]) {
        const x = d.axis === 'h' ? d.x + off : d.x + inward * 0.1;
        const z = d.axis === 'h' ? d.z + inward * 0.1 : d.z + off;
        const probeX = d.axis === 'h' ? x : d.x + inward * 0.5;
        const probeZ = d.axis === 'h' ? d.z + inward * 0.5 : z;
        const inRoom = at(room.floor, Math.floor(probeX), Math.floor(probeZ)) === ri;
        const behind = d.axis === 'h'
          ? at(room.floor, Math.floor(probeX), Math.floor(d.z - inward * 0.5))
          : at(room.floor, Math.floor(d.x - inward * 0.5), Math.floor(probeZ));
        if (inRoom && behind !== ri) {
          switches.push({ room: ri, floor: room.floor, x, z, nx: d.axis === 'h' ? 0 : inward, nz: d.axis === 'h' ? inward : 0 });
          return;
        }
      }
    }
  });

  const lamps: GameMap['lamps'] = (def.floorLamps ?? []).map(([floor, x, z]) => ({
    model: 'floorLamp', floor, x, z, height: 0, room: at(floor, Math.floor(x), Math.floor(z)),
  }));
  for (const f of furniture) {
    if (f.kind !== 'nightstand' && f.kind !== 'dresser') continue;
    const [dx, dz, height] = f.kind === 'nightstand' ? [-0.05, -0.06, 0.61] : [-0.34, 0, 0.99];
    const a = f.rot * Math.PI / 2;
    lamps.push({ model: 'tableLamp', floor: f.floor, room: f.room, height, furniture: f.id,
      x: f.x + dx * Math.cos(a) + dz * Math.sin(a), z: f.z - dx * Math.sin(a) + dz * Math.cos(a) });
  }
  return {
    lamps, overheads: roomLamps(def), def, width, depth, floors, rooms: def.rooms, cells, walls, doors, stairs: def.stairs,
    furniture, switches, colliders, buckets, bucketCols,
  };
}

/** Colliders whose bucket overlaps the given box (may contain repeats). */
export function collidersNear(map: GameMap, floor: number, x0: number, z0: number, x1: number, z1: number, out: Collider[]): Collider[] {
  out.length = 0;
  const cols = map.bucketCols;
  const grid = map.buckets[floor];
  const rows = grid.length / cols;
  for (let bz = Math.max(0, Math.floor(z0 / BUCKET)); bz <= Math.min(rows - 1, Math.floor(z1 / BUCKET)); bz++) {
    for (let bx = Math.max(0, Math.floor(x0 / BUCKET)); bx <= Math.min(cols - 1, Math.floor(x1 / BUCKET)); bx++) {
      for (const i of grid[bz * cols + bx]) out.push(map.colliders[floor][i]);
    }
  }
  return out;
}
