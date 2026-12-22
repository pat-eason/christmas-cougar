import { describe, expect, it } from 'vitest';
import { ASPECTS, STAGE_HEIGHT, fit } from '../src/ui/stage';

describe('the screen', () => {
  const windows = [[1920, 1080], [2560, 1080], [1512, 860], [800, 1200], [400, 300], [1023, 767]];

  it('keeps its shape and stays inside the window, whatever the window does', () => {
    for (const { ratio } of ASPECTS) for (const [w, h] of windows) {
      const s = fit(w, h, ratio);
      expect(Math.abs(s.width - s.height * ratio)).toBeLessThan(2);
      expect(s.left).toBeGreaterThanOrEqual(0);
      expect(s.top).toBeGreaterThanOrEqual(0);
      expect(s.left + s.width).toBeLessThanOrEqual(w + 1);
      expect(s.top + s.height).toBeLessThanOrEqual(h + 1);
      // It touches two opposite edges: no smaller than it needs to be.
      expect(Math.min(w - s.width, h - s.height)).toBeLessThan(1);
    }
  });

  it('lays the interface out the same at every size', () => {
    for (const [w, h] of windows) {
      const s = fit(w, h, 16 / 9);
      expect(Math.abs(STAGE_HEIGHT * s.scale - s.height)).toBeLessThan(1);
    }
  });
});
