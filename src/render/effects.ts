/** Traps, the dropped key, scent trails, sound ripples, snow and the maul cloud. */
import * as THREE from 'three';
import { FLOOR_H, SCENT_LIFE } from '../sim/config';
import type { GameMap } from '../sim/map';
import type { Noise, Trap, TrapKind, World } from '../sim/types';
import { KID_OPTIONS, type CougarLook, type KidLook } from '../cosmetics';
import { Batch, CONE, CYLINDER, disposeGroup, SPHERE } from './batch';
import { CougarModel } from './cougar-model';
import { KidModel } from './kid-model';
import { EASES } from './keys';
import { material, type MaterialOptions } from './material';
import { model } from './models';

export function trapModel(kind: TrapKind): THREE.Group {
  const b = new Batch();
  if (kind === 'marbles') {
    const colors = [0xd8433a, 0x3a8ad8, 0x46c25a, 0xf2c84b];
    for (let i = 0; i < 16; i++) b.shape(SPHERE, Math.sin(i * 2.4) * (0.08 + i * 0.022), 0.03, Math.cos(i * 2.4) * (0.08 + i * 0.022), 0.07, 0.07, 0.07, colors[i % 4]);
  } else if (kind === 'tripwire') {
    b.box(0, 0.14, 0, 0.95, 0.012, 0.012, 0xe8e0c8);
    for (const s of [-1, 1]) b.box(s * 0.47, 0, 0, 0.05, 0.18, 0.05, 0x8a5c38);
    b.shape(SPHERE, 0.1, 0.09, 0, 0.11, 0.11, 0.11, 0xf2c84b);
  } else if (kind === 'bricks') {
    const colors = [0xd8433a, 0x3a8ad8, 0xf2c84b, 0x46c25a];
    for (let i = 0; i < 14; i++) b.box(Math.sin(i * 2.4) * (0.08 + i * 0.026), 0, Math.cos(i * 2.4) * (0.08 + i * 0.026), 0.13, 0.07, 0.08, colors[i % 4]);
  } else {
    b.box(0, 0.02, 0, 0.22, 0.2, 0.18, 0xc4232d).shape(SPHERE, 0, 0.3, 0, 0.18, 0.18, 0.18, 0xe0ac82);
    b.shape(CONE, 0, 0.45, 0, 0.14, 0.16, 0.14, 0x2f6b3a).box(0.15, 0.1, 0, 0.08, 0.03, 0.03, 0xf2c84b);
    for (const s of [-1, 1]) b.box(s * 0.07, 0, 0, 0.08, 0.04, 0.22, 0x222222);
  }
  return b.build({ emissive: 0.25 });
}

function keyModel(): THREE.Group {
  const b = new Batch();
  b.shape(CYLINDER, -0.1, 0, 0, 0.18, 0.04, 0.18, 0xf2c84b).box(0.08, -0.02, 0, 0.24, 0.04, 0.045, 0xf2c84b);
  b.box(0.14, -0.02, 0.05, 0.035, 0.04, 0.07, 0xf2c84b).box(0.19, -0.02, 0.045, 0.03, 0.04, 0.05, 0xf2c84b);
  return b.build({ emissive: 0.8 });
}

/** Things thrown over a shoulder in a search, and what flies off a clawed door. */
export type Debris = 'sock' | 'teddy' | 'robot' | 'book' | 'mug' | 'chip' | 'dust';

