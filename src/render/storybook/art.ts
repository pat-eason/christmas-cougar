/** Everything printed in the storybook, painted in centimetres. */
import type { Paint } from './paper';

type G = CanvasRenderingContext2D;
type P = [number, number];

const INK = '#2a1730';
const shape = (g: G, fill: string | CanvasGradient, pts: P[]) => {
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
};
const round = (g: G, fill: string, x: number, y: number, w: number, h: number, r = 4) => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
const dot = (g: G, fill: string, x: number, y: number, rx: number, ry = rx, a = 0) => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
  g.fill();
};
const line = (g: G, stroke: string, width: number, pts: P[]) => {
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};
const text = (g: G, words: string, x: number, y: number, size: number, fill = INK, turn = 0) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.font = `400 ${size}px "Lilita One"`;
  g.textAlign = 'center';
  g.fillStyle = fill;
  g.fillText(words, 0, 0);
  g.restore();
};
const fade = (g: G, h: number, a: string, b: string) => {
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, a);
  f.addColorStop(1, b);
  return f;
};
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** A backdrop with a cloudy top edge. */
const sky = (top: string, bottom: string, moon: P | null): Paint => (g, w, h) => {
  g.fillStyle = fade(g, h, top, bottom);
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(0, 44);
  const n = 7;
  for (let i = 0; i < n; i++) g.arc(((i + 0.5) * w) / n, 44 - (i % 2) * 8, w / n / 2 + 2, Math.PI, 0);
  g.lineTo(w, h);
  g.fill();
  const r = seeded(41);
  for (let i = 0; i < 60; i++) {
    const x = r() * w;
    const y = 30 + r() * (h * 0.6);
    const s = 1 + r() * 2.6;
    shape(g, '#ffe9a8', [[x, y - s * 1.7], [x + s * 0.45, y - s * 0.45], [x + s * 1.7, y], [x + s * 0.45, y + s * 0.45], [x, y + s * 1.7], [x - s * 0.45, y + s * 0.45], [x - s * 1.7, y], [x - s * 0.45, y - s * 0.45]]);
  }
  if (moon) {
    dot(g, 'rgba(255,240,190,0.16)', moon[0], moon[1], 46);
    dot(g, '#fff0bd', moon[0], moon[1], 31);
    dot(g, '#f0d793', moon[0] - 9, moon[1] - 6, 7);
    dot(g, '#f0d793', moon[0] + 10, moon[1] + 10, 5);
    dot(g, '#f0d793', moon[0] + 7, moon[1] - 14, 3.5);
  }
};
export const night = sky('#1b2152', '#5561a8', [96, 88]);
export const dusk = sky('#5b3a7c', '#f0956f', null);

export const house = (wall: string, roof: string, tall = false): Paint => (g, w, h) => {
  const eaves = h * (tall ? 0.36 : 0.46);
  round(g, '#7c3b32', w * 0.68, 6, 18, eaves - 14, 2);
  round(g, '#f6f3ff', w * 0.68 - 3, 2, 24, 9, 4);
  round(g, wall, 9, eaves - 8, w - 18, h - eaves + 8, 2);
  shape(g, roof, [[0, eaves], [w * 0.5, 16], [w, eaves]]);
  // Snow along the ridge, dripping at the eaves.
  g.fillStyle = '#f6f3ff';
  g.beginPath();
  g.moveTo(w * 0.5, 9);
  g.lineTo(w * 0.87, eaves * 0.8);
  for (let i = 0; i < 6; i++) g.quadraticCurveTo(w * (0.87 - i * 0.123) - 3, eaves * (0.93 - (i % 2) * 0.16), w * (0.87 - (i + 1) * 0.123), eaves * 0.68);
  g.closePath();
  g.fill();
  const pane = (x: number, y: number) => {
    round(g, '#54303a', x - 12, y - 14, 24, 28, 3);
    round(g, '#ffd468', x - 9.5, y - 11.5, 19, 23, 1);
    line(g, '#54303a', 2.2, [[x, y - 11], [x, y + 11]]);
    line(g, '#54303a', 2.2, [[x - 9, y], [x + 9, y]]);
    round(g, '#f6f3ff', x - 14, y + 13, 28, 5, 2.5);
  };
  pane(w * 0.27, h * 0.68);
  if (tall) for (const x of [0.27, 0.73]) pane(w * x, h * 0.48);
  round(g, '#8c2733', w * 0.6, h - 42, 24, 42, 3);
  dot(g, '#ffd468', w * 0.6 + 19, h - 20, 2);
  dot(g, '#2f7a48', w * 0.6 + 12, h - 30, 6);
  dot(g, '#8c2733', w * 0.6 + 12, h - 30, 2.8);
};

