import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/maps';
import { buildMap } from '../src/sim/map';

describe.each(MAPS)('$name staging', def => {
  const map = buildMap(def);

  it('keeps furniture footprints separate on each floor', () => {
    for (const a of map.furniture) {
      for (const b of map.furniture.slice(a.id + 1)) {
        if (a.floor !== b.floor) continue;
        const dx = a.hw + b.hw - Math.abs(a.x - b.x);
        const dz = a.hd + b.hd - Math.abs(a.z - b.z);
        expect.soft(Math.min(dx, dz), `${a.kind} ${a.id} and ${b.kind} ${b.id} in ${map.rooms[a.room].name}`).toBeLessThanOrEqual(0.01);
      }
    }
  });
});
