import { roomAt, type Furniture } from './map';
import type { Kid, World } from './types';

export const lampReach = { tableLamp: 1.7, floorLamp: 2.8 };
export const FLASHLIGHT_RANGE = 3.6;
export const FLASHLIGHT_COS = 0.82;

/** Distance to the furniture footprint, not the middle of a deep cupboard. */
export function distanceTo(p: Furniture, x: number, z: number): number {
  return Math.hypot(Math.max(0, Math.abs(x - p.x) - p.hw), Math.max(0, Math.abs(z - p.z) - p.hd));
}

export function roomLight(world: World, p: Furniture): 'overhead' | 'lamp' | null {
  if (world.lights[p.room] && world.map.overheads.some(l => l.room === p.room && distanceTo(p, l.x, l.z) <= 5)) return 'overhead';
  if (world.map.lamps.some((l, i) => world.lamps[i] && l.room === p.room && distanceTo(p, l.x, l.z) <= lampReach[l.model])) return 'lamp';
  return null;
}

export function beamRoom(world: World, kid: Kid): number {
  if (!kid.flashlight || !kid.flashlightOn || kid.status !== 'active' || kid.unseen) return -1;
  return roomAt(world.map, kid.floor, kid.x, kid.z);
}

/** Null means the drawer can be searched. Recheck each tick during a search. */
export function searchBlock(world: World, kid: Kid, p: Furniture): string | null {
  if (p.room < 0 || roomAt(world.map, kid.floor, kid.x, kid.z) !== p.room) return 'Enter the room to search';
  const distance = distanceTo(p, kid.x, kid.z);
  const source = roomLight(world, p);
  if (source) return distance <= (source === 'overhead' ? 0.95 : 0.8) ? null : 'Move closer to search';
  if (kid.flashlight && !kid.flashlightOn) return 'Turn on your flashlight';
  if (beamRoom(world, kid) !== p.room) return 'Too dark. Turn on a light';
  if (distance > 0.7) return 'Move closer with the flashlight';
  const dx = p.x - kid.x;
  const dz = p.z - kid.z;
  const facing = -Math.sin(kid.yaw) * dx - Math.cos(kid.yaw) * dz;
  // Aim at the vertical span of the searchable face. A kid looking at
  // the ceiling or down at their own feet cannot light a drawer.
  const low = Math.atan2(-0.85, distance);
  const high = Math.atan2(p.spec.h - 0.85, distance);
  const miss = Math.max(0, low - kid.pitch, kid.pitch - high);
  return facing * Math.cos(miss) >= Math.hypot(dx, dz) * FLASHLIGHT_COS ? null : 'Aim the flashlight at the ' + p.spec.label;
}