export const pine: Paint = (g, w, h) => {
  round(g, '#6a4030', w / 2 - 6, h - 20, 12, 20, 2);
  for (let i = 0; i < 4; i++) {
    const y = h - 14 - i * (h * 0.21);
    const r = w * (0.5 - i * 0.095);
    shape(g, i % 2 ? '#2c7d54' : '#246b49', [[w / 2 - r, y], [w / 2, y - h * 0.38], [w / 2 + r, y]]);
    for (let k = -2; k <= 2; k++) dot(g, '#f6f3ff', w / 2 + (k * r) / 2.6, y - 2, r * 0.17, 4);
  }
  shape(g, '#f6f3ff', [[w / 2 - 9, 26], [w / 2, 3], [w / 2 + 9, 26]]);
};

export const sleigh: Paint = (g, w, h) => {
  // Two reindeer in front, travelling right.
  for (const x of [w * 0.62, w * 0.84]) {
    dot(g, '#9a5f38', x, h * 0.52, 15, 8.5);
    line(g, '#9a5f38', 7, [[x + 11, h * 0.48], [x + 19, h * 0.28]]);
    dot(g, '#9a5f38', x + 23, h * 0.26, 8, 5.5, 0.2);
    dot(g, x > w * 0.8 ? '#e2323c' : INK, x + 31, h * 0.27, x > w * 0.8 ? 3.6 : 2);
    dot(g, INK, x + 23, h * 0.23, 1.2);
    for (const s of [-1, 1]) line(g, '#6a4030', 2, [[x + 17, h * 0.2], [x + 15 + s * 4, h * 0.08], [x + 14 + s * 8, h * 0.03]]);
    for (const [a, b] of [[-11, -20], [-5, -11], [8, 15], [12, 22]]) line(g, '#83502f', 3.6, [[x + a, h * 0.58], [x + b, h * 0.76]]);
  }
  line(g, '#ffd468', 1.6, [[w * 0.34, h * 0.5], [w * 0.95, h * 0.44]]);
  // Santa, his sack and the sleigh.
  dot(g, '#a8733f', w * 0.1, h * 0.42, 19, 21);
  round(g, '#d8323f', w * 0.21, h * 0.3, 27, 30, 11);
  dot(g, '#f6cfae', w * 0.28, h * 0.25, 8);
  dot(g, '#ffffff', w * 0.29, h * 0.33, 9, 8);
  shape(g, '#d8323f', [[w * 0.23, h * 0.2], [w * 0.21, h * 0.02], [w * 0.33, h * 0.18]]);
  dot(g, '#ffffff', w * 0.205, h * 0.03, 3.6);
  round(g, '#ffffff', w * 0.225, h * 0.165, 20, 5, 2.5);
  g.fillStyle = '#b01f33';
  g.beginPath();
  g.moveTo(2, h * 0.42);
  g.quadraticCurveTo(4, h * 0.82, w * 0.14, h * 0.82);
  g.lineTo(w * 0.36, h * 0.82);
  g.quadraticCurveTo(w * 0.47, h * 0.74, w * 0.45, h * 0.44);
  g.quadraticCurveTo(w * 0.36, h * 0.66, w * 0.2, h * 0.6);
  g.quadraticCurveTo(w * 0.05, h * 0.58, 2, h * 0.42);
  g.fill();
  line(g, '#ffd468', 3.6, [[6, h * 0.95], [w * 0.42, h * 0.95], [w * 0.5, h * 0.84]]);
};

export const fence: Paint = (g, w, h) => {
  round(g, '#e6ddf4', 0, h * 0.36, w, 7, 2);
  round(g, '#e6ddf4', 0, h * 0.7, w, 7, 2);
  for (let x = 6; x < w - 6; x += 23) {
    shape(g, '#faf6ff', [[x, h], [x, 13], [x + 7, 3], [x + 14, 13], [x + 14, h]]);
    dot(g, '#ffffff', x + 7, 7, 8, 5);
  }
};

