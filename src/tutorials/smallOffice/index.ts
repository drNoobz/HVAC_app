import type { Tutorial } from '../types';
import { CHECK } from './check';
import { CONTROLS } from './controls';
import { FIXTURES } from './fixtures';
import { LOADS } from './loads';
import { SHARE } from './share';
import { SPACES } from './spaces';
import { START } from './start';
import { SYSTEMS } from './systems';
import { VIEW_3D } from './view3d';

/**
 * Beginner tutorial: one open-plan office for 15 people on a 4-ton rooftop unit, one section per phase.
 * The pictures come from scripts/tutorial-screenshots.mjs; each step's callouts match the numbered markers.
 * When the steps change, change the script too and run it again (see docs/agents/tutorials.md).
 */
export const SMALL_OFFICE: Tutorial = {
  id: 'simple-office',
  title: 'Your first project: a small office',
  summary: 'Build a 2,400 ft² office for 15 people, from an empty screen to a rooftop unit, its ducts and a clean Check. Follow the sections in order, or open the one you need.',
  imageDir: '/tutorials/simple-office',
  sections: [START, SPACES, FIXTURES, LOADS, SYSTEMS, CONTROLS, CHECK, VIEW_3D, SHARE],
};
