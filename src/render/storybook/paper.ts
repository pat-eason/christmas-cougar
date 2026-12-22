/** A pop-up book: cards cut out of paper, pages that turn, and the table it lies on. */
import * as THREE from 'three';

/** Pixels to the metre on a card, and to the centimetre when painting. */
const DENSITY = 190;
const CM = DENSITY / 100;
export const SPREAD = { w: 6.8, d: 4.2 };

/** Paints in centimetres, from the top left. */
export type Paint = (g: CanvasRenderingContext2D, w: number, h: number) => void;

const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return { c, g: c.getContext('2d')! };
};

function finish(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/** Fibres and a slightly uneven wash, so that flat colour reads as paper. */
function grain(g: CanvasRenderingContext2D, w: number, h: number, seed = 7): void {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < (w * h) / 420; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(60,30,20,0.06)';
    const x = r() * w;
    const y = r() * h;
    const a = r() * 6.3;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    g.stroke();
  }
  g.restore();
}

/** Springs past its mark and settles. */
const spring = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.9 * (x - 1) ** 3 + 1.9 * (x - 1) ** 2);

/** 0 lying in the page, 1 standing: up at one moment and down at another. */
export const popped = (t: number, up: number, down: number) => (t < down ? spring((t - up) / 0.55) : 1 - Math.min(1, (t - down) / 0.3) ** 2);

export class Card {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;

