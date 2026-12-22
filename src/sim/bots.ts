/**
 * Practice opponents. Bots only produce InputCommands, exactly as a player or
 * a remote client would, so the rules cannot tell them apart.
 */
import { distanceTo, lampReach, roomLight, searchBlock } from './illumination';
import { COUGAR, DT } from './config';
import { doorAabb, type DoorSlot, type Furniture, type GameMap } from './map';
import { Nav, pointGoal, type NavGoal, type NavPoint } from './nav';
import { segmentBox } from './physics';
import { emptyInput, SOURCE_COUGAR, type Cougar, type InputCommand, type Kid, type World } from './types';
import { canSee, findTarget, forward, hearing, yawTo } from './world';

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const furnitureGoal = (p: Furniture, reach = 0.7): NavGoal =>
  ({ floor: p.floor, x0: p.x - p.hw, z0: p.z - p.hd, x1: p.x + p.hw, z1: p.z + p.hd, reach });

class Walker {
  private path: NavPoint[] = [];
  private i = 0;
  private stuckT = 0;
  private lastX = 0;
  private lastZ = 0;
  private interactCd = 0;
  arrived = false;

  constructor(private readonly nav: Nav) {}

  go(from: NavPoint, goal: NavGoal): boolean {
    const path = this.nav.findPath(from, goal);
    this.path = path ?? [];
    this.i = this.path.length > 1 ? 1 : 0;
    this.arrived = false;
    this.stuckT = 0;
    return !!path;
  }

  stop(): void {
    this.path = [];
  }

  get active(): boolean {
    return this.path.length > 0 && !this.arrived;
  }

  /** Fills movement and door-opening input. Returns false when it has given up. */
  steer(world: World, a: Kid | Cougar, input: InputCommand): boolean {
    this.interactCd -= DT;
    if (!this.path.length || this.arrived || a.busy) return true;
    let wp = this.path[this.i];
    while (Math.hypot(wp.x - a.x, wp.z - a.z) < (this.i === this.path.length - 1 ? 0.15 : 0.3)) {
      if (++this.i >= this.path.length) {
        this.arrived = true;
        return true;
      }
      wp = this.path[this.i];
    }
    input.yaw = yawTo(wp.x - a.x, wp.z - a.z);
    input.moveY = 1;

    this.stuckT += DT;
    if (this.stuckT > 2) {
      const moved = Math.hypot(a.x - this.lastX, a.z - this.lastZ);
      this.lastX = a.x;
      this.lastZ = a.z;
      this.stuckT = 0;
      // Clawing through a lock sets `busy`, which returns early above.
      if (moved < 0.25) {
        this.path = [];
        return false;
      }
    }

    const door = this.doorInTheWay(world, a);
    if (door) {
      const px = door.axis === 'h' ? Math.max(door.x + 0.3, Math.min(a.x, door.x + door.width - 0.3)) : door.cx;
      const pz = door.axis === 'v' ? Math.max(door.z + 0.3, Math.min(a.z, door.z + door.width - 0.3)) : door.cz;
      input.yaw = yawTo(px - a.x, pz - a.z);
      const aimed = findTarget(world, { ...a, yaw: input.yaw });
      if (aimed?.type === 'door' && aimed.id === door.id) {
        input.moveY = 0;
        if (this.interactCd <= 0) {
          input.interact = true;
          this.interactCd = 0.7;
        }
      }
    }
    return true;
  }

  /** The closed door the route is about to pass through, if it is close. */
  private doorInTheWay(world: World, a: { floor: number; x: number; z: number }): DoorSlot | null {
    const look = this.path.slice(this.i, this.i + 3);
    for (const d of world.map.doors) {
      if (d.floor !== a.floor || world.doors[d.id].open || world.doors[d.id].swing > 0.6) continue;
      if (d.kind === 'open' || d.kind === 'crawl' || d.kind === 'vault') continue;
      if (Math.hypot(d.cx - a.x, d.cz - a.z) > d.width / 2 + 1.3) continue;
      const box = doorAabb(d);
      let from: { x: number; z: number } = a;
      for (const p of look) {
        if (segmentBox(from.x, from.z, p.x, p.z, box) !== null) return d;
        from = p;
      }
    }
    return null;
  }
}

export class CougarBot {
  private readonly walker: Walker;
  private mode: 'patrol' | 'investigate' | 'chase' | 'check' = 'patrol';
  private interest = 0;
  private heardAt = 0;
  private lastSeen: NavPoint | null = null;
  private prey = -1;
  private repath = 0;
  private react = 0;
  private checkSpot = -1;
  private wait = 0;
  private input = emptyInput();

