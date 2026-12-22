import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/maps';
import { mansion } from '../src/maps/mansion';
import { LightGrid } from '../src/render/lightgrid';
import { overlaps } from '../src/sim/physics';
import { FLOOR_H, KID, TICK_RATE } from '../src/sim/config';
import { roomLight, searchBlock } from '../src/sim/illumination';
import { buildMap, roomAt, stairProgress } from '../src/sim/map';
import { emptyInput } from '../src/sim/types';
import { createWorld, findTarget, step, yawTo } from '../src/sim/world';

const options = { kids: 1, headstart: 60, seed: 3 };

describe.each(MAPS)('$name lighting', def => {
  const map = buildMap(def);
  it('places switches or local lamps within range of every search', () => {
    const world = createWorld(map, options);
    world.lights = map.rooms.map((_, i) => map.switches.some(s => s.room === i));
    world.lamps.fill(true);
    for (const f of map.furniture.filter(f => f.spec.search)) {
      expect(roomLight(world, f), f.kind + ' in ' + map.rooms[f.room].name).toBeTruthy();
    }
    expect([...world.loot.values()].flat().some(item => item.type === 'flashlight')).toBe(true);
    for (const lamp of map.lamps) expect(roomAt(map, lamp.floor, lamp.x, lamp.z)).toBe(lamp.room);
  });

  it('puts the switches in reach from inside their rooms', () => {
    const world = createWorld(map, options);
    const kid = world.kids[0];
    for (const s of map.switches) {
      const reachable = [0.45, 0.7, 0.9].some(d => [0, 0.3, -0.3, 0.5, -0.5].some(side => {
        const x = s.x + s.nx * d + s.nz * side;
        const z = s.z + s.nz * d - s.nx * side;
        if (overlaps(map, s.floor, x, z, KID.radius, c => c.block === 'all')) return false;
        const t = findTarget(world, { ...kid, floor: s.floor, x, z, yaw: yawTo(s.x - x, s.z - z) });
        return t?.type === 'switch' && t.id === s.room;
      }));
      expect.soft(reachable, map.rooms[s.room].name).toBe(true);
    }
  });

  it('keeps ceiling fixtures out of stair openings', () => {
    for (const l of map.overheads) for (const s of map.stairs) {
      if (s.floor === l.floor) expect(stairProgress(s, l.x, l.z)).toBeNull();
    }
  });
});

const map = buildMap(mansion);
it('spills light from the living room into the foyer only through an open doorway', () => {
  const world = createWorld(map, options);
  const grid = new LightGrid(map);
  const door = map.doors.find(d => d.cx === 16 && d.cz === 21)!;
  world.lights.fill(false);
  const red = (swing: number, z = 21) => {
    world.doors[door.id].swing = swing;
    grid.update(world);
    const { data, width } = grid.texture.image;
    return data![(z * width + 17) * (width / map.width) * 4];
  };
  const dark = red(0);
  world.lights[map.rooms.findIndex(r => r.id === 'living')] = true;
  expect(red(0)).toBe(dark);
  const partial = red(0.5);
  expect(partial).toBeGreaterThan(dark);
  expect(red(1)).toBeGreaterThan(partial);
  expect(red(1, 18)).toBe(dark);
  expect(red(0)).toBe(dark);
  grid.texture.dispose();
});

it('stops a search when light is lost and leaves the loot in place', () => {
  const world = createWorld(map, options);
  const kid = world.kids[0];
  const item = map.furniture.find(p => p.kind === 'chest' && p.x === 8)!;
  Object.assign(kid, { floor: item.floor, y: item.floor * FLOOR_H, x: item.x, z: item.z - 0.9, yaw: Math.PI });
  const tick = (interact = false) => step(world, [{ ...emptyInput(Math.PI), interact }], emptyInput());
  world.lights.fill(false);
  world.loot.set(item.id, [{ type: 'flashlight' }]);
  expect(findTarget(world, kid)?.label).toContain('Too dark');
  tick(true);
  expect(kid.busy).toBeNull();
  world.lights[item.room] = true;
  tick(true);
  expect(kid.busy?.type).toBe('search');
  world.lights[item.room] = false;
  tick();
  expect(kid.busy).toBeNull();
  expect(kid.searched.has(item.id)).toBe(false);
  world.lights[item.room] = true;
  tick(true);
  for (let i = 0; i < TICK_RATE * 2; i++) tick();
  expect(kid.flashlight).toBe(true);
  world.lights[item.room] = false;
  expect(searchBlock(world, kid, item)).toBeNull();
  tick();
  step(world, [{ ...emptyInput(Math.PI), toggleLight: true }], emptyInput());
  expect(searchBlock(world, kid, item)).toContain('Turn on');
  step(world, [{ ...emptyInput(Math.PI), toggleLight: true }], emptyInput());
  expect(searchBlock(world, { ...kid, pitch: 1 }, item)).toContain('Aim');
  expect(searchBlock(world, { ...kid, yaw: 0 }, item)).toContain('Aim');
  expect(searchBlock(world, { ...kid, z: kid.z - 0.3 }, item)).toContain('closer');
});

it('lets a kid switch on a bedside lamp independently and search nearby', () => {
  const world = createWorld(map, options);
  const kid = world.kids[0];
  const item = map.furniture.find(p => p.kind === 'nightstand')!;
  Object.assign(kid, { floor: item.floor, y: item.floor * FLOOR_H, x: item.x, z: item.z + 0.8, yaw: 0 });
  world.lights.fill(false);
  expect(findTarget(world, kid)?.type).toBe('lamp');
  step(world, [{ ...emptyInput(), interact: true }], emptyInput());
  expect(roomLight(world, item)).toBe('lamp');
  expect(world.lights[item.room]).toBe(false);
  expect(findTarget(world, kid)?.label).toContain('Search');
  expect(searchBlock(world, { ...kid, z: item.z + 1.13 }, item)).toContain('closer');
  expect(roomLight(world, map.furniture.find(p => p.room === item.room && p.kind === 'wardrobe')!)).toBeNull();
});
