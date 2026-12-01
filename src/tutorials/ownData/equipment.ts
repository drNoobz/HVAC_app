import type { TutorialSection } from '../types';

export const EQUIPMENT: TutorialSection = {
  id: 'equipment',
  title: 'Import your equipment',
  summary: 'Bring in a spreadsheet of your own products and check it before anything is added.',
  minutes: 4,
  intro: [
    { kind: 'p', text: 'The **Library** is where your own data comes in: equipment, materials and stackups (floors, walls, ceilings and roofs). What you import appears in the **Catalogue**, beside the built-in items, ready to drag onto the plan. This section brings in equipment; **Materials and stackups** has its own.' },
    { kind: 'note', text: 'Imported figures are **planning values**, like every number in the app. Confirm them on a current submittal.' },
  ],
  steps: [
    {
      id: 'library',
      title: 'Open the Library and add your file',
      intro: 'Use a **CSV** or **JSON** file. From Excel, choose File, Save As, **CSV UTF-8**.',
      image: '01-library.webp',
      alt: 'The Library with Your databases open',
      callouts: [
        'Click **Library**, top centre. It opens on **Your databases**. (The Library button on the start page opens it too.)',
        'Drop your file here, or click **Choose files**.',
        'No file yet? **Templates** gives a spreadsheet for **Equipment**, **Materials** or **Stackups**, with every column and example rows.',
      ],
    },
    {
      id: 'match',
      title: 'Match your columns',
      intro: 'Your columns can have any name, order and unit. The app proposes what each one is.',
      image: '02-match.webp',
      alt: 'Matching the columns of a file',
      callouts: [
        'Check **What it is** for each column. Pick **Not used** for columns to skip.',
        'Pick the **Unit**. An orange one must be chosen: the app never guesses a unit.',
        'If a type in your file has another name in the app, pick the type here. The **type** gives an item its duct connections, tag, plan symbol and 3D model.',
        'Click **Check items**.',
      ],
      after: [{ kind: 'p', text: 'The matching is remembered for the next file with the same columns.' }],
    },
    {
      id: 'check',
      title: 'Check the items and add them',
      image: '03-check.webp',
      alt: 'Checking the items of a file',
      callouts: [
        '**Ready**, **Check** (something to know) or **Can’t be used** (and why). The buttons list one kind.',
        'Correct names, types and figures right here. Your file does not change. Clear the tick to leave a row out.',
        'Click **Add**. A missing figure stays “Not stated”: nothing is made up.',
      ],
    },
  ],
};