  constructor(private readonly map: GameMap) {
    this.walker = new Walker(new Nav(map, 'cougar'));
  }

  update(world: World): InputCommand {
    const c = world.cougar;
    const input = emptyInput(this.input.yaw);
    this.input = input;
    if (world.phase !== 'hunt' || c.state !== 'ready') return input;
    this.repath -= DT;
    this.interest = Math.max(0, this.interest - DT * 1.5);

    const f = forward(c.yaw);
    let seen: Kid | null = null;
    for (const kid of world.kids) {
      if (kid.status !== 'active' || kid.floor !== c.floor) continue;
      const d = dist(kid, c);
      if (d > 11) continue;
      const facing = ((kid.x - c.x) * f.x + (kid.z - c.z) * f.z) / (d || 1);
      if ((facing > 0.3 || d < 2.5) && canSee(world, c, kid) && (!seen || d < dist(seen, c))) seen = kid;
    }

    if (seen) {
      // A beat of surprise before giving chase.
      if (this.mode !== 'chase') {
        this.react += DT;
        if (this.react < 0.45) {
          input.yaw = yawTo(seen.x - c.x, seen.z - c.z);
          return input;
        }
      }
      this.mode = 'chase';
      this.prey = seen.id;
      this.lastSeen = { floor: seen.floor, x: seen.x, z: seen.z };
    } else {
      this.react = 0;
    }

    for (const n of world.noises) {
      if (n.time <= this.heardAt || n.source === SOURCE_COUGAR) continue;
      const margin = hearing(world, n, c);
      if (margin > this.interest && this.mode !== 'chase') {
        this.interest = margin + 2;
        this.mode = 'investigate';
        this.walker.go(c, pointGoal(n, 1.2));
      }
    }
    this.heardAt = world.time;

    if (c.busy) return input;

    if (this.mode === 'chase') {
      const kid = world.kids[this.prey];
      if (seen) {
        const d = dist(seen, c);
        const aim = yawTo(seen.x - c.x, seen.z - c.z);
        if (d < 1.1) {
          input.yaw = aim;
          input.interact = true;
          return input;
        }
        if (d < 3.4 && c.cooldown <= 0) {
          input.yaw = aim;
          input.primary = true;
          return input;
        }
      }
      if (this.repath <= 0 && this.lastSeen) {
        this.repath = 0.35;
        this.walker.go(c, pointGoal(this.lastSeen, 0.5));
      }
      input.sprint = true;
      if (!seen && (this.walker.arrived || !this.walker.active)) {
        // Lost them: rummage nearby.
        const spot = this.nearbyHideSpot(c, 5);
        if (spot && world.rng() < 0.65) this.startCheck(c, spot);
        else this.mode = 'patrol';
      }
      if (!kid || kid.status === 'mauled' || kid.status === 'escaped') this.mode = 'patrol';
    } else if (this.mode === 'check') {
      const p = this.map.furniture[this.checkSpot];
      const t = findTarget(world, c);
      if (t?.type === 'furniture' && t.id === p.id) {
        input.interact = true;
        this.mode = 'patrol';
        this.walker.stop();
        return input;
      }
      if (this.walker.arrived) {
        input.yaw = yawTo(p.x - c.x, p.z - c.z);
        this.wait += DT;
        if (this.wait > 0.5) {
          input.interact = true;
          this.mode = 'patrol';
          this.walker.stop();
        }
        return input;
      }
      if (!this.walker.active) this.mode = 'patrol';
    } else if (!this.walker.active) {
      if (this.mode === 'investigate') {
        const spot = this.nearbyHideSpot(c, 3.5);
        this.mode = 'patrol';
        this.interest = 0;
        if (spot && world.rng() < 0.55) this.startCheck(c, spot);
      } else {
        this.patrol(world);
      }
    }

    if (!this.walker.steer(world, c, input)) this.mode = 'patrol';
    if (this.mode === 'investigate' && this.interest > 6) input.sprint = true;
    return input;
  }

  private nearbyHideSpot(c: NavPoint, range: number): Furniture | null {
    const near = this.map.furniture.filter((p) => p.spec.hide && p.floor === c.floor && dist(p, c) < range);
    near.sort((a, b) => dist(a, c) - dist(b, c));
    return near[0] ?? null;
  }

  private startCheck(c: NavPoint, p: Furniture): void {
    this.mode = 'check';
    this.checkSpot = p.id;
    this.wait = 0;
    if (!this.walker.go(c, furnitureGoal(p))) this.mode = 'patrol';
  }

