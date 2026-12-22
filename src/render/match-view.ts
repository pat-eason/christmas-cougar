/** Everything on screen during a match: the building, its inhabitants and the cameras. */
import * as THREE from 'three';
import { BOT_LOOKS, COUGAR_OPTIONS, KID_OPTIONS, type CougarLook, type KidLook } from '../cosmetics';
import { COUGAR, FLOOR_H, KID, LOUD_NOISE } from '../sim/config';
import { roomAt } from '../sim/map';
import { segmentBox } from '../sim/physics';
import { SOURCE_COUGAR, type Kid, type Noise, type World } from '../sim/types';
import { forward, hearing, isCrawling, canSee } from '../sim/world';
import { CougarModel, type CougarMood } from './cougar-model';
import { KidModel } from './kid-model';
import { Effects, MaulCloud } from './effects';
import { Surroundings } from './surroundings';
import { FirstPerson } from './first-person';
import { groundAt } from './footing';
import { Handling, reachFor, tossFrom, vaultPath } from './handling';
import { at, held, ramp } from './keys';
import { ease } from './rig';
import { Prowling } from './prowling';
import { Level } from './level';
import { shared } from './material';

export interface LocalPlayer {
  side: 'kid' | 'cougar';
  /** Kid index when playing a kid. */
  id: number;
  kidLook: KidLook;
  cougarLook: CougarLook;
  /** Online only: what the other players chose to wear. */
  kidLooks?: KidLook[];
  online?: boolean;
}

interface Tracked {
  x: number;
  z: number;
  phase: number;
  heading: number;
}

const HIDE_EYE: Record<string, number> = { wardrobe: 1.35, tree: 1.05, bathtub: 0.62, chest: 0.6, boxes: 0.9, curtain: 1.3 };