export const workshop: Paint = (g, w, h) => {
  round(g, '#8a5636', 0, 0, w, h, 14);
  for (let y = 0; y < h; y += 27) line(g, 'rgba(60,28,18,0.4)', 1.5, [[4, y], [w - 4, y]]);
  // A round window with the moon in it.
  dot(g, '#e9c07a', w * 0.42, h * 0.33, 43);
  dot(g, '#28316b', w * 0.42, h * 0.33, 36);
  dot(g, '#fff0bd', w * 0.42 + 11, h * 0.33 - 9, 9);
  line(g, '#e9c07a', 5, [[w * 0.42 - 36, h * 0.33], [w * 0.42 + 36, h * 0.33]]);
  line(g, '#e9c07a', 5, [[w * 0.42, h * 0.33 - 36], [w * 0.42, h * 0.33 + 36]]);
  // Shelves of toys.
  const r = seeded(9);
  const paints = ['#e2464f', '#3f9b62', '#f0b43c', '#4f86d8', '#c864b4'];
  for (const [x, y, n] of [[w * 0.6, h * 0.34, 7], [w * 0.6, h * 0.62, 7], [w * 0.05, h * 0.62, 4]] as const) {
    for (let i = 0; i < n; i++) {
      const s = 17 + r() * 15;
      const c = paints[Math.floor(r() * 5)];
      const px = x + 8 + i * 33;
      if (i % 3 === 1) {
        dot(g, c, px + 11, y - 12, 12);
        dot(g, 'rgba(255,255,255,0.5)', px + 7, y - 16, 3.5);
      } else {
        round(g, c, px, y - s, 25, s, 3);
        round(g, '#fbf4e6', px + 10, y - s, 5, s, 0);
      }
    }
    round(g, '#e9c07a', x, y, n * 33 + 12, 8, 3);
  }
};

export const santa: Paint = (g, w, h) => {
  round(g, '#2c2030', w * 0.24, h - 24, 40, 24, 9);
  round(g, '#2c2030', w * 0.56, h - 24, 40, 24, 9);
  round(g, '#b8283a', w * 0.27, h - 58, 78, 42, 10);
  // The coat, a good big one.
  g.fillStyle = '#d8323f';
  g.beginPath();
  g.moveTo(w * 0.5, h * 0.33);
  g.bezierCurveTo(w * 1.02, h * 0.38, w * 0.98, h * 0.84, w * 0.8, h * 0.85);
  g.lineTo(w * 0.2, h * 0.85);
  g.bezierCurveTo(w * 0.02, h * 0.84, w * -0.02, h * 0.38, w * 0.5, h * 0.33);
  g.fill();
  round(g, '#fffaf0', w * 0.13, h * 0.8, w * 0.74, 14, 7);
  round(g, '#fffaf0', w * 0.45, h * 0.4, 15, h * 0.41, 6);
  round(g, '#2c2030', w * 0.06, h * 0.63, w * 0.88, 14, 3);
  round(g, '#ffd468', w * 0.42, h * 0.62, 25, 19, 4);
  // Not pleased.
  dot(g, '#f6cfae', w * 0.5, h * 0.26, 33, 31);
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.moveTo(w * 0.5 - 35, h * 0.26);
  g.bezierCurveTo(w * 0.5 - 40, h * 0.5, w * 0.5 + 40, h * 0.5, w * 0.5 + 35, h * 0.26);
  g.quadraticCurveTo(w * 0.5, h * 0.33, w * 0.5 - 35, h * 0.26);
  g.fill();
  dot(g, '#e88f7c', w * 0.5, h * 0.285, 8, 6.5);
  line(g, INK, 3.6, [[w * 0.5 - 8, h * 0.365], [w * 0.5, h * 0.355], [w * 0.5 + 8, h * 0.365]]);
  for (const s of [-1, 1]) {
    dot(g, INK, w * 0.5 + s * 12, h * 0.248, 3.3, 4.2);
    line(g, '#fffaf0', 6.5, [[w * 0.5 + s * 21, h * 0.195], [w * 0.5 + s * 6, h * 0.222]]);
  }
  shape(g, '#d8323f', [[w * 0.5 - 31, h * 0.17], [w * 0.5 - 14, 14], [w * 0.5 + 42, 30], [w * 0.5 + 31, h * 0.17]]);
  round(g, '#fffaf0', w * 0.5 - 37, h * 0.14, 74, 14, 7);
  dot(g, '#fffaf0', w * 0.5 + 45, 34, 10);
};