  private patrol(world: World): void {
    const c = world.cougar;
    // A door or light that has changed since lights-out gives a kid away.
    const disturbed = new Set<number>();
    world.lamps.forEach((on, i) => on && disturbed.add(this.map.lamps[i].room));
    world.lights.forEach((on, i) => on !== world.initialLights[i] && disturbed.add(i));
    world.doors.forEach((d, i) => d.open !== world.initialDoors[i] && this.map.doors[i].rooms.forEach((r) => r >= 0 && disturbed.add(r)));
    const pool = this.map.furniture.filter((p) => p.spec.hide || p.spec.search);
    const hot = pool.filter((p) => disturbed.has(p.room) && p.floor === c.floor);
    const list = hot.length && world.rng() < 0.7 ? hot : pool;
    const p = list[Math.floor(world.rng() * list.length)];
    if (!p) return;
    if (p.spec.hide && world.rng() < 0.35) this.startCheck(c, p);
    else this.walker.go(c, furnitureGoal(p, 1));
  }
}

export class KidBot {
  private readonly walker: Walker;
  private light: { x: number; z: number; type: 'switch' | 'lamp'; id: number } | null = null;
  private mode: 'idle' | 'loot' | 'escape' | 'toHide' | 'hidden' = 'idle';
  private spot = -1;
  private hideT = 0;
  private threat = 0;
  private heardAt = 0;
  private think = 0;
  private input = emptyInput();

  constructor(private readonly map: GameMap, private readonly id: number, nav: Nav) {
    this.walker = new Walker(nav);
  }

  update(world: World): InputCommand {
    const kid = world.kids[this.id];
    const input = emptyInput(this.input.yaw);
    if (kid.busy?.type === 'search') input.pitch = this.input.pitch;
    this.input = input;
    if (world.phase === 'over' || kid.status === 'mauled' || kid.status === 'escaped') return input;
    const c = world.cougar;
    const hunting = world.phase === 'hunt';
    const d = c.floor === kid.floor ? dist(c, kid) : Infinity;

    for (const n of world.noises) {
      if (n.time > this.heardAt && n.source === SOURCE_COUGAR && hearing(world, n, kid) > 0) this.threat = 4;
    }
    this.heardAt = world.time;
    this.threat = Math.max(0, this.threat - DT);
    const danger = hunting && ((d < 10 && canSee(world, kid, c)) || (this.threat > 0 && d < 7));

    if (kid.status === 'hidden') {
      this.hideT -= DT;
      input.yaw = kid.yaw;
      if (d < 4) input.holdBreath = kid.breath > 0.6 && c.speed < 8;
      if (this.hideT <= 0 && d > 6) {
        input.interact = true;
        this.mode = 'idle';
      }
      return input;
    }

    if (danger && this.mode !== 'toHide' && !kid.busy) this.seekCover(world, kid);

    if (this.mode === 'toHide') {
      input.sprint = d < 7;
      input.run = true;
      const t = findTarget(world, kid);
      if (t?.type === 'furniture' && t.id === this.spot && t.hold) {
        input.use = input.held = true;
        this.mode = 'hidden';
        this.hideT = 7 + world.rng() * 8;
        this.walker.stop();
        return input;
      }
      if (this.walker.arrived) {
        const p = this.map.furniture[this.spot];
        input.yaw = yawTo(p.x - kid.x, p.z - kid.z);
        input.use = input.held = true;
        this.mode = 'hidden';
        this.hideT = 7 + world.rng() * 8;
        this.walker.stop();
        return input;
      }
      if (!this.walker.active) this.mode = 'idle';
    } else if (this.mode === 'hidden') {
      // Keep hold until it is all the way in.
      input.held = kid.busy?.type === 'hide';
      if (input.held) {
        input.yaw = kid.yaw;
        return input;
      }
      this.mode = 'idle';
    } else {
      if (kid.shoesFound && !kid.shoesOn && !kid.busy && !danger) {
        input.use = true;
        return input;
      }
      // Creep when the cougar is about.
      input.sneak = hunting && d < 14;
      input.run = !input.sneak;
      this.think -= DT;
      if (!kid.busy && (this.mode === 'idle' || (this.mode === 'escape' && !this.walker.active)) && this.think <= 0) {
        this.think = 0.5;
        this.plan(world, kid);
      }
      if (this.mode === 'loot' && !kid.busy) {
        const p = this.map.furniture[this.spot];
        if (this.light) {
          const goal = this.light;
          if (roomLight(world, p) || kid.flashlight) {
            this.light = null;
            if (!this.walker.go(kid, furnitureGoal(p, 0.55))) this.mode = 'idle';
          } else {
            const yaw = yawTo(goal.x - kid.x, goal.z - kid.z);
            const target = findTarget(world, { ...kid, yaw });
            if (target?.type === goal.type && target.id === goal.id) {
              input.yaw = yaw;
              input.interact = true;
              return input;
            }
            if (this.walker.arrived || !this.walker.steer(world, kid, input)) this.mode = 'idle';
            return input;
          }
        }
        const yaw = yawTo(p.x - kid.x, p.z - kid.z);
        const t = findTarget(world, { ...kid, yaw });
        if (kid.searched.has(this.spot)) {
          this.mode = 'idle';
        } else if (t?.type === 'furniture' && t.id === this.spot && !searchBlock(world, { ...kid, yaw, pitch: -0.3 }, p)) {
          input.yaw = yaw;
          input.pitch = -0.3;
          input.interact = true;
          input.moveY = 0;
          this.walker.stop();
          return input;
        } else if (this.walker.arrived) {
          input.yaw = yawTo(p.x - kid.x, p.z - kid.z);
          this.hideT += DT;
          if (this.hideT > 0.4) this.mode = 'idle';
          return input;
        } else if (!this.walker.active) {
          this.mode = 'idle';
        }
      }
    }

    if (kid.busy) return input;
    if (!this.walker.steer(world, kid, input)) {
      // Replan without marking an unsearched drawer as empty.
      this.mode = 'idle';
    }
    return input;
  }

