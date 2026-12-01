import { OWN_DATA } from './ownData';
import { PROBLEMS } from './problems';
import { SMALL_OFFICE } from './smallOffice';
import type { Tutorial } from './types';

/** Guides listed in Help, in this order, each with its sections. */
export const TUTORIALS: readonly Tutorial[] = [SMALL_OFFICE, OWN_DATA];

export { PROBLEMS };
