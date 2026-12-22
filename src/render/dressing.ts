/**
 * Set dressing: decides what hangs on the walls, sits on the furniture and
 * fills the corners of each room. Purely visual and fixed per map, so nothing
 * here changes how a round plays. Floor items stick to the walls and stay
 * clear of doors, stairs and hiding places.
 */
import { Box3, Matrix4 } from 'three';
import { model as pieces } from './models';
import { flats } from '../maps/flat-styles';
import { FLOOR_H, WALL_T } from '../sim/config';
import type { FurnitureKind } from '../sim/furniture';
import type { Furniture, GameMap, RoomDef } from '../sim/map';

export interface Placement {
  model: string;
  lamp?: number;
  room: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type RoomType =
  | 'living' | 'bedroom' | 'kidroom' | 'bathroom' | 'kitchen' | 'dining' | 'hall' | 'study' | 'play' | 'laundry'
  | 'storage' | 'garage' | 'mail' | 'stair' | 'elevator' | 'yard' | 'balcony' | 'roof';

export function roomType(map: string, room: RoomDef): RoomType {
  const { id } = room;
  if (room.outdoor) return id.startsWith('bal') ? 'balcony' : id === 'roof' ? 'roof' : 'yard';
  if (id.startsWith('elevator')) return 'elevator';
  if (id.startsWith('stair')) return 'stair';
  if (id.startsWith('bath')) return 'bathroom';
  if (/^bed[12]$/.test(id) || id === 'nursery') return 'kidroom';
  if (/^bed/.test(id)) return map === 'apartment' ? 'bedroom' : 'kidroom';
  if (id === 'master' || id === 'guest') return 'bedroom';
  if (id.startsWith('living')) return 'living';
  if (id === 'kitchen') return 'kitchen';
  if (id === 'dining') return 'dining';
  if (id === 'mail') return 'mail';
  if (id === 'music' || id === 'conservatory') return 'living';
  if (id === 'rec' || id === 'playroom') return 'play';
  if (id === 'study' || id === 'office' || id === 'den') return 'study';
  if (id === 'laundry') return 'laundry';
  if (id === 'storage') return 'storage';
  if (id === 'garage') return 'garage';
  return 'hall';
}

interface WallItem {
  model: string;
  width: number;
  /** Lowest point of the item: taller furniture in front rules the spot out. */
  low: number;
  /** At most this many per room. */
  max: number;
}

const wall = (model: string, width: number, low: number, max = 1): WallItem => ({ model, width, low, max });

const ART = {
  landscape: wall('paintingLandscape', 1.1, 1.38, 2),
  portrait: wall('paintingPortrait', 0.72, 1.3),
  duchess: wall('paintingDuchess', 0.76, 1.3),
  hound: wall('paintingHound', 0.76, 1.3),
  still: wall('paintingStill', 0.74, 1.4, 2),
  photos: wall('photoFrames', 0.78, 1.34, 2),
  poster: wall('poster', 0.66, 1.22, 2),
  mirror: wall('mirror', 0.86, 1.18),
  clock: wall('wallClock', 0.46, 1.8),
  wreath: wall('wreath', 0.72, 1.3),
  sconce: wall('sconce', 0.2, 1.6, 3),
  shelf: wall('wallShelf', 0.9, 1.25, 2),
  hooks: wall('coatHooks', 1.0, 0.95),
  radiator: wall('radiator', 0.95, 0.1),
  dartboard: wall('dartboard', 0.6, 1.35),
  tools: wall('toolBoard', 1.2, 1.1, 2),
  pots: wall('potRack', 1.15, 1.35),
  antlers: wall('antlers', 1.2, 1.6, 1),
  towel: wall('towelRail', 0.7, 0.7),
  ac: wall('acWall', 0.95, 2.05),
} satisfies Record<string, WallItem>;

function wallItems(map: string, type: RoomType): WallItem[] {
  const manor = map === 'mansion';
  const flat = map === 'apartment';
  switch (type) {
    case 'living':
      return manor ? [ART.duchess, ART.landscape, ART.mirror, ART.sconce, ART.wreath, ART.radiator, ART.hound]
        : flat ? [ART.ac, ART.poster, ART.photos, ART.clock, ART.shelf, ART.radiator]
        : [ART.photos, ART.landscape, ART.wreath, ART.clock, ART.shelf, ART.radiator];
    case 'bedroom':
      return [ART.still, ART.photos, ART.mirror, ART.shelf, ART.hooks, ART.radiator];
    case 'kidroom':
      return [ART.poster, ART.shelf, ART.photos, ART.hooks, ART.poster, ART.radiator];
    case 'bathroom':
      return [ART.towel, ART.mirror];
    case 'kitchen':
      return [ART.pots, ART.clock, ART.shelf, ART.wreath];
    case 'dining':
      return [ART.landscape, ART.still, ART.sconce, ART.wreath, ART.mirror];
    case 'hall':
      return manor ? [ART.portrait, ART.sconce, ART.antlers, ART.landscape, ART.duchess, ART.wreath, ART.mirror, ART.hound]
        : flat ? [ART.still, ART.sconce, ART.radiator, ART.landscape]
        : [ART.hooks, ART.photos, ART.mirror, ART.landscape, ART.sconce, ART.radiator];
    case 'study':
      return manor ? [ART.portrait, ART.antlers, ART.clock, ART.sconce, ART.shelf]
        : [ART.shelf, ART.still, ART.clock, ART.photos];
    case 'play':
      return [ART.dartboard, ART.poster, ART.shelf, ART.wreath, ART.poster];
    case 'mail':
      return [ART.clock, ART.poster];
    case 'laundry':
    case 'storage':
      return [ART.shelf, ART.tools];
    case 'garage':
      return [ART.tools, ART.shelf, ART.tools];
    case 'stair':
      return [ART.sconce];
    default:
      return [];
  }
}

interface FloorItem {
  model: string;
  /** Clearance needed around it. */
  r: number;
  /** How far its centre sits out from the wall. */
  out: number;
}

const floor = (model: string, r: number, out = r): FloorItem => ({ model, r, out });

const F = {
  teddy: floor('teddyBear', 0.24),
  blocks: floor('toyBlocks', 0.26),
  train: floor('toyTrain', 0.45, 0.22),
  robot: floor('toyRobot', 0.18),
  ball: floor('beachBall', 0.17),
  shoes: floor('shoePile', 0.34, 0.24),
  basket: floor('laundryBasket', 0.33),
  umbrella: floor('umbrellaStand', 0.2),
  trash: floor('trashCan', 0.3, 0.22),
  paint: floor('paintCans', 0.38, 0.24),
  tires: floor('tires', 0.36),
  sled: floor('sled', 0.3, 0.05),
  bike: floor('bicycle', 0.75, 0.16),
  heater: floor('waterHeater', 0.34),
  logs: floor('logBasket', 0.3),
  pizza: floor('pizzaBoxes', 0.36, 0.28),
  bust: floor('bustPedestal', 0.24),
  vase: floor('floorVase', 0.26),
} satisfies Record<string, FloorItem>;

function floorItems(map: string, type: RoomType): FloorItem[] {
  const manor = map === 'mansion';
  const flat = map === 'apartment';
  switch (type) {
    case 'living':
      return flat ? [F.pizza, F.shoes, F.vase] : manor ? [F.vase, F.bust, F.logs] : [F.logs, F.vase, F.teddy];
    case 'bedroom':
      return [F.basket, F.shoes];
    case 'kidroom':
      return [F.teddy, F.blocks, F.train, F.shoes, F.robot, F.ball, F.basket];
    case 'kitchen':
      return [F.trash];
    case 'dining':
      return manor ? [F.vase, F.bust] : [F.vase];
    case 'hall':
      return manor ? [F.bust, F.vase, F.umbrella, F.bust] : [F.umbrella, F.shoes, F.vase];
    case 'study':
      return [manor ? F.bust : F.trash];
    case 'play':
      return [F.train, F.blocks, F.teddy, F.ball, F.robot, F.sled];
    case 'mail':
      return [F.trash, F.umbrella];
    case 'laundry':
      return [F.heater, F.basket, F.basket];
    case 'storage':
      return [F.paint, F.sled, F.trash, F.tires];
    case 'garage':
      return [F.bike, F.tires, F.sled, F.paint, F.trash];
    case 'stair':
      return [F.trash];
    case 'balcony':
      return [F.vase, F.sled];
    default:
      return [];
  }
}

/** A metre of wall seen from inside one room. */
interface Slot {
  room: number;
  floor: number;
  /** Centre of the wall face. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  yaw: number;
  window: boolean;
  used: boolean;
}

function seeded(text: string): () => number {
  let seed = [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 17);
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function wallSlots(map: GameMap): Slot[][] {
  const slots: Slot[][] = map.rooms.map(() => []);
  for (const w of map.walls) {
    if (w.kind !== 'wall') continue;
    for (const side of [0, 1] as const) {
      const ri = side ? w.b : w.a;
      if (ri < 0) continue;
      const sign = side ? 1 : -1;
      const nx = w.axis === 'v' ? sign : 0;
      const nz = w.axis === 'h' ? sign : 0;
      slots[ri].push({
        room: ri,
        floor: w.floor,
        x: (w.axis === 'h' ? w.x + 0.5 : w.x) + (nx * WALL_T) / 2,
        z: (w.axis === 'h' ? w.z : w.z + 0.5) + (nz * WALL_T) / 2,
        nx,
        nz,
        yaw: Math.atan2(nx, nz),
        window: w.window,
        used: false,
      });
    }
  }
  return slots;
}

/** The slot `step` metres along the same wall, if the wall carries on. */
function along(list: Slot[], s: Slot, step: number): Slot | undefined {
  const x = s.x + (s.nx ? 0 : step);
  const z = s.z + (s.nx ? step : 0);
  return list.find((o) => o.nx === s.nx && o.nz === s.nz && Math.abs(o.x - x) < 0.05 && Math.abs(o.z - z) < 0.05);
}

/** Whether furniture standing against this stretch of wall reaches above `low`. */
function covered(furniture: Furniture[], s: Slot, width: number, low: number): boolean {
  return furniture.some((f) => {
    if (f.floor !== s.floor) return false;
    const gap = s.nx ? (f.x - s.x) * s.nx - f.hw : (f.z - s.z) * s.nz - f.hd;
    const offset = s.nx ? Math.abs(f.z - s.z) - f.hd : Math.abs(f.x - s.x) - f.hw;
    return gap < 0.45 && gap > -1.5 && offset < width / 2 && f.spec.h > low - 0.04;
  });
}

const inStairs = (map: GameMap, floorIndex: number, x: number, z: number, pad: number): boolean =>
  map.stairs.some((s) => (s.floor === floorIndex || s.floor === floorIndex - 1)
    && x > s.x - pad && x < s.x + s.w + pad && z > s.z - pad && z < s.z + s.d + pad);

/** Things that stand on a piece of furniture: [model, x, height, z] in its own frame. */
type Topping = [string, number, number, number, number?];

function toppings(f: Furniture, type: RoomType, rnd: () => number): Topping[] {
  const pick = <T>(...list: T[]): T => list[Math.floor(rnd() * list.length)];
  const by: Partial<Record<FurnitureKind, () => Topping[]>> = {
    nightstand: () => [['mug', 0.15, 0.61, 0.14]],
    dresser: () => [[pick('photoStand', 'bookStack', 'snowGlobe', 'phone'), 0.32, 0.99, 0.02]],
    coffeeTable: () => [[pick('bookStack', 'snowGlobe', 'candleStick'), 0.34, 0.45, -0.06], [pick('mug', 'mug', 'fruitBowl'), -0.3, 0.45, 0.1]],
    table: () => (type === 'dining' ? [['plateSetting', 0, 0.805, 0]] : [['fruitBowl', 0.2, 0.805, 0], ['mug', -0.4, 0.805, 0.2]]),
    desk: () => [[pick('paperStack', 'bookStack'), 0.46, 0.8, 0]],
    counter: () => [[pick('toaster', 'radio'), -0.66, 0.93, -0.06], [pick('cookingPot', 'fruitBowl', 'gingerbreadHouse'), 0.1, 0.93, -0.02], [pick('bottles', 'mug'), 0.68, 0.93, -0.08]],
    island: () => [[pick('gingerbreadHouse', 'fruitBowl'), -0.55, 0.945, 0], ['cookiePlate', 0.45, 0.945, 0.15]],
    sink: () => [['bottles', 0.32, 0.89, -0.12]],
    piano: () => [['candelabra', -0.45, 1.0, 0.1], ['photoStand', 0.35, 1.0, -0.2]],
    fireplace: () => [['garland', 0, 1.14, 0.22], ['photoStand', -0.46, 1.2, 0.02], ['snowGlobe', 0.42, 1.2, 0.06], ['candleStick', 0.62, 1.2, 0.02]],
    chest: () => [['teddyBear', -0.2, 0.75, 0, 0.35]],
    vending: () => [],
  };
  return by[f.kind]?.() ?? [];
}

export function dress(map: GameMap): Placement[] {
  const out: Placement[] = [];
  const rnd = seeded(map.def.id);
  const id = map.def.id;
  const slots = wallSlots(map);
  // Furniture collision footprints omit details such as headboards and chimney
  // breasts. Use the exported extents for decorations, once at level creation.
  const local = new Map<string, Box3>();
  const bounds = (name: string, x: number, y: number, z: number, yaw: number) => {
    let box = local.get(name);
    if (!box) {
      box = new Box3();
      for (const { geometry } of pieces(name)) {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        box.union(geometry.boundingBox!);
      }
      local.set(name, box);
    }
    return box.clone().applyMatrix4(new Matrix4().makeRotationY(yaw).setPosition(x, y, z));
  };
  const occupied = map.rooms.map(() => [] as Box3[]);
  for (const f of map.furniture) {
    if (f.room >= 0) occupied[f.room].push(bounds(f.kind, f.x, f.floor * FLOOR_H, f.z, f.rot * Math.PI / 2));
  }
  const fits = (name: string, s: Slot, x = s.x, z = s.z) => {
    const box = bounds(name, x, s.floor * FLOOR_H, z, s.yaw).expandByScalar(0.015);
    // Long curtain rods and shelves must stop before the perpendicular wall.
    const side = s.nx ? 'z' : 'x';
    if (box.min[side] < s[side] - 0.5 && !along(slots[s.room], s, -1)) return false;
    if (box.max[side] > s[side] + 0.5 && !along(slots[s.room], s, 1)) return false;
    return !occupied[s.room].some((other) => box.intersectsBox(other));
  };
  const types = map.rooms.map((r) => roomType(id, r));
  const put = (model: string, room: number, x: number, z: number, y = 0, yaw = 0) => {
    const height = map.rooms[room].floor * FLOOR_H + y;
    if (!map.rooms[room].outdoor) occupied[room].push(bounds(model, x, height, z, yaw));
    out.push({ model, room, x, y: height, z, yaw });
  };
  const onSlot = (model: string, s: Slot) => put(model, s.room, s.x, s.z, 0, s.yaw);

  map.lamps.forEach((lamp, i) => {
    put(map.rooms[lamp.room].outdoor ? 'workLight' : lamp.model, lamp.room, lamp.x, lamp.z, lamp.height);
    out[out.length - 1].lamp = i;
  });

  // The entry bench has its own coat rack and a boot mat.
  if (id === 'house') {
    const hall = map.rooms.findIndex(room => room.id === 'hall');
    put('coatHooks', hall, 11 + WALL_T / 2, 17.96, 0, Math.PI / 2);
    put('shoePile', hall, 12.04, 17.95, 0, Math.PI / 2);
  }
  if (id === 'mansion') {
    const nursery = map.rooms.findIndex(room => room.id === 'nursery');
    put('playMat', nursery, 26.5, 19.9);
    put('toyTrain', nursery, 26.55, 20.5, 0.03, 0.5);
    put('toyBlocks', nursery, 27.3, 19.35, 0.03);
    put('teddyBear', nursery, 25.6, 19.6, 0.03, 0.8);
    put('toyRobot', nursery, 25.75, 20.75, 0.03, 1.8);
  }

  // Ceiling fittings hang where the light already comes from.
  for (const lamp of map.overheads) {
    const type = types[lamp.room];
    if (type === 'elevator') continue;
    const [, , w, d] = map.rooms[lamp.room].rects[0];
    const grand = id === 'mansion' && w * d >= 60;
    const model = grand || (id === 'apartment' && map.rooms[lamp.room].id === 'lobbyMain') ? 'chandelier'
      : type === 'kitchen' || type === 'dining' || type === 'play' || type === 'garage' ? 'pendantLamp' : 'flushLamp';
    put(model, lamp.room, lamp.x, lamp.z, FLOOR_H - 0.01);
  }

  // Furniture decides some of the wall items: cupboards over counters, a
  // cabinet over each bathroom sink.
  for (const f of map.furniture) {
    if (f.room < 0) continue;
    const yaw = (f.rot * Math.PI) / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const flat = id === 'apartment' && f.kind === 'table' ? flats[map.rooms[f.room].name.split(' ')[0]] : undefined;
    const items = flat
      ? flat.table.map<Topping>((item, i) => [item, i ? -0.39 : 0.21, 0.805, i * 0.16])
      : toppings(f, types[f.room], rnd);
    if (id === 'apartment' && f.kind === 'nightstand' && rnd() < 0.45) items.length = 0;
    if (id === 'apartment' && f.kind === 'counter' && rnd() < 0.5) items[1][0] = 'cookiePlate';
    for (const [model, dx, y, dz, turn] of items) {
      put(model, f.room, f.x + dx * cos + dz * sin, f.z - dx * sin + dz * cos, y, yaw + (turn ?? (rnd() - 0.5) * (model === 'garland' ? 0 : 0.5)));
    }
    const hang = f.kind === 'counter' ? 'upperCabinet' : f.kind === 'sink' && types[f.room] === 'bathroom' ? 'medicineCabinet' : null;
    if (!hang) continue;
    // The wall directly behind the piece.
    const bx = f.x - sin * (f.spec.d / 2);
    const bz = f.z - cos * (f.spec.d / 2);
    const behind = slots[f.room].filter((s) => Math.abs(s.yaw - Math.atan2(sin, cos)) < 0.1 && Math.hypot(s.x - bx, s.z - bz) < 1.1);
    if (!behind.length || behind.some((s) => s.window)) continue;
    const near = behind.reduce((a, b) => (Math.hypot(a.x - bx, a.z - bz) < Math.hypot(b.x - bx, b.z - bz) ? a : b));
    put(hang, f.room, near.nx ? near.x : f.x, near.nx ? f.z : near.z, 0, near.yaw);
    for (const s of behind) s.used = true;
  }

  // Switches need their patch of wall.
  for (const list of slots) {
    for (const s of list) {
      if (map.switches.some((w) => w.floor === s.floor && Math.hypot(w.x - s.x, w.z - s.z) < 0.6)) s.used = true;
    }
  }

  map.rooms.forEach((room, ri) => {
    const list = slots[ri];
    const type = types[ri];

    if (!room.outdoor) {
      for (const s of list) {
        if (room.id === 'conservatory') continue;
        if (!s.window || covered(map.furniture, s, 1.3, 1.2)) continue;
        if (!s.used && fits('windowDressing', s)) onSlot('windowDressing', s);
        s.used = true;
        for (const step of [-1, 1]) {
          const beside = along(list, s, step);
          if (beside) beside.used = true;
        }
      }
    }

    // Wall art, spread around the room.
    const counts = new Map<string, number>();
    const items = wallItems(id, type);
    if (id === 'apartment' && type === 'living') {
      const art = [ART.photos, ART.still, ART.landscape, ART.hound, ART.poster];
      const index = Object.keys(flats).indexOf(room.name.split(' ')[0]);
      items[1] = art[(index + 1) % art.length];
    }
    let next = 0;
    const order = [...list].sort(() => rnd() - 0.5);
    for (const s of order) {
      if (!items.length || s.used || s.window || room.outdoor || inStairs(map, s.floor, s.x, s.z, 0.2)) continue;
      for (let k = 0; k < items.length; k++) {
        const item = items[(next + k) % items.length];
        if ((counts.get(item.model) ?? 0) >= item.max) continue;
        const sides = [along(list, s, -1), along(list, s, 1)];
        if (item.width > 0.9 && sides.some((o) => !o || o.used || o.window)) continue;
        if (covered(map.furniture, s, item.width, item.low) || !fits(item.model, s)) continue;
        onSlot(item.model, s);
        counts.set(item.model, (counts.get(item.model) ?? 0) + 1);
        next = (next + k + 1) % items.length;
        s.used = true;
        // Leave a gap either side so the walls can breathe.
        for (const o of sides) if (o) o.used = true;
        break;
      }
    }

    // Floor clutter, against walls and preferably in corners.
    const hearth = map.furniture.some(f => f.room === ri && f.kind === 'fireplace');
    const floors = floorItems(id, type).filter(item => item !== F.logs || hearth);
    if (floors.length) {
      const area = room.rects.reduce((n, [, , w, d]) => n + w * d, 0);
      const want = Math.min(floors.length, type === 'balcony' ? 1 : Math.max(2, Math.round(area / 9)));
      const corner = (s: Slot) => list.filter((o) => o !== s && (o.nx !== 0) !== (s.nx !== 0) && Math.hypot(o.x - s.x, o.z - s.z) < 0.9).length;
      const spots = list.map((s) => ({ s, score: corner(s) + rnd() })).sort((a, b) => b.score - a.score);
      const taken: { x: number; z: number; r: number }[] = [];
      let placed = 0;
      for (const { s } of spots) {
        if (placed >= want) break;
        const item = floors[placed];
        const x = s.x + s.nx * (item.out + 0.02);
        const z = s.z + s.nz * (item.out + 0.02);
        const clear = !inStairs(map, s.floor, x, z, item.r + 0.3)
          && !map.doors.some((d) => d.floor === s.floor && Math.hypot(d.cx - x, d.cz - z) < item.r + 1.0)
          && !map.furniture.some((f) => f.floor === s.floor && f.spec.h > 0.05 && Math.abs(f.x - x) < f.hw + item.r && Math.abs(f.z - z) < f.hd + item.r)
          && !map.def.kidSpawns.some((p) => p.floor === s.floor && Math.hypot(p.x - x, p.z - z) < item.r + 0.4)
          && !(map.def.vents ?? []).some((v) => v.floor === s.floor && Math.hypot(v.x - x, v.z - z) < item.r + 0.5)
          && !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + item.r + 0.1);
        if (!clear || !fits(item.model, s, x, z)) continue;
        put(item.model, ri, x, z, 0, s.yaw);
        taken.push({ x, z, r: item.r });
        placed++;
      }
    }

    rugs(map, ri, type, put);
  });

