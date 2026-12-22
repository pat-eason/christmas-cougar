/**
 * The kit's drawings, all vector and all original: controller and key glyphs,
 * item icons, and the cougar mascot. Sizes come from CSS.
 */

export type Device = 'keyboard' | 'xbox' | 'playstation';

export type Control =
  | 'flashlight' | 'interact' | 'use' | 'primary' | 'focus' | 'breath' | 'sneak' | 'sprint' | 'cycle'
  | 'pause' | 'confirm' | 'back' | 'move' | 'look' | 'run' | 'nav' | 'adjust' | 'pounce' | 'dash';

const INK = 'var(--ink)';

const svg = (w: number, body: string, label: string, cls = 'cc-glyph', h = 40) =>
  `<svg class="${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;

const word = (x: number, y: number, text: string, size: number, fill: string) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}">${text}</text>`;

/* ------------------------------------------------------------------ glyphs */

/** A glossy round face button. */
const disc = (fill: string, inner: string) =>
  `<circle cx="20" cy="22" r="18" fill="${INK}"/><circle cx="20" cy="19.5" r="17" fill="${fill}" stroke="${INK}" stroke-width="3"/>
  <path d="M8 16a12.5 11 0 0 1 24 0a22 13 0 0 0-24 0Z" fill="#fff" opacity=".38"/>${inner}`;

const xbox = (letter: 'A' | 'B' | 'X' | 'Y') =>
  svg(40, disc(`var(--pad-${letter.toLowerCase()})`,
    `<text x="20" y="20.5" font-size="22" fill="#fff" stroke="${INK}" stroke-width="3.5" paint-order="stroke">${letter}</text>`), `${letter} button`);

type PsShape = 'cross' | 'circle' | 'square' | 'triangle';
const PS_SHAPES: Record<PsShape, string> = {
  cross: '<path d="M13 12.5l14 14M27 12.5l-14 14"/>',
  circle: '<circle cx="20" cy="19.5" r="8"/>',
  square: '<rect x="12.5" y="12" width="15" height="15" rx="1.5"/>',
  triangle: '<path d="M20 10.5L29 26.5H11Z"/>',
};
const playstation = (shape: PsShape) =>
  svg(40, disc('var(--night-700)',
    `<g fill="none" stroke="var(--ps-${shape})" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${PS_SHAPES[shape]}</g>`), `${shape} button`);

const bumper = (text: string) =>
  svg(52, `<path d="M3 30V20Q3 9 18 9h22q9 0 9 9v12q0 4-4 4H7q-4 0-4-4Z" fill="${INK}" transform="translate(0 2.5)"/>
    <path d="M3 27V20Q3 9 18 9h22q9 0 9 9v9q0 4-4 4H7q-4 0-4-4Z" fill="var(--paper)" stroke="${INK}" stroke-width="3"/>
    ${word(26, 21, text, 16, INK)}`, `${text} bumper`);

const trigger = (text: string) =>
  svg(44, `<path d="M7 36q-3 0-3-4V17Q5 4 22 4t18 13v15q0 4-3 4Z" fill="${INK}" transform="translate(0 2)"/>
    <path d="M7 34q-3 0-3-4V17Q5 4 22 4t18 13v13q0 4-3 4Z" fill="var(--paper)" stroke="${INK}" stroke-width="3"/>
    <path d="M10 12q4-5 12-5t12 5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
    ${word(22, 22, text, 16, INK)}`, `${text} trigger`);

const stick = (side: 'L' | 'R') =>
  svg(40, disc('var(--night-500)', `<circle cx="20" cy="19.5" r="10.5" fill="var(--paper)" stroke="${INK}" stroke-width="2.5"/>${word(20, 20, side, 13, INK)}`), `${side === 'L' ? 'left' : 'right'} stick`);

const dpad = (lit: 'vertical' | 'horizontal' | 'down') => {
  const arm = (d: string, on: boolean) => `<path d="${d}" fill="${on ? 'var(--gold)' : 'var(--paper)'}"/>`;
  const v = lit === 'vertical';
  return svg(40, `<path d="M14 4h12v10h10v12H26v10H14V26H4V14h10Z" fill="${INK}" transform="translate(0 2.5)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    ${arm('M14 4h12v10l-6 6-6-6Z', v)}${arm('M26 14h10v12H26l-6-6Z', lit === 'horizontal')}${arm('M26 26v10H14V26l6-6Z', v || lit === 'down')}${arm('M14 26H4V14h10l6 6Z', lit === 'horizontal')}
    <path d="M14 4h12v10h10v12H26v10H14V26H4V14h10Z" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`, `d-pad ${lit}`);
};

