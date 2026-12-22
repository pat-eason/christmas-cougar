import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/maps';
import { CougarBot, createKidBots } from '../src/sim/bots';
import { TICK_RATE } from '../src/sim/config';
import { buildMap, roomAt } from '../src/sim/map';
import { Nav, pointGoal, type NavGoal } from '../src/sim/nav';
import { createWorld, findTarget, maul, step, yawTo } from '../src/sim/world';
import { emptyInput } from '../src/sim/types';

const furnitureGoal = (p: { floor: number; x: number; z: number; hw: number; hd: number }): NavGoal =>
  ({ floor: p.floor, x0: p.x - p.hw, z0: p.z - p.hd, x1: p.x + p.hw, z1: p.z + p.hd, reach: 0.8 });

describe.each(MAPS)('$name', (def) => {
  const map = buildMap(def);
  const kidNav = new Nav(map, 'kid');
  const cougarNav = new Nav(map, 'cougar');
  const start = def.kidSpawns[0];

  it('lets kids reach every searchable or hideable thing from every bed', () => {
    const bad: string[] = [];
    for (const spawn of def.kidSpawns) {
      for (const p of map.furniture) {
        if (!(p.spec.search || p.spec.hide)) continue;
        if (!kidNav.findPath(spawn, furnitureGoal(p))) bad.push(`${p.kind}@${p.floor}:${p.x},${p.z} from ${spawn.x},${spawn.z}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('has exits that are reachable from every bed', () => {
    for (const d of map.doors.filter((x) => x.kind === 'exit' || x.kind === 'garage')) {
      for (const spawn of def.kidSpawns) {
        expect(kidNav.findPath(spawn, pointGoal({ floor: d.floor, x: d.cx, z: d.cz }, 1)), `exit ${d.id}`).not.toBeNull();
      }
    }
  });

  it('lets the cougar reach every indoor room', () => {
    const bad: string[] = [];
    map.rooms.forEach((r) => {
      if (r.outdoor || r.id.startsWith('elevator')) return;
      const [x, z, w, d] = r.rects[0];
      const goal: NavGoal = { floor: r.floor, x0: x + 0.5, z0: z + 0.5, x1: x + w - 0.5, z1: z + d - 0.5, reach: 0.1 };
      if (!cougarNav.findPath(def.cougarSpawn, goal)) bad.push(r.id);
    });
    expect(bad).toEqual([]);
  });

  it('puts spawns, vents and switches inside rooms', () => {
    for (const s of [...def.kidSpawns, def.cougarSpawn, ...(def.vents ?? [])]) {
      expect(roomAt(map, s.floor, s.x, s.z)).toBeGreaterThanOrEqual(0);
    }
    expect(map.switches.length).toBeGreaterThan(3);
  });

  it('freezes the cougar for the headstart', () => {
    const world = createWorld(map, { kids: 1, headstart: 2, seed: 1 });
    const x = world.cougar.x;
    for (let i = 0; i < TICK_RATE; i++) step(world, [emptyInput()], { ...emptyInput(), moveY: 1 });
    expect(world.cougar.x).toBe(x);
    for (let i = 0; i < TICK_RATE * 2; i++) step(world, [emptyInput()], emptyInput());
    expect(world.phase).toBe('hunt');
  });

  it('lets a kid with shoes and the key walk out of an exit', () => {
    const world = createWorld(map, { kids: 1, headstart: 0, seed: 3 });
    const kid = world.kids[0];
    const d = map.doors.find((x) => x.kind === 'exit')!;
    const out = d.rooms.findIndex((r) => r >= 0 && map.rooms[r].escape) === 0 ? -1 : 1;
    kid.floor = d.floor;
    kid.x = d.cx + (d.axis === 'v' ? -out * 0.7 : 0);
    kid.z = d.cz + (d.axis === 'h' ? -out * 0.7 : 0);
    kid.shoesFound = kid.shoesOn = kid.hasKey = true;
    const yaw = yawTo(d.cx - kid.x, d.cz - kid.z);
    kid.yaw = yaw;
    expect(findTarget(world, kid)?.type).toBe('door');
    step(world, [{ ...emptyInput(yaw), interact: true }], emptyInput());
    for (let i = 0; i < TICK_RATE * 2.5; i++) step(world, [emptyInput(yaw)], emptyInput());
    for (let i = 0; i < TICK_RATE * 2; i++) step(world, [{ ...emptyInput(yaw), moveY: 1 }], emptyInput());
    expect(kid.status).toBe('escaped');
    expect(world.winner).toBe('kids');
  });

  it('makes a kid hold the button to hide', () => {
    const world = createWorld(map, { kids: 1, headstart: 60, seed: 3 });
    const kid = world.kids[0];
    const bed = map.furniture.find((f) => f.kind === 'bed' && f.floor === kid.floor)!;
    Object.assign(kid, { x: bed.x + 1.1, z: bed.z });
    const yaw = yawTo(bed.x - kid.x, bed.z - kid.z);
    for (let i = 0; i < 3; i++) step(world, [emptyInput(yaw)], emptyInput());
    expect(findTarget(world, kid)?.label).toContain('Hold to hide');
    const press = { ...emptyInput(yaw), interact: true, held: true };
    // A tap is not enough...
    step(world, [press], emptyInput());
    expect(kid.busy?.type).toBe('hide');
    for (let i = 0; i < TICK_RATE; i++) step(world, [emptyInput(yaw)], emptyInput());
    expect(kid.status).toBe('active');
    expect(kid.busy).toBeNull();
    // ...and holding on is, without climbing straight back out.
    step(world, [press], emptyInput());
    for (let i = 0; i < TICK_RATE * 1.5; i++) step(world, [{ ...emptyInput(yaw), held: true }], emptyInput());
    expect(kid.status).toBe('hidden');
  });

  it('gives the cougar the win once every kid is mauled', () => {
    const world = createWorld(map, { kids: 2, headstart: 0, seed: 5 });
    for (const kid of world.kids) {
      maul(world, kid);
      for (let i = 0; i < TICK_RATE * 7; i++) step(world, [emptyInput(), emptyInput()], emptyInput());
    }
    expect(world.winner).toBe('cougar');
  });

  it('runs bots against each other to a finish without breaking', () => {
    const results: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const world = createWorld(map, { kids: 4, headstart: 20, seed });
      const cougar = new CougarBot(map);
      const kids = createKidBots(map, [0, 1, 2, 3]);
      for (let i = 0; i < TICK_RATE * 420 && world.phase !== 'over'; i++) {
        step(world, world.kids.map((k) => kids.get(k.id)!.update(world)), cougar.update(world));
        world.events.length = 0;
      }
      for (const a of [...world.kids, world.cougar]) {
        expect(Number.isFinite(a.x + a.y + a.z)).toBe(true);
      }
      results.push(`${world.winner ?? 'timeout'} t=${world.time.toFixed(0)} ${world.kids.map((k) => `${k.status}${k.shoesOn ? '+shoes' : ''}`).join(',')}`);
    }
    console.log(def.name, results);
  }, 120_000);
});
