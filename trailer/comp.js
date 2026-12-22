/**
 * Draws any output frame of the trailer onto a canvas: the source picture or a
 * title card, then the grade, flashes, shake, captions and grain.
 */
import { EDIT, FPS, LENGTH } from './edit.js';

const W = 1920;
const H = 1080;
const BARS = 138; // 2.39:1 for the pre-rendered shots
const DISPLAY = 'CardDisplay';
const TEXT = 'CardText';
const CREAM = '#fff1cf';
const GOLD = '#ffd25a';
const RED = '#e3242f';
const NAVY = '#120c34';

const canvas = document.createElement('canvas');
canvas.width = W;
canvas.height = H;
const g = canvas.getContext('2d');

const clamp = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => 1 - (1 - clamp(t)) ** 3;
function random(seed) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

let grain;
export async function setup() {
  const fonts = [
    new FontFace(DISPLAY, 'url(/node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2)'),
    new FontFace(TEXT, 'url(/node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff2)'),
  ];
  for (const font of fonts) document.fonts.add(await font.load());
  grain = [0, 1, 2, 3, 4, 5].map((n) => {
    const tile = new OffscreenCanvas(480, 270);
    const tg = tile.getContext('2d');
    const image = tg.createImageData(480, 270);
    const r = random(77 + n * 31);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = 128 + (r() + r() - 1) * 110;
      image.data.set([v, v, v, 255], i);
    }
    tg.putImageData(image, 0, 0);
    return tile;
  });
}

// -- sources -------------------------------------------------------------------

const cache = new Map();
async function picture(clip, local) {
  const cg = clip.type === 'cg';
  const source = clip.from + (cg ? Math.floor(local / 2) : local);
  const folder = cg ? 'cg_out' : 'game';
  const ext = cg ? 'png' : 'jpg';
  for (let index = source; index >= 0; index--) {
    const url = `/trailer/cache/${folder}/${clip.id}/${String(index).padStart(5, '0')}.${ext}`;
    if (cache.has(url)) return cache.get(url);
    const response = await fetch(url);
    // Past the end of a shot, its last frame holds.
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) continue;
    const bitmap = await createImageBitmap(await response.blob());
    cache.set(url, bitmap);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return bitmap;
  }
  throw new Error(`no frames for ${clip.type} ${clip.id}`);
}

// -- lettering -----------------------------------------------------------------