const menuButton = (name: string) =>
  svg(40, disc('var(--night-700)', `<path d="M12 13.5h16M12 19.5h16M12 25.5h16" stroke="var(--snow)" stroke-width="3" stroke-linecap="round"/>`), name);

/** A keyboard keycap, as wide as its legend needs. */
function keycap(text: string): string {
  const w = Math.max(36, 18 + text.length * 10);
  return svg(w, `<rect x="2" y="6" width="${w - 4}" height="32" rx="8" fill="${INK}"/>
    <rect x="2" y="3" width="${w - 4}" height="31" rx="8" fill="#c9b98f" stroke="${INK}" stroke-width="3"/>
    <rect x="6" y="5.5" width="${w - 12}" height="23" rx="5" fill="var(--paper)"/>
    ${word(w / 2, 17.5, text, text.length > 1 ? 15 : 19, INK)}`, `${text} key`);
}

function mouse(button: 'left' | 'right' | 'move'): string {
  const lit = button === 'left' ? 'M20 3Q7 3 7 17h13Z' : button === 'right' ? 'M20 3q13 0 13 14H20Z' : '';
  return svg(40, `<rect x="6" y="5" width="28" height="34" rx="14" fill="${INK}"/>
    <rect x="6" y="2" width="28" height="35" rx="14" fill="var(--paper)"/>
    ${lit ? `<path d="${lit}" fill="var(--berry)"/>` : ''}
    <path d="M7 17h26M20 3v14" stroke="${INK}" stroke-width="2.5" fill="none"/>
    <rect x="17" y="7" width="6" height="9" rx="3" fill="${INK}"/>
    <rect x="6" y="2" width="28" height="35" rx="14" fill="none" stroke="${INK}" stroke-width="3"/>`,
    button === 'move' ? 'mouse' : `${button} mouse button`);
}

const many = (...keys: string[]) => keys.map(keycap).join('');

const KEYBOARD: Record<Control, () => string> = {
  flashlight: () => keycap('T'),
  interact: () => keycap('E'), use: () => keycap('F'), primary: () => keycap('G'), pounce: () => mouse('left'),
  focus: () => mouse('right'), breath: () => keycap('V'), sneak: () => keycap('C'), sprint: () => keycap('Space'),
  dash: () => keycap('Shift'), run: () => keycap('Shift'), cycle: () => many('Q', 'R'), pause: () => keycap('Esc'),
  confirm: () => keycap('Enter'), back: () => keycap('Esc'), move: () => many('W', 'A', 'S', 'D'), look: () => mouse('move'),
  nav: () => many('▲', '▼'), adjust: () => many('◀', '▶'),
};

const XBOX: Record<Control, () => string> = {
  interact: () => xbox('A'), use: () => xbox('X'), primary: () => bumper('RB'), pounce: () => trigger('RT'),
  focus: () => trigger('LT'), breath: () => trigger('RT'), sneak: () => xbox('B'), sprint: () => bumper('LB'),
  dash: () => bumper('LB'), run: () => stick('L'), cycle: () => xbox('Y'), pause: () => menuButton('Menu button'),
  confirm: () => xbox('A'), back: () => xbox('B'), move: () => stick('L'), look: () => stick('R'),
  flashlight: () => dpad('down'),
  nav: () => dpad('vertical'), adjust: () => dpad('horizontal'),
};

const PLAYSTATION: Record<Control, () => string> = {
  interact: () => playstation('cross'), use: () => playstation('square'), primary: () => bumper('R1'), pounce: () => trigger('R2'),
  focus: () => trigger('L2'), breath: () => trigger('R2'), sneak: () => playstation('circle'), sprint: () => bumper('L1'),
  dash: () => bumper('L1'), run: () => stick('L'), cycle: () => playstation('triangle'), pause: () => menuButton('Options button'),
  confirm: () => playstation('cross'), back: () => playstation('circle'), move: () => stick('L'), look: () => stick('R'),
  flashlight: () => dpad('down'),
  nav: () => dpad('vertical'), adjust: () => dpad('horizontal'),
};

