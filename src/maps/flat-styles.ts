import type { FloorTex, WallTex } from '../sim/map';

interface FlatStyle {
  walls: WallTex;
  carpet: FloorTex;
  rug: string;
  table: string[];
}

// Keep each household recognizable on both sides of its bedroom door.
export const flats: Record<string, FlatStyle> = {
  '1A': { walls: 'wallpaperRed', carpet: 'carpetGreen', rug: 'rugGreen', table: ['gingerbreadHouse', 'mug'] },
  '1B': { walls: 'panel', carpet: 'carpetBlue', rug: 'rugBlue', table: ['radio', 'paperStack'] },
  '2A': { walls: 'wallpaperBlue', carpet: 'carpetRed', rug: 'rugBlue', table: ['photoStand', 'bookStack'] },
  '2B': { walls: 'wallpaperGreen', carpet: 'carpetGreen', rug: 'rug', table: ['candleStick', 'fruitBowl'] },
  '2C': { walls: 'panel', carpet: 'carpetBlue', rug: 'rugGreen', table: ['phone', 'paperStack'] },
  '2D': { walls: 'wallpaperRed', carpet: 'carpetRed', rug: 'rugRound', table: ['gingerbreadHouse', 'snowGlobe'] },
  '3A': { walls: 'plaster', carpet: 'carpetBlue', rug: 'rugGreen', table: ['mug'] },
  '3B': { walls: 'wallpaperRed', carpet: 'carpetRed', rug: 'rugBlue', table: ['snowGlobe', 'photoStand'] },
  '3C': { walls: 'wallpaperGreen', carpet: 'carpetGreen', rug: 'rugRound', table: ['bookStack', 'mug'] },
  '3D': { walls: 'wallpaperBlue', carpet: 'carpetBlue', rug: 'rug', table: ['radio', 'bottles'] },
};
