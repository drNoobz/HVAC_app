import type { TutorialBlock } from './types';

/** Help → Fix a problem. */
export const PROBLEMS: readonly TutorialBlock[] = [
  {
    kind: 'table',
    head: ['Problem', 'Fix'],
    rows: [
      ['A dropped item didn’t appear', 'Read the note at the cursor. Loads must land inside a space; walls, doors and windows on a wall.'],
      ['An item joined the wrong system', 'Select it and change **System** in the right panel. Hold **Alt** while dropping to place it with no system.'],
      ['Something moved by accident', '**Undo** (Ctrl/Cmd + Z). The padlock on the canvas toolbar locks positions.'],
      ['You deleted the wrong thing', '**Undo** brings it back, with everything that went with it. Deleting a space takes its loads and sensors; its equipment stays and Check lists it. A deleted project can’t be brought back.'],
      ['“Your last changes are not saved”', 'The browser’s storage is full or blocked. Click **Save to a file** first, then delete projects you don’t need and click **Try again**.'],
      ['A project can’t be read', 'It is kept as it is and the others still work. **⋯ → Save a copy of it** on the start page keeps it for later.'],
      ['The plan or the panels are missing on a phone', 'A small screen shows one at a time: **Project**, **Plan** or **Details**, under the phases. The app is made for a computer.'],
      ['A duct tool won’t stop', 'Press **Esc**.'],
      ['You want a fresh start', '**‹ Projects** at the top left, then **Blank project**. Old projects stay on the start page.'],
    ],
  },
];
