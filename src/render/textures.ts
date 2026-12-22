/**
 * Hand-painted textures, drawn in code at 128 px so the game ships no images.
 * Tiling surfaces repeat in world space; "fit" textures (rugs, paintings) are
 * laid once across a face using the model's own UVs.
 *
 * Furniture surfaces (oak, fabric, leather...) are painted in near-greys so a
 * vertex colour can tint them any way.
 */
import { flats } from '../maps/flat-styles';
import * as THREE from 'three';

type G = CanvasRenderingContext2D;
type Paint = (g: G, s: number, rnd: () => number) => void;

const SIZE = 128;

const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

/** Draws the same thing on all sides of the tile, so it wraps without seams. */
function wrapped(g: G, s: number, draw: () => void): void {
  for (const dx of [-s, 0, s]) {
    for (const dy of [-s, 0, s]) {
      g.save();
      g.translate(dx, dy);
      draw();
      g.restore();
    }
  }
}

/** Soft round dabs: the uneven wash of a painted surface. */
function mottle(g: G, s: number, rnd: () => number, n: number, radius: number, alpha: number, colors = ['#000000', '#ffffff']): void {
  for (let i = 0; i < n; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const r = radius * (0.4 + rnd());
    const c = colors[(rnd() * colors.length) | 0];
    const a = Math.round(alpha * 255 * (0.3 + rnd() * 0.7)).toString(16).padStart(2, '0');
    wrapped(g, s, () => {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, c + a);
      grad.addColorStop(1, c + '00');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    });
  }
}

function speckle(g: G, s: number, rnd: () => number, n: number, light: number): void {
  for (let i = 0; i < n; i++) {
    fill(g, grey(rnd() < 0.5 ? 0 : 255, rnd() * light), rnd() * s, rnd() * s, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
}

function stroke(g: G, color: string, width: number, points: [number, number][]): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  if (points.length === 4) g.bezierCurveTo(points[1][0], points[1][1], points[2][0], points[2][1], points[3][0], points[3][1]);
  else for (const [x, y] of points.slice(1)) g.lineTo(x, y);
  g.stroke();
}

function disc(g: G, color: string, x: number, y: number, rx: number, ry = rx, rot = 0): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}

/** Wavy lines of wood figure running along x, inside one plank. */
function woodGrain(g: G, s: number, rnd: () => number, y0: number, h: number, dark: string, count: number): void {
  for (let i = 0; i < count; i++) {
    const y = y0 + 2 + rnd() * (h - 4);
    const bend = (rnd() - 0.5) * 5;
    const phase = rnd() * s;
    wrapped(g, s, () => stroke(g, dark, 0.6 + rnd() * 1.1, [[phase, y], [phase + s * 0.25, y + bend], [phase + s * 0.5, y - bend], [phase + s * 0.75, y]]));
  }
}

const planks = (tones: string[], n: number): Paint => (g, s, rnd) => {
  const h = s / n;
  for (let row = 0; row < n; row++) {
    const y = row * h;
    fill(g, tones[(row * 3 + 1) % tones.length], 0, y, s, h);
    woodGrain(g, s, rnd, y, h, 'rgba(50,25,8,0.22)', 4);
    woodGrain(g, s, rnd, y, h, 'rgba(255,220,170,0.13)', 3);
    const joint = rnd() * s;
    fill(g, 'rgba(30,14,4,0.6)', joint, y, 1.5, h);
    disc(g, 'rgba(40,20,8,0.5)', (joint + 4) % s, y + h / 2, 1.2);
    fill(g, 'rgba(255,225,180,0.22)', 0, y + 1.2, s, 1);
    fill(g, 'rgba(30,14,4,0.55)', 0, y, s, 1.4);
  }
  mottle(g, s, rnd, 14, 20, 0.14);
};

/** Basket-weave squares for the mansion's floors. */
const parquet: Paint = (g, s, rnd) => {
  const t = s / 4;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const across = (i + j) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        const v = 100 + rnd() * 36;
        g.fillStyle = `rgb(${v + 24},${v * 0.66},${v * 0.36})`;
        if (across) g.fillRect(i * t, j * t + (k * t) / 4, t, t / 4 - 0.8);
        else g.fillRect(i * t + (k * t) / 4, j * t, t / 4 - 0.8, t);
      }
      fill(g, 'rgba(35,16,4,0.6)', i * t, j * t, t, 1);
      fill(g, 'rgba(35,16,4,0.6)', i * t, j * t, 1, t);
    }
  }
  mottle(g, s, rnd, 16, 22, 0.14);
};

