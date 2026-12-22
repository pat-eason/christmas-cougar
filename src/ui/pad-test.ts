/** Settings > Test controller: a picture of the pad that answers to every press. */
import type { PadStyle, RawPad } from '../input/input';
import './pad-test.css';

type Spot = { x: number; y: number };
/** Where things sit on each pad, in the drawing's 420 by 270 box. Buttons go by standard-mapping index. */
const LAYOUT: Record<PadStyle, { dpad: Spot; left: Spot; right: Spot; view: Spot; menu: Spot; home: Spot; face: Spot; shell: string }> = {
  xbox: {
    left: { x: 112, y: 104 }, dpad: { x: 160, y: 164 }, right: { x: 262, y: 164 }, face: { x: 310, y: 104 }, view: { x: 184, y: 104 }, menu: { x: 238, y: 104 }, home: { x: 211, y: 74 },
    shell: 'M96 46Q150 34 210 46Q270 34 324 46Q356 52 372 96Q396 166 396 214Q396 250 366 250Q342 250 318 218Q300 198 276 198H144Q120 198 102 218Q78 250 54 250Q24 250 24 214Q24 166 48 96Q64 52 96 46Z',
  },
  playstation: {
    dpad: { x: 104, y: 104 }, left: { x: 158, y: 164 }, right: { x: 262, y: 164 }, face: { x: 316, y: 104 }, view: { x: 140, y: 66 }, menu: { x: 280, y: 66 }, home: { x: 210, y: 176 },
    shell: 'M92 46Q110 38 146 44H274Q310 38 328 46Q358 54 372 104Q392 172 392 220Q390 252 364 250Q344 248 326 216Q312 194 288 196H132Q108 194 94 216Q76 248 56 250Q30 252 28 220Q28 172 48 104Q62 54 92 46Z',
  },
};
const FACE: [number, number, number, string, string][] = [[0, 0, 24, 'A', 'cross'], [1, 24, 0, 'B', 'circle'], [2, -24, 0, 'X', 'square'], [3, 0, -24, 'Y', 'triangle']];
const SHAPES: Record<string, string> = { cross: 'M-5-5L5 5M5-5L-5 5', circle: 'M-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0', square: 'M-5.5-5.5h11v11h-11Z', triangle: 'M0-6.5L6.5 5h-13Z' };
const NAMES: Record<PadStyle, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick click', 'Right stick click', 'Up', 'Down', 'Left', 'Right', 'Xbox button'],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right', 'PS button', 'Touchpad'],
};

