/** The loading screen: an iris wipe, real work done in named steps, then a reveal. */
import { loadingScreen, setLoading, TIPS } from './kit/kit';

export interface LoadStep {
  stage: string;
  work?: () => unknown;
}

export interface LoadOptions {
  /** The least time to show it for, so quick steps can be read. */
  minimum?: number;
  /** Drawn in place of the usual screen. */
  screen?: (stage: string) => string;
  /** Waits for a button once everything is ready; given the element to put the prompt in. */
  hold?: () => string;
}

/** Nobody waits for ever at a prompt. */
const PATIENCE = 9000;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Gives the browser a chance to paint before the next chunk of work. */
const painted = () => new Promise<void>((done) => {
  requestAnimationFrame(() => setTimeout(done, 0));
  setTimeout(done, 100);
});

export class Loading {
  /** True from the moment the wipe starts until the new scene is revealed. */
  active = false;
  /** Set false to go straight on without waiting for a button. */
  holds = true;
  private release: (() => void) | null = null;
  private tip = Math.floor(Math.random() * TIPS.length);

  constructor(private readonly root: HTMLElement) {}

  /** Ready, and waiting for a button. */
  get waiting(): boolean {
    return !!this.release;
  }

  go(): void {
    this.release?.();
  }

  async run(title: string, steps: LoadStep[], { minimum = 2200, screen, hold }: LoadOptions = {}): Promise<void> {
    if (this.active) return;
    this.active = true;
    const covered = this.root.classList.contains('show');
    this.root.innerHTML = screen?.(steps[0].stage) ?? loadingScreen(title, steps[0].stage, TIPS[this.tip++ % TIPS.length]);
    this.root.classList.add('show');
    if (!covered) await wait(420);
    const start = performance.now();
    try {
      for (const [i, step] of steps.entries()) {
        setLoading(this.root, (i + 0.3) / steps.length, step.stage);
        await painted();
        await step.work?.();
        setLoading(this.root, (i + 1) / steps.length);
        // Spread quick steps out so the player can actually read them.
        await wait(Math.max(0, start + (minimum * (i + 1)) / steps.length - performance.now()));
      }
      if (hold && this.holds) {
        const prompt = document.createElement('div');
        prompt.className = 'cc-root bf-go';
        prompt.innerHTML = hold();
        this.root.firstElementChild!.append(prompt);
        await Promise.race([new Promise<void>((done) => (this.release = done)), wait(PATIENCE)]);
      } else await wait(250);
    } finally {
      this.release = null;
      this.active = false;
      this.root.classList.remove('show');
    }
  }
}