/** An arm with a list as long as itself. */
export const list: Paint = (g, w, h) => {
  round(g, '#fbf0d2', w * 0.2, 10, w * 0.76, h - 22, 3);
  dot(g, '#e4d2a2', w * 0.58, 10, w * 0.38, 7);
  dot(g, '#e4d2a2', w * 0.58, h - 11, w * 0.38, 8);
  text(g, 'NAUGHTY', w * 0.58, 34, 17, '#c22737');
  ['Patrick', 'Kevin', 'Allison', 'Elliot', 'Doug', 'YOU'].forEach((name, i) => {
    text(g, name, w * 0.54, 55 + i * 18, i === 5 ? 17 : 12.5, i === 5 ? '#c22737' : INK);
    line(g, '#c22737', 2.4, [[w * 0.82, 50 + i * 18], [w * 0.85, 54 + i * 18], [w * 0.92, 44 + i * 18]]);
  });
  line(g, '#d8323f', 20, [[8, h * 0.5], [w * 0.16, h * 0.4]]);
  dot(g, '#2f7a48', w * 0.23, h * 0.38, 10);
};

/** Striped paper, skirting and a window: a room at night. */
export const wallpaper = (a: string, b: string, window = true): Paint => (g, w, h) => {
  round(g, a, 0, 0, w, h, 10);
  g.save();
  g.beginPath();
  g.roundRect(0, 0, w, h, 10);
  g.clip();
  for (let x = 12; x < w; x += 44) {
    round(g, b, x, 0, 20, h, 0);
    for (let y = 22; y < h; y += 44) dot(g, a, x + 10, y, 3.6);
  }
  round(g, '#f1e2c4', 0, h - 24, w, 24, 0);
  line(g, '#c9ae84', 2, [[0, h - 18], [w, h - 18]]);
  round(g, '#f1e2c4', 0, 0, w, 9, 0);
  g.restore();
  if (!window) return;
  const x = w * 0.56;
  round(g, '#f1e2c4', x - 40, 44, 80, 98, 4);
  round(g, '#28316b', x - 33, 51, 66, 84, 2);
  dot(g, '#fff0bd', x + 14, 72, 9);
  line(g, '#f1e2c4', 4.5, [[x, 50], [x, 136]]);
  line(g, '#f1e2c4', 4.5, [[x - 34, 93], [x + 34, 93]]);
  for (const s of [-1, 1]) shape(g, '#b8283a', [[x + s * 58, 38], [x + s * 20, 38], [x + s * 36, 90], [x + s * 40, 152], [x + s * 60, 152]]);
  round(g, '#ffd468', x - 64, 34, 128, 6, 3);
};

/** A chimney breast with a real hole in it. */
export const hearth: Paint = (g, w, h) => {
  round(g, '#b45a48', w * 0.12, 0, w * 0.76, h, 3);
  round(g, '#a34c3d', w * 0.02, h * 0.38, w * 0.96, h * 0.62, 4);
  const r = seeded(5);
  for (let y = 6, row = 0; y < h - 6; y += 13, row++) {
    const wide = y > h * 0.38;
    for (let x = wide ? 9 : w * 0.12 + 5; x < (wide ? w * 0.98 : w * 0.88) - 24; x += 29) {
      round(g, ['#c46d58', '#bd6350', '#cf7b64'][Math.floor(r() * 3)], x + (row % 2) * 7, y, 24, 9.5, 2);
    }
  }
  round(g, '#7b4a2c', -2, h * 0.34, w + 4, 15, 4);
  round(g, '#9c6440', -2, h * 0.34, w + 4, 6, 3);
  for (const [x, c] of [[0.2, '#d8323f'], [0.8, '#2f7a48']] as const) {
    round(g, c, w * x - 11, h * 0.4, 20, 34, 4);
    round(g, c, w * x - 11, h * 0.4 + 23, 31, 16, 7);
    round(g, '#fffaf0', w * x - 13, h * 0.39, 24, 10, 4);
  }
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.moveTo(w * 0.27, h + 9);
  g.lineTo(w * 0.27, h * 0.66);
  g.arc(w * 0.5, h * 0.66, w * 0.23, Math.PI, 0);
  g.lineTo(w * 0.73, h + 9);
  g.fill();
};

