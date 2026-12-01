/**
 * An item's 3D model as a STEP (.stp) file, made from the parts the 3D view draws. `npm run models` writes the built-in
 * ones to public/models; the Library makes the others when they are downloaded.
 */
// Relative imports only: the script compiles this outside Next.js.
import type { ItemLook } from '../domain/itemLooks';
import { stepFile } from '../domain/stepFile';
import { SCENE_LOOK } from './sceneLook';

export const MODEL_NOTES = 'Generic planning model, not a manufacturer drawing. Confirm sizes on a current submittal.';

const hex = (color: string): number => (/^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : SCENE_LOOK.light.finishes.cabinet.color);

export function lookStep(name: string, look: ItemLook): string {
  const parts = look.parts.flatMap(({ model, color, at, yaw }) => model.parts.map(part => ({ part, at, yaw, color: part.m === 'air' ? hex(color) : SCENE_LOOK.light.finishes[part.m].color })));
  return stepFile(name, parts, MODEL_NOTES);
}

/** Where a built-in item's file is served from. */
export const builtinModelUrl = (id: string): string => `/models/${id}.stp`;