/** The button or key that performs a control on the player's device. */
export function glyph(control: Control, device: Device): string {
  return (device === 'keyboard' ? KEYBOARD : device === 'xbox' ? XBOX : PLAYSTATION)[control]();
}

/* ------------------------------------------------------------------- icons */

const sticker = (body: string) => `<g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;

const ICONS = {
  flashlight: sticker(`<path d="M5 19h16v8H5z" fill="#d84a36"/><path d="M18 19l7-4v16l-7-4z" fill="var(--gold)"/><path d="M29 15v3m0 4v2m0 4v2" stroke="#fff4bd"/>`),
  shoe: sticker(`<path d="M4 9l8-1q2 6 8 8t8 4q2 2 1 5H5q-3-1-2-7Z" fill="#e8413a"/><path d="M3 24h27v4q0 2-3 2H6q-3 0-3-3Z" fill="#fffaf0"/><path d="M13 13l4-2M16 17l4-2" stroke="#fffaf0" stroke-width="2"/>`),
  key: sticker(`<path d="M14 14l14 14v4h-6v-4h-4v-4h-4l-4-4Z" fill="var(--gold)"/><circle cx="10" cy="10" r="8" fill="var(--gold)"/><circle cx="9" cy="9" r="2.6" fill="${INK}"/>`),
  door: sticker(`<path d="M7 30V6q0-3 3-3h12q3 0 3 3v24Z" fill="#b5733c"/><path d="M11 8h10v7H11zM11 19h10v7H11z" fill="#8d5327"/><circle cx="21" cy="17" r="1.6" fill="var(--gold)"/><path d="M3 30h26" fill="none"/>`),
  marbles: sticker(`<circle cx="10" cy="20" r="7" fill="#4fb8ff"/><circle cx="22" cy="21" r="7" fill="#ff6a78"/><circle cx="16" cy="10" r="7" fill="#5fd47a"/><path d="M13 8q1-2 3-2M7 18q1-2 3-2M19 19q1-2 3-2" fill="none" stroke="#fff" stroke-width="1.8"/>`),
  string: sticker(`<circle cx="15" cy="15" r="11" fill="#e8a35a"/><path d="M6 10q9 2 17 14M5 17q10-3 20-9M10 25q2-10 12-20" fill="none" stroke="#a8682a" stroke-width="1.8"/><path d="M24 23q5 3 3 7" fill="none"/>`),
  bell: sticker(`<path d="M16 3a3 3 0 0 1 3 3q7 3 7 12l3 6H3l3-6q0-9 7-12a3 3 0 0 1 3-3Z" fill="var(--gold)"/><circle cx="16" cy="27" r="3.4" fill="#b96f00"/><path d="M10 15q1-5 4-6" fill="none" stroke="#fff" stroke-width="2"/>`),
  bricks: sticker(`<path d="M6 16h20v12H6z" fill="#e8413a"/><path d="M9 12h5v4H9zM18 12h5v4h-5z" fill="#e8413a"/><path d="M2 24h13v7H2z" fill="#3f8ef5"/><path d="M5 21h4v3H5z" fill="#3f8ef5"/>`),
  toy: sticker(`<path d="M6 12q0-4 4-4h12q4 0 4 4v11q0 4-4 4H10q-4 0-4-4Z" fill="#6fdcff"/><circle cx="12" cy="17" r="2.6" fill="#fff"/><circle cx="20" cy="17" r="2.6" fill="#fff"/><path d="M11 23h10M16 8V4M2 14h4v6H2zM26 16h4" fill="none"/><circle cx="16" cy="3.5" r="2" fill="#e8413a"/>`),
  tape: sticker(`<circle cx="15" cy="16" r="12" fill="#c9ced9"/><circle cx="15" cy="16" r="5" fill="var(--night-800)"/><path d="M26 20l5 8-6 2-4-4Z" fill="#c9ced9"/>`),
  run: sticker(`<path d="M18 2L6 18h8l-2 12 14-18h-9Z" fill="var(--snow)"/>`),
  breath: sticker(`<path d="M5 12h13a4 4 0 1 0-4-4M3 18h21a5 5 0 1 1-5 5M7 24h5" fill="none" stroke-width="5.4"/><path d="M5 12h13a4 4 0 1 0-4-4M3 18h21a5 5 0 1 1-5 5M7 24h5" fill="none" stroke="var(--snow)" stroke-width="2.4"/>`),
  noise: sticker(`<path d="M4 12h6l8-7v22l-8-7H4Z" fill="var(--snow)"/><path d="M22 11q4 5 0 10M26 7q7 9 0 18" fill="none" stroke-width="2.6"/>`),
  nose: sticker(`<path d="M5 11q11-7 22 0q1 7-8 11q-3 2-6 0Q4 18 5 11Z" fill="var(--snow)"/><path d="M11 15h2M19 15h2M16 23v5" fill="none" stroke-width="3"/>`),
  search: sticker(`<path d="M19 19l10 10" fill="none" stroke-width="8"/><path d="M19 19l10 10" fill="none" stroke="#b5733c" stroke-width="4"/><circle cx="13" cy="13" r="10" fill="#cdefff"/><path d="M8 11q1-4 5-4" fill="none" stroke="#fff" stroke-width="2.4"/>`),
  claw: sticker(`<path d="M6 4q7 10 5 24q-6-10-5-24ZM15 3q8 11 6 27q-7-11-6-27ZM25 5q6 9 3 21q-5-9-3-21Z" fill="var(--snow)"/>`),
  check: sticker(`<path d="M4 17l6-6 5 5L26 4l5 6-16 18Z" fill="var(--snow)"/>`),
} as const;

export type IconName = keyof typeof ICONS | 'paw';

export function icon(name: IconName): string {
  if (name === 'paw') {
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="currentColor" stroke="${INK}" stroke-width="2.2">
      <path d="M16 15q7 0 9 7q2 8-5 7q-4-2-8 0q-7 1-5-7q2-7 9-7Z"/>
      <ellipse cx="5" cy="14" rx="3.6" ry="4.4"/><ellipse cx="11.5" cy="7" rx="3.6" ry="4.6"/><ellipse cx="20.5" cy="7" rx="3.6" ry="4.6"/><ellipse cx="27" cy="14" rx="3.6" ry="4.4"/></g></svg>`;
  }
  return `<svg viewBox="0 0 32 32" aria-hidden="true">${ICONS[name]}</svg>`;
}