const carpet = (base: string, tuft: string): Paint => (g, s, rnd) => {
  fill(g, base, 0, 0, s, s);
  mottle(g, s, rnd, 26, 18, 0.16);
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    stroke(g, rnd() < 0.5 ? tuft : 'rgba(0,0,0,0.2)', 1.1, [[x, y], [x + (rnd() - 0.5) * 2.5, y + 2.2]]);
  }
};

const tiles = (a: string, b: string, n: number, grout: string): Paint => (g, s, rnd) => {
  const t = s / n;
  fill(g, grout, 0, 0, s, s);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      fill(g, (x + y) % 2 ? a : b, x * t + 1, y * t + 1, t - 2, t - 2);
      fill(g, 'rgba(255,255,255,0.4)', x * t + 2, y * t + 2, t - 5, 1.5);
      fill(g, 'rgba(0,0,0,0.22)', x * t + 2, y * t + t - 3, t - 4, 1.5);
      disc(g, 'rgba(255,255,255,0.13)', x * t + t * 0.32, y * t + t * 0.3, t * 0.2, t * 0.09, -0.7);
    }
  }
  mottle(g, s, rnd, 14, 18, 0.1);
};

const marble: Paint = (g, s, rnd) => {
  tiles('#d9d2c4', '#c4bcae', 2, '#8d8578')(g, s, rnd);
  for (let i = 0; i < 14; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    wrapped(g, s, () => stroke(g, 'rgba(110,100,95,0.28)', 0.8, [[x, y], [x + 14, y + 4], [x + 8, y + 22], [x + 26, y + 30]]));
  }
};

/** Victorian damask: a repeating bloom between soft stripes. */
const damask = (base: string, stripe: string, motif: string): Paint => (g, s, rnd) => {
  fill(g, base, 0, 0, s, s);
  for (let x = 0; x < s; x += 32) fill(g, stripe, x + 22, 0, 10, s);
  const bloom = (x: number, y: number) => {
    disc(g, motif, x, y, 3.4, 6.5);
    for (const side of [-1, 1]) {
      disc(g, motif, x + side * 6, y + 2, 2.4, 5.5, side * 0.8);
      disc(g, motif, x + side * 4, y - 7, 1.8, 3.6, side * 0.5);
      stroke(g, motif, 1.2, [[x, y + 9], [x + side * 8, y + 12], [x + side * 10, y + 6], [x + side * 7, y + 7]]);
    }
    disc(g, motif, x, y - 11, 1.6);
    disc(g, motif, x, y + 13, 2);
  };
  wrapped(g, s, () => {
    for (let y = 16; y < s; y += 64) for (let x = 11; x < s; x += 64) bloom(x, y);
    for (let y = 48; y < s; y += 64) for (let x = 43; x < s; x += 64) bloom(x, y);
  });
  mottle(g, s, rnd, 16, 24, 0.12);
  speckle(g, s, rnd, 260, 0.09);
};

const floral = (base: string, petal: string, leaf: string): Paint => (g, s, rnd) => {
  fill(g, base, 0, 0, s, s);
  for (let x = 0; x < s; x += 16) fill(g, 'rgba(255,255,255,0.07)', x, 0, 6, s);
  wrapped(g, s, () => {
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const x = i * 32 + (j % 2) * 16 + 8;
        const y = j * 32 + 12;
        disc(g, leaf, x - 5, y + 4, 4, 2, 0.6);
        disc(g, leaf, x + 5, y + 5, 4, 2, -0.6);
        for (let p = 0; p < 5; p++) disc(g, petal, x + Math.cos(p * 1.257) * 3.2, y + Math.sin(p * 1.257) * 3.2, 2.3);
        disc(g, '#ffe39a', x, y, 1.6);
      }
    }
  });
  mottle(g, s, rnd, 14, 24, 0.1);
};

const plaster = (base: string): Paint => (g, s, rnd) => {
  fill(g, base, 0, 0, s, s);
  mottle(g, s, rnd, 60, 17, 0.11);
  speckle(g, s, rnd, 500, 0.07);
};

