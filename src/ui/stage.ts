/**
 * The television. The whole game, picture and menus alike, lives on a screen of
 * a fixed shape and a fixed internal size. The window only decides how large
 * that screen is shown; whatever is left over is black. So nobody sees more of
 * the house, or a different menu, by dragging a corner of the browser.
 */
export const ASPECTS = [
  { id: '4:3', name: '4:3 (standard)', ratio: 4 / 3 },
  { id: '16:9', name: '16:9 (widescreen)', ratio: 16 / 9 },
] as const;
export type AspectId = (typeof ASPECTS)[number]['id'];

/** Lines the interface is laid out on, before it is scaled to fit. */
export const STAGE_HEIGHT = 900;

/** The largest screen of that shape that fits, centred, on whole pixels. */
export function fit(windowWidth: number, windowHeight: number, ratio: number): { left: number; top: number; width: number; height: number; scale: number } {
  const height = Math.max(1, Math.min(windowHeight, windowWidth / ratio));
  const width = height * ratio;
  return {
    left: Math.round((windowWidth - width) / 2),
    top: Math.round((windowHeight - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
    scale: height / STAGE_HEIGHT,
  };
}

export class Stage {
  private ratio: number = ASPECTS[0].ratio;
  /** Called whenever the screen changes size or shape. */
  onfit: ((ratio: number, width: number, height: number) => void) | null = null;

  constructor(private readonly screen: HTMLElement, private readonly page: HTMLElement) {
    window.addEventListener('resize', () => this.fit());
    this.fit();
  }

  /** The interface's own size, in the pixels its layout is written in. */
  get size(): { width: number; height: number } {
    return { width: STAGE_HEIGHT * this.ratio, height: STAGE_HEIGHT };
  }

  setAspect(id: string): void {
    this.ratio = (ASPECTS.find((a) => a.id === id) ?? ASPECTS[0]).ratio;
    this.fit();
  }

  private fit(): void {
    const { left, top, width, height, scale } = fit(window.innerWidth, window.innerHeight, this.ratio);
    Object.assign(this.screen.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    Object.assign(this.page.style, { width: `${this.size.width}px`, height: `${this.size.height}px`, transform: `scale(${scale})` });
    this.onfit?.(this.ratio, width, height);
  }
}
