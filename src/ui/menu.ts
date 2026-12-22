/**
 * Menus built from the UI kit. They work the same with a mouse, keys or a
 * gamepad. The front end follows the shape of its era: a title that waits for a
 * button, a few big words, each opening one level more, and a strip along the
 * bottom that says what the highlighted one is for.
 */
import type { MenuAction } from '../input/input';
import { buttonBody, choiceBody, hints, logo, snowcap, type Control, type Device } from './kit/kit';
import './menu.css';

export type Item =
  | { type: 'button'; label: string; note?: string; /** What is behind it, for the strip. */ inside?: string; select: () => void }
  | { type: 'choice'; label: string; value: () => string; change: (step: 1 | -1) => void };

export type MenuSound = 'move' | 'change' | 'select' | 'back' | 'start';

export interface Screen {
  title: string;
  /** Where this is, from the front page down. */
  crumbs?: string[];
  subtitle?: string;
  html?: string;
  items: Item[];
  back?: () => void;
  /**
   * 'title' waits for a button. 'hub' is a few big words, 'pick' a choice between
   * the characters standing behind the menu. 'side' leaves room for a 3D preview.
   */
  layout?: 'title' | 'hub' | 'pick' | 'side' | 'panel';
  /** Called with the row as the highlight arrives on it. */
  focus?: (index: number) => void;
  /** Called every frame while the screen is up. */
  live?: (card: HTMLElement, dt: number) => void;
  /** Called when something in `html` marked data-pick is clicked. */
  pick?: (value: string) => void;
  /** Controller buttons belong to the screen itself, not to getting about. */
  ownsPad?: boolean;
}

export class Menu {
  private screen: Screen | null = null;
  private rows: HTMLElement[] = [];
  private focus = 0;
  private hintsFor = '';
  private leaving = false;

  constructor(private readonly root: HTMLElement, private readonly sound: (kind: MenuSound) => void, private readonly device: () => Device) {}

  get open(): boolean {
    return !!this.screen;
  }

  get focused(): number {
    return this.focus;
  }

  /** The title, waiting for any button at all. */
  get waiting(): boolean {
    return this.screen?.layout === 'title';
  }

  get ownsPad(): boolean {
    return !!this.screen?.ownsPad;
  }

  show(screen: Screen, focus = 0): void {
    const before = this.screen;
    const layout = screen.layout ?? 'panel';
    this.screen = screen;
    this.focus = Math.max(0, Math.min(focus, screen.items.length - 1));
    this.hintsFor = '';
    this.root.className = `menu ${layout}`;

    const card = document.createElement('div');
    card.className = `cc-root menu-card ${layout === 'title' || layout === 'hub' || layout === 'pick' ? `menu-${layout}` : 'cc-panel'}${screen.items.length > 7 || screen.ownsPad || (screen.html && screen.items.length > 5) ? ' is-dense' : ''}`;
    // A screen drawn again in place stays still; a new one comes in from the way you are going.
    if (before && before.title !== screen.title) card.classList.add(this.leaving ? 'comes-back' : 'comes-forward');
    this.leaving = false;
    const crumbs = screen.crumbs?.length ? `<p class="menu-crumbs">${screen.crumbs.map((c) => `<span>${c}</span>`).join('')}</p>` : '';
    const showsLogo = layout === 'title' || (layout === 'hub' && !screen.crumbs);
    const head = showsLogo ? logo(layout === 'title' ? 'min(44rem, 50cqw, 92cqh)' : 'min(38rem, 46cqw, 70cqh)')
      : `${layout === 'pick' || layout === 'hub' ? '' : snowcap()}${crumbs}<h1 class="cc-heading">${screen.title}</h1>`;
    card.innerHTML = `${head}${screen.subtitle ? `<p class="menu-sub">${screen.subtitle}</p>` : ''}`;
    const scroll = document.createElement('div');
    scroll.className = 'menu-scroll';
    scroll.innerHTML = screen.html ?? '';
    this.rows = screen.items.map((item, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = layout === 'hub' ? 'menu-word' : layout === 'pick' ? 'pick-side' : 'cc-btn';
      row.style.setProperty('--i', String(i));
      // Only a mouse that moves takes the focus; a screen redrawn under a resting one must not.
      row.addEventListener('mousemove', () => {
        if (this.focus !== i) this.setFocus(i, true);
      });
      row.addEventListener('click', (e) => {
        this.setFocus(i);
        if (item.type === 'button') this.select(item);
        else this.change((e.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset.step === '-1' ? -1 : 1);
      });
      scroll.appendChild(row);
      return row;
    });
    card.appendChild(scroll);
    card.addEventListener('click', (e) => {
      const value = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]')?.dataset.pick;
      if (value === undefined || !screen.pick) return;
      this.sound('change');
      screen.pick(value);
    });
    const footer = document.createElement('div');
    footer.className = 'cc-root menu-foot';
    footer.innerHTML = `${layout === 'hub' ? '<div class="menu-strip"><b></b><span></span></div>' : ''}<div class="menu-hints"></div>`;
    this.root.replaceChildren(card, footer);
    this.rows.forEach((_, i) => this.paint(i));
    this.setFocus(this.focus);
    this.tick(0);
  }