const panel: Paint = (g, s, rnd) => {
  const w = s / 4;
  for (let i = 0; i < 4; i++) {
    fill(g, ['#72492b', '#7c5131', '#6a4227', '#764c2e'][i], i * w, 0, w, s);
    for (let k = 0; k < 5; k++) {
      const x = i * w + 3 + rnd() * (w - 6);
      wrapped(g, s, () => stroke(g, rnd() < 0.5 ? 'rgba(35,16,4,0.3)' : 'rgba(255,215,160,0.12)', 1, [[x, 0], [x + 3, s * 0.33], [x - 3, s * 0.66], [x, s]]));
    }
    fill(g, 'rgba(25,10,2,0.65)', i * w, 0, 2, s);
    fill(g, 'rgba(255,220,170,0.2)', i * w + 2, 0, 1.2, s);
  }
  mottle(g, s, rnd, 14, 22, 0.14);
};

const brick: Paint = (g, s, rnd) => {
  fill(g, '#a39689', 0, 0, s, s);
  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    for (let x = (row % 2) * -16; x < s; x += 32) {
      const r = 128 + rnd() * 46;
      fill(g, `rgb(${r},${r * 0.45},${r * 0.35})`, x + 1.5, y + 1.5, 29, 13);
      fill(g, 'rgba(255,215,190,0.28)', x + 2, y + 2, 27, 2);
      fill(g, 'rgba(40,10,5,0.35)', x + 2, y + 12, 28, 2.5);
    }
  }
  mottle(g, s, rnd, 30, 14, 0.14);
  speckle(g, s, rnd, 500, 0.14);
};

const concrete = (base: string, seams: boolean): Paint => (g, s, rnd) => {
  fill(g, base, 0, 0, s, s);
  mottle(g, s, rnd, 50, 20, 0.16);
  speckle(g, s, rnd, 900, 0.13);
  if (seams) {
    fill(g, 'rgba(0,0,0,0.35)', 0, s / 2, s, 1.5);
    fill(g, 'rgba(255,255,255,0.15)', 0, s / 2 + 1.5, s, 1);
  } else {
    stroke(g, 'rgba(0,0,0,0.3)', 0.8, [[20, 10], [34, 30], [28, 46], [44, 62]]);
    disc(g, 'rgba(40,25,10,0.2)', 86, 90, 15, 10, 0.4);
  }
};

const siding: Paint = (g, s, rnd) => {
  for (let i = 0; i < 8; i++) {
    const y = i * 16;
    const grad = g.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0, '#6f7d97');
    grad.addColorStop(0.2, '#9aa8c0');
    grad.addColorStop(1, '#8593ad');
    g.fillStyle = grad;
    g.fillRect(0, y, s, 16);
    fill(g, 'rgba(20,25,45,0.55)', 0, y, s, 1.5);
  }
  mottle(g, s, rnd, 16, 20, 0.1);
};

const snow: Paint = (g, s, rnd) => {
  fill(g, '#dbe6f5', 0, 0, s, s);
  mottle(g, s, rnd, 40, 24, 0.55, ['#ffffff', '#b9cbe8']);
  for (let i = 0; i < 90; i++) disc(g, 'rgba(255,255,255,0.9)', rnd() * s, rnd() * s, 0.8);
};

const roof: Paint = (g, s, rnd) => {
  fill(g, '#2e323d', 0, 0, s, s);
  for (let row = 0; row < 8; row++) {
    for (let x = (row % 2) * -8; x < s; x += 16) {
      const v = 58 + rnd() * 22;
      g.fillStyle = `rgb(${v},${v + 3},${v + 16})`;
      g.beginPath();
      g.roundRect(x + 0.7, row * 16, 14.6, 15, [0, 0, 6, 6]);
      g.fill();
    }
  }
  mottle(g, s, rnd, 26, 18, 0.35, ['#e4ecf8']);
};

const ceiling: Paint = (g, s, rnd) => {
  plaster('#d6d0c4')(g, s, rnd);
  fill(g, 'rgba(90,75,60,0.35)', 0, 0, s, 3);
  fill(g, 'rgba(90,75,60,0.35)', 0, 0, 3, s);
  fill(g, 'rgba(255,255,255,0.4)', 0, 3, s, 1.5);
};

