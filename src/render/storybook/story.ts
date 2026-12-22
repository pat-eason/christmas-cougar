/**
 * The tale of the Christmas Cougar, told by a pop-up book. Shown once, the first
 * time anyone plays, and from Settings after that. Everything is a function of
 * the time since the book opened.
 */
import * as THREE from 'three';
import { BOT_LOOKS, type CougarLook, type KidLook } from '../../cosmetics';
import { BALL, Batch, CONE, CYLINDER, disposeGroup, SPHERE, TORUS } from '../batch';
import { CougarModel, type CougarMood } from '../cougar-model';
import { MaulCloud } from '../effects';
import { halo } from '../glow';
import { at, held, ramp, type Keys } from '../keys';
import { KidModel, type KidAct, type KidPose } from '../kid-model';
import { shared } from '../material';
import { model } from '../models';
import * as art from './art';
import { Book, Card, popped } from './paper';

export interface StoryCue {
  at: number;
  text?: string;
  voice?: string;
  sound?: string;
}

/** When each spread is open, from the moment its page lands to the moment the next one lifts. */
const S = {
  town: [3.1, 9.0],
  yard: [9.9, 14.6],
  shop: [15.5, 25.0],
  room: [25.9, 37.4],
  hall: [38.3, 43.2],
  end: [44.1, 99],
} as const;
const TURN = 0.9;
const KICK = 12.0;
const BURST = 20.55;
const ROAR = 22.9;
const DROP = 27.5;
const FALL = 29.0;
const MAUL = 33.7;
const SHOES = 39.05;
const KEY = 40.4;
const OUT = 41.4;
const RIPS = [48.3, 48.58, 48.86];
const THROUGH = 49.25;
export const STORY_LENGTH = 51.2;

export const STORY_CUES: StoryCue[] = ([
  { at: 0.1, sound: 'menu' },
  { at: S.town[0] - TURN, sound: 'page' },
  { at: S.town[0] + 0.1, sound: 'pop' },
  { at: 3.8, voice: 'story1', text: 'Every Christmas Eve, Santa brings presents to all the good children.' },
  { at: 4.6, sound: 'bells' },
  { at: S.town[1] - 0.3, text: '' },
  { at: S.town[1], sound: 'page' },
  { at: S.yard[0] + 0.1, sound: 'pop' },
  { at: 10.4, voice: 'story2', text: 'But not every child is good.' },
  { at: KICK, sound: 'kick' },
  { at: 13.9, text: '' },
  { at: S.yard[1], sound: 'page' },
  { at: S.shop[0] + 0.1, sound: 'pop' },
  { at: 16.1, voice: 'story3', text: 'And to the bad ones, Santa does not send coal. Santa sends...' },
  { at: 17.4, sound: 'rustle' }, { at: 18.7, sound: 'rustle' }, { at: 19.8, sound: 'rustle' },
  { at: 20.0, sound: 'hush' },
  { at: BURST - 0.15, text: '...the Christmas Cougar.' },
  { at: BURST, sound: 'soot' },
  { at: BURST + 0.62, sound: 'thud' },
  { at: ROAR, sound: 'scream', text: '' },
  { at: S.shop[1], sound: 'page' },
  { at: S.room[0], sound: 'hunt' },
  { at: S.room[0] + 0.1, sound: 'pop' },
  { at: 26.7, voice: 'story4', text: 'It comes down your chimney.' },
  { at: DROP - 0.3, sound: 'soot' },
  { at: 28.7, text: '' },
  { at: FALL + 0.2, sound: 'thud' },
  { at: 31.0, voice: 'story5', text: 'It hunts you down...' },
  { at: 32.75, sound: 'gasp', text: '' },
  { at: 33.0, voice: 'story6', text: 'And it mauls you.' },
  { at: MAUL, sound: 'maul' },
  { at: 35.4, text: '' },
  { at: S.room[1], sound: 'page' },
  { at: S.hall[0] + 0.1, sound: 'pop' },
  { at: 38.9, voice: 'story7', text: 'So find your shoes.' },
  { at: SHOES, sound: 'pop' },
  { at: KEY - 0.1, sound: 'pop', text: 'Find the key.' },
  { at: OUT - 0.1, sound: 'door', text: 'And get out!' },
  { at: 42.9, text: '' },
  { at: S.hall[1], sound: 'page' },
  { at: S.end[0] + 0.1, sound: 'pop' },
  { at: 44.4, voice: 'story8', text: 'Because you... have been very, very bad.' },
  { at: 48.2, text: '', sound: 'hush' },
  ...RIPS.map((t) => ({ at: t, sound: 'rip' })),
  { at: THROUGH, sound: 'scream' },
] as StoryCue[]).sort((a, b) => a.at - b.at);