  for (const d of map.doors) {
    if (d.kind !== 'exit') continue;
    d.rooms.forEach((ri, side) => {
      if (ri < 0 || map.rooms[ri].outdoor) return;
      const push = (side ? 1 : -1) * 0.5;
      put('doormat', ri, d.axis === 'h' ? d.cx : d.cx + push, d.axis === 'h' ? d.cz + push : d.cz, 0.001, d.axis === 'h' ? 0 : Math.PI / 2);
    });
  }

  outdoors(map, types, rnd, put);
  return out;
}

type Put = (model: string, room: number, x: number, z: number, y?: number, yaw?: number) => void;

function rugs(map: GameMap, ri: number, type: RoomType, put: Put): void {
  const room = map.rooms[ri];
  if (room.outdoor) return;
  const id = map.def.id;
  const [x, z, w, d] = room.rects[0];
  const cx = x + w / 2;
  const cz = z + d / 2;
  const clear = !inStairs(map, room.floor, cx, cz, 1) && !(map.def.vents ?? []).some((v) => v.floor === room.floor && Math.hypot(v.x - cx, v.z - cz) < 1.2);
  const small = Math.min(w, d);
  if (type === 'hall' && small >= 3) {
    const long = w > d;
    for (let i = 1; i < (long ? w : d) - 1; i++) {
      const px = long ? x + i + 0.5 : cx;
      const pz = long ? cz : z + i + 0.5;
      if (!inStairs(map, room.floor, px, pz, 0.6)) put('runner', ri, px, pz, 0.004, long ? Math.PI / 2 : 0);
    }
    return;
  }
  if (!clear || small < 3 || room.id === 'nursery') return;
  if (room.id === 'master') {
    if (id === 'mansion') put('manorRug', ri, 8.6, 7.8, 0.005);
    else put('rugBlue', ri, 21, 15, 0.005, Math.PI / 2);
    return;
  }
  if (id === 'mansion' && type === 'dining') {
    put('manorRug', ri, 29.6, 19, 0.005);
    return;
  }
  const turn = w >= d ? 0 : Math.PI / 2;
  if (type === 'living' && small >= 5) put(id === 'mansion' ? 'rugBlue' : flats[room.name.split(' ')[0]]?.rug ?? 'rugGreen', ri, cx, cz, 0.006, turn);
  else if (type === 'kidroom') put('rugRound', ri, cx, cz, 0.006);
  else if (type === 'bedroom' || type === 'study') put('rugGreen', ri, cx, cz, 0.006, turn);
  else if (type === 'dining' && small >= 5) put('rugBlue', ri, cx, cz, 0.004, turn);
  else if (type === 'bathroom') {
    const tub = map.furniture.find((f) => f.room === ri && f.kind === 'bathtub');
    if (tub) put('bathMat', ri, tub.x + Math.sin((tub.rot * Math.PI) / 2) * 0.75, tub.z + Math.cos((tub.rot * Math.PI) / 2) * 0.75, 0.004, (tub.rot * Math.PI) / 2);
  }
}

/** Snowy gardens: trees and bushes hug the far edges, a fence marks the lot. */
function outdoors(map: GameMap, types: RoomType[], rnd: () => number, put: Put): void {
  map.rooms.forEach((room, ri) => {
    if (types[ri] !== 'yard') return;
    const street = room.id === 'street' || room.id === 'driveway';
    let lamps = 0;
    for (const [x, z, w, d] of room.rects) {
      const edges: [number, number, number, number, number][] = [
        // start x, start z, step x, step z, length
        [x, z + 0.25, 1, 0, w], [x, z + d - 0.25, 1, 0, w], [x + 0.25, z, 0, 1, d], [x + w - 0.25, z, 0, 1, d],
      ];
      for (const [sx, sz, dx, dz, length] of edges) {
        // Only edges that face away from the building.
        const mx = sx + (dx * length) / 2;
        const mz = sz + (dz * length) / 2;
        const outX = dz ? Math.round(mx < x + w / 2 ? x - 0.5 : x + w + 0.5) : mx;
        const outZ = dx ? Math.round(mz < z + d / 2 ? z - 1 : z + d) + 0.5 : mz;
        const beyond = outX < 0 || outZ < 0 || outX >= map.width || outZ >= map.depth
          ? -1 : map.cells[room.floor][Math.floor(outZ) * map.width + Math.floor(outX)];
        if (beyond >= 0) continue;
        for (let i = 0; i < length; i++) {
          const px = sx + dx * (i + 0.5);
          const pz = sz + dz * (i + 0.5);
          if (map.furniture.some((f) => f.floor === room.floor && Math.abs(f.x - px) < f.hw + 0.5 && Math.abs(f.z - pz) < f.hd + 0.5)) continue;
          if (!street) put('fence', ri, px, pz, 0, dx ? 0 : Math.PI / 2);
          if (street && i % 9 === 4) {
            put('lampPost', ri, px, pz);
            lamps++;
          } else if (i % 3 === 1 && rnd() < 0.65) {
            const inward = 0.55;
            const nx = dz ? (mx < x + w / 2 ? inward : -inward) : 0;
            const nz = dx ? (mz < z + d / 2 ? inward : -inward) : 0;
            put(rnd() < 0.5 ? 'pineTree' : 'snowyBush', ri, px + nx, pz + nz, 0, rnd() * Math.PI * 2);
          }
        }
      }
    }
    if (room.id === 'front' || room.id === 'frontYard') {
      const [x, z, w, d] = room.rects[0];
      put('snowman', ri, x + 2.2, z + d - 1.6, 0, Math.PI);
      put('postbox', ri, x + w - 1.4, z + d - 0.9, 0, Math.PI);
      if (!lamps) put('lampPost', ri, x + 4.5, z + d - 0.8);
    }
  });
}