/* ---- Tintable surfaces -------------------------------------------------- */

const oak: Paint = (g, s, rnd) => {
  fill(g, '#dcdcdc', 0, 0, s, s);
  woodGrain(g, s, rnd, 0, s, 'rgba(60,45,35,0.2)', 26);
  woodGrain(g, s, rnd, 0, s, 'rgba(255,255,255,0.35)', 14);
  mottle(g, s, rnd, 20, 24, 0.13);
};

const fabric: Paint = (g, s, rnd) => {
  fill(g, '#d8d8d8', 0, 0, s, s);
  for (let i = 0; i < s; i += 3) {
    fill(g, 'rgba(0,0,0,0.07)', i, 0, 1, s);
    fill(g, 'rgba(255,255,255,0.1)', 0, i, s, 1);
  }
  mottle(g, s, rnd, 34, 17, 0.2);
  speckle(g, s, rnd, 700, 0.11);
};

const knit: Paint = (g, s, rnd) => {
  fill(g, '#d2d2d2', 0, 0, s, s);
  for (let y = 0; y < s; y += 8) {
    for (let x = 0; x < s; x += 8) {
      stroke(g, 'rgba(255,255,255,0.55)', 2.4, [[x + 1, y + 1], [x + 4, y + 6]]);
      stroke(g, 'rgba(255,255,255,0.3)', 2.4, [[x + 7, y + 1], [x + 4, y + 6]]);
      fill(g, 'rgba(0,0,0,0.12)', x + 3.5, y, 1, 8);
    }
  }
  mottle(g, s, rnd, 14, 22, 0.12);
};

const leather: Paint = (g, s, rnd) => {
  fill(g, '#cfcfcf', 0, 0, s, s);
  mottle(g, s, rnd, 40, 20, 0.22);
  for (let i = 0; i < 500; i++) disc(g, grey(rnd() < 0.5 ? 70 : 250, 0.14), rnd() * s, rnd() * s, 0.8 + rnd());
  for (let i = 0; i < 10; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    wrapped(g, s, () => stroke(g, 'rgba(255,255,255,0.2)', 0.8, [[x, y], [x + 8, y + 3], [x + 12, y - 2], [x + 20, y + 2]]));
  }
};

const metal: Paint = (g, s, rnd) => {
  for (let x = 0; x < s; x++) {
    const v = 188 + Math.sin((x / s) * Math.PI * 4) * 42 + Math.sin((x / s) * Math.PI * 14) * 10;
    fill(g, `rgb(${v},${v},${v})`, x, 0, 1, s);
  }
  for (let i = 0; i < 70; i++) fill(g, grey(255, rnd() * 0.22), rnd() * s, rnd() * s, 0.8, 6 + rnd() * 24);
  mottle(g, s, rnd, 10, 24, 0.1);
};

/** Glaze on china, enamel and varnish: a couple of broad highlight streaks. */
const gloss: Paint = (g, s, rnd) => {
  fill(g, '#e2e2e2', 0, 0, s, s);
  mottle(g, s, rnd, 14, 30, 0.14);
  for (const [x, w] of [[18, 16], [72, 7], [88, 3]]) {
    wrapped(g, s, () => {
      const grad = g.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x, 0, w, s);
    });
  }
};

const needles: Paint = (g, s, rnd) => {
  fill(g, '#8f8f8f', 0, 0, s, s);
  for (let i = 0; i < 700; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const v = 120 + rnd() * 135;
    wrapped(g, s, () => stroke(g, grey(v, 0.9), 1.4, [[x, y], [x + (rnd() - 0.5) * 9, y + 4 + rnd() * 5]]));
  }
};

const cardboard: Paint = (g, s, rnd) => {
  fill(g, '#d0d0d0', 0, 0, s, s);
  mottle(g, s, rnd, 30, 20, 0.14);
  for (let x = 0; x < s; x += 4) fill(g, 'rgba(0,0,0,0.05)', x, 0, 1.5, s);
  speckle(g, s, rnd, 500, 0.1);
};

