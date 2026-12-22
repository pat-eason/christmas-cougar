/** Everything a player can change about their avatar. Purely visual. */

export interface Swatch {
  name: string;
  color: number;
}

export const KID_OPTIONS = {
  pajamas: [
    { name: 'Cranberry', color: 0xc2353f }, { name: 'Pine', color: 0x2f7a4c }, { name: 'Midnight', color: 0x35508c },
    { name: 'Plum', color: 0x7a4a8c }, { name: 'Mustard', color: 0xd9a426 }, { name: 'Bubblegum', color: 0xe0789c },
  ],
  pattern: ['Plain', 'Stripes', 'Polka dots', 'Stars'],
  hair: ['Crew cut', 'Side part', 'Shaggy', 'Mid length', 'Curly', 'Long', 'Ponytail', 'Pigtails', 'Braids'],
  hairColor: [
    { name: 'Brown', color: 0x5a3820 }, { name: 'Black', color: 0x1c1714 }, { name: 'Blond', color: 0xd9b45a },
    { name: 'Ginger', color: 0xb8541f }, { name: 'Blue', color: 0x3a6ec2 },
  ],
  skin: [
    { name: 'Porcelain', color: 0xf5d3bd }, { name: 'Sand', color: 0xe0ac82 }, { name: 'Bronze', color: 0xb07a50 },
    { name: 'Umber', color: 0x7a4e32 }, { name: 'Ebony', color: 0x4e3022 },
  ],
  hat: ['None', 'Nightcap', 'Santa hat', 'Antlers', 'Bobble hat'],
};

export const COUGAR_OPTIONS = {
  fur: [
    { name: 'Tawny', color: 0xc08a52 }, { name: 'Snowdrift', color: 0xdfe4ea }, { name: 'Coal', color: 0x33323a },
    { name: 'Ginger', color: 0xd0692c }, { name: 'Candy cane', color: 0xffffff },
  ],
  eyes: [
    { name: 'Gold', color: 0xffc629 }, { name: 'Holly green', color: 0x59e66a }, { name: 'Naughty red', color: 0xff3a2a },
    { name: 'Frost', color: 0x6ad4ff },
  ],
  hat: ['None', 'Santa hat', 'Antlers', 'Wreath'],
  collar: ['None', 'Jingle collar', 'Striped scarf'],
  nose: ['Natural', 'Rudolph'],
};

export interface KidLook {
  pajamas: number;
  pattern: number;
  hair: number;
  hairColor: number;
  skin: number;
  hat: number;
}

export interface CougarLook {
  fur: number;
  eyes: number;
  hat: number;
  collar: number;
  nose: number;
}

export const DEFAULT_KID: KidLook = { pajamas: 0, pattern: 1, hair: 2, hairColor: 0, skin: 1, hat: 0 };
export const DEFAULT_COUGAR: CougarLook = { fur: 0, eyes: 0, hat: 1, collar: 1, nose: 0 };

/** Outfits for bot teammates, so they are easy to tell apart. */
export const BOT_LOOKS: KidLook[] = [
  { pajamas: 2, pattern: 3, hair: 1, hairColor: 1, skin: 3, hat: 1 },
  { pajamas: 1, pattern: 2, hair: 8, hairColor: 3, skin: 0, hat: 0 },
  { pajamas: 4, pattern: 0, hair: 4, hairColor: 1, skin: 4, hat: 4 },
  { pajamas: 3, pattern: 1, hair: 6, hairColor: 2, skin: 2, hat: 3 },
];