export const soot: Paint = (g, w, h) => {
  g.fillStyle = fade(g, h, '#07040c', '#2b1420');
  g.fillRect(0, 0, w, h);
};

export const bed: Paint = (g, w, h) => {
  round(g, '#8a5636', 0, 8, 15, h - 8, 5);
  round(g, '#8a5636', w - 13, h * 0.36, 13, h * 0.64, 5);
  round(g, '#fffaf0', 15, h * 0.3, 45, 27, 12);
  round(g, '#4a78c4', 13, h * 0.5, w - 24, h * 0.36, 8);
  round(g, '#fffaf0', 42, h * 0.45, 24, h * 0.4, 8);
  for (let x = 82; x < w - 22; x += 27) shape(g, '#ffd468', [[x, h * 0.58], [x + 6, h * 0.67], [x, h * 0.76], [x - 6, h * 0.67]]);
};

export const doorframe: Paint = (g, w, h) => {
  round(g, '#f1e2c4', 0, 0, w, h, 5);
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(13, 13, w - 26, h);
  g.globalCompositeOperation = 'source-over';
};
export const outside: Paint = (g, w, h) => {
  g.fillStyle = fade(g, h, '#2c3c86', '#cfe0ff');
  g.fillRect(0, 0, w, h);
  dot(g, '#fff0bd', w * 0.66, 44, 15);
  dot(g, '#ffffff', w * 0.4, h, w * 0.7, 26);
  const r = seeded(3);
  for (let i = 0; i < 26; i++) dot(g, '#ffffff', r() * w, r() * h, 1.8);
};
export const door: Paint = (g, w, h) => {
  round(g, '#2f7a48', 0, 0, w, h, 3);
  for (const y of [0.08, 0.53]) for (const x of [0.12, 0.55]) round(g, '#3f9b62', w * x, h * y, w * 0.33, h * 0.37, 3);
  dot(g, '#ffd468', w * 0.9, h * 0.52, 4.5);
  dot(g, '#1f5633', w * 0.5, h * 0.3, 19);
  dot(g, '#2f7a48', w * 0.5, h * 0.3, 9);
  dot(g, '#d8323f', w * 0.5, h * 0.3 + 18, 6);
};

/** A shout in a jagged balloon. */
export const shout = (word: string, fill: string): Paint => (g, w, h) => {
  const n = 13;
  const star = (k: number, c: string) => shape(g, c, Array.from({ length: n * 2 }, (_, i): P => {
    const a = (i / n) * Math.PI;
    const r = k * (i % 2 ? 0.68 : 0.94 + (i % 3) * 0.03);
    return [w / 2 + Math.cos(a) * r * (w / 2), h / 2 + Math.sin(a) * r * (h / 2)];
  }));
  star(1, INK);
  star(0.9, fill);
  g.lineJoin = 'round';
  text(g, word, w / 2, h / 2 + h * 0.12, h * 0.36, INK, -0.07);
  text(g, word, w / 2 - 2, h / 2 + h * 0.1, h * 0.36, '#fffaf0', -0.07);
};

export const blank: Paint = (g, w, h) => {
  round(g, '#f3e6c9', 0, 0, w, h, 6);
  text(g, 'THE END', w / 2, h * 0.5, 34, '#8c1f2e');
  text(g, '(probably)', w / 2, h * 0.63, 15, '#8a6a4a');
};
export const slash: Paint = (g, w, h) => {
  const left: P[] = [];
  const right: P[] = [];
  const r = seeded(12);
  for (let i = 0; i <= 12; i++) {
    const k = i / 12;
    const half = Math.sin(k * Math.PI) ** 0.7 * w * 0.36 + 0.5;
    left.push([w / 2 - half - r() * 2.4, k * h]);
    right.unshift([w / 2 + half + r() * 2.4, k * h]);
  }
  shape(g, '#0b0610', [...left, ...right]);
};
/** A scrap of torn page. */
export const scrap = (seed: number): Paint => (g, w, h) => {
  const r = seeded(seed);
  shape(g, '#f3e6c9', Array.from({ length: 9 }, (_, i): P => {
    const a = (i / 9) * Math.PI * 2;
    const k = 0.62 + r() * 0.38;
    return [w / 2 + Math.cos(a) * k * (w / 2), h / 2 + Math.sin(a) * k * (h / 2)];
  }));
};

