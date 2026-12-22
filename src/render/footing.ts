/**
 * The ground as feet find it. The rules slide everyone up a smooth ramp; what
 * is drawn is a flight of steps, so bodies follow the ramp and paws the treads.
 */
import { FLOOR_H } from '../sim/config';
import { stairProgress, type GameMap } from '../sim/map';

/** Level.ts builds every flight with this many. */
export const TREADS = 12;

export interface Ground {
  ramp: number;
  /** The top of the step, or the same as `ramp` on a level floor. */
  tread: number;
}

/** What is underfoot at a point, for someone at about height `y`. */
export function groundAt(map: GameMap, x: number, z: number, y: number): Ground {
  let best: Ground | null = null;
  for (const s of map.stairs) {
    const t = stairProgress(s, x, z);
    if (t === null) continue;
    const ramp = (s.floor + t) * FLOOR_H;
    if (Math.abs(ramp - y) > 1.2 || (best && Math.abs(ramp - y) > Math.abs(best.ramp - y))) continue;
    best = { ramp, tread: (s.floor + Math.max(1, Math.ceil(t * TREADS)) / TREADS) * FLOOR_H };
  }
  const flat = Math.round(y / FLOOR_H) * FLOOR_H;
  return best ?? { ramp: flat, tread: flat };
}
