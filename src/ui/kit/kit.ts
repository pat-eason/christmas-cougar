/**
 * The kit's components as plain HTML strings, so the game and the design
 * system's previews build from exactly the same code.
 */
import logoCat from './logo-cat.webp';
import logoWords from './logo-words.webp';
import { glyph, icon, mascot, type Control, type Device, type IconName } from './art';

export * from './art';

const chevron = (dir: 1 | -1) =>
  `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${dir < 0 ? 'M7 1L2 5l5 4' : 'M3 1l5 4-5 4'}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function snowcap(): string {
  return `<span class="cc-snowcap"><svg viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden="true">
    <path fill="var(--snow)" d="M6 15Q10 4 40 7Q70 0 110 6Q150 1 200 7Q250 0 300 6Q340 1 370 7Q394 6 395 15Q390 22 380 18Q372 16 366 24Q360 31 352 22Q340 14 322 18Q306 24 290 17Q270 12 252 18Q244 20 238 26Q231 31 224 21Q200 12 172 19Q156 24 140 17Q118 12 96 18Q88 20 82 27Q75 31 68 22Q50 12 30 19Q20 25 12 20Q6 19 6 15Z"/>
  </svg></span>`;
}

/** The inside of a menu button: label, optional note and the paw cursor. */
export function buttonBody(label: string, note?: string): string {
  return `<span class="cc-btn__paw">${icon('paw')}</span><span class="cc-btn__text"><span class="cc-btn__label">${label}</span>${note ? `<span class="cc-btn__note">${note}</span>` : ''}</span>`;
}

/** The inside of a left/right option row. Arrows carry data-step for clicking. */
export function choiceBody(label: string, value: string): string {
  return `${buttonBody(label)}<span class="cc-choice__value"><i class="cc-choice__arrow" data-step="-1">${chevron(-1)}</i><b>${value}</b><i class="cc-choice__arrow" data-step="1">${chevron(1)}</i></span>`;
}

export function swatch(color: string): string {
  return `<span class="cc-swatch" style="background:${color}"></span>`;
}

/** `surround` puts a track round the edge which fills as `--p` goes from 0 to 1, for anything that takes time. */
export function prompt(control: Control, device: Device, text: string, hot = false, surround: 'hold' | 'busy' | null = null): string {
  const track = surround ? '<svg class="cc-prompt__track" aria-hidden="true"><rect width="100%" height="100%"/><rect width="100%" height="100%" pathLength="1"/></svg>' : '';
  return `<span class="cc-prompt${hot ? ' cc-prompt--hot' : ''}${surround ? ` cc-prompt--${surround}` : ''}">${track}${glyph(control, device)}<span>${text}</span></span>`;
}

export function hints(list: [Control, string][], device: Device): string {
  return `<span class="cc-hints">${list.map(([c, t]) => `<span class="cc-hint">${glyph(c, device)}${t}</span>`).join('')}</span>`;
}

export type MeterKind = 'stamina' | 'breath' | 'noise' | 'sense' | 'pounce' | 'bad';
const METER_ICONS: Record<MeterKind, IconName> = { stamina: 'run', breath: 'breath', noise: 'noise', sense: 'nose', pounce: 'claw', bad: 'run' };

export function meter(kind: MeterKind, label: string, value: number, iconName: IconName = METER_ICONS[kind]): string {
  return `<div class="cc-meter cc-meter--${kind}"><span class="cc-meter__badge">${icon(iconName)}</span><div class="cc-meter__body">
    <span class="cc-meter__label cc-label">${label}</span>
    <div class="cc-meter__track"><div class="cc-meter__fill" style="width:${Math.round(Math.max(0, Math.min(1, value)) * 100)}%"></div></div></div></div>`;
}

/** A dial that fills while something is being done. */
export function objective(text: string, done: boolean, iconName: IconName): string {
  return `<div class="cc-objective${done ? ' is-done' : ''}"><span class="cc-objective__box">${icon(done ? 'check' : iconName)}</span><span class="cc-objective__text">${text}</span></div>`;
}

export function tag(title: string, body: string): string {
  return `<div class="cc-tag"><span class="cc-tag__title">${title}</span>${body}</div>`;
}

export type KidState = 'loose' | 'hiding' | 'mauled' | 'escaped';
const KID_STAMPS: Record<KidState, string> = { loose: 'Loose', hiding: 'Hiding', mauled: 'Mauled', escaped: 'Escaped' };

export function naughtyList(kids: { name: string; state: KidState }[], title = 'The naughty list'): string {
  return tag(title, kids.map((k) => `<div class="cc-kid is-${k.state}"><span class="cc-kid__name">${k.name}</span><span class="cc-stamp">${KID_STAMPS[k.state]}</span></div>`).join(''));
}

export function timer(label: string, value: string, hunt = false): string {
  return `<div class="cc-timer${hunt ? ' cc-timer--hunt' : ''}"><div class="cc-timer__body"><span class="cc-label">${label}</span><span class="cc-timer__value">${value}</span></div></div>`;
}

export function slot(iconName: IconName, count: number, name: string): string {
  return `<span class="cc-slot${count ? '' : ' is-empty'}" title="${name}">${icon(iconName)}${count ? `<span class="cc-slot__count">${count}</span>` : ''}</span>`;
}

export function recipe(name: string, needs: string, blurb: string, ready: boolean, device: Device): string {
  return `<div class="cc-recipe${ready ? ' is-ready' : ''}">${glyph('cycle', device)}<span class="cc-recipe__text"><span class="cc-recipe__name">${name}</span><small>${needs}</small><small>${blurb}</small></span>${ready ? glyph('primary', device) : ''}</div>`;
}

export function toast(text: string): string {
  return `<span class="cc-toast">${text}</span>`;
}

/** An arc pointing outwards, towards a sound. Rotate by the bearing in radians. */
export function noiseMarker(angle: number, label: string, scale = 1): string {
  const arcs = [[46, 1, 9], [34, 0.75, 7], [23, 0.5, 5]].map(([r, o, w]) =>
    `<path d="M${50 - r * 0.72} ${56 - r * 0.69}A${r} ${r} 0 0 1 ${50 + r * 0.72} ${56 - r * 0.69}" fill="none" stroke="var(--ink)" stroke-width="${w + 5}" stroke-linecap="round" opacity="${o}"/>
     <path d="M${50 - r * 0.72} ${56 - r * 0.69}A${r} ${r} 0 0 1 ${50 + r * 0.72} ${56 - r * 0.69}" fill="none" stroke="var(--ember)" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`).join('');
  return `<div class="cc-noise"><svg class="cc-noise__arc" viewBox="0 0 100 50" style="transform:rotate(${angle}rad) scale(${scale})">${arcs}</svg><span class="cc-noise__tag">${label}</span></div>`;
}

/**
 * The title: pre-rendered lettering, with the cougar playing over it in the O.
 * Both pictures come from scripts/build-logo.mjs. `width` is any CSS length.
 */
export function logo(width = '34rem'): string {
  return `<div class="cc-logo" style="width:${width};--logo-words:url('${logoWords}')" role="img" aria-label="The Christmas Cougar"><img class="cc-logo__words" src="${logoWords}" alt=""><span class="cc-logo__cat" style="background-image:url('${logoCat}')"></span></div>`;
}

export const TIPS = [
  'Hold your breath when the cougar is close to your hiding place.',
  'Walking is quiet. Sprinting can be heard two floors away.',
  'Search a bedroom for a flashlight. Stand close and aim it at furniture to search in the dark.',
  'Use a wall switch for overheads or turn on a nearby lamp. Hallway light alone is too dim to search.',
  'Close doors and turn off lights behind you. Open ones tell the cougar where you have been.',
  'Run out of stamina and you will pant. Panting is very easy to follow.',
  'The garage door is a way out, but it opens slowly and everyone hears it.',
  'Cougars: stand still and focus to smell where the kids have walked.',
  'A jingle tripwire will stop a cougar in full pounce.',
  'While the cougar is busy mauling someone, run.',
  'Kids can squeeze through gaps that a cougar has to walk around.',
  'The cuckoo clock makes a lovely racket. Wind it and leave.',
];

export function loadingScreen(title: string, stage: string, tip: string): string {
  const flakes = Array.from({ length: 34 }, (_, i) => {
    const size = 2 + (i * 7) % 5;
    return `<i style="left:${(i * 37) % 100}%;width:${size}px;height:${size}px;opacity:${0.3 + ((i * 13) % 6) / 10};animation-duration:${5 + (i * 11) % 7}s;animation-delay:-${(i * 5) % 11}s"></i>`;
  }).join('');
  const paws = Array.from({ length: 9 }, () => icon('paw')).join('');
  return `<div class="cc-root cc-loading" role="status" aria-live="polite">
    <div class="cc-loading__snow">${flakes}</div>
    <div class="cc-loading__scene"><svg viewBox="0 0 340 190" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <circle cx="285" cy="34" r="26" fill="var(--paper)" opacity=".9"/><circle cx="296" cy="28" r="26" fill="var(--night-950)" opacity=".55"/>
      <clipPath id="cc-chimney-mouth"><rect x="60" y="-60" width="220" height="166"/></clipPath>
      <g clip-path="url(#cc-chimney-mouth)"><g transform="translate(120 20)"><g class="cc-loading__peek" style="transform-origin:50px 90px">${mascot()}</g></g></g>
      <g stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round">
        <path d="M118 112h104v62H118Z" fill="#a8432f"/>
        <path d="M118 133h104M118 154h104M152 112v21M188 133v21M140 154v20M178 112v21M170 154v20" fill="none" stroke-width="2"/>
        <path d="M108 100h124v16H108Z" fill="#7a2f22"/>
        <path d="M110 101q6-12 26-8q18-9 40-2q24-7 40 2q16-1 16 9q-14 8-22 1q-12 9-28 2q-18 9-34 0q-20 8-38-4Z" fill="var(--snow)"/>
        <path d="M-10 196L96 152q70-18 148 0l106 44Z" fill="var(--snow)"/>
      </g>
    </svg></div>
    <div class="cc-loading__title cc-heading">${title}</div>
    <div class="cc-loading__stage">${stage}</div>
    <div class="cc-loading__bar"><div class="cc-loading__paws">${paws}</div>
      <div class="cc-meter__track"><div class="cc-meter__fill cc-loading__fill"></div></div></div>
    <p class="cc-tag cc-loading__tip"><span class="cc-label">Tip</span><span>${tip}</span></p>
  </div>`;
}

/** Moves a loading screen's bar and paw prints. */
export function setLoading(root: ParentNode, progress: number, stage?: string): void {
  const screen = root.querySelector<HTMLElement>('.cc-loading');
  if (!screen) return;
  screen.style.setProperty('--p', String(progress));
  if (stage) screen.querySelector('.cc-loading__stage')!.textContent = stage;
  screen.querySelectorAll('.cc-loading__paws svg').forEach((paw, i, all) => paw.classList.toggle('is-on', progress >= (i + 0.5) / all.length));
}
