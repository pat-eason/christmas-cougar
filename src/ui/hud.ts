/** The in-match overlay, built from the UI kit: gauges, prompts, messages and sound markers. */
import type { Input } from '../input/input';
import type { LocalPlayer } from '../render/match-view';
import { KID, LOUD_NOISE } from '../sim/config';
import { COMPONENT_NAMES, RECIPES, SOURCE_COUGAR, TRAP_KINDS, type Busy, type Component, type Noise, type World } from '../sim/types';
import { findTarget, forward, hearing } from '../sim/world';
import {
  glyph, hints, meter, mascot, naughtyList, noiseMarker, objective, prompt, recipe, slot, tag, timer, toast,
  type Control, type IconName, type KidState, type MeterKind,
} from './kit/kit';

const NOISE_WORDS: Partial<Record<Noise['kind'], string>> = {
  step: 'footsteps', door: 'door', gasp: 'gasp', pant: 'panting', garage: 'GARAGE', elevator: 'elevator ding',
  cuckoo: 'cuckoo!', jingle: 'jingling', decoy: 'racket', unlock: 'key', breath: 'breathing', search: 'rummaging', vent: 'vent',
};

/** The button that began each of these, so its prompt can stay up and fill. */
const BUSY_CONTROLS: Record<Busy['type'], Control> = {
  search: 'interact', hide: 'interact', shoes: 'use', trap: 'primary', unlock: 'interact', break: 'interact', vault: 'interact', sniff: 'interact',
};

interface Marker {
  el: HTMLElement;
  noise: Noise;
  age: number;
}

interface Gauge {
  kind: MeterKind;
  label: string;
  value: number;
  icon?: IconName;
}

const ZONES = ['vignette', 'markers', 'objectives', 'clock', 'feed', 'banner', 'comic', 'prompt', 'gauges', 'inventory', 'crosshair', 'blind', 'help'] as const;
type Zone = (typeof ZONES)[number];

export class Hud {
  private readonly el = {} as Record<Zone, HTMLElement>;
  private markers: Marker[] = [];
  private loudness = 0;
  private stamps: Partial<Record<Zone, string>> = {};

  constructor(private readonly root: HTMLElement) {
    root.classList.add('cc-root');
    root.innerHTML = ZONES.map((id) => `<div id="${id}"></div>`).join('');
    for (const id of ZONES) this.el[id] = root.querySelector(`#${id}`)!;
  }