const DEBRIS: Record<Debris, (b: Batch, i: number) => void> = {
  sock: (b, i) => {
    const tint = [0xd8433a, 0x46a25a, 0x3a7ad8][i % 3];
    b.box(0, 0, 0, 0.075, 0.17, 0.06, tint, 'knit').box(0, 0, 0.05, 0.075, 0.07, 0.13, tint, 'knit').box(0, 0.15, 0, 0.09, 0.05, 0.075, 0xf6f2e8, 'knit');
  },
  teddy: (b) => b.model(model('teddyBear'), 0, -0.08, 0, 0, 0.5),
  robot: (b) => b.model(model('toyRobot'), 0, -0.08, 0, 0, 0.5),
  book: (b) => b.box(0, -0.02, 0, 0.16, 0.04, 0.2, 0x2f6b8a).box(0.008, -0.013, 0, 0.155, 0.027, 0.19, 0xf6f2e8),
  mug: (b) => b.model(model('mug'), 0, -0.04, 0, 0, 1.3),
  chip: (b, i) => b.box(0, 0, 0, 0.025 + (i % 3) * 0.012, 0.09 + (i % 4) * 0.03, 0.018, i % 2 ? 0xe2b98a : 0x8d6440),
  // A lumpy little cloud. No two are the same size, so a few together never look like a row of balls.
  dust: (b, n) => {
    const r = 0.055 + (n % 4) * 0.012;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + n;
      const w = r * (1 + ((i * 3 + n) % 4) * 0.16);
      b.shape(SPHERE, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.4, Math.sin(a * 2.3) * r * 0.5, w, w * 0.88, w, 0xb9b2aa);
    }
  },
};

interface Flying {
  mesh: THREE.Group;
  kind: Debris;
  v: THREE.Vector3;
  spin: number;
  age: number;
  life: number;
  floor: number;
}

interface Ripple {
  mesh: THREE.Mesh;
  age: number;
  loud: boolean;
}

