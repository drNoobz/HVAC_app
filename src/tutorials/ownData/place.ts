import type { TutorialSection } from '../types';

export const PLACE: TutorialSection = {
  id: 'place',
  title: 'Place your items',
  summary: 'Find your own items in the Catalogue and put them on the plan.',
  minutes: 2,
  steps: [
    {
      id: 'place',
      title: 'Place your items',
      image: '05-place.webp',
      alt: 'An imported rooftop unit on the plan',
      callouts: [
        'In phase **Systems**, open the **Catalogue**.',
        '**From** lists one database, the built-in items, or everything.',
        'Drag an item onto the plan. It joins a system, takes ducts and gets a tag like any other.',
        'It is drawn with your picture, here and in 3D.',
      ],
      after: [{ kind: 'p', text: 'An item you turn off, change or remove in the Library stays in the projects that use it: see **Manage your databases**.' }],
    },
  ],
};
