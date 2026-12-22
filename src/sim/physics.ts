import { FLOOR_H } from './config';
import { collidersNear, stairProgress, type Collider, type GameMap } from './map';

export interface Body {
  floor: number;
  x: number;
  y: number;
  z: number;
}

export type SolidTest = (c: Collider) => boolean;

const scratch: Collider[] = [];

/** True when a circle at (x, z) overlaps any solid collider. */
export function overlaps(map: GameMap, floor: number, x: number, z: number, r: number, solid: SolidTest): boolean {
  for (const c of collidersNear(map, floor, x - r, z - r, x + r, z + r, scratch)) {
    if (!solid(c)) continue;
    const dx = x - Math.max(c.x0, Math.min(x, c.x1));
    const dz = z - Math.max(c.z0, Math.min(z, c.z1));
    if (dx * dx + dz * dz < r * r - 1e-6) return true;
  }
  return false;
}

function pushOut(map: GameMap, body: Body, r: number, solid: SolidTest): void {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of collidersNear(map, body.floor, body.x - r, body.z - r, body.x + r, body.z + r, scratch)) {
      if (!solid(c)) continue;
      const px = Math.max(c.x0, Math.min(body.x, c.x1));
      const pz = Math.max(c.z0, Math.min(body.z, c.z1));
      const dx = body.x - px;
      const dz = body.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        body.x = px + (dx / d) * r;
        body.z = pz + (dz / d) * r;
      } else {
        // Centre is inside the box: leave by the nearest face.
        const left = body.x - c.x0;
        const right = c.x1 - body.x;
        const near = body.z - c.z0;
        const far = c.z1 - body.z;
        const m = Math.min(left, right, near, far);
        if (m === left) body.x = c.x0 - r;
        else if (m === right) body.x = c.x1 + r;
        else if (m === near) body.z = c.z0 - r;
        else body.z = c.z1 + r;
      }
      moved = true;
    }
    if (!moved) break;
  }
}

/** Updates floor and height for a body that may be on a flight of stairs. */
export function applyStairs(map: GameMap, body: Body): void {
  for (const s of map.stairs) {
    if (s.floor !== body.floor && s.floor + 1 !== body.floor) continue;
    const t = stairProgress(s, body.x, body.z);
    if (t === null) continue;
    body.floor = t > 0.5 ? s.floor + 1 : s.floor;
    body.y = (s.floor + t) * FLOOR_H;
    return;
  }
  body.y = body.floor * FLOOR_H;
}

export function moveBody(map: GameMap, body: Body, dx: number, dz: number, r: number, solid: SolidTest): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  for (let i = 0; i < steps; i++) {
    body.x += dx / steps;
    body.z += dz / steps;
    pushOut(map, body, r, solid);
    applyStairs(map, body);
  }
}

/** Fraction along the segment where it first enters the box, or null. */
export function segmentBox(
  ax: number, az: number, bx: number, bz: number, c: { x0: number; z0: number; x1: number; z1: number },
): number | null {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  if (Math.abs(dx) < 1e-9) {
    if (ax < c.x0 || ax > c.x1) return null;
  } else {
    const a = (c.x0 - ax) / dx;
    const b = (c.x1 - ax) / dx;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (Math.abs(dz) < 1e-9) {
    if (az < c.z0 || az > c.z1) return null;
  } else {
    const a = (c.z0 - az) / dz;
    const b = (c.z1 - az) / dz;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? t0 : null;
}

/** Number of sight-blocking colliders a straight line crosses on one floor. */
export function wallsBetween(
  map: GameMap, floor: number, ax: number, az: number, bx: number, bz: number, solid: SolidTest, limit = 8,
): number {
  let n = 0;
  for (const c of map.colliders[floor]) {
    if (!c.sight || !solid(c)) continue;
    if (segmentBox(ax, az, bx, bz, c) !== null && ++n >= limit) break;
  }
  return n;
}