  show(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  reset(): void {
    this.markers = [];
    this.loudness = 0;
    this.stamps = {};
    for (const id of ZONES) {
      this.el[id].innerHTML = '';
      this.el[id].className = '';
    }
  }

  /** Rewrites a zone only when its content changes, so entrance animations play once. */
  private set(id: Zone, html: string): boolean {
    if (this.stamps[id] === html) return false;
    this.stamps[id] = html;
    this.el[id].innerHTML = html;
    return true;
  }

  private meters(list: Gauge[]): void {
    const layout = list.map((g) => `${g.kind}|${g.label}|${g.icon}`).join();
    if (this.stamps.gauges !== layout) {
      this.stamps.gauges = layout;
      this.el.gauges.innerHTML = list.map((g) => meter(g.kind, g.label, g.value, g.icon)).join('');
    }
    this.el.gauges.querySelectorAll<HTMLElement>('.cc-meter__fill').forEach((fill, i) => {
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, list[i].value)) * 100)}%`;
    });
  }

  message(text: string): void {
    const line = document.createElement('div');
    line.innerHTML = toast(text);
    this.el.feed.appendChild(line);
    while (this.el.feed.children.length > 4) this.el.feed.firstChild!.remove();
    setTimeout(() => line.remove(), 5000);
  }

  noise(world: World, local: LocalPlayer, noise: Noise): void {
    if (local.side === 'kid') {
      if (noise.source === local.id) this.loudness = Math.max(this.loudness, noise.loudness);
      return;
    }
    if (noise.source === SOURCE_COUGAR || noise.loudness < LOUD_NOISE) return;
    if (hearing(world, noise, world.cougar) <= 0) return;
    // One marker per spot: a sprinting kid refreshes theirs.
    const same = this.markers.find((m) => m.noise.source === noise.source && m.noise.kind === noise.kind);
    if (same) {
      same.noise = noise;
      same.age = 0;
      return;
    }
    const el = document.createElement('div');
    el.className = 'marker';
    this.el.markers.appendChild(el);
    this.markers.push({ el, noise, age: 0 });
  }

  comic(text: string): void {
    const word = document.createElement('div');
    word.className = 'cc-comic';
    word.textContent = text;
    word.style.left = `${16 + Math.random() * 54}%`;
    word.style.top = `${16 + Math.random() * 52}%`;
    word.style.setProperty('--tilt', `${(Math.random() - 0.5) * 30}deg`);
    this.el.comic.appendChild(word);
    setTimeout(() => word.remove(), 900);
  }

  update(world: World, local: LocalPlayer, input: Input, dt: number, cinematic: boolean, explore: boolean): void {
    const kid = local.side === 'kid' ? world.kids[local.id] : null;
    const cougar = world.cougar;
    const device = input.device;
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

    this.set('clock', explore ? timer('Exploring', 'No cougar')
      : world.phase === 'headstart' ? timer('Headstart', String(Math.ceil(world.headstart)))
        : timer('The hunt', clock(world.time), true));

    const prompts: [Control, string, boolean?, ('hold' | 'busy')?][] = [];
    let banner = '';
    let inventory = '';
    let objectives = '';
    const gauges: Gauge[] = [];
    const vignette: string[] = [];
    const busy = kid ? kid.busy : cougar.busy;
    const elevator = (floor: number, x: number, z: number) => {
      const room = world.map.cells[floor][Math.floor(z) * world.map.width + Math.floor(x)];
      return room >= 0 && world.map.rooms[room].id.startsWith('elevator');
    };

    if (kid) {
      const holder = world.kids.find((k) => k.hasKey);
      const unlocked = world.doors.some((d, i) => !d.locked && world.map.doors[i].kind !== 'open' && ['exit', 'garage'].includes(world.map.doors[i].kind));
      const keyText = unlocked ? 'An exit is unlocked!'
        : holder ? (holder === kid ? 'You have the key' : `${holder.name} has the key`)
          : world.droppedKey ? 'The key was dropped' : 'Find the key';
      objectives = tag('To do',
        objective(kid.shoesOn ? 'Shoes on' : kid.shoesFound ? 'Put your shoes on' : 'Find your shoes', kid.shoesOn, 'shoe')
        + objective(keyText, !!holder || unlocked, 'key')
        + (kid.flashlight ? objective(kid.flashlightOn ? 'Flashlight on' : 'Flashlight off', false, 'flashlight') : '')
        + objective('Get out of the building', kid.status === 'escaped', 'door'));

      const near = cougar.floor === kid.floor ? Math.hypot(cougar.x - kid.x, cougar.z - kid.z) : Infinity;
      const danger = world.phase === 'hunt' && near < 9;
      if (kid.status === 'hidden') {
        vignette.push(world.map.furniture[kid.hideSpot].spec.hide === 'under' ? 'under' : 'slats');
        prompts.push(['interact', 'Climb out'], ['breath', 'Hold breath', danger && !kid.holding]);
      } else if (kid.status === 'active' && !busy) {
        const t = findTarget(world, kid);
        if (t) {
          const hold = 'hold' in t ? t.hold : undefined;
          prompts.push(['interact', t.label, true, hold === 'interact' ? 'hold' : undefined]);
          if (t.use) prompts.push(['use', t.use, false, hold === 'use' ? 'hold' : undefined]);
        }
        if (kid.shoesFound && !kid.shoesOn) prompts.push(['use', 'Put your shoes on', !t]);
        else if (elevator(kid.floor, kid.x, kid.z)) prompts.push(['use', 'Next floor']);
      }
      if (kid.status === 'mauled' && !cinematic) banner = `<div class="cc-shout">You were mauled.</div>${toast('Watching your friends. Pause to leave.')}`;
      if (kid.status === 'escaped') banner = `<div class="cc-shout">You escaped!</div>${toast('Watching your friends. Pause to leave.')}`;

      this.loudness = Math.max(0, this.loudness - dt * 9);
      // Once you are out of the round there is nothing of yours left to manage.
      if (kid.status !== 'mauled' && kid.status !== 'escaped') {
        gauges.push(
          { kind: kid.exhausted ? 'bad' : 'stamina', label: kid.exhausted ? 'Winded' : 'Stamina', value: kid.stamina / KID.staminaMax },
          { kind: kid.winded ? 'bad' : 'breath', label: kid.holding ? 'Holding breath' : 'Breath', value: kid.breath / KID.breathMax, icon: 'breath' },
          { kind: 'noise', label: 'Noise', value: this.loudness / 18 },
        );

        const slots = (Object.keys(COMPONENT_NAMES) as Component[]).map((c) => slot(c, kid.inventory[c], COMPONENT_NAMES[c])).join('');
        const chosen = RECIPES[TRAP_KINDS[kid.recipe]];
        const ready = chosen.needs.every((c) => kid.inventory[c] > 0);
        inventory = `<div class="cc-slots">${slots}</div>`
          + recipe(chosen.name, chosen.needs.map((c) => COMPONENT_NAMES[c]).join(' + '), chosen.blurb, ready, device);

        if (danger) vignette.push('danger');
        if (kid.stamina < 30) vignette.push('tired');
      }
    } else {
      // Santa's list shows who is left, never who is hiding.
      objectives = naughtyList(world.kids.map((k) => ({
        name: k.name, state: (k.status === 'mauled' || k.status === 'escaped' ? k.status : 'loose') as KidState,
      })));
      if (cougar.state === 'vent') {
        const v = world.map.def.vents![cougar.ventPick];
        if (cougar.t <= 0) {
          prompts.push(['cycle', `Vent ${cougar.ventPick + 1} of ${world.map.def.vents!.length}: ${world.map.def.floorNames[v.floor]}`]);
          prompts.push(['interact', 'Crawl there', true]);
        }
      } else if (cougar.state === 'ready' && !busy && world.phase === 'hunt') {
        const t = findTarget(world, cougar);
        if (t) prompts.push(['interact', t.label, true]);
        if (elevator(cougar.floor, cougar.x, cougar.z)) prompts.push(['use', 'Next floor']);
      }
      if (cougar.state === 'stunned') banner = '<div class="cc-shout">OOF!</div>';
      gauges.push(
        { kind: 'sense', label: `Sense: stand still ${glyph('focus', device)}`, value: cougar.focus },
        { kind: 'pounce', label: `Pounce ${glyph('pounce', device)}`, value: 1 - cougar.cooldown / 1.6 },
      );
      if (cougar.slow > 0) gauges.push({ kind: 'bad', label: 'Sore paws', value: cougar.slow / 6, icon: 'claw' });
    }

    if (busy) prompts.push([busy.use ? 'use' : BUSY_CONTROLS[busy.type], busy.label, false, 'busy']);
    this.set('prompt', prompts.length ? `<div class="cc-prompts">${prompts.map(([c, text, hot, surround]) => prompt(c, device, text, hot, surround)).join('')}</div>` : '');
    // Set apart from the markup, so the prompt stays put while its surround fills.
    this.el.prompt.style.setProperty('--p', busy ? Math.min(1, busy.t / busy.dur).toFixed(3) : '0');
    this.set('banner', cinematic || !banner ? '' : `<div class="cc-banner">${banner}</div>`);
    this.set('inventory', inventory);
    this.set('objectives', objectives);
    this.meters(gauges);
    this.el.vignette.className = vignette.join(' ');
    this.el.crosshair.style.display = kid?.status === 'active' ? '' : 'none';

    // The cougar waits out the headstart with its eyes shut.
    const blind = !kid && world.phase === 'headstart';
    this.el.blind.className = blind ? 'on' : '';
    this.set('blind', blind ? `<svg viewBox="0 0 100 100" class="blind-face">${mascot()}</svg>
      <div class="cc-shout">The kids are hiding…</div>${timer('Ready or not in', String(Math.ceil(world.headstart)))}
      ${local.online ? '' : prompt('interact', device, 'Start hunting now')}` : '');

    this.updateMarkers(world, input.yaw, dt);
  }

  private updateMarkers(world: World, yaw: number, dt: number): void {
    const f = forward(yaw);
    const c = world.cougar;
    this.markers = this.markers.filter((m) => {
      m.age += dt;
      if (m.age > 1.8) {
        m.el.remove();
        return false;
      }
      const dx = m.noise.x - c.x;
      const dz = m.noise.z - c.z;
      const angle = Math.atan2(dx * -f.z + dz * f.x, dx * f.x + dz * f.z);
      const level = m.noise.floor > c.floor ? ', upstairs' : m.noise.floor < c.floor ? ', downstairs' : '';
      const size = Math.min(1.5, 0.7 + m.noise.loudness / 32);
      m.el.style.left = `${50 + Math.sin(angle) * 42}%`;
      m.el.style.top = `${50 - Math.cos(angle) * 36}%`;
      m.el.style.opacity = String(Math.min(1, (1.8 - m.age) * 1.4));
      const label = `${NOISE_WORDS[m.noise.kind] ?? 'noise'}${level}`;
      if (m.el.dataset.label !== label) {
        m.el.dataset.label = label;
        m.el.innerHTML = noiseMarker(angle, label, size);
      }
      m.el.querySelector<SVGElement>('.cc-noise__arc')!.style.transform = `rotate(${angle}rad) scale(${size})`;
      return true;
    });
  }

  help(input: Input, side: 'kid' | 'cougar'): void {
    const list: [Control, string][] = side === 'kid'
      ? [['sneak', 'Sneak'], ['run', input.usingPad ? 'Run (push all the way)' : 'Run'], ['sprint', 'Sprint'], ['breath', 'Hold breath'], ['pause', 'Pause']]
      : [['dash', 'Sprint'], ['sneak', 'Sneak'], ['pounce', 'Pounce'], ['focus', 'Sense'], ['pause', 'Pause']];
    this.set('help', hints(list, input.device));
  }
}