  /** Once a frame: runs the screen's own drawing and keeps the button legend matched to what the player last touched. */
  tick(dt: number): void {
    const { screen } = this;
    if (!screen) return;
    const device = this.device();
    if (device !== this.hintsFor && !this.waiting) {
      this.hintsFor = device;
      const list: [Control, string][] = [[screen.layout === 'pick' ? 'adjust' : 'nav', 'Choose'], ['confirm', 'Select']];
      if (screen.items.some((i) => i.type === 'choice')) list.splice(1, 0, ['adjust', 'Change']);
      if (screen.back) list.push(['back', 'Back']);
      this.root.querySelector('.menu-hints')!.innerHTML = screen.ownsPad ? '' : hints(list, device);
    }
    screen.live?.(this.root.firstElementChild as HTMLElement, dt);
  }

  hide(): void {
    this.screen = null;
    this.root.className = 'menu hidden';
    this.root.replaceChildren();
  }

  private paint(i: number): void {
    const { layout, items } = this.screen!;
    const item = items[i];
    this.rows[i].innerHTML = item.type === 'choice' ? choiceBody(item.label, item.value())
      : layout === 'hub' ? `<span>${item.label}</span>`
        : layout === 'pick' ? `<span class="pick-plate"><b>${item.label}</b><small>${item.note ?? ''}</small></span>`
          : buttonBody(item.label, item.note);
  }

  private setFocus(i: number, heard = false): void {
    this.focus = i;
    this.rows.forEach((r, k) => r.classList.toggle('is-focus', k === i));
    const strip = this.root.querySelector('.menu-strip');
    const item = this.screen?.items[i];
    if (strip && item?.type === 'button') {
      strip.querySelector('b')!.textContent = item.note ?? '';
      strip.querySelector('span')!.textContent = item.inside ?? '';
    }
    // A lone Back button under a page of text must not drag the page to its end.
    if (this.rows.length > 1) this.rows[i]?.scrollIntoView({ block: 'nearest' });
    if (heard) this.sound('move');
    this.screen?.focus?.(i);
  }

  private select(item: Extract<Item, { type: 'button' }>): void {
    if (item.select === this.screen?.back) return this.back();
    this.sound('select');
    item.select();
  }

  private back(): void {
    const { screen } = this;
    if (!screen?.back) return;
    this.sound('back');
    this.leaving = true;
    screen.back();
    this.leaving = false;
  }

  private change(step: 1 | -1): void {
    const item = this.screen?.items[this.focus];
    if (item?.type !== 'choice') return;
    this.sound('change');
    item.change(step);
    // A change can alter other rows (switching character in the wardrobe).
    if (this.screen) this.rows.forEach((_, i) => this.paint(i));
  }

  act(action: MenuAction): void {
    const { screen } = this;
    if (!screen) return;
    const n = screen.items.length;
    if (action === 'back') return this.back();
    if (!n) return;
    const item = screen.items[this.focus];
    const across = screen.layout === 'pick';
    if (n === 1 && (action === 'up' || action === 'down')) {
      this.root.querySelector('.menu-scroll')?.scrollBy({ top: action === 'up' ? -90 : 90 });
    } else if (across ? action === 'left' : action === 'up') this.setFocus((this.focus + n - 1) % n, true);
    else if (across ? action === 'right' : action === 'down') this.setFocus((this.focus + 1) % n, true);
    else if (action === 'left') this.change(-1);
    else if (action === 'right') this.change(1);
    else if (action !== 'confirm') return;
    else if (item.type === 'button') this.select(item);
    else this.change(1);
  }
}