const fur: Paint = (g, s, rnd) => {
  fill(g, '#ececec', 0, 0, s, s);
  mottle(g, s, rnd, 30, 18, 0.16);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const v = rnd() < 0.5 ? 120 : 255;
    wrapped(g, s, () => stroke(g, grey(v, rnd() * 0.3), 1.2, [[x, y], [x + (rnd() - 0.5) * 3, y + 5 + rnd() * 8]]));
  }
};

const books: Paint = (g, s, rnd) => {
  const colors = ['#8e2f35', '#2f5c8e', '#3f7a4a', '#b08a3a', '#6b4a7c', '#c9c2b0', '#7a4a2c', '#24505a'];
  let x = 0;
  while (x < s) {
    const w = 7 + rnd() * 10;
    const h = 96 + rnd() * 30;
    fill(g, colors[(rnd() * colors.length) | 0], x, s - h, w - 0.8, h);
    fill(g, 'rgba(255,255,255,0.22)', x + 1, s - h, 1.6, h);
    fill(g, 'rgba(0,0,0,0.35)', x + w - 2.5, s - h, 1.7, h);
    fill(g, 'rgba(240,205,120,0.85)', x + 2, s - h + 10, w - 5, 2.5);
    fill(g, 'rgba(240,205,120,0.6)', x + 2, s - h + 15, w - 5, 1.2);
    x += w;
  }
};

/* ---- Fitted art --------------------------------------------------------- */

const rug = (field: string, border: string, accent: string, light: string): Paint => (g, s, rnd) => {
  fill(g, border, 0, 0, s, s);
  for (let x = 0; x < s; x += 4) {
    fill(g, light, x, 0, 2, 4);
    fill(g, light, x, s - 4, 2, 4);
  }
  g.strokeStyle = accent;
  g.lineWidth = 3;
  g.strokeRect(9, 9, s - 18, s - 18);
  fill(g, field, 20, 20, s - 40, s - 40);
  for (let i = 16; i < s - 10; i += 12) {
    for (const [x, y] of [[i, 15], [i, s - 15], [15, i], [s - 15, i]]) disc(g, light, x, y, 2.4);
  }
  g.lineWidth = 2;
  g.strokeStyle = light;
  g.strokeRect(21, 21, s - 42, s - 42);
  const diamond = (r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(s / 2, s / 2 - r);
    g.lineTo(s / 2 + r, s / 2);
    g.lineTo(s / 2, s / 2 + r);
    g.lineTo(s / 2 - r, s / 2);
    g.fill();
  };
  diamond(36, accent);
  diamond(29, border);
  diamond(20, light);
  diamond(13, field);
  disc(g, accent, s / 2, s / 2, 6);
  for (const x of [32, s - 32]) for (const y of [32, s - 32]) disc(g, accent, x, y, 7);
  mottle(g, s, rnd, 20, 18, 0.14);
  speckle(g, s, rnd, 900, 0.14);
};

const landscape: Paint = (g, s, rnd) => {
  const sky = g.createLinearGradient(0, 0, 0, s * 0.65);
  sky.addColorStop(0, '#2b3f74');
  sky.addColorStop(1, '#e8a878');
  g.fillStyle = sky;
  g.fillRect(0, 0, s, s);
  disc(g, '#fff0c4', 92, 34, 11);
  disc(g, '#4d5d86', 30, 98, 66, 36);
  disc(g, '#d8e4f4', 104, 108, 74, 34);
  for (let i = 0; i < 9; i++) {
    const x = 8 + rnd() * 70;
    const y = 74 + rnd() * 30;
    for (let k = 0; k < 3; k++) {
      g.fillStyle = '#1d3a35';
      g.beginPath();
      g.moveTo(x, y - 22 + k * 7);
      g.lineTo(x - 5 - k * 2, y - 9 + k * 7);
      g.lineTo(x + 5 + k * 2, y - 9 + k * 7);
      g.fill();
    }
  }
  mottle(g, s, rnd, 20, 14, 0.12);
};

