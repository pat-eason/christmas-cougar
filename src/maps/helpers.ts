import type { FurnitureKind } from '../sim/furniture';
import type { Axis, DoorDef, FloorTex, FurnitureDef, Rect, RoomDef, WallTex } from '../sim/map';

export const room = (
  floor: number, id: string, name: string, rects: Rect | Rect[], floorTex: FloorTex, wallTex: WallTex,
  extra: Partial<RoomDef> = {},
): RoomDef => ({
  id, name, floor, floorTex, wallTex,
  rects: typeof rects[0] === 'number' ? [rects as Rect] : (rects as Rect[]),
  ...extra,
});

export const door = (floor: number, axis: Axis, x: number, z: number, extra: Partial<DoorDef> = {}): DoorDef =>
  ({ floor, axis, x, z, ...extra });

/** Furniture for one floor, written as [kind, x, z, quarterTurns?]. */
export const furnish = (floor: number, list: [FurnitureKind, number, number, number?][]): FurnitureDef[] =>
  list.map(([kind, x, z, rot]) => ({ kind, floor, x, z, rot }));