const turn = (from: number, to: number, k: number) => {
  const d = ((to - from + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return from + d * Math.min(1, k);
};

export class MatchView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 90);
  readonly level: Level;
  private readonly effects: Effects;
  private readonly around: Surroundings;
  private readonly cougar: CougarModel;
  private readonly kids: KidModel[];
  private readonly handling: Handling[];
  private readonly prowling: Prowling;
  private readonly mine: FirstPerson | null;
  private readonly searchT: number[];
  private readonly gusts: number[] = [];
  private readonly steps: number[] = [];
  private readonly tracks: Tracked[];
  /** The eyes on their way into or out of a hiding place. */
  private slip: { from: THREE.Vector3; age: number; into: boolean } | null = null;
  private wasHidden = false;
  /** How drawn the eyes are to a lock being turned, 0..1. */
  private drawn = 0;
  private lock: THREE.Vector3 | null = null;
  private cloud: { view: MaulCloud; live: boolean; x: number; y: number; z: number; floor: number; t: number; yaw: number } | null = null;
  private readonly leftovers: MaulCloud[] = [];
  private bob = 0;
  private huntStart = Number.POSITIVE_INFINITY;
  private seenAt = -99;
  private mauledAt = -99;
  /** It was tearing at a door as of the last frame. */
  private breaking = false;

  constructor(private readonly world: World, private readonly local: LocalPlayer) {
    this.scene.background = shared.fogColor.value;
    this.level = new Level(world.map);
    this.effects = new Effects(world.map);
    this.around = new Surroundings(world.map);
    // A little rim light keeps figures readable in the dark.
    this.cougar = new CougarModel(local.cougarLook, { rim: 0.5 });
    this.kids = world.kids.map((k) => new KidModel(this.lookFor(k.id), { rim: 0.45 }));
    this.tracks = [...world.kids, world.cougar].map((a) => ({ x: a.x, z: a.z, phase: 0, heading: a.yaw }));
    this.scene.add(this.around.root, this.level.root, this.effects.root, this.cougar.root, ...this.kids.map((k) => k.root));
    this.handling = this.kids.map((k) => new Handling(k, world, this.level, this.effects));
    this.prowling = new Prowling(this.cougar, world, this.level, this.effects);
    this.mine = local.side === 'kid' ? new FirstPerson(local.kidLook, this.scene) : null;
    this.searchT = world.kids.map(() => 0);
    // The pipeline calls this just before drawing, once the camera is in place.
    this.scene.userData.prepare = (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => {
      const kid = local.side === 'kid' ? world.kids[local.id] : null;
      // Lamps indoors have no business casting shadows on the neighbours.
      this.around.root.visible = false;
      this.level.shadows(renderer, this.scene, camera, kid?.status === 'active' && !this.offstage ? [this.kids[local.id].root] : []);
      this.around.root.visible = true;
    };
  }

  private offstage = false;

  /** Keeps everyone out of sight, shadows and all, while the opening plays with its own cast. */
  clearStage(): void {
    this.offstage = true;
    for (const actor of [this.cougar, ...this.kids]) actor.root.visible = false;
    this.mine?.hide();
  }

  private lookFor(id: number): KidLook {
    const { local } = this;
    if (local.side === 'kid' && local.id === id) return local.kidLook;
    return local.kidLooks?.[id] ?? BOT_LOOKS[id % BOT_LOOKS.length];
  }

  /** True while the camera has been taken over for a mauling. */
  get cinematic(): boolean {
    if (!this.cloud?.live) return false;
    return this.local.side === 'cougar' || this.world.kids[this.local.id].status === 'mauled';
  }

  startMaul(kid: Kid): void {
    const view = new MaulCloud(this.local.cougarLook, this.lookFor(kid.id), COUGAR.maulTime);
    view.root.position.set(kid.x, kid.y, kid.z);
    this.scene.add(view.root);
    this.cloud = { view, live: true, x: kid.x, y: kid.y, z: kid.z, floor: kid.floor, t: 0, yaw: this.world.cougar.yaw + 2.2 };
  }

  onNoise(noise: Noise): void {
    const { world } = this;
    if (noise.kind === 'door') {
      const slot = world.map.doors.find((d) => d.floor === noise.floor && Math.hypot(d.cx - noise.x, d.cz - noise.z) < 0.1);
      const by = noise.source >= 0 ? world.kids[noise.source] : noise.source === SOURCE_COUGAR ? world.cougar : null;
      // Only while it is still shut: a door cannot change its mind on the way.
      if (slot && by && !by.unseen && world.doors[slot.id].open && world.doors[slot.id].swing < 0.2) this.level.push(slot, by);
    }
    if (noise.source >= 0) {
      const reach = reachFor(world, this.level, noise);
      if (reach && !world.kids[noise.source].unseen) this.handling[noise.source].touch(reach);
    } else if (noise.source === SOURCE_COUGAR && !world.cougar.unseen) {
      const c = world.cougar;
      const door = noise.kind === 'door' ? world.map.doors.find((d) => d.floor === noise.floor && Math.hypot(d.cx - noise.x, d.cz - noise.z) < 0.1) : null;
      if (noise.kind === 'door' && this.breaking) this.prowling.splinters(c, 16);
      else if (door) this.prowling.paw(this.level.handle(door, c));
      else if (noise.kind === 'switch') {
        const s = world.map.switches.filter((w) => w.floor === c.floor).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
        if (s) this.prowling.paw(new THREE.Vector3(s.x, s.floor * FLOOR_H + 1.2, s.z));
      }
    }
    if (this.local.side !== 'cougar' || noise.source === SOURCE_COUGAR) return;
    const c = this.world.cougar;
    // Focusing doubles how far quiet sounds carry to the cougar.
    const sharp = c.focus > 0.5 ? { ...noise, loudness: noise.loudness * 2.2 } : noise;
    if (noise.loudness >= LOUD_NOISE && hearing(this.world, noise, c) > 0) this.effects.ripple(noise, true, 0xff7a3a);
    else if (c.focus > 0.5 && hearing(this.world, sharp, c) > 0) this.effects.ripple(sharp, false, 0x7ad8ff);
  }

  /** How far a camera can sit from `from` towards `to` before meeting a wall, 0..1. */
  private clear(floor: number, from: THREE.Vector3, to: THREE.Vector3): number {
    let t = 1;
    for (const c of this.world.map.colliders[floor]) {
      if (!c.sight || (c.door !== undefined && this.world.doors[c.door].swing > 0.5)) continue;
      const pad = { x0: c.x0 - 0.12, z0: c.z0 - 0.12, x1: c.x1 + 0.12, z1: c.z1 + 0.12 };
      const hit = segmentBox(from.x, from.z, to.x, to.z, pad);
      if (hit !== null && hit < t) t = hit;
    }
    return t;
  }

  /** How much wind reaches a kid: none indoors, a little in a yard, plenty on a roof. */
  private exposure(i: number, kid: Kid, dt: number): number {
    const { map } = this.world;
    const room = map.rooms[roomAt(map, kid.floor, kid.x, kid.z)];
    return (this.gusts[i] = ease(this.gusts[i] ?? 0, room?.outdoor ? Math.min(1, 0.45 + kid.floor * 0.2) : 0, dt, 5));
  }

  update(dt: number, yaw: number, pitch: number): void {
    const { world } = this;
    const time = world.time;
    this.offstage = false;
    // The camera from last frame says which floors can possibly be seen.
    this.level.update(world, time, this.camera.position.y);
    this.around.update(time);
    if (world.phase === 'hunt' && this.huntStart > time) this.huntStart = time;
    shared.night.value = this.local.side === 'cougar' ? 1 : 0;
    this.effects.update(world, dt, this.local.side === 'cougar' ? world.cougar.focus : 0, true);

    const follow = (i: number, a: { x: number; z: number; yaw: number; speed: number }) => {
      const t = this.tracks[i];
      const dx = a.x - t.x;
      const dz = a.z - t.z;
      const moved = Math.hypot(dx, dz);
      if (moved < 2) t.phase += moved;
      t.heading = turn(t.heading, moved > 0.004 && moved < 2 ? Math.atan2(-dx, -dz) : a.yaw, dt * 12);
      t.x = a.x;
      t.z = a.z;
      return t;
    };

    world.kids.forEach((kid, i) => {
      const model = this.kids[i];
      const t = follow(i, kid);
      const mine = this.local.side === 'kid' && this.local.id === kid.id;
      const shown = this.handling[i].place(kid, t.heading, dt);
      model.root.visible = shown && !mine && !kid.unseen;
      // Feet land on the steps, which stand proud of the ramp the rules use.
      const { ramp: slope, tread } = groundAt(world.map, kid.x, kid.z, kid.y);
      this.steps[i] = ease(this.steps[i] ?? 0, tread > slope ? 0.13 : 0, dt, 12);
      model.root.position.y += this.steps[i];
      const c = world.cougar;
      const near = world.phase === 'hunt' && c.floor === kid.floor && Math.hypot(c.x - kid.x, c.z - kid.z) < 5;
      model.animate({
        phase: t.phase, speed: kid.speed, sneaking: kid.sneaking, time,
        sprinting: kid.sprinting, scared: near, panting: kid.stamina < KID.pantBelow, holding: kid.holding,
        wind: this.exposure(i, kid, dt),
        busy: kid.busy && kid.busy.type !== 'sniff' && kid.busy.type !== 'break' && kid.busy.type !== 'hide' ? kid.busy.type : null,
      });
      this.handling[i].perform(kid, t.phase, time);
      const searching = kid.busy?.type === 'search' ? kid.busy.t : 0;
      if (searching && !kid.unseen) tossFrom(this.effects, kid, this.searchT[i], searching, (side) => (mine ? this.mine!.palm(side) : model.palm(side, new THREE.Vector3())));
      this.searchT[i] = searching;
    });

    const c = world.cougar;
    const t = follow(this.tracks.length - 1, c);
    const { shown, act } = this.prowling.update(c, t.heading, dt);
    this.cougar.root.visible = shown && world.phase !== 'headstart' && !c.unseen;
    this.breaking = c.busy?.type === 'break';
    this.cougar.animate(
      { phase: t.phase, speed: c.speed, sneaking: c.sneaking, time },
      {
        pounce: c.state === 'pounce' ? 1 - c.t / COUGAR.pounceTime : undefined,
        stunned: c.state === 'stunned',
        focus: c.focus,
        claw: this.breaking,
        act,
        slope: this.prowling.slope,
        ground: this.prowling.ground,
        // A warning yowl as the hunt opens.
        roar: world.phase === 'hunt' && world.time - this.huntStart < 1.4 ? 1 : 0,
        ...this.reactions(),
      },
    );

    if (this.cloud) {
      this.cloud.t += dt;
      if (this.cloud.live && !this.cloud.view.update(dt)) {
        this.cloud.live = false;
        this.leftovers.push(this.cloud.view);
      }
    }
    this.placeCamera(dt, yaw, pitch);
    this.ownHands(dt);
  }

  /** Follows the camera, so this comes last. */
  private ownHands(dt: number): void {
    if (!this.mine) return;
    const { world, local } = this;
    const kid = world.kids[local.id];
    if (kid.status !== 'active' && !(kid.status === 'hidden' && kid.holding)) return this.mine.hide();
    this.mine.update(world, kid, this.camera, this.handling[local.id].reach, kid.busy?.type === 'unlock' ? this.lock : null, this.tracks[local.id].phase, world.time, dt);
  }

  /** What the cougar has to make faces about: light, prey, or a job well done. */
  private reactions(): CougarMood {
    const { world } = this;
    const c = world.cougar;
    const f = forward(c.yaw);
    let prey: Kid | null = null;
    let near = 12;
    if (world.phase === 'hunt') {
      for (const k of world.kids) {
        const d = Math.hypot(k.x - c.x, k.z - c.z);
        const ahead = (k.x - c.x) * f.x + (k.z - c.z) * f.z > d * 0.4 || d < 2.5;
        if (k.status !== 'active' || d >= near || !ahead || !canSee(world, c, k)) continue;
        prey = k;
        near = d;
      }
    }
    // Only a child it had lost track of earns another double take.
    if (prey) this.seenAt = world.time;
    if (c.state === 'maul') this.mauledAt = world.time;
    let watch: CougarMood['watch'] = null;
    if (prey) {
      const bearing = Math.atan2(c.x - prey.x, c.z - prey.z) - c.yaw;
      watch = {
        bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)),
        height: THREE.MathUtils.clamp((prey.y + 0.7 - (c.y + 1)) / Math.max(1, near * 0.6), -1, 1),
      };
    }
    return {
      spot: world.time - this.seenAt < 4,
      gloat: c.state !== 'maul' && world.time - this.mauledAt < 2.2,
      light: c.unseen ? 0.5 : this.level.lighting.brightness(c.floor, c.x, c.z),
      watch,
    };
  }

  private placeCamera(dt: number, yaw: number, pitch: number): void {
    const { world, camera } = this;
    camera.rotation.order = 'YXZ';
    if (this.cinematic) return this.orbit();

    if (this.local.side === 'cougar') {
      const c = world.cougar;
      if (c.state === 'vent') {
        const v = world.map.def.vents![c.ventPick];
        // From whichever side of the grate is not a wall.
        const grate = new THREE.Vector3(v.x, v.floor * FLOOR_H + 0.3, v.z);
        let best = 0;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const eye = new THREE.Vector3(v.x + Math.sin(a) * 1.7, v.floor * FLOOR_H + 2.3, v.z + Math.cos(a) * 1.7);
          const t = this.clear(v.floor, grate, eye);
          if (t <= best + 0.01) continue;
          best = t;
          camera.position.copy(grate).lerp(eye, t).setY(eye.y);
        }
        camera.lookAt(grate);
        return;
      }
      this.thirdPerson(c, yaw, pitch, 2.7, 0.32);
      return;
    }

    const kid = world.kids[this.local.id];
    const hidden = kid.status === 'hidden';
    if (hidden !== this.wasHidden) this.slip = { from: camera.position.clone(), age: 0, into: hidden };
    this.wasHidden = hidden;
    if (kid.status === 'mauled' || kid.status === 'escaped') {
      const other = world.kids.find((k) => k.status === 'active' || k.status === 'hidden');
      if (other) this.thirdPerson(other, yaw, pitch, 2.4, 0);
      return;
    }
    if (kid.status === 'hidden') {
      const p = world.map.furniture[kid.hideSpot];
      const under = p.spec.hide === 'under';
      const eye = under ? 0.26 : HIDE_EYE[p.kind] ?? 1.1;
      const f = forward(kid.yaw);
      // Press up against the gap, on the side you climbed in from.
      const edge = under ? Math.min(p.hw, p.hd) * 0.7 : 0.1;
      camera.position.set(p.x + f.x * edge, p.floor * FLOOR_H + eye, p.z + f.z * edge);
      camera.rotation.set(Math.max(-0.5, Math.min(0.5, pitch)), kid.yaw, 0);
      this.slide(dt);
      return;
    }
    const low = kid.sneaking || isCrawling(world.map, kid) || kid.busy?.type === 'trap' || kid.busy?.type === 'hide'
      || (kid.busy?.type === 'search' && world.map.furniture[kid.busy.target].spec.h < 1);
    const eye = kid.busy?.type === 'shoes' ? 0.72 : low ? KID.eyeSneak : KID.eyeStand;
    const want = kid.y + eye;
    const y = Math.abs(camera.position.y - want) > 1.2 ? want : camera.position.y + (want - camera.position.y) * Math.min(1, dt * 12);
    this.bob += kid.speed * dt;
    camera.position.set(kid.x, y, kid.z);
    camera.position.y += Math.sin(this.bob * 7) * Math.min(1, kid.speed / 4) * 0.008;
    // Looking down at the job in hand, and shaking with the effort of it.
    const lap = this.mine?.lap ?? 0;
    const { busy } = kid;
    const dig = busy?.type === 'search' ? Math.sin(busy.t * 13) * 0.012 : 0;
    camera.rotation.set(THREE.MathUtils.lerp(pitch, -0.85, lap), yaw + dig, dig * 0.8);
    if (busy?.type === 'vault') {
      const path = vaultPath(world, kid, busy.t);
      const over = Math.sin(ramp(busy.t, 0.24, 0.9) * Math.PI);
      camera.position.set(path.at.x, path.at.y + KID.eyeStand + at(busy.t, [[0, 0], [0.24, -0.32], [0.55, -0.12], [0.84, -0.05], [0.94, -0.4, 'out'], [1.1, 0]]), path.at.z);
      // Watch the hands onto the rail, then where the feet will land.
      camera.rotation.x = THREE.MathUtils.lerp(pitch - over * 0.25, -0.75, held(busy.t, 0, 0.62, 0.16, 0.24));
      camera.rotation.z = over * 0.2;
    }
    // Bent over a lock, and leaning in to it.
    const mine = this.handling[this.local.id];
    if (busy?.type === 'unlock') {
      const door = world.map.doors[busy.target];
      this.lock = this.level.handle(door, kid);
      this.lock.y -= 0.13;
    }
    this.drawn = ease(this.drawn, busy?.type === 'unlock' ? 1 : 0, dt, 9);
    if (this.drawn > 0.01 && this.lock) {
      camera.position.addScaledVector(mine.shift, 0.62 * this.drawn);
      const to = Math.atan2(camera.position.x - this.lock.x, camera.position.z - this.lock.z);
      const off = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
      if (Math.abs(off) < 1.6) camera.rotation.y += off * this.drawn;
      camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, -0.5, this.drawn);
    }
    this.slide(dt);
  }

  /** Carries the eyes along on the way in or out of hiding, ducking before going under. */
  private slide(dt: number): void {
    if (!this.slip) return;
    const { from, into } = this.slip;
    const u = (this.slip.age += dt) / (into ? 0.5 : 0.34);
    if (u >= 1 || from.distanceTo(this.camera.position) > 3) {
      this.slip = null;
      return;
    }
    const { position } = this.camera;
    const drop = into ? ramp(u, 0, 0.6) : ramp(u, 0.4, 1);
    const along = into ? ramp(u, 0.3, 1) : ramp(u, 0, 0.7);
    position.set(THREE.MathUtils.lerp(from.x, position.x, along), THREE.MathUtils.lerp(from.y, position.y, drop), THREE.MathUtils.lerp(from.z, position.z, along));
    this.camera.rotation.z += Math.sin(u * Math.PI) * 0.12;
  }

  private thirdPerson(a: { floor: number; x: number; y: number; z: number }, yaw: number, pitch: number, distance: number, shoulder: number): void {
    const f = forward(yaw);
    const pivot = new THREE.Vector3(a.x, a.y + 1.05, a.z);
    const side = new THREE.Vector3(a.x - f.z * shoulder, a.y + 1.05, a.z + f.x * shoulder);
    const s = this.clear(a.floor, pivot, side);
    pivot.lerp(side, s);
    const flat = Math.cos(pitch) * distance;
    const want = new THREE.Vector3(pivot.x - f.x * flat, pivot.y + 0.55 - Math.sin(pitch) * distance, pivot.z - f.z * flat);
    let t = this.clear(a.floor, pivot, want);
    // Curtains block nobody, but the camera must not sit inside one.
    for (const c of this.world.map.furniture) {
      if (c.kind !== 'curtain' || c.floor !== a.floor) continue;
      const box = { x0: c.x - c.hw - 0.15, z0: c.z - c.hd - 0.15, x1: c.x + c.hw + 0.15, z1: c.z + c.hd + 0.15 };
      const inside = pivot.x > box.x0 && pivot.x < box.x1 && pivot.z > box.z0 && pivot.z < box.z1;
      const hit = inside ? null : segmentBox(pivot.x, pivot.z, want.x, want.z, box);
      if (hit !== null && hit < t) t = hit;
    }
    this.camera.position.lerpVectors(pivot, want, t);
    const ceiling = a.floor * FLOOR_H + FLOOR_H - 0.18;
    const floor = Math.min(a.y, a.floor * FLOOR_H) + 0.2;
    this.camera.position.y = Math.max(floor, Math.min(this.camera.position.y, Math.max(ceiling, a.y + 1.5)));
    this.camera.rotation.set(pitch - 0.08, yaw, 0);
  }

  private orbit(): void {
    const m = this.cloud!;
    const angle = m.yaw + m.t * 0.55;
    const centre = new THREE.Vector3(m.x, m.y + 0.75, m.z);
    // Pick the first bearing with room for the camera.
    let want = centre.clone();
    let best = 0;
    for (let i = 0; i < 6; i++) {
      const a = angle + i * 1.05;
      const probe = new THREE.Vector3(m.x + Math.sin(a) * 2.6, m.y + 1.6, m.z + Math.cos(a) * 2.6);
      const t = this.clear(m.floor, centre, probe);
      if (t > best) {
        best = t;
        want = probe;
      }
      if (t > 0.85) break;
    }
    this.camera.position.lerpVectors(centre, want, Math.max(0.35, best));
    const shake = Math.max(0, 1 - m.t / 4.5) * 0.04;
    this.camera.position.x += Math.sin(m.t * 47) * shake;
    this.camera.position.y += Math.sin(m.t * 39) * shake;
    this.camera.lookAt(centre);
  }

  dispose(): void {
    this.level.dispose();
    this.around.dispose();
    this.effects.dispose();
    this.leftovers.forEach((l) => l.dispose());
    this.cloud?.view.dispose();
  }
}