/** Where the camera is and what it is looking at. */
const SHOT: Record<'x' | 'y' | 'z' | 'u' | 'v', Keys> = {
  x: [[0, -0.6], [3, 0], [9, 0.1], [9.8, 0], [12.2, 0.35], [14.6, 0.1], [15.5, 0], [20.2, 0.3], [21, 0.75], [25, 0.7], [26, -0.3], [28.6, -0.9], [30.6, -0.5], [33.4, 0.9], [37.4, 0.7], [38.3, 0], [41, 0], [42.4, 0.8], [44.1, 0], [51, 0]],
  y: [[0, 6.4], [2.2, 5.2], [3.4, 2.1], [9, 1.75], [14.6, 1.8], [15.5, 2.0], [20.2, 1.5], [21, 1.35], [25, 1.2], [26, 1.9], [28.6, 1.1], [30.6, 1.3], [33.4, 1.35], [37.4, 1.7], [44.1, 1.8], [48, 1.3], [51, 1.1]],
  z: [[0, 3.6], [2.2, 4.4], [3.4, 6.9], [9, 6.1], [9.9, 6.6], [14.6, 5.6], [15.5, 6.6], [20.2, 5.4], [21, 5.0], [22.8, 4.6], [23, 4.1, 'out'], [25, 4.5], [26, 6.4], [28.6, 4.5], [30.6, 5.4], [33.4, 4.9], [34, 5.6], [37.4, 6.2], [38.3, 6.6], [42.4, 5.7], [44.1, 6.4], [48.2, 5.0], [51, 4.6]],
  u: [[0, 0.9], [2.2, 0.5], [3.4, 0], [9, 0.3], [9.8, 0], [12.2, 0.4], [14.6, 0.1], [15.5, 0], [20.2, 0.6], [21, 0.8], [25, 0.8], [26, -0.3], [28.6, -1.4], [30.6, -0.7], [33.4, 0.9], [37.4, 0.9], [38.3, 0], [41, 0.1], [42.4, 1.1], [44.1, 0], [51, 0]],
  v: [[0, 0], [2.2, 0.1], [3.4, 1.0], [9, 0.95], [14.6, 0.85], [15.5, 1.05], [21, 0.95], [25, 0.95], [26, 1.0], [28.6, 0.75], [33.4, 0.8], [44.1, 1.0], [51, 0.95]],
};

/** Colour of the lamp, and of the light the characters are painted in, for each spread. */
const MOOD: [from: number, lamp: number, power: number, ambient: number, cast: number][] = [
  [0, 0xffd9a0, 2.5, 0.75, 0xffe9cf],
  [S.town[0] - 0.5, 0xc9d3ff, 2.5, 0.85, 0xdfe2ff],
  [S.yard[0] - 0.5, 0xffc9a0, 2.7, 0.8, 0xffe2cf],
  [S.shop[0] - 0.5, 0xffd9a0, 2.7, 0.75, 0xffeed6],
  [S.room[0] - 0.5, 0xffb27a, 2.0, 0.52, 0xe6c3bd],
  [S.hall[0] - 0.5, 0xffe2b0, 2.7, 0.8, 0xfff0dc],
  [S.end[0] - 0.5, 0xff9a80, 2.1, 0.45, 0xf2cbbd],
];

const FLAT = { flat: 0xfff0de, rim: 0.5 };
const standing: KidPose = { phase: 0, speed: 0, sneaking: false, time: 0 };
/** The even, warm light that the scuffle is seen in. */
const even = new THREE.DataTexture(new Uint8Array([118, 104, 104, 255]), 1, 1);
even.needsUpdate = true;

