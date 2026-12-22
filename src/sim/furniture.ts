export type HideStyle = 'in' | 'under';

export interface FurnitureSpec {
  w: number;
  d: number;
  h: number;
  solid: boolean;
  hide?: HideStyle;
  search?: boolean;
  label: string;
}

const spec = (
  label: string, w: number, d: number, h: number,
  extra: Partial<FurnitureSpec> = {},
): FurnitureSpec => ({ label, w, d, h, solid: true, ...extra });

export const FURNITURE = {
  doubleBed: spec('double bed', 2.4, 2.1, 0.6, { hide: 'under' }),
  sewingDesk: spec('sewing desk', 1.4, 0.7, 0.8, { hide: 'under', search: true }),
  bench: spec('bench', 1.4, 0.5, 0.51),
  sideboard: spec('sideboard', 2.1, 0.6, 0.94, { search: true }),
  musicStand: spec('music stand', 0.55, 0.38, 1.35),
  bed: spec('bed', 1.2, 2.1, 0.6, { hide: 'under' }),
  wardrobe: spec('wardrobe', 1.2, 0.65, 2.1, { hide: 'in', search: true }),
  dresser: spec('dresser', 1.2, 0.5, 1.0, { search: true }),
  nightstand: spec('nightstand', 0.5, 0.5, 0.6, { search: true }),
  table: spec('table', 1.6, 1.0, 0.8, { hide: 'under' }),
  coffeeTable: spec('coffee table', 1.2, 0.7, 0.45),
  desk: spec('desk', 1.4, 0.7, 0.8, { hide: 'under', search: true }),
  chair: spec('chair', 0.5, 0.5, 0.9),
  couch: spec('couch', 2.2, 0.9, 0.85, { search: true }),
  armchair: spec('armchair', 0.9, 0.9, 0.95),
  tv: spec('TV stand', 1.5, 0.45, 1.2, { search: true }),
  tree: spec('Christmas tree', 1.2, 1.2, 2.4, { hide: 'in' }),
  fireplace: spec('fireplace', 2.0, 0.55, 1.3),
  counter: spec('cabinets', 2.0, 0.65, 0.95, { search: true }),
  fridge: spec('fridge', 0.9, 0.75, 2.0, { search: true }),
  stove: spec('stove', 0.8, 0.65, 0.95),
  island: spec('kitchen island', 2.0, 1.0, 0.95, { search: true }),
  bathtub: spec('bathtub', 1.8, 0.8, 0.6, { hide: 'in' }),
  toilet: spec('toilet', 0.5, 0.7, 0.8),
  sink: spec('sink', 0.9, 0.5, 0.9, { search: true }),
  shelf: spec('shelves', 1.6, 0.45, 1.9, { search: true }),
  bookshelf: spec('bookshelf', 1.6, 0.4, 2.2, { search: true }),
  boxes: spec('moving boxes', 1.2, 1.0, 1.2, { hide: 'in', search: true }),
  chest: spec('toy chest', 1.2, 0.7, 0.75, { hide: 'in', search: true }),
  washer: spec('washer', 0.8, 0.8, 1.0, { search: true }),
  workbench: spec('workbench', 1.8, 0.7, 0.95, { hide: 'under', search: true }),
  car: spec('car', 2.0, 4.0, 1.4, { hide: 'under' }),
  curtain: spec('curtains', 1.4, 0.4, 2.4, { hide: 'in', solid: false }),
  plant: spec('plant', 0.6, 0.6, 1.3),
  piano: spec('grand piano', 1.8, 2.0, 1.1, { hide: 'under' }),
  poolTable: spec('pool table', 1.6, 2.8, 0.85, { hide: 'under' }),
  armor: spec('suit of armour', 0.7, 0.6, 2.0),
  globe: spec('globe', 0.8, 0.8, 1.1, { search: true }),
  cuckoo: spec('cuckoo clock', 0.8, 0.45, 2.3),
  grandStatue: spec('statue', 0.9, 0.9, 2.2),
  reception: spec('front desk', 2.6, 0.8, 1.1, { hide: 'under', search: true }),
  mailboxes: spec('mailboxes', 2.0, 0.35, 1.6, { search: true }),
  vending: spec('vending machine', 1.0, 0.8, 2.0),
  acUnit: spec('AC unit', 1.6, 1.2, 1.1, { hide: 'under' }),
  chimney: spec('chimney', 1.2, 1.2, 1.8),
  rug: spec('rug', 2.4, 1.8, 0.02, { solid: false }),
  stocking: spec('stocking', 0.3, 0.12, 0.5, { solid: false, search: true }),
  presents: spec('presents', 0.9, 0.7, 0.55, { search: true }),
} satisfies Record<string, FurnitureSpec>;

export type FurnitureKind = keyof typeof FURNITURE;
