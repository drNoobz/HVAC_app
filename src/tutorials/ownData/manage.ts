import type { TutorialSection } from '../types';

export const MANAGE: TutorialSection = {
  id: 'manage',
  title: 'Manage your databases',
  summary: 'Turn databases on and off, bring in a newer file, update projects, and back up the Library.',
  minutes: 3,
  steps: [
    {
      id: 'databases',
      title: 'Your databases',
      image: '09-databases.webp',
      alt: 'The list of databases in the Library',
      callouts: [
        '**On** shows a database in the Catalogue and the lists. Turn off **Built in** to see only your own items. Projects keep what they already use.',
        'What each database holds, and its last file.',
        '**Import newer file** updates it. **Download** saves it. **Remove** takes its items out of the Catalogue; projects that use them keep a copy of their data.',
        '**Back up the Library** makes one file with every database, picture, STP model and system template. Drop it on **Your databases** in another browser to restore it. Projects are not in it: **Back up all** on the start page saves those.',
      ],
    },
    {
      id: 'newer',
      title: 'Bring in a newer file',
      image: '10-newer.webp',
      alt: 'Checking a newer file against the database',
      callouts: [
        'Items with the same ID (or name) are recognised. The buttons list the **New**, the **Changed** or **The same**.',
        '**What changes** shows the old figure and the new one.',
        'Items that are no longer in the file stay, unless you tick to remove them.',
        'Click **Update**.',
      ],
      after: [
        { kind: 'p', text: 'A project keeps the data it has. Phase **Check** lists each item with newer data, with an **Update** button that brings it into that project.' },
        { kind: 'p', text: 'Databases, images and STP files stay in this browser. Opened in another one, a project keeps its figures and draws its items as their types are.' },
      ],
    },
  ],
};
