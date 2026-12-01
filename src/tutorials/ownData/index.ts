import type { Tutorial } from '../types';
import { CONSTRUCTION } from './construction';
import { EQUIPMENT } from './equipment';
import { MANAGE } from './manage';
import { PICTURES } from './pictures';
import { PLACE } from './place';

/**
 * Bringing in a user's own equipment, materials and stackups. Pictures come from scripts/tutorial-screenshots.mjs
 * (its last part); each step's callouts match the numbered markers.
 */
export const OWN_DATA: Tutorial = {
  id: 'own-equipment',
  title: 'Use your own data',
  summary: 'Load your own equipment, materials and stackups into the Library, and use them from the Catalogue.',
  imageDir: '/tutorials/own-equipment',
  sections: [EQUIPMENT, PICTURES, PLACE, CONSTRUCTION, MANAGE],
};