/** The logo's treatment in two dimensions: navy edge, cream rim, glossy face. */
function candy(text, x, y, size, { face = [RED, '#8e0d22'], rim = CREAM, tilt = 0, scale = 1 } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(scale, scale);
  g.font = `${size}px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = NAVY;
  g.lineWidth = size * 0.24;
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowOffsetY = size * 0.09;
  g.shadowBlur = size * 0.12;
  g.strokeText(text, 0, 0);
  g.shadowColor = 'transparent';
  g.strokeStyle = rim;
  g.lineWidth = size * 0.11;
  g.strokeText(text, 0, 0);
  const paint = g.createLinearGradient(0, -size * 0.45, 0, size * 0.45);
  paint.addColorStop(0, face[0]);
  paint.addColorStop(1, face[1]);
  g.fillStyle = paint;
  g.fillText(text, 0, 0);
  g.restore();
}

function plain(text, x, y, size, color, { font = DISPLAY, spacing = 0, glow = 0, alpha = 1 } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.font = `${size}px ${font}`;
  g.letterSpacing = `${spacing}px`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = glow ? color : 'rgba(0,0,0,0.75)';
  g.shadowBlur = glow || size * 0.12;
  g.fillStyle = color;
  // Tracking trails the last letter; nudge it back to centre.
  g.fillText(text, x + spacing / 2, y);
  g.restore();
}

function claws(x, y, length, progress, color = CREAM) {
  g.save();
  g.translate(x, y);
  g.fillStyle = color;
  g.shadowColor = GOLD;
  g.shadowBlur = 30;
  for (let i = -1; i <= 1; i++) {
    const p = clamp(progress * 1.4 - (i + 1) * 0.2);
    if (p <= 0) continue;
    const ax = i * 130 + length * 0.36;
    const ay = -length * 0.5;
    const bx = ax - length * 0.72 * p;
    const by = ay + length * p;
    const mx = (ax + bx) / 2 + 26;
    const my = (ay + by) / 2 + 18;
    const wide = 22 - Math.abs(i) * 5;
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(mx + wide, my + wide * 0.7, bx, by);
    g.quadraticCurveTo(mx - wide, my - wide * 0.7, ax, ay);
    g.fill();
  }
  g.restore();
}

function night(local, tint = '#1c2f78', seed = 5) {
  g.fillStyle = '#04040c';
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, H * 0.46, 40, W / 2, H * 0.46, W * 0.6);
  glow.addColorStop(0, tint);
  glow.addColorStop(1, 'rgba(4,4,12,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  const r = random(seed);
  const t = local / FPS;
  for (let i = 0; i < 260; i++) {
    const depth = r();
    const x = (r() * W + Math.sin(t * 1.3 + i) * 14 + t * 18 * depth + W) % W;
    const y = (r() * H + t * (45 + 130 * depth)) % H;
    g.fillStyle = `rgba(232,240,255,${0.12 + depth * 0.45})`;
    g.beginPath();
    g.arc(x, y, 1 + depth * 3.4, 0, Math.PI * 2);
    g.fill();
  }
}

/** The studio mark: a lump of coal with a bow. The studio is made up. */
function coal(x, y, s) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const facet = (color, points) => {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    g.fill();
  };
  g.shadowColor = 'rgba(160,180,255,0.5)';
  g.shadowBlur = 40;
  facet('#23233a', [[-100, 20], [-72, -52], [-8, -78], [68, -56], [104, 4], [80, 66], [6, 86], [-66, 70]]);
  g.shadowColor = 'transparent';
  facet('#474766', [[-72, -52], [-8, -78], [6, -20], [-50, -6]]);
  facet('#35354f', [[-8, -78], [68, -56], [50, -4], [6, -20]]);
  facet('#2d2d45', [[-100, 20], [-50, -6], [-20, 46], [-66, 70]]);
  facet('#11111f', [[50, -4], [104, 4], [80, 66], [22, 40]]);
  facet('#e9efff', [[-46, -44], [-20, -54], [-30, -34]]);
  facet(RED, [[-6, -76], [-60, -108], [-52, -64]]);
  facet(RED, [[2, -76], [56, -112], [52, -66]]);
  facet('#ff5a62', [[-14, -86], [12, -86], [10, -66], [-12, -66]]);
  g.restore();
}

/** A parody rating box: our own, deliberately unlike a real one. */
function naughty(x, y) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.06);
  g.fillStyle = CREAM;
  g.strokeStyle = RED;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(-190, -62, 380, 124, 22);
  g.fill();
  g.stroke();
  g.fillStyle = RED;
  g.beginPath();
  g.arc(-124, 0, 46, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.save();
  g.translate(x, y);
  g.rotate(-0.06);
  plain('N', -124, 4, 70, CREAM);
  g.fillStyle = NAVY;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `38px ${DISPLAY}`;
  g.fillText('NAUGHTY', -62, -16);
  g.font = `21px ${TEXT}`;
  g.fillText('Santa has been informed', -62, 24);
  g.restore();
}

// -- feature cards: loud, quick and striped, in the manner of the day -----------

const back = (t) => 1 + 2.2 * (clamp(t) - 1) ** 3 + 1.2 * (clamp(t) - 1) ** 2;

function paw(x, y, s, color) {
  g.save();
  g.translate(x, y);
  g.rotate(0.22);
  g.scale(s, s);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(0, 26, 46, 36, 0, 0, Math.PI * 2);
  for (const [px, py, r] of [[-54, -16, -0.4], [-20, -46, -0.12], [20, -46, 0.12], [54, -16, 0.4]]) {
    g.moveTo(px, py);
    g.ellipse(px, py, 16, 23, r, 0, Math.PI * 2);
  }
  g.fill();
  g.restore();
}

function home(x, y, w, h, roof, storeys, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x - w / 2, y - h);
  if (roof) {
    g.lineTo(x - w / 2 - 18, y - h);
    g.lineTo(x, y - h - roof);
    g.lineTo(x + w / 2 + 18, y - h);
  }
  g.lineTo(x + w / 2, y - h);
  g.lineTo(x + w / 2, y);
  g.fill();
  g.fillStyle = GOLD;
  const across = Math.round(w / 62);
  for (let s = 0; s < storeys; s++) for (let i = 0; i < across; i++) {
    if ((i * 3 + s * 5) % 4 === 0) continue;
    g.fillRect(x - w / 2 + (i + 0.5) * (w / across) - 13, y - h + 22 + (s * (h - 20)) / storeys, 26, 32);
  }
}

/** Stripes race past, a banner slams in on the slant, and claws take it away again. */
function sting(local, length, { kicker, title, detail, hue, art }) {
  const [deep, mid, stripe] = hue;
  const paint = g.createLinearGradient(0, 0, W, H);
  paint.addColorStop(0, mid);
  paint.addColorStop(1, deep);
  g.fillStyle = paint;
  g.fillRect(0, 0, W, H);
  g.fillStyle = stripe;
  for (let i = -3; i < 16; i++) {
    const x = i * 190 + ((local * 5) % 190);
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 84, 0);
    g.lineTo(x + 84 - 420, H);
    g.lineTo(x - 420, H);
    g.fill();
  }
  const r = random(61);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
    g.beginPath();
    g.arc((r() * W + local * (6 + r() * 14)) % W, (r() * H + local * (3 + r() * 8)) % H, 2 + r() * 5, 0, Math.PI * 2);
    g.fill();
  }
  const slide = 1 - back(local / 11);
  g.save();
  g.translate(W / 2 + slide * -W, H / 2);
  g.rotate(-0.055);
  g.fillStyle = 'rgba(10,6,34,0.45)';
  g.fillRect(-W, -178, W * 2, 384);
  g.fillStyle = NAVY;
  g.fillRect(-W, -190, W * 2, 372);
  g.fillStyle = GOLD;
  g.fillRect(-W, -190, W * 2, 10);
  g.fillRect(-W, 172, W * 2, 10);
  g.restore();
  g.save();
  g.globalAlpha = clamp((local - 5) / 5);
  art?.(local);
  g.restore();
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-0.055);
  const drift = local * 0.5;
  g.save();
  g.translate(slide * -W * 1.25, 0);
  plain(kicker, drift, -128, 46, GOLD, { spacing: 12 });
  g.restore();
  if (local >= 7) candy(title, drift * 0.6, -14, title.length > 16 ? 150 : 190, { face: ['#fff6d8', '#ffc23d'], rim: RED, scale: 1 + (1 - ease((local - 7) / 8)) * 0.8 });
  plain(detail, drift, 122, 46, CREAM, { font: TEXT, spacing: 3, alpha: ease((local - 13) / 9) });
  g.restore();
  // Out the way it came in: three claws across the screen.
  if (local > length - 9) claws(W / 2, H / 2, 1300, (local - (length - 9)) / 7, '#fff');
}

// -- cards ---------------------------------------------------------------------

const CARDS = {
  slate(local) {
    night(local, '#141d4a', 9);
    if (local < 80) {
      g.globalAlpha = ease(local / 24) * (1 - clamp((local - 66) / 14));
      coal(W / 2, H * 0.42, 1.35 + local * 0.0012);
      plain('LUMP OF COAL GAMES', W / 2, H * 0.67, 58, CREAM, { spacing: 16 });
      plain('PRESENTS', W / 2, H * 0.75, 26, '#9fb0e8', { font: TEXT, spacing: 14 });
    } else {
      const k = local - 80;
      g.globalAlpha = ease(k / 18) * (1 - clamp((k - 56) / 14));
      const half = 420 * ease(k / 40);
      g.fillStyle = GOLD;
      g.fillRect(W / 2 - half, H / 2 - 92, half * 2, 3);
      g.fillRect(W / 2 - half, H / 2 + 88, half * 2, 3);
      plain('WORLD PREMIERE', W / 2, H / 2, 96, GOLD, { spacing: 22 + k * 0.09, glow: 26 });
    }
    g.globalAlpha = 1;
  },
  santa(local) {
    night(local, '#3a2352', 14);
    const zoom = 1 + local * 0.00035;
    g.save();
    g.translate(W / 2, H / 2);
    g.scale(zoom, zoom);
    plain('Every Christmas Eve,', 0, -62, 82, CREAM, { alpha: ease(local / 20) });
    plain('Santa rewards the good children.', 0, 62, 82, CREAM, { alpha: ease((local - 50) / 22) });
    g.restore();
  },
  others(local) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    plain('For the others…', W / 2, H / 2, 92 + local * 0.08, RED, { alpha: ease(local / 14), glow: 24 });
  },
  hide(local) {
    night(local, '#152a6e', 21);
    candy('Hide.', W / 2, H / 2, 260, { scale: 1 + (1 - ease(local / 9)) * 0.9 });
  },
  sneak(local) {
    night(local, '#1d3f57', 33);
    candy('Sneak.', W / 2, H / 2, 260, { scale: 1 + (1 - ease(local / 9)) * 0.9 });
  },
  cougar(local) {
    night(local, '#5a1327', 41);
    claws(W / 2, H / 2, 820, (local - 24) / 16);
    plain('…or be the', W / 2, H * 0.34, 110, CREAM, { alpha: ease(local / 12) });
    if (local >= 20) candy('COUGAR.', W / 2, H * 0.6, 300, { scale: 1 + (1 - ease((local - 20) / 9)) * 1.1 });
  },
  first: (local, length) => sting(local, length, { kicker: 'PLAY AS A KID', title: 'HIDE IN FIRST PERSON', detail: 'Find your shoes. Find the key. Hold your breath.', hue: ['#0f2a78', '#2f73d8', 'rgba(255,255,255,0.1)'] }),
  hunt: (local, length) => sting(local, length, {
    kicker: 'PLAY AS THE COUGAR', title: 'HUNT IN THIRD PERSON', detail: 'Stalk. Sniff. Pounce.', hue: ['#5a0c1c', '#d8342f', 'rgba(255,220,150,0.13)'],
    art: (t) => [[250, 210, 1.5], [430, 130, 1.1], [1560, 930, 1.3], [1740, 850, 1.6]].forEach(([x, y, s], i) => t > 6 + i * 4 && paw(x, y, s, CREAM)),
  }),
  maps: (local, length) => sting(local, length, {
    kicker: 'NOWHERE IS SAFE', title: '3 HOMES TO HAUNT', detail: 'The house. The apartments. The mansion.', hue: ['#2a0f58', '#7a3fd0', 'rgba(255,255,255,0.09)'],
    art: (t) => {
      const up = (i) => (1 - back((t - 6 - i * 3) / 9)) * 340;
      home(330, H + up(0), 250, 130, 90, 2, NAVY);
      home(W / 2, H + up(1), 260, 280, 0, 5, NAVY);
      home(1560, H + up(2), 430, 170, 100, 3, NAVY);
    },
  }),
  play: (local, length) => sting(local, length, { kicker: 'EVERYONE GETS A TURN', title: '1 COUGAR VS 4 KIDS', detail: 'Practise solo, or play live on your local network', hue: ['#0b4a2c', '#27a85a', 'rgba(255,255,255,0.11)'] }),
  made(local) {
    night(local, '#4a1636', 77);
    claws(W * 0.5, H / 2, 760, (local - 12) / 14, 'rgba(255,210,90,0.28)');
    plain('MADE BY', W / 2, H * 0.36, 54, CREAM, { spacing: 20, alpha: ease(local / 10) });
    if (local >= 9) candy('PAT EASON', W / 2, H * 0.54, 230, { face: ['#ffe27a', '#e8910f'], scale: 1 + (1 - ease((local - 9) / 9)) * 0.7 });
  },
  soon(local) {
    night(local, '#1d3f9c', 55);
    const pop = (at) => 1 + (1 - ease((local - at) / 10)) * 0.5;
    plain('1 COUGAR  ·  UP TO 4 KIDS  ·  3 HOMES', W / 2, H * 0.26, 62, CREAM, { spacing: 4, alpha: ease(local / 10) });
    if (local >= 16) candy('COMING SOON', W / 2, H * 0.48, 190, { face: ['#ffe27a', '#e8910f'], scale: pop(16) });
    plain('Play in your browser', W / 2, H * 0.67, 40, '#b9c6f5', { font: TEXT, spacing: 6, alpha: ease((local - 24) / 12) });
    if (local >= 32) naughty(W / 2, H * 0.84);
  },
};

// -- the frame -----------------------------------------------------------------

/** White flashes and camera jolts, by output frame. */
const FLASH = [[1050, 0.85], [1275, 0.6], [2250, 0.35], [2625, 0.3], [2695, 0.55], [1625, 0.7], [2500, 0.7], [2875, 0.7], [3050, 0.7], [3168, 0.5], [3221, 0.6], [3257, 0.85], [3390, 0.5], [3465, 0.4]];
const SHAKE = [[1050, 26], [2025, 14], [2250, 16], [2695, 30], [2730, 14], [1632, 18], [2507, 18], [2882, 18], [3057, 18], [3474, 14]];

export async function frame(n) {
  const clip = EDIT.find((c) => n >= c.at && n < c.at + c.len);
  const local = n - clip.at;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);

  let jolt = 0;
  for (const [at, power] of SHAKE) if (n >= at && n < at + 24) jolt = Math.max(jolt, power * (1 - (n - at) / 24));
  const jx = Math.sin(n * 2.9) * jolt;
  const jy = Math.cos(n * 4.1) * jolt * 0.7;

  if (clip.type === 'card') {
    g.save();
    // A little overscan, so a shaken card never shows its edges.
    const wide = 1 + jolt / 420;
    g.translate(W / 2 + jx, H / 2 + jy);
    g.scale(wide, wide);
    g.translate(-W / 2, -H / 2);
    CARDS[clip.id](local, clip.len);
    g.restore();
  } else {
    const image = await picture(clip, local);
    // A slow push keeps every held shot alive; a jolt needs a little overscan.
    const zoom = (clip.zoom ?? 1) * (clip.type === 'game' ? 1 + (local / clip.len) * 0.025 : 1) * (jolt ? 1 + jolt / 600 : 1);
    const [fx, fy] = clip.focus ?? [0.5, 0.5];
    const sw = image.width / zoom;
    const sh = image.height / zoom;
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, (image.width - sw) * fx, (image.height - sh) * fy, sw, sh, jx, jy + (clip.drop ?? 0), W, H);
  }

  // Vignette.
  const shade = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.66);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, `rgba(0,0,8,${clip.type === 'game' ? 0.28 : 0.45})`);
  g.fillStyle = shade;
  g.fillRect(0, 0, W, H);

  if (clip.bars) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, BARS);
    g.fillRect(0, H - BARS, W, BARS);
  }

  if (clip.type === 'game') {
    // Say plainly which pictures are the game itself.
    g.save();
    g.font = `24px ${TEXT}`;
    g.letterSpacing = '4px';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.shadowColor = '#000';
    g.shadowBlur = 8;
    g.fillStyle = 'rgba(255,255,255,0.82)';
    // Clear of the timer in the middle and the news feed in the corner.
    g.fillText('IN-GAME FOOTAGE', W - 440, 40);
    g.restore();
  }

  if (clip.credit) {
    // An opening credit, the way films did it.
    const alpha = ease((local - 90) / 40) * (1 - clamp((local - 230) / 40));
    plain('MADE BY', W / 2, H - BARS - 262, 26, '#c9d6ff', { font: TEXT, spacing: 14, alpha });
    plain('PAT EASON', W / 2, H - BARS - 206, 66, CREAM, { spacing: 16 + local * 0.02, alpha });
  }

  if (clip.sign) {
    g.save();
    g.globalAlpha = ease((local - 8) / 12);
    candy('THE CHRISTMAS COUGAR', W / 2, H - BARS / 2, 62);
    g.restore();
  }

  // Dips to black round the story cards.
  const fade = (frames, from) => clamp(1 - from / frames);
  let black = 0;
  const soft = ['slate', 'santa', 'moonrise', 'ridge', 'others', 'eyes'];
  if (soft.includes(clip.id) && clip.at < 1050) {
    black = Math.max(fade(10, local), fade(10, clip.len - 1 - local));
  }
  if (clip.sign) black = Math.max(fade(8, local), fade(12, clip.len - 1 - local));
  if (black) {
    g.fillStyle = `rgba(0,0,0,${black})`;
    g.fillRect(0, 0, W, H);
  }

  for (const [at, strength] of FLASH) {
    if (n >= at && n < at + 14) {
      g.fillStyle = `rgba(255,250,240,${strength * (1 - (n - at) / 14) ** 2})`;
      g.fillRect(0, 0, W, H);
    }
  }
  if (clip.flash && local < 6) {
    g.fillStyle = `rgba(255,250,240,${0.4 * (1 - local / 6)})`;
    g.fillRect(0, 0, W, H);
  }

  // Film grain.
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.07;
  g.drawImage(grain[(n >> 1) % grain.length], 0, 0, W, H);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  return canvas.toDataURL('image/jpeg', 0.96).slice(23);
}

export { LENGTH };