/** A stern ancestor, so every hallway has someone watching. */
const portrait: Paint = (g, s, rnd) => {
  fill(g, '#2e241f', 0, 0, s, s);
  mottle(g, s, rnd, 20, 28, 0.25, ['#6a4a30', '#000000']);
  disc(g, '#3b2a46', 64, 122, 40, 36);
  disc(g, '#e9e2d2', 64, 92, 14, 12);
  disc(g, '#dba883', 64, 60, 22, 27);
  disc(g, '#b9b2ae', 64, 38, 26, 14);
  for (const side of [-1, 1]) {
    disc(g, '#b9b2ae', 64 + side * 23, 56, 7, 17);
    disc(g, '#fbfaf4', 64 + side * 9, 56, 5, 4);
    disc(g, '#22180f', 64 + side * 8, 57, 2.2);
    stroke(g, '#5a4638', 2.6, [[64 + side * 16, 48], [64 + side * 4, 52]]);
  }
  stroke(g, '#b9785a', 3, [[64, 58], [60, 70], [66, 71]]);
  stroke(g, '#7a3b36', 2.4, [[55, 80], [64, 77], [73, 80]]);
};

const duchess: Paint = (g, s, rnd) => {
  fill(g, '#25433e', 0, 0, s, s);
  mottle(g, s, rnd, 20, 24, 0.2);
  disc(g, '#872c48', 64, 129, 49, 38);
  disc(g, '#422734', 64, 50, 32, 42);
  disc(g, '#e9b994', 64, 62, 22, 28);
  disc(g, '#422734', 55, 33, 20, 15);
  for (const side of [-1, 1]) {
    disc(g, '#33212a', 64 + side * 9, 59, 3);
    disc(g, '#ffe692', 64 + side * 25, 77, 4, 6);
  }
  stroke(g, '#a64042', 3, [[58, 77], [70, 77]]);
  for (let i = -4; i <= 4; i++) disc(g, '#ffebbb', 64 + 5 * i, 104 - i * i * 0.65, 3);
};

const hound: Paint = (g, s, rnd) => {
  fill(g, '#553043', 0, 0, s, s);
  mottle(g, s, rnd, 20, 24, 0.2);
  disc(g, '#bb7538', 64, 124, 36, 42);
  disc(g, '#d59958', 64, 55, 34, 39);
  for (const side of [-1, 1]) {
    disc(g, '#633323', 64 + side * 33, 58, 12, 35);
    disc(g, '#271929', 64 + side * 13, 50, 5, 7);
    disc(g, '#fffdeb', 65 + side * 13, 48, 2);
    disc(g, '#ffdfac', 64 + side * 9, 74, 14, 11);
  }
  disc(g, '#271929', 64, 65, 9, 6);
  fill(g, '#9e2432', 36, 94, 56, 9);
  disc(g, '#efc051', 64, 106, 7);
};

const stillLife: Paint = (g, s, rnd) => {
  fill(g, '#294b46', 0, 0, s, s);
  mottle(g, s, rnd, 20, 24, 0.2);
  fill(g, '#7a4a2c', 0, 86, s, 42);
  disc(g, '#3d6f9a', 46, 74, 16, 22);
  for (const [x, y, c] of [[72, 82, '#c4362f'], [86, 80, '#e39a2e'], [80, 68, '#c4362f'], [66, 92, '#8ea53a']] as const) {
    disc(g, c, x, y, 10);
    disc(g, 'rgba(255,255,255,0.5)', x - 3, y - 4, 3);
  }
  for (const [x, y] of [[40, 38], [54, 30], [30, 46]]) {
    stroke(g, '#4f7a3c', 2, [[46, 56], [x, y]]);
    disc(g, '#e8d9a0', x, y, 6);
  }
};

const poster: Paint = (g, s, rnd) => {
  fill(g, '#1c2a52', 0, 0, s, s);
  disc(g, '#f4e9b8', 92, 30, 17);
  disc(g, '#e2402f', 62, 88, 30, 26);
  disc(g, '#f2c39a', 62, 58, 17);
  disc(g, '#f6f4ee', 62, 70, 18, 11);
  disc(g, '#e2402f', 62, 41, 17, 9);
  disc(g, '#f6f4ee', 76, 34, 6);
  for (const x of [56, 68]) disc(g, '#241a14', x, 56, 2.2);
  fill(g, '#f4e9b8', 14, 108, 100, 9);
  for (let i = 0; i < 40; i++) disc(g, '#ffffff', rnd() * s, rnd() * s, 1);
};