/* ---- What is printed on the pages the cards stand on */

export const floors: Record<'title' | 'snow' | 'yard' | 'boards' | 'rug' | 'hall' | 'plain', Paint> = {
  title: (g, w, h) => {
    line(g, '#c9973f', 3, [[24, 24], [w / 2 - 24, 24], [w / 2 - 24, h - 24], [24, h - 24], [24, 24]]);
    line(g, '#c9973f', 3, [[w / 2 + 24, 24], [w - 24, 24], [w - 24, h - 24], [w / 2 + 24, h - 24], [w / 2 + 24, 24]]);
    text(g, 'This book belongs to', w * 0.25, h * 0.4, 21, '#8a6a4a');
    text(g, 'a very bad child', w * 0.25, h * 0.52, 25, '#8c1f2e', -0.04);
    line(g, '#8a6a4a', 1.6, [[w * 0.1, h * 0.56], [w * 0.4, h * 0.56]]);
    text(g, 'The Tale of', w * 0.75, h * 0.3, 24, '#8a6a4a');
    text(g, 'THE CHRISTMAS', w * 0.75, h * 0.44, 35, '#8c1f2e');
    text(g, 'COUGAR', w * 0.75, h * 0.6, 56, '#8c1f2e');
    for (const s of [-1, 1]) dot(g, '#2f7a48', w * 0.75 + s * 15, h * 0.75, 15, 7, s * 0.4);
    for (const s of [-1, 0, 1]) dot(g, '#c22737', w * 0.75 + s * 6, h * 0.75 + (s ? 4 : -4), 5);
  },
  snow: (g, w, h) => {
    g.fillStyle = fade(g, h, '#a9b8ea', '#eef2ff');
    g.fillRect(0, 0, w, h);
    shape(g, 'rgba(120,132,196,0.35)', [[w * 0.42, 0], [w * 0.54, 0], [w * 0.7, h], [w * 0.24, h]]);
    const r = seeded(8);
    for (let i = 0; i < 40; i++) dot(g, 'rgba(255,255,255,0.7)', r() * w, r() * h, 12 + r() * 26, 4 + r() * 6);
  },
  yard: (g, w, h) => {
    g.fillStyle = fade(g, h, '#e0a59a', '#f8e4da');
    g.fillRect(0, 0, w, h);
    const r = seeded(4);
    for (let i = 0; i < 46; i++) dot(g, 'rgba(255,246,236,0.75)', r() * w, r() * h, 14 + r() * 26, 4 + r() * 6);
  },
  boards: (g, w, h) => {
    g.fillStyle = '#a8713f';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      line(g, '#7b4a2c', 2, [[0, y], [w, y]]);
      for (let x = ((y * 7) % 150) + 20; x < w; x += 190) line(g, '#7b4a2c', 2, [[x, y], [x, y + 32]]);
    }
  },
  rug: (g, w, h) => {
    floors.boards(g, w, h);
    round(g, '#7e2338', 90, h * 0.34, w - 180, h * 0.56, 12);
    round(g, '#e9c07a', 100, h * 0.34 + 10, w - 200, h * 0.56 - 20, 8);
    round(g, '#a83248', 108, h * 0.34 + 18, w - 216, h * 0.56 - 36, 6);
    for (let x = 150; x < w - 130; x += 52) shape(g, '#e9c07a', [[x, h * 0.52], [x + 13, h * 0.62], [x, h * 0.72], [x - 13, h * 0.62]]);
  },
  hall: (g, w, h) => {
    const s = 42;
    for (let y = 0; y * s < h; y++) for (let x = 0; x * s < w; x++) round(g, (x + y) % 2 ? '#e9dcc0' : '#6f8f86', x * s, y * s, s, s, 0);
  },
  plain: () => {},
};