  constructor(readonly w: number, readonly h: number, paint: Paint, { border = 4, glow = 0.1 }: { border?: number; glow?: number } = {}) {
    const pad = border * 2 + 2;
    const art = sheet(w * DENSITY + pad * 2, h * DENSITY + pad * 2);
    art.g.setTransform(CM, 0, 0, CM, pad, pad);
    paint(art.g, w * 100, h * 100);
    art.g.setTransform(1, 0, 0, 1, 0, 0);
    grain(art.g, art.c.width, art.c.height, Math.round(w * 977 + h * 131) + 1);
    const cut = sheet(art.c.width, art.c.height);
    if (border) {
      // The white edge scissors leave: the outline, stamped in a ring and filled in.
      for (let i = 0; i < 20; i++) cut.g.drawImage(art.c, Math.cos((i / 20) * Math.PI * 2) * border, Math.sin((i / 20) * Math.PI * 2) * border);
      cut.g.globalCompositeOperation = 'source-in';
      cut.g.fillStyle = '#fbf4e6';
      cut.g.fillRect(0, 0, cut.c.width, cut.c.height);
      cut.g.globalCompositeOperation = 'source-over';
    }
    cut.g.drawImage(art.c, 0, 0);
    const pw = cut.c.width / DENSITY;
    const ph = cut.c.height / DENSITY;
    const map = finish(cut.c);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).translate(0, h / 2, 0),
      new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow }));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
  }

  at(x: number, z: number, y = 0, yaw = 0): this {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
    return this;
  }

  /** Hinged along its foot, folding away from the reader. */
  stand(k: number): void {
    this.root.visible = k > 0.01;
    this.mesh.rotation.x = -(1 - k) * (Math.PI / 2);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

const SLICES = 26;

/** The open book. Ask it to be part way through turning to a page and it is. */
export class Book {
  readonly root = new THREE.Group();
  private readonly art: { left: THREE.Texture; right: THREE.Texture }[];
  private readonly left: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly right: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly front: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly back: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly made: { dispose(): void }[] = [];

  /** One picture for the floor of each spread. */
  constructor(spreads: Paint[]) {
    const { w, d } = SPREAD;
    const half = w / 2;
    this.art = spreads.map((paint, i) => {
      const { c, g } = sheet(w * 150, d * 150);
      g.scale(1.5, 1.5);
      g.fillStyle = '#f3e6c9';
      g.fillRect(0, 0, w * 100, d * 100);
      paint(g, w * 100, d * 100);
      g.setTransform(1, 0, 0, 1, 0, 0);
      grain(g, c.width, c.height, i + 3);
      // Darker where the pages dive into the spine.
      const fold = g.createLinearGradient(c.width / 2 - 70, 0, c.width / 2 + 70, 0);
      fold.addColorStop(0, 'rgba(50,25,20,0)');
      fold.addColorStop(0.5, 'rgba(50,25,20,0.5)');
      fold.addColorStop(1, 'rgba(50,25,20,0)');
      g.fillStyle = fold;
      g.fillRect(c.width / 2 - 70, 0, 140, c.height);
      const left = finish(c);
      left.repeat.x = 0.5;
      const right = left.clone();
      right.offset.x = 0.5;
      this.made.push(left, right);
      return { left, right };
    });
    const paper = () => new THREE.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0.04 });
    const page = (side: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half, d).rotateX(-Math.PI / 2), paper());
      mesh.position.set((side * half) / 2, 0, 0);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    this.left = page(-1);
    this.right = page(1);
    const leaf = (side: THREE.Side) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half, d, SLICES, 1), paper());
      mesh.material.side = side;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (side === THREE.BackSide) {
        const uv = mesh.geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      }
      this.root.add(mesh);
      return mesh;
    };
    this.front = leaf(THREE.FrontSide);
    this.back = leaf(THREE.BackSide);

    // Two thicknesses of leaves inside a red cloth cover.
    const solid = (gw: number, gh: number, gd: number, color: number, x: number, y: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, 0);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    };
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) solid(half + i * 0.012, 0.03, d + i * 0.012, i % 2 ? 0xd9c7a0 : 0xefe0bf, (s * half) / 2, -0.017 - i * 0.031);
      solid(half + 0.16, 0.06, d + 0.3, 0x8c1f2e, s * (half / 2 + 0.08), -0.17);
    }
  }

  /** `page` is where it is up to: 1.4 is most of half way from the second spread to the third. */
  turn(page: number): void {
    const from = Math.min(this.art.length - 1, Math.floor(page));
    const to = Math.min(this.art.length - 1, from + 1);
    const p = THREE.MathUtils.smootherstep(page - from, 0, 1);
    const turning = p > 0.001 && p < 0.999;
    const show = (mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>, map: THREE.Texture) => {
      if (mesh.material.map === map) return;
      const fresh = !mesh.material.map;
      mesh.material.map = mesh.material.emissiveMap = map;
      if (fresh) mesh.material.needsUpdate = true;
    };
    show(this.left, this.art[p > 0.999 ? to : from].left);
    show(this.right, this.art[p > 0.001 ? to : from].right);
    show(this.front, this.art[from].right);
    show(this.back, this.art[to].left);
    this.front.visible = this.back.visible = turning;
    if (!turning) return;
    const half = SPREAD.w / 2;
    const lift = Math.sin(p * Math.PI);
    let x = 0;
    let y = 0.004;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= SLICES; i++) {
      xs.push(x);
      ys.push(y);
      // The hand has hold of the edge, and the middle of the leaf trails after it.
      const a = THREE.MathUtils.clamp(p * Math.PI + lift * 0.75 * Math.cos((i / SLICES) * Math.PI), 0, Math.PI);
      x += (Math.cos(a) * half) / SLICES;
      y = Math.max(0.004, y + (Math.sin(a) * half) / SLICES);
    }
    for (const { geometry } of [this.front, this.back]) {
      const at = geometry.getAttribute('position');
      for (let i = 0; i <= SLICES; i++) {
        at.setXYZ(i, xs[i], ys[i], -SPREAD.d / 2);
        at.setXYZ(i + SLICES + 1, xs[i], ys[i], SPREAD.d / 2);
      }
      at.needsUpdate = true;
      geometry.computeVertexNormals();
    }
  }

  dispose(): void {
    for (const m of this.made) m.dispose();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