const screen: Paint = (g, s, rnd) => {
  const grad = g.createRadialGradient(64, 58, 6, 64, 64, 80);
  grad.addColorStop(0, '#a9d8f0');
  grad.addColorStop(1, '#23344f');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) fill(g, 'rgba(0,10,30,0.2)', 0, y, s, 2);
  disc(g, 'rgba(255,255,255,0.28)', 36, 30, 28, 10, -0.6);
  speckle(g, s, rnd, 700, 0.3);
};

const clockFace: Paint = (g) => {
  disc(g, '#f3ead0', 64, 64, 64);
  g.strokeStyle = '#8a6a2a';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stroke(g, '#2a1a10', i % 3 ? 3 : 6, [[64 + Math.sin(a) * 42, 64 - Math.cos(a) * 42], [64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50]]);
  }
  stroke(g, '#1a100a', 6, [[64, 64], [64, 34]]);
  stroke(g, '#1a100a', 5, [[64, 64], [86, 72]]);
  disc(g, '#8a6a2a', 64, 64, 6);
};

/* ------------------------------------------------------------------------ */

interface Painter {
  paint: Paint;
  /** World size of one repeat, for tiling textures. */
  metres: number;
  fit?: boolean;
}

const tile = (paint: Paint, metres: number): Painter => ({ paint, metres });
const fit = (paint: Paint): Painter => ({ paint, metres: 1, fit: true });

