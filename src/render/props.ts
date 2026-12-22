/** How each piece of furniture is drawn. Every one faces +z, standing on y = 0. */
import { FURNITURE, type FurnitureKind } from '../sim/furniture';
import type { Batch } from './batch';
import { model } from './models';

type Build = (b: Batch) => void;

export const PROPS = Object.fromEntries(
  (Object.keys(FURNITURE) as FurnitureKind[]).map((kind): [FurnitureKind, Build] => [kind, (b) => { b.model(model(kind)); }]),
) as Record<FurnitureKind, Build>;
