/** Pictures of the maps, taken inside the game by scripts/map-shots.mjs. */
import { MAPS } from '../maps';
import './maps.css';

const BASE = `${import.meta.env.BASE_URL}maps/`;

export const mapPicture = (map: number, view: 'in' | 'out' | number): string => `${BASE}${MAPS[map].id}-${view}.webp`;

/** The chosen map, inside and out, beside a thumbnail of each. Without `pick` they are only for looking at. */
export function mapGallery(chosen: number, pick = true): string {
  const def = MAPS[chosen];
  const thumbs = MAPS.map((m, i) => {
    const picture = `<img src="${mapPicture(i, 'out')}" alt=""><span>${m.name}</span>`;
    const cls = `map-thumb${i === chosen ? ' is-chosen' : ''}`;
    return pick ? `<button type="button" tabindex="-1" class="${cls}" data-pick="${i}">${picture}</button>` : `<span class="${cls}">${picture}</span>`;
  }).join('');
  const floors = def.floorNames.length;
  return `<div class="map-gallery"><figure class="map-main"><img src="${mapPicture(chosen, 'in')}" alt="Inside ${def.name}"><img class="map-main__out" src="${mapPicture(chosen, 'out')}" alt="Outside ${def.name}">
    <figcaption><b>${def.name}</b><span>${floors} floors</span></figcaption></figure><div class="map-thumbs">${thumbs}</div></div>`;
}

/** Fetches the pictures early, so choosing a map never shows an empty frame. */
export function preloadMaps(): void {
  MAPS.forEach((def, i) => (['in', 'out', ...def.floorNames.keys()] as const).forEach((view) => (new Image().src = mapPicture(i, view))));
}