const PAINTERS: Record<string, Painter> = {
  white: tile((g, s) => fill(g, '#ffffff', 0, 0, s, s), 1),
  /** Flames, bulbs and lamp shades: always drawn at full brightness. */
  glow: tile((g, s) => fill(g, '#ffffff', 0, 0, s, s), 1),
  grain: tile((g, s, rnd) => { fill(g, '#ececec', 0, 0, s, s); mottle(g, s, rnd, 40, 16, 0.14); speckle(g, s, rnd, 700, 0.14); }, 0.8),
  fur: tile(fur, 0.7),

  wood: tile(planks(['#9a6438', '#87542f', '#a46d3d', '#8e5a33'], 8), 1.6),
  parquet: tile(parquet, 1.6),
  carpetRed: tile(carpet('#86292c', 'rgba(235,120,100,0.28)'), 1.2),
  carpetBlue: tile(carpet('#2f4678', 'rgba(130,170,235,0.28)'), 1.2),
  carpetGreen: tile(carpet('#336044', 'rgba(140,210,140,0.26)'), 1.2),
  tile: tile(tiles('#cdd8dc', '#b4c4cc', 4, '#6d7a80'), 1.2),
  checker: tile(tiles('#e2dbc6', '#332f36', 4, '#77716a'), 1.6),
  marble: tile(marble, 2),
  concrete: tile(concrete('#7c7c7e', false), 2),
  snow: tile(snow, 3),
  roof: tile(roof, 1.6),
  ceiling: tile(plaster('#d6d0c4'), 2),
  ceilingTiles: tile(ceiling, 2),
  winterGlass: fit((g, s, rnd) => {
    const sky = g.createLinearGradient(0, 0, 0, s);
    sky.addColorStop(0, '#1d315e');
    sky.addColorStop(1, '#809ed4');
    g.fillStyle = sky;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 45; i++) disc(g, '#c3dcff', rnd() * s, rnd() * s, rnd() * 1.6);
    for (const x of [6, 37, 102, 123]) {
      const top = 45 + rnd() * 50;
      for (let k = 0; k < 5; k++) {
        const y = top + k * 12;
        g.fillStyle = '#344e79';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 8 - k * 4, y + 26);
        g.lineTo(x + 8 + k * 4, y + 26);
        g.fill();
      }
    }
    for (const x of [46, 62]) stroke(g, '#cedfff33', x === 46 ? 10 : 4, [[x, 0], [x - 46, s]]);
    for (let i = 0; i < 390; i++) {
      const edge = rnd() ** 3;
      disc(g, '#d8eeff80', rnd() * s, s - edge * 19, rnd() * 4);
      disc(g, '#d8eeff55', i % 2 ? edge * 9 : s - edge * 9, rnd() * s, rnd() * 3);
    }
  }),
  doorPanel: fit((g, s, rnd) => {
    oak(g, s, rnd);
    for (const [inset, light, dark] of [[0, '#fff9', '#24151399'], [6, '#241513bb', '#fff6']] as const) {
      const span = s - inset * 2;
      fill(g, light, inset, inset, span, 4);
      fill(g, light, inset, inset, 6, span);
      fill(g, dark, inset, s - inset - 4, span, 4);
      fill(g, dark, s - inset - 6, inset, 6, span);
    }
  }),

  wallpaperGreen: tile(damask('#4f7258', '#486a51', 'rgba(196,214,150,0.55)'), 1.5),
  wallpaperRed: tile(damask('#8e3d3b', '#833634', 'rgba(232,170,110,0.5)'), 1.5),
  wallpaperBlue: tile(floral('#566c96', '#c9d8f2', '#3c5a70'), 1.4),
  plaster: tile(plaster('#c9b896'), 2),
  panel: tile(panel, 1.4),
  brick: tile(brick, 1),
  bathTile: tile(tiles('#97c6c6', '#aed4d3', 6, '#e8f2f0'), 1.2),
  concreteWall: tile(concrete('#74767a', true), 2),
  siding: tile(siding, 1),

  oak: tile(oak, 1.1),
  fabric: tile(fabric, 0.7),
  knit: tile(knit, 0.4),
  leather: tile(leather, 0.8),
  metal: tile(metal, 0.6),
  gloss: tile(gloss, 0.9),
  needles: tile(needles, 0.45),
  cardboard: tile(cardboard, 0.7),
  books: tile(books, 0.42),

  rugRed: fit(rug('#8c2b30', '#3c1a24', '#c99b4a', '#e8d5a8')),
  rugBlue: fit(rug('#2e4a7a', '#18233f', '#b8543c', '#dcd2b4')),
  rugGreen: fit(rug('#356648', '#163224', '#c4903c', '#e6dcb6')),
  paintingLandscape: fit(landscape),
  paintingPortrait: fit(portrait),
  paintingDuchess: fit(duchess),
  paintingHound: fit(hound),
  paintingStill: fit(stillLife),
  poster: fit(poster),
  screen: fit(screen),
  clockFace: fit(clockFace),

  pjStripes: tile((g, s) => {
    fill(g, '#ffffff', 0, 0, s, s);
    for (let x = 0; x < s; x += 32) fill(g, '#8c8c8c', x, 0, 14, s);
  }, 0.3),
  pjDots: tile((g, s) => {
    fill(g, '#ffffff', 0, 0, s, s);
    for (let y = 0; y < s; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < s; x += 32) disc(g, '#8a8a8a', x + 8, y + 16, 7);
  }, 0.3),
  pjStars: tile((g) => {
    fill(g, '#ffffff', 0, 0, SIZE, SIZE);
    g.fillStyle = '#ffd23d';
    for (const [cx, cy] of [[24, 24], [88, 56], [40, 96], [112, 116]]) {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 6 : 14;
        const a = (i / 10) * Math.PI * 2;
        g.lineTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r);
      }
      g.fill();
    }
  }, 0.35),
  candy: tile((g, s) => {
    fill(g, '#f4f0ea', 0, 0, s, s);
    for (let k = -s; k < s * 2; k += 64) stroke(g, '#c4232d', 22, [[k, 0], [k + s, s]]);
  }, 0.5),
};

// A small brass plate for each occupied flat.
for (const unit of Object.keys(flats)) {
  PAINTERS[unit] = fit((g, s) => {
    fill(g, '#cda053', 0, 0, s, s);
    fill(g, '#392423', 4, 7, s - 8, s - 14);
    g.fillStyle = '#ffe297';
    g.font = 'bold 78px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(unit, s / 2, 91, 106);
  });
}

export type TextureKey = string;
export const TEXTURE_KEYS: TextureKey[] = Object.keys(PAINTERS);

const cache = new Map<string, THREE.CanvasTexture>();

export const textureMetres = (key: TextureKey): number => PAINTERS[key]?.metres ?? 1;
/** True when the texture should follow the model's UVs instead of tiling. */
export const textureFits = (key: TextureKey): boolean => PAINTERS[key]?.fit ?? false;

export function texture(key: TextureKey): THREE.CanvasTexture {
  let tex = cache.get(key);
  if (tex) return tex;
  const painter = PAINTERS[key] ?? PAINTERS.white;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  let seed = [...key].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  painter.paint(canvas.getContext('2d')!, SIZE, rnd);
  tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = painter.fit ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(key, tex);
  return tex;
}