/* ------------------------------------------------------------------ mascot */

/** The cougar's head in a Santa hat, drawn in a 100 by 100 box. */
export function mascot(): string {
  return `<g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path d="M14 48L8 16q18 2 30 18ZM86 48l6-32q-18 2-30 18Z" fill="#e8943a"/>
    <path d="M17 38l-3-15q9 2 16 10ZM83 38l3-15q-9 2-16 10Z" fill="#e8808c" stroke="none"/>
    <path d="M50 30C22 30 12 46 12 62l-6 8 10 1q6 20 34 20t34-20l10-1-6-8c0-16-10-32-38-32Z" fill="#e8943a"/>
    <path d="M50 66q-9-7-20 0q-6 14 8 18q8 2 12-3q4 5 12 3q14-4 8-18q-11-7-20 0Z" fill="#ffefd4"/>
    <ellipse cx="33" cy="54" rx="11" ry="9.5" fill="#ffd93b"/><ellipse cx="67" cy="54" rx="11" ry="9.5" fill="#ffd93b"/>
    <ellipse cx="35" cy="55" rx="2.8" ry="7" fill="${INK}" stroke="none"/><ellipse cx="65" cy="55" rx="2.8" ry="7" fill="${INK}" stroke="none"/>
    <path d="M18 41l28 10M82 41l-28 10" stroke="#7a3d10" stroke-width="7"/>
    <path d="M42 64h16q-2 9-8 9t-8-9Z" fill="#8a3848"/>
    <path d="M37 79q13 9 26 0l-4 0-3 8-4-6h-4l-4 6-3-8Z" fill="#fff"/>
    <path d="M24 30Q34 2 62 8q18 6 22 24L70 28q-2-8-8-8l8 16Z" fill="#d8213f"/>
    <path d="M22 34q26-14 50-2l-3 9q-22-10-44 2Z" fill="#fffaf0"/>
    <circle cx="86" cy="36" r="7.5" fill="#fffaf0"/>
  </g>`;
}
