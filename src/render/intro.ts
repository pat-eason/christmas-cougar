/**
 * The opening: the cougar drops onto the roof, screams and squeezes down the
 * chimney (chimney.ts); the kids wake and leap out of bed (wake.ts).
 */
import * as THREE from 'three';
import { BOT_LOOKS, type CougarLook, type KidLook } from '../cosmetics';
import { FLOOR_H } from '../sim/config';
import { roomAt, type GameMap, type Point } from '../sim/map';
import { BALL, Batch, CYLINDER, disposeGroup, SPHERE } from './batch';
import { BEATS, Chimney, SCALE, stageCougar } from './chimney';
import { halo } from './glow';
import { model } from './models';
import { CougarModel } from './cougar-model';
import { KidModel } from './kid-model';
import { at, ramp } from './keys';
import type { Level } from './level';
import { shared } from './material';
import { INTRO_LENGTH } from '../sim/config';
import { Waking } from './wake';

export { INTRO_LENGTH };
export const ROOF_SHOT = BEATS.end;
const moonlit = { flat: 0x93a2d6 };
const FAIRY = [0xff4438, 0x3ae66e, 0x42a6ff, 0xffd23d];

export interface IntroCue {
  at: number;
  sound?: 'thud' | 'scream' | 'gasp' | 'scratch' | 'rustle' | 'thump' | 'pop' | 'clonk' | 'snow';
  /** A recorded line to speak with the subtitle. */
  voice?: string;
  text: string;
}

export const INTRO_CUES: IntroCue[] = [
  { at: 0.2, voice: 'naughty', text: 'Somebody has been naughty...' },
  { at: BEATS.touch, sound: 'thud', text: 'THUD.' },
  { at: BEATS.roar + 0.2, sound: 'scream', text: 'RRRAAAAAAWWRRR!' },
  { at: BEATS.crouch, text: '' },
  { at: BEATS.leap, sound: 'snow', text: '' },
  { at: BEATS.perch, sound: 'clonk', text: '' },
  { at: BEATS.stuck, sound: 'thump', text: '' },
  { at: BEATS.stuck + 0.12, sound: 'scratch', text: '*wriggle wriggle*' },
  { at: BEATS.gone, sound: 'pop', text: '' },
  { at: BEATS.clonk + 0.2, sound: 'clonk', text: '' },
  { at: ROOF_SHOT, text: '' },
  { at: ROOF_SHOT + 0.45, sound: 'gasp', text: '' },
  { at: ROOF_SHOT + 1.25, sound: 'rustle', text: '' },
  { at: ROOF_SHOT + 3.0, voice: 'cougar', text: 'IT’S THE CHRISTMAS COUGAR!' },
  { at: ROOF_SHOT + 4.76, sound: 'thump', text: 'IT’S THE CHRISTMAS COUGAR!' },
];

/** Bounds of the storeys that show above ground. */
function footprint(map: GameMap) {
  const ground = map.def.id === 'house' ? 1 : 0;
  let x0 = map.width;
  let x1 = 0;
  let z0 = map.depth;
  let z1 = 0;
  let storeys = 1;
  map.rooms.forEach((r) => {
    if (r.outdoor || r.floor < ground || r.id.startsWith('stair')) return;
    storeys = Math.max(storeys, r.floor - ground + 1);
    for (const [x, z, w, d] of r.rects) {
      x0 = Math.min(x0, x);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x + w);
      z1 = Math.max(z1, z + d);
    }
  });
  return { x0, x1, z0, z1, h: storeys * FLOOR_H, storeys };
}