/** A soft round dot, so scent reads as vapour rather than confetti. */
function puffSprite(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(16, 16, 2, 16, 16, 16);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

const sprite = puffSprite();
const ringGeometry = new THREE.RingGeometry(0.86, 1, 24).rotateX(-Math.PI / 2);

export class Effects {
  readonly root = new THREE.Group();
  private readonly traps = new Map<Trap, THREE.Group>();
  private readonly placed = new Map<Trap, { from: THREE.Vector3; age: number }>();
  private readonly flying: Flying[] = [];
  private thrown = 0;
  private readonly key = keyModel();
  private readonly ripples: Ripple[] = [];
  private readonly scent: THREE.Points;
  private readonly scentPos = new Float32Array(600 * 3);
  private readonly scentColor = new Float32Array(600 * 3);
  private readonly snow: THREE.Points;
  private readonly snowPos: Float32Array;

  constructor(map: GameMap) {
    this.root.add(this.key);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.scentPos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(this.scentColor, 3));
    this.scent = new THREE.Points(sg, new THREE.PointsMaterial({
      size: 0.2, map: sprite, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    }));
    this.scent.frustumCulled = false;
    this.scent.renderOrder = 10;
    this.root.add(this.scent);

    // Snow only falls where there is sky.
    const sky: [number, number, number][] = [];
    for (let f = 0; f < map.floors; f++) {
      for (let z = 0; z < map.depth; z++) {
        for (let x = 0; x < map.width; x++) {
          const r = map.cells[f][z * map.width + x];
          if (r >= 0 && map.rooms[r].outdoor) sky.push([x, f, z]);
        }
      }
    }
    const count = Math.min(900, sky.length * 2);
    this.snowPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [x, f, z] = sky[Math.floor(Math.random() * sky.length)];
      this.snowPos.set([x + Math.random(), (f + Math.random()) * FLOOR_H, z + Math.random()], i * 3);
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snow = new THREE.Points(ng, new THREE.PointsMaterial({ size: 0.032, color: 0xdfe8ff, map: sprite, transparent: true, opacity: 0.85, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.root.add(this.snow);
  }

  /** Sends something flying from `at`. */
  fling(kind: Debris, at: THREE.Vector3, v: THREE.Vector3, floor: number): void {
    const n = this.thrown++;
    if (this.flying.length > 60) this.drop(0);
    const b = new Batch();
    DEBRIS[kind](b, n);
    const mesh = b.build({ emissive: kind === 'dust' ? 0.2 : 0.08 });
    mesh.position.copy(at);
    mesh.rotation.set(n, n * 2, 0);
    this.root.add(mesh);
    this.flying.push({ mesh, kind, v: v.clone(), spin: (n % 2 ? 1 : -1) * (7 + (n % 5) * 2), age: 0, life: kind === 'dust' ? 0.5 : 1.5 + (n % 3) * 0.3, floor });
  }

  private drop(i: number): void {
    const [gone] = this.flying.splice(i, 1);
    this.root.remove(gone.mesh);
    disposeGroup(gone.mesh);
  }

  private fly(dt: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.age += dt;
      if (f.age > f.life) {
        this.drop(i);
        continue;
      }
      const k = f.age / f.life;
      if (f.kind === 'dust') {
        f.v.multiplyScalar(1 - Math.min(1, dt * 5));
        f.mesh.scale.setScalar(Math.max(0.01, (0.5 + k) * (1 - k * k)));
      } else {
        f.v.y -= 9 * dt;
        f.mesh.scale.setScalar(Math.max(0.01, 1 - Math.max(0, k - 0.8) * 5));
      }
      f.mesh.position.addScaledVector(f.v, dt);
      if (f.mesh.position.y < f.floor + 0.05) {
        f.mesh.position.y = f.floor + 0.05;
        f.v.set(f.v.x * 0.6, Math.abs(f.v.y) * 0.35, f.v.z * 0.6);
        f.spin *= 0.6;
      }
      f.mesh.rotation.x += f.spin * dt;
      f.mesh.rotation.z += f.spin * 0.7 * dt;
    }
  }

  ripple(noise: Noise, loud: boolean, color: number): void {
    const mesh = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
      color, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.position.set(noise.x, noise.floor * FLOOR_H + 0.15, noise.z);
    mesh.renderOrder = 9;
    this.root.add(mesh);
    this.ripples.push({ mesh, age: 0, loud });
  }

  /** `sense` is how strongly the local player perceives scent and sound, 0..1. */
  update(world: World, dt: number, sense: number, showTraps: boolean): void {
    for (const trap of world.traps) {
      let model = this.traps.get(trap);
      if (!model) {
        model = trapModel(trap.kind);
        model.position.set(trap.x, trap.floor * FLOOR_H, trap.z);
        this.traps.set(trap, model);
        this.root.add(model);
        // Set down by the hands that made it, rather than popping into being.
        const maker = world.kids[trap.owner];
        if (maker) this.placed.set(trap, { age: 0, from: new THREE.Vector3(trap.x - Math.sin(maker.yaw) * 0.3, trap.floor * FLOOR_H, trap.z - Math.cos(maker.yaw) * 0.3) });
      }
      const fresh = this.placed.get(trap);
      if (fresh) {
        fresh.age += dt;
        const u = Math.min(1, fresh.age / 0.35);
        const pop = EASES.over(u);
        model.position.set(trap.x, trap.floor * FLOOR_H, trap.z).lerp(fresh.from, 1 - EASES.io(u));
        model.scale.set(0.45 + pop * 0.55, 0.45 + pop * 0.55, 0.45 + pop * 0.55);
        if (u >= 1) this.placed.delete(trap);
      }
      model.visible = showTraps || trap.spent;
      if (trap.kind === 'decoy' && !trap.spent && trap.timer < 0) model.rotation.y += dt * 9;
    }

    this.fly(dt);
    const k = world.droppedKey;
    this.key.visible = !!k;
    if (k) {
      this.key.position.set(k.x, k.floor * FLOOR_H + 0.35 + Math.sin(world.time * 3) * 0.08, k.z);
      this.key.rotation.y += dt * 2;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const life = 1.1;
      r.mesh.scale.setScalar(0.15 + r.age * (r.loud ? 2.2 : 0.9));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - r.age / life) * (r.loud ? 0.55 : 0.8);
      if (r.age > life) {
        this.root.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.ripples.splice(i, 1);
      }
    }

    this.scent.visible = sense > 0.02;
    if (this.scent.visible) {
      const list = world.scents.slice(-200);
      let n = 0;
      for (const s of list) {
        const fresh = Math.max(0, 1 - (world.time - s.time) / SCENT_LIFE);
        for (let j = 0; j < 3; j++) {
          const wob = world.time * 1.5 + s.time * 7 + j * 2.1;
          this.scentPos.set([s.x + Math.sin(wob) * 0.16, s.floor * FLOOR_H + 0.25 + j * 0.22 + Math.sin(wob * 0.7) * 0.07, s.z + Math.cos(wob) * 0.16], n * 3);
          const a = fresh * sense * (s.strong ? 1 : 0.65);
          this.scentColor.set([0.75 * a, 0.35 * a, 0.95 * a], n * 3);
          n++;
        }
      }
      this.scent.geometry.setDrawRange(0, n);
      this.scent.geometry.attributes.position.needsUpdate = true;
      this.scent.geometry.attributes.color.needsUpdate = true;
    }

    for (let i = 0; i < this.snowPos.length; i += 3) {
      this.snowPos[i + 1] -= dt * 0.7;
      this.snowPos[i] += Math.sin(world.time + i) * dt * 0.12;
      if (this.snowPos[i + 1] % FLOOR_H < dt * 0.7 || this.snowPos[i + 1] < 0) this.snowPos[i + 1] += FLOOR_H - dt;
    }
    this.snow.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    disposeGroup(this.root);
  }
}

/**
 * The mauling: a rolling cartoon dust cloud with a cougar and a very surprised
 * child tumbling about inside it, shedding their belongings.
 */
export class MaulCloud {
  readonly root = new THREE.Group();
  private readonly puffs: THREE.Group[] = [];
  private readonly junk: { mesh: THREE.Group; v: THREE.Vector3; spin: number }[] = [];
  private readonly leftovers: THREE.Group;
  private readonly cougar: CougarModel;
  private readonly kid: KidModel;
  private t = 0;
  private burst = 0;

  constructor(cougarLook: CougarLook, kidLook: KidLook, private readonly duration: number) {
    const make = (build: (b: Batch) => void, options: MaterialOptions & { ink?: boolean } = {}) => {
      const { ink, ...rest } = options;
      const b = new Batch();
      build(b);
      const g = b.build({ emissive: 0.35, ...rest });
      if (ink) {
        for (const mesh of [...g.children] as THREE.Mesh[]) {
          mesh.renderOrder = 2;
          const line = new THREE.Mesh(mesh.geometry, material('white', { outline: true }));
          line.renderOrder = 1;
          g.add(line);
        }
      }
      this.root.add(g);
      return g;
    };
    for (let i = 0; i < 18; i++) {
      this.puffs.push(make((b) => b.model(model('dustPuff')), { emissive: 0.3, ink: true }));
    }
    this.cougar = new CougarModel(cougarLook, { emissive: 0.25 });
    this.kid = new KidModel(kidLook, { emissive: 0.25 });
    this.root.add(this.cougar.root, this.kid.root);

    const thing = (name: string, scale: number) => (b: Batch) => b.model(model(name), 0, -0.06, 0, 0, scale);
    const items: ((b: Batch) => void)[] = [
      thing('kidShoeR', 1), thing('teddyBear', 0.6), thing('mug', 1.6), thing('snowGlobe', 1.3),
      thing('toyRobot', 0.6), thing('bookStack', 0.8),
      (b) => b.shape(CYLINDER, 0, 0, 0, 0.05, 0.34, 0.05, 0xffffff, 'candy').shape(CYLINDER, 0.06, 0.17, 0, 0.05, 0.14, 0.05, 0xffffff, 'candy', { rz: Math.PI / 2 }),
      (b) => b.box(0, -0.02, 0, 0.24, 0.05, 0.08, 0xf2c84b).box(0, -0.02, 0, 0.08, 0.05, 0.24, 0xf2c84b),
    ];
    for (let i = 0; i < 16; i++) {
      const mesh = make(items[i % items.length], { emissive: 0.5 });
      this.junk.push({ mesh, v: new THREE.Vector3(), spin: (Math.random() - 0.5) * 16 });
    }
    const pajamas = KID_OPTIONS.pajamas[kidLook.pajamas].color;
    this.leftovers = make((b) => {
      b.box(0, 0.01, 0, 0.55, 0.1, 0.45, pajamas, 'pjStripes').box(0.12, 0.09, 0.05, 0.3, 0.08, 0.28, pajamas, 'pjStripes');
      b.model(model('kidShoeL'), 0.5, 0, 0.25, 0.6).model(model('kidShoeR'), -0.55, 0, 0.3, -2.1);
    }, { emissive: 0.2 });
    this.leftovers.visible = false;
  }

  update(dt: number): boolean {
    this.t += dt;
    const t = this.t;
    const left = this.duration - t;
    const grow = Math.min(1, t * 4);
    const fade = Math.max(0, Math.min(1, (left - 0.7) * 2));

    // The cloud hugs the floor so that heads and paws can break out of the top.
    this.puffs.forEach((p, i) => {
      const a = i * 2.4 + t * (3.5 + (i % 3));
      const r = 0.28 + 0.34 * (((i * 7) % 5) / 5) + Math.sin(t * 11 + i) * 0.08;
      p.position.set(Math.sin(a) * r, 0.3 + ((i % 5) / 5) * 0.75 + Math.sin(t * 9 + i * 1.7) * 0.1, Math.cos(a) * r);
      p.rotation.set(t * 2 + i, t * 3, i);
      p.scale.setScalar(Math.max(0.001, (0.6 + 0.13 * Math.sin(t * 13 + i * 2)) * grow * fade));
    });

    // The two of them roll around each other, taking turns at coming out on top.
    const turn = Math.sin(t * 2.6);
    const cougar = this.cougar.root;
    cougar.position.set(Math.sin(t * 5.2) * 0.32, 0.12 + turn * 0.3 + Math.abs(Math.sin(t * 8)) * 0.16, Math.cos(t * 4.4) * 0.3);
    cougar.rotation.set(Math.sin(t * 6.1) * 0.55, t * 5.5, Math.sin(t * 4.7) * 0.5);
    this.cougar.animate({ phase: t * 6, speed: 5, sneaking: false, time: t }, { roar: Math.max(0, Math.sin(t * 5)), claw: true });
    const kid = this.kid.root;
    const a = -t * 6.4;
    kid.position.set(Math.sin(a) * 0.68, 0.34 - turn * 0.34 + Math.abs(Math.cos(t * 7)) * 0.2, Math.cos(a) * 0.68);
    kid.rotation.set(Math.sin(t * 7.3) * 1.1, -a, Math.cos(t * 5.9) * 1.1);
    this.kid.animate({ phase: t * 7, speed: 5, sneaking: false, sprinting: true, scared: true, time: t });
    for (const body of [cougar, kid]) {
      body.visible = fade > 0;
      body.scale.setScalar(Math.max(0.001, grow * fade));
    }

    this.burst -= dt;
    if (this.burst <= 0 && left > 1.6) {
      this.burst = 1.1;
      for (const j of this.junk) {
        j.mesh.position.set(0, 0.8, 0);
        const spin = Math.random() * Math.PI * 2;
        j.v.set(Math.sin(spin) * (1 + Math.random() * 2), 2 + Math.random() * 3.5, Math.cos(spin) * (1 + Math.random() * 2));
      }
    }
    for (const j of this.junk) {
      j.v.y -= 9 * dt;
      j.mesh.position.addScaledVector(j.v, dt);
      if (j.mesh.position.y < 0.06) {
        j.mesh.position.y = 0.06;
        j.v.set(j.v.x * 0.7, -j.v.y * 0.35, j.v.z * 0.7);
      } else {
        j.mesh.rotation.x += j.spin * dt;
        j.mesh.rotation.z += j.spin * 0.6 * dt;
      }
    }
    this.leftovers.visible = left < 1.6;
    return left > 0;
  }

  dispose(): void {
    disposeGroup(this.root);
  }
}