  private seekCover(world: World, kid: Kid): void {
    const c = world.cougar;
    const spots = this.map.furniture
      .filter((p) => p.spec.hide && p.floor === kid.floor && !world.kids.some((k) => k.hideSpot === p.id))
      .sort((a, b) => dist(a, kid) - dist(a, c) * 0.5 - (dist(b, kid) - dist(b, c) * 0.5));
    for (const p of spots.slice(0, 3)) {
      if (this.walker.go(kid, furnitureGoal(p))) {
        this.spot = p.id;
        this.mode = 'toHide';
        return;
      }
    }
  }

  private plan(world: World, kid: Kid): void {
    const exits = this.map.doors.filter((d) => d.kind === 'exit' || d.kind === 'garage');
    const open = exits.filter((d) => world.doors[d.id].open);
    if (kid.shoesOn && (kid.hasKey || open.length)) {
      const choices = (open.length ? open : exits).filter((d) => d.kind !== 'garage' || open.length);
      for (const d of choices.sort((a, b) => dist({ x: a.cx, z: a.cz }, kid) - dist({ x: b.cx, z: b.cz }, kid))) {
        const side = d.rooms.findIndex((r) => r >= 0 && this.map.rooms[r].escape);
        const sign = side === 0 ? -1 : 1;
        const beyond = { floor: d.floor, x: d.cx + (d.axis === 'v' ? sign * 1.5 : 0), z: d.cz + (d.axis === 'h' ? sign * 1.5 : 0) };
        if (this.walker.go(kid, pointGoal(beyond, 0.4))) {
          this.mode = 'escape';
          return;
        }
      }
    }
    const spots = this.map.furniture
      .filter((p) => p.spec.search && !kid.searched.has(p.id))
      .map((p) => ({ p, cost: dist(p, kid) + Math.abs(p.floor - kid.floor) * 15 + world.rng() * 8 }))
      .sort((a, b) => a.cost - b.cost);
    for (const { p } of spots.slice(0, 5)) {
      this.light = null;
      if (!kid.flashlight && !roomLight(world, p)) {
        const lamp = this.map.lamps.findIndex(l => l.room === p.room && distanceTo(p, l.x, l.z) <= lampReach[l.model]);
        const panel = this.map.switches.find(s => s.room === p.room);
        if (lamp >= 0 && this.walker.go(kid, pointGoal(this.map.lamps[lamp], 0.85))) {
          this.light = { ...this.map.lamps[lamp], type: 'lamp', id: lamp };
        } else if (panel && this.walker.go(kid, pointGoal({ ...panel, x: panel.x + panel.nx * 0.45, z: panel.z + panel.nz * 0.45 }, 0.42))) {
          this.light = { ...panel, type: 'switch', id: panel.room };
        } else continue;
      }
      if (this.light || this.walker.go(kid, furnitureGoal(p, 0.55))) {
        this.spot = p.id;
        this.mode = 'loot';
        this.hideT = 0;
        return;
      }
    }
  }
}

export function createKidBots(map: GameMap, ids: number[]): Map<number, KidBot> {
  const nav = new Nav(map, 'kid');
  return new Map(ids.map((id) => [id, new KidBot(map, id, nav)]));
}

export const BOT_CATCH_RADIUS = COUGAR.catchRadius;