export class Story {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);
  private readonly book = new Book([art.floors.title, art.floors.snow, art.floors.yard, art.floors.boards, art.floors.rug, art.floors.hall, art.floors.plain]);
  private readonly cards: { card: Card; up: number; down: number }[] = [];
  private readonly lamp = new THREE.SpotLight(0xffd9a0, 2.5, 0, 0.62, 0.7, 0);
  private readonly ambient = new THREE.HemisphereLight(0xffffff, 0x8a6a70, 0.8);
  private readonly kid: KidModel;
  private readonly good: KidModel;
  private readonly cougar: CougarModel;
  private readonly sleigh: Card;
  private readonly list: Card;
  private readonly door: Card;
  private readonly page: Card;
  private readonly slashes: Card[];
  private readonly shouts: Card[];
  private readonly scraps: Card[];
  private readonly gift = new THREE.Group();
  private readonly crate = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly snowman = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly shoes = new THREE.Group();
  private readonly key = new THREE.Group();
  private readonly puffs: THREE.Group[] = [];
  private readonly cloud: MaulCloud;
  private cloudTime = 0;
  private patience = 0;
  private readonly fog = { range: shared.fogRange.value.clone(), light: shared.lightTex.value, lamps: shared.lightCount.value };

  constructor(kidLook: KidLook, cougarLook: CougarLook) {
    this.scene.background = new THREE.Color(0x140b14);
    this.scene.add(this.book.root, this.lamp, this.lamp.target, this.ambient);
    this.lamp.position.set(-2.6, 7.4, 5.4);
    this.lamp.target.position.set(0, 0, 0);
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(2048, 2048);
    this.lamp.shadow.camera.near = 2;
    this.lamp.shadow.camera.far = 20;
    this.lamp.shadow.bias = -0.0006;
    this.lamp.shadow.normalBias = 0.02;
    this.lamp.shadow.radius = 3;
    this.table();

    const stand = (card: Card, [up, down]: readonly [number, number], late = 0) => {
      this.cards.push({ card, up: up + late, down: down - 0.45 });
      this.scene.add(card.root);
      return card;
    };
    // One: a town full of good children.
    stand(new Card(6.3, 2.9, art.night, { glow: 0.2 }).at(0, -1.8), S.town);
    stand(new Card(1.5, 1.7, art.house('#d9a066', '#8c3a44')).at(-2.35, -1.15), S.town, 0.12);
    stand(new Card(1.35, 2.05, art.house('#8fb0a0', '#3f5470', true)).at(-0.95, -1.3), S.town, 0.2);
    stand(new Card(1.6, 1.65, art.house('#c97b7b', '#5a3a68')).at(2.2, -1.15), S.town, 0.16);
    stand(new Card(0.95, 1.4, art.pine).at(-2.9, 0.0), S.town, 0.3);
    stand(new Card(0.8, 1.15, art.pine).at(2.95, 0.15), S.town, 0.34);
    this.sleigh = new Card(2.2, 0.85, art.sleigh, { glow: 0.25 });
    this.scene.add(this.sleigh.root);
    // Two: one who is not.
    stand(new Card(6.3, 2.7, art.dusk, { glow: 0.2 }).at(0, -1.8), S.yard);
    stand(new Card(1.7, 1.8, art.house('#8b7fc0', '#6b2f42')).at(-2.1, -1.2), S.yard, 0.14);
    stand(new Card(3.4, 0.72, art.fence).at(1.3, -1.0), S.yard, 0.2);
    stand(new Card(0.95, 1.5, art.pine).at(2.8, -0.55), S.yard, 0.3);
    // Three: Santa's answer to that.
    stand(new Card(6.2, 2.7, art.workshop, { glow: 0.16 }).at(0, -1.8), S.shop);
    stand(new Card(1.55, 2.25, art.santa).at(-1.55, -0.5), S.shop, 0.18);
    this.list = stand(new Card(0.95, 1.6, art.list).at(-0.55, -0.36, 0.2), S.shop, 0.4);
    // Four: how it goes.
    stand(new Card(6.2, 2.75, art.wallpaper('#7a4a6e', '#86567a'), { glow: 0.12 }).at(0, -1.85), S.room);
    stand(new Card(1.5, 1.35, art.soot, { border: 0 }).at(-1.75, -1.55), S.room, 0.05);
    stand(new Card(2.3, 2.35, art.hearth).at(-1.75, -0.75), S.room, 0.15);
    stand(new Card(2.0, 1.05, art.bed).at(1.9, -1.1), S.room, 0.25);
    // Five: what to do about it.
    stand(new Card(6.2, 2.75, art.wallpaper('#5f8d86', '#6b9a92', false), { glow: 0.14 }).at(0, -1.85), S.hall);
    stand(new Card(1.3, 2.05, art.outside, { border: 0, glow: 0.6 }).at(2.0, -1.32), S.hall, 0.05);
    stand(new Card(1.45, 2.2, art.doorframe).at(2.0, -1.2), S.hall, 0.1);
    this.door = stand(new Card(1.16, 2.02, art.door).at(1.42, -1.14), S.hall, 0.12);
    this.door.mesh.geometry.translate(0.58, 0, 0);
    // Six: the last page.
    this.page = new Card(4.6, 2.7, art.blank, { glow: 0.06 });
    this.slashes = [-0.62, 0, 0.62].map((x, i) => {
      const s = new Card(0.62, 2.1, art.slash, { border: 7 });
      s.mesh.position.set(x, 0.3, 0.02 + i * 0.004);
      s.mesh.rotation.z = -0.2;
      this.page.root.add(s.mesh);
      return s;
    });
    this.scene.add(this.page.root);
    this.scraps = Array.from({ length: 22 }, (_, i) => new Card(0.5 + (i % 4) * 0.2, 0.5 + (i % 3) * 0.22, art.scrap(i * 37 + 11), { border: 0 }));
    this.shouts = [['BIFF!', '#e2464f'], ['MEOW!', '#4f86d8'], ['MAUL!', '#f0a03c']].map(([word, c]) => new Card(1.35, 0.95, art.shout(word, c), { border: 3, glow: 0.4 }));
    for (const c of [...this.scraps, ...this.shouts]) {
      c.mesh.geometry.translate(0, -c.h / 2, 0);
      this.scene.add(c.root);
    }

    this.props();
    this.kid = new KidModel(kidLook, FLAT);
    this.good = new KidModel(BOT_LOOKS[1], FLAT);
    this.cougar = new CougarModel(cougarLook, FLAT);
    this.cloud = new MaulCloud(cougarLook, kidLook, 2.9);
    this.scene.add(this.kid.root, this.good.root, this.cougar.root, this.cloud.root);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !(m.material as THREE.ShaderMaterial).isShaderMaterial) return;
      const { defines, transparent } = m.material as THREE.ShaderMaterial;
      m.castShadow = !transparent && !('OUTLINE' in (defines ?? {}));
    });
    this.scene.userData.prepare = (renderer: THREE.WebGLRenderer) => {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    };
  }

  /** The table it is being read on, with the tree lights gone soft behind. */
  private table(): void {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#4b2a1d';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 150; i++) {
      const y = (i * 97) % 512;
      g.strokeStyle = i % 3 ? 'rgba(24,10,8,0.3)' : 'rgba(150,90,56,0.18)';
      g.lineWidth = 1 + (i % 4);
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + Math.sin(i) * 9, 340, y - Math.cos(i * 2) * 9, 512, y);
      g.stroke();
    }
    for (let y = 0; y < 512; y += 128) {
      g.fillStyle = 'rgba(12,4,6,0.7)';
      g.fillRect(0, y, 512, 4);
    }
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4, 3);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(22, 14).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map }));
    top.position.set(0, -0.21, 0);
    top.receiveShadow = true;
    this.scene.add(top);
    const colours = [0xff5a3c, 0x46e06e, 0x4aa2ff, 0xffc83c];
    for (let i = 0; i < 46; i++) {
      const light = halo(colours[i % 4], 0.8 + ((i * 7) % 5) * 0.2, 0.42);
      const row = Math.floor(i / 16);
      light.position.set(-10.5 + (i % 16) * 1.4 + (row % 2) * 0.6, 1.2 + row * 1.9 + Math.sin((i % 16) * 0.9) * 0.5, -7 - row * 0.6);
      this.scene.add(light);
    }
    const b = new Batch();
    b.model(model('mug'), -4.25, -0.2, 1.2, 0.7, 5).model(model('cookiePlate'), 4.5, -0.2, 0.9, 0.3, 3.2);
    this.scene.add(b.build({ flat: 0xd8b8a0 }));
  }

  private props(): void {
    const put = (group: THREE.Group, draw: (b: Batch) => void) => {
      const b = new Batch();
      draw(b);
      group.add(b.build(FLAT));
      this.scene.add(group);
    };
    put(this.gift, (b) => b.box(0, 0, 0, 0.36, 0.32, 0.36, 0x3f9b62).box(0, 0, 0, 0.37, 0.33, 0.08, 0xffd468).box(0, 0, 0, 0.08, 0.33, 0.37, 0xffd468)
      .shape(TORUS, -0.07, 0.38, 0, 0.17, 0.12, 0.2, 0xffd468, 'white', { rz: 0.6 }).shape(TORUS, 0.07, 0.38, 0, 0.17, 0.12, 0.2, 0xffd468, 'white', { rz: -0.6 }));
    // A crate with air holes in it, which ought to have been a clue.
    put(this.crate, (b) => {
      b.box(0, 0, 0, 1.3, 0.96, 1.1, 0x9c1f30).box(0, 0, 0, 0.2, 0.97, 1.12, 0xffd468);
      for (const x of [-0.42, 0.42]) for (const y of [0.32, 0.62]) b.shape(CYLINDER, x, y, 0.552, 0.13, 0.02, 0.13, 0x120810, 'white', { rx: Math.PI / 2 });
    });
    put(this.lid, (b) => b.box(0, 0, 0, 1.42, 0.16, 1.22, 0xb52636).box(0, 0, 0, 0.21, 0.17, 1.24, 0xffd468)
      .shape(TORUS, -0.17, 0.27, 0, 0.4, 0.28, 0.5, 0xffd468, 'white', { rz: 0.5 }).shape(TORUS, 0.17, 0.27, 0, 0.4, 0.28, 0.5, 0xffd468, 'white', { rz: -0.5 }).shape(BALL, 0, 0.18, 0, 0.16, 0.14, 0.16, 0xf0b43c));
    put(this.snowman, (b) => {
      b.shape(SPHERE, 0, 0.3, 0, 0.78, 0.68, 0.78, 0xf6f3ff).shape(SPHERE, 0, 0.78, 0, 0.54, 0.5, 0.54, 0xf6f3ff);
      for (const y of [0.7, 0.84]) b.shape(BALL, 0, y, 0.265, 0.05, 0.05, 0.05, 0x2a1730);
      b.shape(TORUS, 0, 1.0, 0, 0.42, 0.42, 0.9, 0xd8323f, 'white', { rx: Math.PI / 2 });
      for (const s of [-1, 1]) b.shape(CYLINDER, s * 0.4, 0.9, 0, 0.035, 0.46, 0.035, 0x6a4030, 'white', { rz: s * -1.05 });
    });
    put(this.head, (b) => {
      b.shape(SPHERE, 0, 0, 0, 0.4, 0.38, 0.4, 0xf6f3ff).shape(CONE, 0, -0.01, 0.3, 0.075, 0.26, 0.075, 0xf08a2c, 'white', { rx: Math.PI / 2 });
      for (const s of [-1, 1]) b.shape(BALL, s * 0.075, 0.07, 0.175, 0.05, 0.05, 0.04, 0x2a1730);
      for (let i = -2; i <= 2; i++) b.shape(BALL, i * 0.045, -0.09 + Math.abs(i) * 0.014, 0.175, 0.026, 0.026, 0.026, 0x2a1730);
      b.shape(CYLINDER, 0, 0.17, 0, 0.44, 0.035, 0.44, 0x2a2438).shape(CYLINDER, 0, 0.31, 0, 0.28, 0.26, 0.28, 0x2a2438).shape(CYLINDER, 0, 0.215, 0, 0.29, 0.06, 0.29, 0xd8323f);
    });
    put(this.shoes, (b) => b.model(model('kidShoeL'), -0.3, 0, 0, Math.PI - 0.25, 2.6).model(model('kidShoeR'), 0.3, 0, 0, Math.PI + 0.25, 2.6));
    put(this.key, (b) => b.shape(TORUS, 0, 0.72, 0, 0.44, 0.44, 0.9, 0xffc83c).shape(CYLINDER, 0, 0.27, 0, 0.09, 0.54, 0.09, 0xffc83c).box(0.11, 0.04, 0, 0.18, 0.075, 0.075, 0xffc83c).box(0.09, 0.18, 0, 0.14, 0.07, 0.075, 0xffc83c));
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const b = new Batch().model(model('dustPuff'));
      g.add(b.build({ flat: 0x4a3f4a }));
      this.scene.add(g);
      this.puffs.push(g);
    }
  }

  /** True once it has waited long enough for the narrator. */
  waited(dt: number): boolean {
    this.patience += dt;
    return this.patience > 4;
  }

  update(t: number): void {
    shared.night.value = 0;
    shared.fogRange.value.set(50, 90);
    shared.lightTex.value = even;
    shared.lightCount.value = 0;
    shared.windowCount.value = 0;

    let page = 0;
    for (const [from] of Object.values(S)) page += ramp(t, from - TURN, from, 'lin');
    this.book.turn(page);
    for (const { card, up, down } of this.cards) card.stand(popped(t, up, down));

    let mood = MOOD[0];
    for (const m of MOOD) if (t >= m[0]) mood = m;
    const flicker = 1 + Math.sin(t * 9.1) * 0.018 + Math.sin(t * 23.7) * 0.012;
    this.lamp.color.lerp(new THREE.Color(mood[1]), 0.08);
    this.lamp.intensity += (mood[2] * flicker - this.lamp.intensity) * 0.15;
    this.ambient.intensity += (mood[3] - this.ambient.intensity) * 0.1;
    this.paint(new THREE.Color(mood[4]).multiplyScalar(flicker));

    for (const o of [this.kid.root, this.good.root, this.cougar.root, this.gift, this.crate, this.lid, this.snowman, this.head, this.shoes, this.key, this.sleigh.root, this.page.root, this.cloud.root, ...this.puffs]) o.visible = false;
    for (const c of [...this.shouts, ...this.scraps]) c.root.visible = false;
    this.town(t);
    this.yard(t);
    this.shop(t);
    this.room(t);
    this.hall(t);
    this.last(t);
    this.film(t);
  }

  /** The people in the book are lit like the page they are on. */
  private paint(colour: THREE.Color): void {
    for (const root of [this.kid.root, this.good.root, this.cougar.root]) {
      root.traverse((o) => {
        const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
        if (u?.flatLight) (u.flatLight.value as THREE.Color).copy(colour);
      });
    }
  }

  /** Puts something on the page, springing up like the cards do. */
  private place(o: THREE.Object3D, x: number, y: number, z: number, yaw = 0, k = 1): void {
    o.visible = k > 0.01;
    o.position.set(x, y, z);
    o.rotation.set(0, yaw, 0);
    o.scale.set(Math.min(1, 0.4 + k * 0.6), Math.max(0.001, k), Math.min(1, 0.4 + k * 0.6));
    o.updateMatrixWorld();
  }

  private hands(root: THREE.Object3D, k: number, at: [number, number, number], grip = false): KidAct['hands'] {
    if (k < 0.02) return undefined;
    const hold = (s: number) => ({
      at: new THREE.Vector3(s * at[0], at[1], at[2]).applyMatrix4(root.matrixWorld), k, grip,
      pole: new THREE.Vector3(s, at[1] > 0.9 ? 0.4 : 0, 0.5).transformDirection(root.matrixWorld),
    });
    return { L: hold(-1), R: hold(1) };
  }

  private town(t: number): void {
    const [from, to] = S.town;
    if (t < from || t > to) return;
    const time = t - from;
    const down = to - 0.45;
    const u = ramp(t, 4.4, 8.0, 'lin');
    const { root } = this.sleigh;
    root.visible = u > 0 && u < 1;
    root.position.set(-4.6 + u * 9.4, 1.75 + Math.sin(u * Math.PI) * 0.42 + Math.sin(t * 7) * 0.03, -1.4);
    root.rotation.z = Math.cos(u * Math.PI) * 0.12 + Math.sin(t * 7) * 0.02;
    // One falls off as it goes over, straight to the right address.
    const drop = 6.05;
    const land = drop + 0.75;
    const y = t < land ? at(t, [[drop, 1.95], [land, 0, 'in']]) : Math.abs(Math.sin(ramp(t, land, land + 0.4, 'lin') * Math.PI)) * 0.14;
    if (t > drop) {
      this.place(this.gift, 0.95 - ramp(t, drop, land) * 0.1, y, -1.2 + ramp(t, drop, land) * 1.95, t < land ? (t - drop) * 5 : 0.3, 1.25 * popped(t, drop - 0.6, down));
    }
    const kid = this.good.root;
    const joy = ramp(t, land - 0.1, land + 0.15);
    const hop = t > land ? Math.abs(Math.sin((t - land) * 5.2)) * 0.26 : 0;
    this.place(kid, 0.05, hop, 0.7, Math.PI - 0.15 * joy, popped(t, from + 0.45, down));
    this.good.animate({ ...standing, time, wind: 0.3 });
    const looking = 1 - joy;
    this.good.act({
      k: 1, nod: looking * 0.34, look: looking * at(t, [[4.6, 0.7], [7, -0.7]]), curl: 0.05 + joy * 0.1, stretch: hop * 0.25,
      hands: this.hands(kid, joy, [0.3, 1.24 + Math.sin(t * 16) * 0.03, -0.04]),
      face: { eyes: 2, brow: 0, mouth: joy > 0.2 || t < 5.4 ? 'open' : 'smile', gaze: 0 },
    });
  }

  private yard(t: number): void {
    const [from, to] = S.yard;
    if (t < from || t > to) return;
    const down = to - 0.45;
    const k = popped(t, from + 0.35, down);
    const hit = t - KICK - 0.02;
    const wobble = hit > 0 ? Math.sin(hit * 17) * 0.17 * Math.exp(-hit * 3) : 0;
    this.place(this.snowman, 0.85, 0, 0.35, 0.1, k);
    this.snowman.rotation.z = -wobble;
    // Off it goes, over the fence.
    this.place(this.head, 0.85, 1.2, 0.35, -0.5, k);
    if (hit > 0) {
      const f = Math.min(hit, 1.12);
      this.head.position.set(0.85 + f * 1.85, 1.2 + f * 3.1 - f * f * 3.6, 0.35 + f * 0.35);
      if (hit > 1.12) this.head.position.set(2.92 + (1 - Math.exp(-(hit - 1.12) * 2)) * 0.25, 0.2 + Math.abs(Math.sin((hit - 1.12) * 6)) * 0.22 * Math.exp(-(hit - 1.12) * 3), 0.74);
      this.head.rotation.set(0, -0.5, -hit * (hit < 1.12 ? 8 : 0) - (hit >= 1.12 ? 9 - Math.exp(-(hit - 1.12) * 2) : 0));
    }
    const { root } = this.kid;
    const turn = ramp(t, KICK + 0.75, KICK + 1.15);
    this.kid.setShoes(true);
    this.place(root, at(t, [[from + 0.4, -0.35], [KICK - 0.5, -0.35], [KICK - 0.28, -0.05]]), 0, 0.4, -Math.PI / 2 + turn * -Math.PI * 0.5 - 0.06, k);
    const wind = held(t, KICK - 0.55, KICK - 0.02, 0.3, 0.12);
    const kick = held(t, KICK - 0.1, KICK + 0.55, 0.12, 0.3);
    this.kid.animate({ ...standing, time: t, wind: 0.3 });
    const swing = Math.max(wind, kick);
    const foot = new THREE.Vector3(0.09, 0.12 + kick * 0.52 + wind * 0.16, wind * 0.36 - kick * 0.5).applyMatrix4(root.matrixWorld);
    const smug = ramp(t, KICK + 0.9, KICK + 1.2);
    this.kid.act({
      k: 1, tilt: kick * 0.36 - wind * 0.2, twist: wind * 0.35 - kick * 0.3, nod: smug * 0.12, cock: smug * 0.13, curl: smug * 0.12,
      feet: swing > 0.03 ? { R: { at: foot, k: swing } } : undefined,
      hands: this.hands(root, Math.max(smug, swing * 0.8), smug > 0 ? [0.18, 0.5, -0.04] : [0.42, 0.72, 0.08]),
      face: { eyes: t > KICK - 0.1 && t < KICK + 0.6 ? 2 : 1, brow: -1, mouth: kick > 0.3 ? 'open' : 'smile', gaze: 0 },
    });
  }

  private shop(t: number): void {
    const [from, to] = S.shop;
    if (t < from || t > to) return;
    const down = to - 0.45;
    const k = popped(t, from + 0.3, down);
    this.list.root.rotation.z = Math.sin(t * 2.1) * 0.03;
    const open = t - BURST;
    // It has been shifting about in there for a while.
    let shake = 0;
    for (const s of [17.4, 18.7, 19.8]) shake += held(t, s, s + 0.7, 0.08, 0.3);
    if (open < 0) shake += ramp(t, BURST - 0.5, BURST) * 1.4;
    const jig = shake * Math.sin(t * 41) * 0.045;
    const squash = open > 0 ? Math.sin(open * 14) * Math.exp(-open * 5) * 0.2 : -Math.abs(jig);
    this.place(this.crate, 1.05, 0, -0.2, -0.12 + jig, k * (1 + squash));
    this.crate.rotation.z = jig * 0.8;
    this.place(this.lid, 1.05, 0.96 * k * (1 + squash) + Math.abs(jig) * 1.6, -0.2, -0.12 + jig, k);
    this.lid.rotation.z = jig * 1.4;
    if (open > 0) {
      const f = Math.min(open, 1.2);
      this.lid.position.set(1.05 + f * 1.25, Math.max(0.05, 0.96 + f * 4.4 - f * f * 4.3), -0.2 - f * 0.5);
      this.lid.rotation.set(f * 1.5, 0, -f * (Math.PI / 1.2));
    }
    if (open < 0) return;
    const jump = ramp(t, BURST, BURST + 0.62, 'lin');
    const { root } = this.cougar;
    this.place(root, 1.05 - jump * 0.2, 0.35 * (1 - jump) + Math.sin(jump * Math.PI) * 1.15, -0.2 + jump * 1.15, Math.PI + 0.42 * jump, popped(t, BURST - 0.35, down));
    this.beast(t, { pounce: jump < 1 ? 0.15 + jump * 0.8 : 0, roar: held(t, ROAR, ROAR + 1.5, 0.12, 0.35), spot: t > BURST + 1.1 && t < ROAR, focus: 0.4 });
  }

  private beast(t: number, mood: CougarMood, phase = 0, speed = 0, sneaking = false): void {
    this.cougar.animate({ phase, speed, sneaking, time: t }, { light: 0.4, ...mood });
  }

  private room(t: number): void {
    const [from, to] = S.room;
    if (t < from || t > to) return;
    const down = to - 0.45;
    const { root } = this.cougar;
    const kid = this.kid.root;
    const hx = -1.75;
    if (t < FALL + 0.12) {
      // Head first, and rather pleased with itself.
      const y = at(t, [[DROP - 0.25, 3.0], [DROP, 0.98, 'over'], [FALL, 0.98], [FALL + 0.12, 0.7, 'in']]);
      this.place(root, hx + Math.sin(t * 2.3) * 0.03, y, -0.46);
      root.visible = t > DROP - 0.25;
      root.rotation.set(-Math.PI / 2, 0, 0);
      root.scale.setScalar(0.9);
      const look = t - DROP;
      this.beast(t, { act: { k: 1, hips: { y: 0.62, z: 0.5, pitch: 0 }, gaze: -1.15, look: Math.sin(look * 3.4) * 0.5, cock: Math.sin(look * 2) * 0.2, tail: 0.2, paws: [{ y: 0.38, z: -0.2 }, { y: 0.38, z: -0.2 }, { y: 0.3, z: 1.2 }, { y: 0.3, z: 1.2 }] } });
    } else if (t < MAUL + 0.1 || t > MAUL + 2.45) {
      const creep: Keys = [[FALL + 0.35, 0], [30.5, 1.75], [33.1, 3.05]];
      const s = at(t, creep);
      const speed = (at(t + 0.05, creep) - at(t - 0.05, creep)) * 10;
      const spring = ramp(t, MAUL - 0.42, MAUL + 0.05, 'lin');
      // Out through the hearth, then round after the child.
      const out = Math.min(1, s / 1.5);
      const along = Math.max(0, s - 1.1);
      const yaw = Math.PI - 0.1 + ramp(s, 1.0, 1.9) * (Math.PI / 2 + 0.1);
      if (t < MAUL + 0.1) {
        this.place(root, hx + along * 0.86 + spring * 0.7, Math.sin(spring * Math.PI) * 0.6, -1.12 + out * 1.75 + spring * 0.25, yaw, 1);
        this.beast(t, spring > 0 ? { pounce: 0.1 + spring * 0.85, roar: 0.8 } : { focus: 0.7, watch: { bearing: 0, height: 0.1 }, stunned: t < FALL + 0.5 }, s * 1.15, speed, true);
      } else {
        this.place(root, 0.2, 0, 0.75, Math.PI + 0.35, popped(t, MAUL + 2.45, down));
        this.beast(t, { gloat: true });
      }
    }
    // Soot comes down first, and again when it lands.
    this.puffs.forEach((p, i) => {
      const start = i < 6 ? DROP - 0.3 + i * 0.04 : FALL + 0.1;
      const life = (t - start) / (i < 6 ? 0.8 : 1.1);
      if (life <= 0 || life >= 1) return;
      const a = i * 2.4;
      const r = (1 - (1 - life) ** 2) * (i < 6 ? 0.3 : 0.95);
      p.visible = true;
      p.position.set(hx + Math.cos(a) * r, 0.12 + (i % 3) * 0.12 * life + (i < 6 ? (1 - life) * 0.7 : life * 0.2), (i < 6 ? -1.1 : -0.75) + Math.abs(Math.sin(a)) * r);
      p.scale.setScalar(0.55 * Math.sin(Math.min(1, life * 1.4 + 0.2) * Math.PI * 0.62) * (1 - life * life));
    });

    if (t > 29.7 && t < MAUL) {
      const walk: Keys = [[30.0, 0], [32.1, 1.5, 'lin']];
      const s = at(t, walk);
      const speed = t > 30 && t < 32.1 ? 0.72 : 0;
      // Something is behind them. It takes them a moment.
      const turn = ramp(t, 32.35, 32.65);
      const fright = ramp(t, 32.68, 32.8);
      const jump = Math.sin(ramp(t, 32.7, 33.05, 'lin') * Math.PI) * 0.24;
      this.kid.setShoes(false);
      this.place(kid, -0.2 + s, jump, 0.85, -Math.PI / 2 - turn * Math.PI * 0.86, popped(t, 29.7, 99));
      this.kid.animate({ ...standing, phase: s * 1.1, speed, sneaking: true, time: t, scared: fright > 0.5 });
      this.kid.act({
        k: fright, look: 0, curl: fright * 0.15, stretch: jump * 0.4, hands: this.hands(kid, fright, [0.3, 1.1 + Math.sin(t * 40) * 0.012, -0.12]),
        face: fright > 0.1 ? { eyes: 3, brow: 2, mouth: 'yell', gaze: 0 } : { eyes: 2, brow: 1, mouth: 'worry', gaze: at(t, [[30, 1.5], [31, -1.5], [32, 1.5]]) },
      });
    }
    if (t >= MAUL - 0.1 && t < down) {
      this.cloud.root.visible = true;
      this.cloud.root.position.set(1.15, 0, 0.75);
      this.cloud.update(Math.min(0.05, Math.max(0, t - this.cloudTime)));
    }
    this.cloudTime = t;
    this.shouts.forEach((c, i) => {
      const start = MAUL + 0.35 + i * 0.68;
      const s = popped(t, start, start + 0.62);
      c.root.visible = t > start && s > 0.02;
      c.root.position.set(1.15 + [-0.95, 0.9, 0][i], [1.5, 1.35, 1.95][i], 1.35);
      c.root.scale.setScalar(Math.max(0.01, s));
      c.root.rotation.z = [0.16, -0.14, 0.04][i] + Math.sin(t * 30) * 0.03;
    });
  }

  private hall(t: number): void {
    const [from, to] = S.hall;
    if (t < from || t > to) return;
    const down = to - 0.45;
    const run: Keys = [[from + 0.5, -2.7], [OUT - 0.6, -2.7], [OUT + 0.75, 1.75, 'lin']];
    const x = at(t, run);
    const got = (px: number) => 1 - ramp(x, px - 0.35, px - 0.1);
    const spin = (since: number) => (1 - Math.exp(-Math.max(0, since) * 3)) * Math.PI * 2;
    this.place(this.shoes, -1.55, 0.06 + Math.abs(Math.sin((t - SHOES) * 4)) * 0.05, 0.55, spin(t - SHOES), popped(t, SHOES, down) * got(-1.55));
    this.place(this.key, 0.1, 0.2 + Math.sin(t * 4) * 0.05, 0.55, spin(t - KEY) + Math.sin(t * 2) * 0.3, popped(t, KEY, down) * got(0.1));
    this.door.root.rotation.y = -ramp(t, OUT - 0.15, OUT + 0.25, 'over') * 1.9;
    if (t < OUT - 1.4) return;
    const leave = ramp(t, OUT + 0.55, OUT + 1.15, 'lin');
    const { root } = this.kid;
    this.kid.setShoes(x > -1.6);
    this.kid.give('R', x > 0 ? 'key' : null);
    this.place(root, x + leave * 0.25, 0, 0.6 - leave * 2.05, -Math.PI / 2 + leave * 0.0 + ramp(leave, 0, 0.4) * (Math.PI / 2), popped(t, OUT - 1.3, down) * (1 - ramp(leave, 0.88, 1)));
    this.kid.animate({ ...standing, phase: (x + 2.7) * 1.1 + leave * 2.4, speed: x > -2.69 ? 3.4 : 0, sprinting: x > -2.69, time: t });
    this.kid.act({ k: 0, face: { eyes: 3, brow: 1, mouth: 'open', gaze: 0 } });
  }

  private last(t: number): void {
    const [from] = S.end;
    if (t < from) return;
    const through = t - THROUGH;
    const page = this.page.root;
    page.visible = through < 0;
    page.position.set(0, 0, -0.5);
    this.page.mesh.rotation.x = -(1 - popped(t, from + 0.1, 99)) * (Math.PI / 2);
    // Something on the other side is leaning on it.
    const shudder = held(t, 46.4, 47.0, 0.1, 0.3) + held(t, 47.4, 48.1, 0.1, 0.3) + ramp(t, 48.2, THROUGH);
    page.rotation.set(Math.abs(Math.sin(t * 19)) * shudder * 0.05, Math.sin(t * 27) * shudder * 0.02, 0);
    this.slashes.forEach((s, i) => {
      const k = ramp(t, RIPS[i], RIPS[i] + 0.13, 'out');
      s.mesh.visible = k > 0;
      s.mesh.scale.set(0.5 + k * 0.5, k, 1);
      // Each one is torn from the top.
      s.mesh.position.y = 0.3 + (1 - k) * 2.1;
    });
    if (through < 0) return;
    this.scraps.forEach((c, i) => {
      const a = i * 2.4;
      const r = 0.5 + (i % 5) * 0.32;
      const v = 1.6 + (i % 4) * 0.8;
      c.root.visible = true;
      c.root.position.set(Math.cos(a) * r * 1.2 + Math.cos(a) * v * through, Math.max(0.02, 1.35 + Math.sin(a) * r * 0.7 + (Math.sin(a) * 0.9 + 1.6) * v * 0.6 * through - 3.4 * through * through), -0.4 + (0.8 + (i % 3) * 0.7) * through);
      c.root.rotation.set(through * (3 + (i % 4)), a + through * 2, a + through * (4 - (i % 7)));
    });
    const jump = ramp(t, THROUGH, THROUGH + 0.42, 'lin');
    this.place(this.cougar.root, 0, 0.3 * (1 - jump) + Math.sin(jump * Math.PI) * 0.6, -1.3 + jump * 3.2, Math.PI, 1);
    this.beast(t, { pounce: jump < 1 ? 0.2 + jump * 0.75 : 0, roar: ramp(t, THROUGH + 0.05, THROUGH + 0.25), light: 0.2 });
  }

  private film(t: number): void {
    const { camera } = this;
    const at_ = (k: keyof typeof SHOT) => at(t, SHOT[k]);
    // Squarer windows step back to keep the whole book in.
    const back = Math.max(1, 1.7 / camera.aspect);
    const aim = new THREE.Vector3(at_('u'), at_('v'), -0.1);
    camera.position.set(at_('x'), at_('y'), at_('z')).sub(aim).multiplyScalar(back).add(aim);
    const blow = Math.max(held(t, ROAR, ROAR + 1.3, 0.05, 0.6), held(t, THROUGH, STORY_LENGTH, 0.05, 0.5), held(t, MAUL, MAUL + 2.4, 0.05, 0.6) * 0.5, held(t, FALL + 0.1, FALL + 0.45, 0.02, 0.3) * 0.7);
    camera.position.x += Math.sin(t * 47) * 0.022 * blow;
    camera.position.y += Math.sin(t * 53) * 0.022 * blow;
    camera.lookAt(aim);
  }

  dispose(): void {
    shared.fogRange.value.copy(this.fog.range);
    shared.lightTex.value = this.fog.light;
    shared.lightCount.value = this.fog.lamps;
    this.book.dispose();
    for (const { card } of this.cards) card.dispose();
    for (const c of [this.sleigh, this.page, ...this.slashes, ...this.shouts, ...this.scraps]) c.dispose();
    this.cloud.dispose();
    this.lamp.shadow.map?.dispose();
    this.lamp.dispose();
    for (const o of [this.kid.root, this.good.root, this.cougar.root, this.gift, this.crate, this.lid, this.snowman, this.head, this.shoes, this.key, ...this.puffs]) disposeGroup(o);
  }
}