export function drawing(style: PadStyle): string {
  const l = LAYOUT[style];
  const ps = style === 'playstation';
  const shoulders = [[4, 6, 62, ps ? 'L1' : 'LB', ps ? 'L2' : 'LT'], [5, 7, 286, ps ? 'R1' : 'RB', ps ? 'R2' : 'RT']] as const;
  const at = (s: Spot, body: string, extra = '') => `<g transform="translate(${s.x} ${s.y})"${extra}>${body}</g>`;
  const stick = (s: Spot, side: 'l' | 'r', button: number) => at(s, `<circle r="29" class="pt-well"/><circle r="4.6" class="pt-dead"/><g data-stick="${side}"><circle r="19" class="pt-cap" data-b="${button}"/><circle r="11" class="pt-dish"/></g>`);
  const arms: [number, string][] = [[12, 'M-8-8V-25h16V-8L0 0Z'], [13, 'M-8 8V25h16V8L0 0Z'], [14, 'M-8-8H-25v16H-8L0 0Z'], [15, 'M8-8H25v16H8L0 0Z']];
  return `<svg viewBox="0 0 420 270" role="img" aria-label="Your controller">
    ${shoulders.map(([bumper, trigger, x, b, t]) => `<g transform="translate(${x} 0)"><path data-b="${trigger}" d="M4 26V14Q10 1 36 1t32 13v12Z"/><clipPath id="pt-clip${trigger}"><path d="M4 26V14Q10 1 36 1t32 13v12Z"/></clipPath>
      <rect data-fill="${trigger}" clip-path="url(#pt-clip${trigger})" x="0" y="0" width="72" height="27" class="pt-fill"/><text x="36" y="17">${t}</text><path data-b="${bumper}" d="M-2 44v-9q2-7 12-7h52q10 0 12 7v9Z"/><text x="36" y="37">${b}</text></g>`).join('')}
    <path class="pt-shell" d="${l.shell}"/>
    ${ps ? '<rect data-b="17" x="158" y="54" width="104" height="56" rx="9"/>' : ''}
    ${at(l.dpad, arms.map(([b, d]) => `<path data-b="${b}" d="${d}"/>`).join(''))}
    ${stick(l.left, 'l', 10)}${stick(l.right, 'r', 11)}
    ${at(l.face, FACE.map(([b, x, y, letter, shape]) => `<g transform="translate(${x} ${y})"><circle r="13" data-b="${b}"/>${ps ? `<path d="${SHAPES[shape]}" fill="none" stroke="var(--ps-${shape})" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : `<text style="fill:var(--pad-${letter.toLowerCase()})" class="pt-letter" y="1">${letter}</text>`}</g>`).join(''))}
    ${at(l.view, `<rect data-b="8" x="-8" y="-5" width="16" height="10" rx="5"/>`)}${at(l.menu, `<rect data-b="9" x="-8" y="-5" width="16" height="10" rx="5"/>`)}${at(l.home, `<circle data-b="16" r="${ps ? 7 : 11}"/>`)}
  </svg>`;
}

export class PadTest {
  /** 0..1 while the back button is held down to leave. */
  leaving = 0;
  private drawn: PadStyle | null = null;
  private readonly tried = new Set<number>();
  private shaking = false;

  constructor(private readonly read: () => RawPad | null, private readonly rumble: () => boolean, private readonly leave: () => void) {}

  readonly html = '<div class="pad-test"></div>';

  tick = (card: HTMLElement, dt: number): void => {
    const root = card.querySelector<HTMLElement>('.pad-test');
    if (!root) return;
    const pad = this.read();
    if (!pad) {
      if (this.drawn || !root.firstChild) root.innerHTML = '<div class="pt-none"><b>No controller found</b><p>Plug one in or pair it, then press any button on it. Browsers keep controllers hidden until you do.</p></div>';
      this.drawn = null;
      this.leaving = 0;
      return;
    }
    if (this.drawn !== pad.style || !root.querySelector('svg')) {
      this.drawn = pad.style;
      this.tried.clear();
      const back = pad.style === 'xbox' ? 'B' : 'Circle';
      root.innerHTML = `<p class="pt-name"></p>${drawing(pad.style)}<p class="pt-now" role="status"></p><p class="pt-count"></p>
        <p class="pt-tips">Squeeze both triggers to test the rumble. Hold ${back} to go back.<span class="pt-leave"><i></i></span></p>`;
      root.querySelector('.pt-name')!.textContent = `${pad.style === 'xbox' ? 'Xbox-style' : 'PlayStation'} controller: ${pad.id.replace(/\s*\((STANDARD GAMEPAD\s*)?Vendor.*$/i, '')}`;
    }
    const names = NAMES[pad.style];
    const down: string[] = [];
    pad.buttons.forEach((value, i) => {
      const el = root.querySelector(`[data-b="${i}"]`);
      const on = value > 0.4;
      if (on) {
        this.tried.add(i);
        down.push(names[i] ?? `Button ${i}`);
      }
      el?.classList.toggle('is-down', on);
      el?.classList.toggle('is-tried', this.tried.has(i));
      root.querySelector(`[data-fill="${i}"]`)?.setAttribute('transform', `translate(0 ${(27 * (1 - value)).toFixed(1)})`);
    });
    for (const [k, side] of ['l', 'r'].entries()) {
      const [x, y] = [pad.axes[k * 2] ?? 0, pad.axes[k * 2 + 1] ?? 0];
      root.querySelector(`[data-stick="${side}"]`)?.setAttribute('transform', `translate(${(x * 13).toFixed(1)} ${(y * 13).toFixed(1)})`);
      if (Math.hypot(x, y) > 0.16) down.push(`${k ? 'Right' : 'Left'} stick ${Math.round(Math.min(1, Math.hypot(x, y)) * 100)}%`);
    }
    root.querySelector('.pt-now')!.textContent = down.length ? down.join(' + ') : 'Press something';
    const total = Math.min(names.length, pad.buttons.length);
    const count = [...this.tried].filter((i) => i < total).length;
    root.querySelector('.pt-count')!.textContent = count >= total ? 'Every button works.' : `${count} of ${total} buttons tried`;

    const squeeze = (pad.buttons[6] ?? 0) > 0.85 && (pad.buttons[7] ?? 0) > 0.85;
    if (squeeze && !this.shaking && !this.rumble()) root.querySelector('.pt-now')!.textContent = 'This browser cannot rumble this controller';
    this.shaking = squeeze;

    this.leaving = (pad.buttons[1] ?? 0) > 0.4 ? this.leaving + dt : 0;
    root.querySelector<HTMLElement>('.pt-leave i')!.style.transform = `scaleX(${Math.min(1, this.leaving).toFixed(2)})`;
    if (this.leaving >= 1) this.leave();
  };
}