export class Intro {
  readonly exterior = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 250);
  private readonly cougar: CougarModel;
  private readonly sleepers: Waking[];
  private readonly fairy: THREE.Group[] = [];
  private readonly box: ReturnType<typeof footprint>;
  private roofY = 0;
  private readonly chimney: Chimney;
  private readonly star: Waking;
  private readonly eye: THREE.Vector3;

  constructor(private readonly map: GameMap, private readonly inside: THREE.Scene, level: Level, cougarLook: CougarLook,
    kidLook: KidLook, localKid: number, kids: number) {
    this.box = footprint(map);
    const { x0, x1, z0, z1, h, storeys } = this.box;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const w = x1 - x0;
    const d = z1 - z0;
    this.exterior.background = new THREE.Color(0x0a1230);

    this.buildExterior(cx, cz, w, d, h, storeys);
    // Snow and stray pots slide off a pitched roof, and stay put on a flat one.
    const fall = map.def.roofStyle === 'flat' ? 0 : (this.roofY - h) / (d / 2 + 0.7);
    this.chimney = new Chimney(new THREE.Vector3(cx + w * 0.16, this.roofY, cz), (z) => this.roofY - Math.max(0, Math.abs(z - cz) - 0.4) * fall, moonlit);
    this.exterior.add(this.chimney.root);

    this.cougar = new CougarModel(cougarLook, { flat: 0xaab2e0, rim: 0.9 });
    this.cougar.root.scale.setScalar(SCALE);
    this.exterior.add(this.cougar.root);

    const beds = map.furniture.filter(f => f.kind === 'bed' || f.kind === 'doubleBed').map(f => {
      const offset = f.kind === 'doubleBed' ? 0.6 : 0;
      const yaw = f.rot * Math.PI / 2;
      return { ...f, x: f.x - offset * Math.cos(yaw), z: f.z + offset * Math.sin(yaw) };
    });
    this.sleepers = Array.from({ length: kids }, (_, i) => {
      const spawn = map.def.kidSpawns[i % map.def.kidSpawns.length];
      const near = beds.filter((f) => f.floor === spawn.floor)
        .sort((a, c) => Math.hypot(a.x - spawn.x, a.z - spawn.z) - Math.hypot(c.x - spawn.x, c.z - spawn.z))[0];
      const bed = near && Math.hypot(near.x - spawn.x, near.z - spawn.z) < 3 ? near : null;
      const model = new KidModel(i === localKid ? kidLook : BOT_LOOKS[i % BOT_LOOKS.length]);
      if (bed) level.strip(bed.id);
      // Nobody wakes at quite the same moment.
      const late = i === Math.max(0, localKid) ? 0 : 0.12 + ((i * 0.17) % 0.3);
      return new Waking(model, inside, bed ? { id: bed.id, x: bed.x, z: bed.z, yaw: (bed.rot * Math.PI) / 2 } : null, spawn, late);
    });
    this.star = this.sleepers[Math.max(0, localKid)];
    this.eye = this.vantage(map.def.kidSpawns[Math.max(0, localKid) % map.def.kidSpawns.length]);
  }

  /**
   * Films the bedroom from the side the child gets out on, a little towards the
   * foot of the bed, or as near to that as the room allows.
   */
  private vantage(spawn: Point): THREE.Vector3 {
    const { map, star } = this;
    const room = roomAt(map, spawn.floor, spawn.x, spawn.z);
    const inRoom = (x: number, z: number) => [[0, 0], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]].every(([a, b]) => roomAt(map, spawn.floor, x + a, z + b) === room);
    let best = new THREE.Vector3(star.side * 1.6, 1.5, -1.6).applyMatrix4(star.space);
    let score = -Infinity;
    const p = new THREE.Vector3();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      for (const r of [3.3, 2.9, 2.5, 2.1]) {
        // In the bed's space the footboard is at -z.
        p.set(Math.sin(a) * r, 1.5, Math.cos(a) * r).applyMatrix4(star.space);
        if (!inRoom(p.x, p.z)) continue;
        const blocked = map.furniture.some((f) => f.floor === spawn.floor && f.spec.h > 0.9 && Math.abs(f.x - p.x) < f.hw + 0.4 && Math.abs(f.z - p.z) < f.hd + 0.4);
        if (blocked) continue;
        const wanted = Math.atan2(star.side * 0.78, -0.62);
        const off = Math.abs(Math.atan2(Math.sin(a - wanted), Math.cos(a - wanted)));
        const value = -off * 1.6 - Math.abs(r - 2.9) * 0.8;
        if (value > score) {
          score = value;
          best = p.clone();
        }
      }
    }
    return best;
  }

  /** The building as the cougar sees it: snow, shingles, windows and lights. */
  private buildExterior(cx: number, cz: number, w: number, d: number, h: number, storeys: number): void {
    const { map } = this;
    const { x0, x1, z0, z1 } = this.box;
    const house = map.def.id === 'house';
    const wall = house ? 'siding' : 'brick';
    const trim = house ? 0xf1eadb : 0xcfc6b4;
    const b = new Batch();
    const lights = [new Batch(), new Batch()];
    let bulbs = 0;
    const string = (from: [number, number, number], to: [number, number, number]) => {
      const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / 0.55);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const sag = Math.abs(Math.sin(t * n * 0.5 * Math.PI * 0.5)) * 0.12;
        const colour = FAIRY[bulbs % FAIRY.length];
        lights[bulbs++ % 2].shape(BALL, from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag,
          from[2] + (to[2] - from[2]) * t, 0.13, 0.18, 0.13, colour, 'glow');
      }
    };

    b.box(cx, -0.4, cz, 160, 0.4, 160, 0xffffff, 'snow');
    b.box(cx, 0, cz, w, h, d, 0xffffff, wall, { r: 0 });
    b.box(cx, 0, cz, w + 0.14, 0.45, d + 0.14, 0x8c8780, 'concrete', { r: 0 });
    for (let s = 1; s < storeys; s++) b.box(cx, s * FLOOR_H - 0.08, cz, w + 0.1, 0.16, d + 0.1, trim, 'oak', { r: 0 });
    b.box(cx, h - 0.16, cz, w + 0.14, 0.2, d + 0.14, trim, 'oak', { r: 0 });
    for (const x of [x0, x1]) for (const z of [z0, z1]) b.box(x, 0, z, 0.24, h, 0.24, trim, 'oak');

    const style = map.def.roofStyle;
    if (style === 'flat') {
      b.box(cx, h, cz, w + 0.6, 0.4, d + 0.6, 0x6a707c, 'concrete');
      b.box(cx, h + 0.4, cz, w + 0.75, 0.16, d + 0.75, 0xffffff, 'snow');
      this.roofY = h + 0.56;
      string([x0 - 0.35, h + 0.1, z1 + 0.4], [x1 + 0.35, h + 0.1, z1 + 0.4]);
    } else {
      const rise = style === 'hip' ? 4 : 3.6;
      const inset = style === 'hip' ? w * 0.22 : 0;
      const o = 0.7;
      const top = h + rise;
      b.quad([[x0 - o, h, z1 + o], [x1 + o, h, z1 + o], [x1 - inset, top, cz], [x0 + inset, top, cz]], 0xdde6f6, 'roof');
      b.quad([[x1 + o, h, z0 - o], [x0 - o, h, z0 - o], [x0 + inset, top, cz], [x1 - inset, top, cz]], 0xdde6f6, 'roof');
      const end = style === 'hip' ? 'roof' : wall;
      b.quad([[x1 + o, h, z1 + o], [x1 + o, h, z0 - o], [x1 - inset, top, cz], [x1 - inset, top, cz]], 0xffffff, end);
      b.quad([[x0 - o, h, z0 - o], [x0 - o, h, z1 + o], [x0 + inset, top, cz], [x0 + inset, top, cz]], 0xffffff, end);
      // Snow along the ridge and heaped on the eaves.
      b.box(cx, top - 0.16, cz, w - inset * 2 + o * 2, 0.34, 0.8, 0xffffff, 'snow', { r: 0.16 });
      for (const z of [z0 - o, z1 + o]) b.box(cx, h - 0.04, z, w + o * 2, 0.2, 0.42, 0xffffff, 'snow', { r: 0.09 });
      b.box(cx, h - 0.2, z1 + o, w + o * 2, 0.18, 0.1, trim, 'oak', { r: 0 });
      this.roofY = top + 0.14;
      string([x0 - o, h - 0.24, z1 + o + 0.1], [x1 + o, h - 0.24, z1 + o + 0.1]);
      for (const x of [x0 - o, x1 + o]) string([x, h, z1 + o], [x + (x < cx ? inset + o : -inset - o), top, cz + 0.05]);
    }

    const door = cx - w * 0.08;
    b.model(model('porch'), door, 0, z1 + 0.02);
    if (map.def.id === 'mansion') {
      // A deep portico with paired columns and a gilded cornice.
      b.box(door, 0, z1 + 1.45, 6.9, 0.12, 2.9, trim, 'marble');
      for (const dx of [-2.85, -2.05, 2.05, 2.85]) {
        const x = door + dx;
        b.shape(CYLINDER, x, h / 2, z1 + 2.28, 0.49, h, 0.49, trim, 'marble');
        for (const y of [0.12, h - 0.44]) {
          b.box(x, y, z1 + 2.28, 0.69, 0.44, 0.69, trim, 'marble');
          b.box(x, y + 0.18, z1 + 2.28, 0.72, 0.08, 0.72, 0xc99c51);
        }
      }
      b.box(door, h, z1 + 1.25, 7, 0.55, 3.45, trim, 'marble');
      b.box(door, h + 0.43, z1 + 1.25, 7.25, 0.12, 3.6, 0xe5b459);
      b.box(door, h + 0.55, z1 + 1.25, 7.44, 0.21, 3.74, 0xffffff, 'snow');
      for (const x of [x0 + 3, x1 - 3]) {
        b.box(x, h, cz, 1.25, 4.9, 1.5, 0xffffff, 'brick');
        b.box(x, h + 4.65, cz, 1.52, 0.35, 1.77, trim, 'snow');
      }
    } else if (!house) {
      b.box(door, 3.22, z1 + 1, 5.4, 0.43, 2.25, 0x246258, 'metal');
      b.box(door, 3.65, z1 + 1, 5.52, 0.12, 2.35, 0xffffff, 'snow');
      for (const side of [-1, 1]) {
        b.box(door + side * 2.44, 0, z1 + 1.94, 0.17, 3.22, 0.17, 0x283438, 'metal');
        const x = cx + side * w * 0.32;
        b.box(x, h + 0.55, cz, 3, 1.8, 3.5, 0x877474, 'brick');
        b.box(x, h + 2.35, cz, 3.3, 0.2, 3.8, 0xffffff, 'snow');
        for (let floor = 1; floor < storeys; floor++) {
          const y = floor * FLOOR_H;
          b.box(x, y, z1 + 0.65, 4.6, 0.14, 1.3, 0x28323b, 'metal');
          b.box(x, y + 1, z1 + 1.28, 4.6, 0.09, 0.09, 0x28323b);
          for (let i = -7; i <= 7; i++) b.box(x + i * 0.32, y, z1 + 1.28, 0.055, 1, 0.055, 0x28323b, 'white', { r: 0 });
        }
      }
    } else {
      for (const side of [-1, 1]) {
        b.model(model('snowyBush'), door + side * 1.65, 0, z1 + 1.6, side, 1.35);
        string([door + side * 1.05, 0.35, z1 + 1.15], [door + side * 1.05, 2.58, z1 + 1.15]);
      }
    }
    for (let s = 0; s < storeys; s++) {
      for (let x = x0 + 2; x < x1 - 1.4; x += 3.4) {
        if (s === 0 && Math.abs(x - door) < 1.9) continue;
        const on = (Math.floor(x) * 5 + s * 3) % 4 === 0;
        b.model(model(on ? 'extWindowLit' : 'extWindowDark'), x, s * FLOOR_H + 0.85, z1);
      }
    }

    // The garden: a path, a fence, neighbours' pines and the usual snowman.
    b.box(door, 0, z1 + 5, 1.6, 0.02, 8, 0x9aa6c0, 'concrete', { r: 0 });
    for (let x = x0 - 8; x < x1 + 8; x += 1) if (Math.abs(x + 0.5 - door) > 1.2) b.model(model('fence'), x + 0.5, 0, z1 + 8.5);
    for (const side of [-1, 1]) {
      b.model(model('lampPost'), door + side * 1.9, 0, z1 + 8.2);
      for (let i = 0; i < 5; i++) b.model(model('snowyBush'), door + side * (2.6 + i * 1.7), 0, z1 + 0.8, i);
    }
    b.model(model('snowman'), door + 5, 0, z1 + 5, -0.3, 1.3);
    b.model(model('postbox'), door - 2.4, 0, z1 + 9.2);
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4;
      const r = Math.max(w, d) * 0.8 + (i % 5) * 3.5;
      const x = cx + Math.sin(a) * r;
      const z = cz + Math.cos(a) * r;
      if (z > z1 + 2 && Math.abs(x - cx) < w * 0.75) continue;
      b.model(model('pineTree'), x, 0, z, a, 1.3 + (i % 4) * 0.3);
    }
    this.exterior.add(b.build(moonlit));
    for (const set of lights) {
      const group = set.build({ emissive: 1 });
      this.fairy.push(group);
      this.exterior.add(group);
    }

    const sky = new Batch();
    sky.shape(SPHERE, cx - 22, h + 16, cz - 55, 9, 9, 9, 0xf4f1dc);
    for (let i = 0; i < 140; i++) {
      sky.box(cx + Math.sin(i * 12.9) * 70, h + 6 + ((i * 7.3) % 34), cz - 62 - (i % 7), 0.14, 0.14, 0.14, 0xdfe8ff);
    }
    this.exterior.add(sky.build({ emissive: 1 }));
    const moon = halo(0xbfd0ff, 26, 0.5);
    moon.position.set(cx - 22, h + 16, cz - 54);
    this.exterior.add(moon);
    for (const side of [-1, 1]) {
      const lamp = halo(0xffd58a, 3.4, 0.45);
      lamp.position.set(door + side * 1.9, 2.66, z1 + 8.2);
      this.exterior.add(lamp);
    }
  }

  /** Advances to time `t` and returns the scene that should be drawn. */
  update(t: number): THREE.Scene {
    return t < ROOF_SHOT ? this.roof(t) : this.bedroom(t - ROOF_SHOT);
  }

  private roof(t: number): THREE.Scene {
    shared.fogRange.value.set(60, 190);
    shared.fogColor.value.set(0x0a1230);
    shared.night.value = 0;
    this.fairy.forEach((g, i) => (g.visible = (Math.floor(t * 2.2) + i) % 2 === 0 || (t * 6 + i) % 1 < 0.35));
    const { x0, x1, z0, z1, h } = this.box;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const { spot } = this.chimney;
    stageCougar(this.cougar, spot, t);
    this.chimney.update(t, this.cougar.root.position);

    // Four set-ups with smooth moves between: the house, the scream, the leap, the rim.
    const span = Math.max(x1 - x0, z1 - z0);
    const stand = spot.x - 1.75 * SCALE;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const eye = v(cx + 7 - t * 0.6, h * 0.6 + 3.4 - t * 0.2, z1 + span * 1.2 - t * 0.9);
    const look = v(cx, h * 0.8 + 1, cz);
    const move = (k: number, to: THREE.Vector3, at_: THREE.Vector3) => {
      eye.lerp(to, k);
      look.lerp(at_, k);
    };
    move(ramp(t, 1.0, BEATS.roar + 0.1), v(stand + 0.9, spot.y + 0.8, cz + 6.4 - Math.max(0, t - BEATS.roar) * 0.5), v(stand + 0.1, spot.y + 1.45, cz));
    move(ramp(t, BEATS.turn, BEATS.crouch + 0.2), v(spot.x - 0.9, spot.y + 1.5, cz + 7.4), v(spot.x - 1.5, spot.y + 1.45, cz));
    move(ramp(t, BEATS.leap + 0.1, BEATS.perch + 0.25), v(spot.x - 1.2 + (t - BEATS.perch) * 0.16, spot.y + 3.3, cz + 5.6 - (t - BEATS.perch) * 0.22), v(spot.x - 0.1, spot.y + 2.35, cz));
    move(ramp(t, BEATS.dive + 0.15, BEATS.stuck + 0.25), v(spot.x - 1.5, spot.y + 3.0, cz + 4.4), v(spot.x - 0.1, spot.y + 1.95, cz));
    this.camera.position.copy(eye);
    const jolt = (beat: number, size: number) => (t > beat && t < beat + 0.45 ? size * (1 - (t - beat) / 0.45) : 0);
    const shake = ramp(t, BEATS.roar + 0.1, BEATS.roar + 0.4) * (1 - ramp(t, BEATS.hush - 0.2, BEATS.hush)) * 0.12
      + jolt(BEATS.touch, 0.25) + jolt(BEATS.perch, 0.07) + jolt(BEATS.stuck, 0.05) + jolt(BEATS.gone, 0.06);
    this.camera.position.x += Math.sin(t * 61) * shake;
    this.camera.position.y += Math.sin(t * 53) * shake;
    this.lens(52);
    this.camera.lookAt(look);
    return this.exterior;
  }

  private lens(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private bedroom(t: number): THREE.Scene {
    shared.fogRange.value.set(10, 34);
    shared.fogColor.value.set(0x070b17);
    shared.night.value = 1;
    for (const sleeper of this.sleepers) sleeper.update(t);
    // Close on the face to begin with, easing back as the covers fly, then following the leap.
    const { star, camera } = this;
    const local = (x: number, y: number, z: number) => new THREE.Vector3(star.side * x, y, z).applyMatrix4(star.space);
    const look = local(at(t, [[0, 0.05], [3.5, 0.08], [4.7, 0.6]]), at(t, [[0, 0.88], [1.0, 0.9], [1.6, 0.92], [4.2, 0.9], [4.46, 1.28], [4.9, 0.72]]), at(t, [[0, 0.42], [1.1, 0.4], [1.7, 0.02], [3.4, 0.1]]));
    camera.position.copy(this.eye);
    camera.position.y += at(t, [[0, 0.12], [2, 0.12], [4.6, -0.1]]);
    // The whole house rattles.
    const shake = 0.035 * (1 - ramp(t, 0.2, 0.75)) + 0.03 * (t > 4.74 ? Math.max(0, 1 - (t - 4.74) * 4) : 0);
    camera.position.x += Math.sin(t * 70) * shake;
    camera.position.y += Math.sin(t * 57) * shake;
    this.lens(at(t, [[0, 27], [0.95, 25], [1.65, 40, 'out'], [3.0, 36], [3.3, 32], [3.7, 42], [4.4, 55]]));
    camera.lookAt(look);
    return this.inside;
  }

  dispose(): void {
    for (const s of this.sleepers) {
      // The covers stay wherever they were thrown.
      s.finish();
      this.inside.remove(s.model.root);
      disposeGroup(s.model.root);
    }
    disposeGroup(this.exterior);
    shared.fogRange.value.set(10, 34);
    shared.fogColor.value.set(0x070b17);
  }
}
