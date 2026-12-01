import type { TutorialSection } from '../types';

export const FIXTURES: TutorialSection = {
  id: 'fixtures',
  title: 'Fixtures and furniture (optional)',
  summary: 'Turn on the optional Fixtures phase and place toilets, tables, sofas and decor.',
  minutes: 3,
  steps: [
    {
      id: 'phase',
      title: 'Turn on the Fixtures phase',
      intro: 'Toilets, sinks, work tables, shelves, tables, beds and decor have no heat gain: they show how the space is used, and people and desks keep clear of them. A phase of their own keeps them apart from the building and the loads. Skip this section if you don’t need them.',
      image: '06a-fixtures-phase.webp',
      alt: 'The phase bar with the Fixtures button',
      callouts: ['Click **+ Fixtures** in the phase bar. **Fixtures** becomes phase 2, between **Spaces** and **Loads**.'],
      after: [
        { kind: 'p', text: '**Turn off phase**, on the Project tab of Fixtures, takes it away again and keeps everything you placed. The project’s settings have the same switch, **Fixtures phase**.' },
        { kind: 'p', text: 'Without the phase, the same items are in the Catalogue of **Spaces**, and under the **Fixtures and furniture** chip in **Loads**.' },
      ],
    },
    {
      id: 'furnish',
      title: 'Furnish the space',
      image: '06b-furnish.webp',
      alt: 'The Fixtures catalogue, and a sofa, a plant, a rug and a meeting table in the room',
      callouts: [
        'In the **Catalogue** tab, open a group: **Restrooms**, **Tables and seating**, **Decor**, **Sinks**, **Kitchen**, **Storage and office**, **Bedroom**. Or type "sofa" in the search field.',
        'Drag a **Sofa** next to a wall. Toilets, sinks, shelves, pictures and sofas turn their backs to a wall they are dropped beside.',
        'Drag a **Meeting table** into the room. Drag it to move it; drag the round handle to turn it.',
        'Change **Length**, **Depth** and **Height** in the right panel. A longer table gets more chairs. Sizes are planning assumptions.',
      ],
      after: [
        { kind: 'p', text: 'People walk over a **Rug**, and a **Framed picture**, **Full-length mirror** or **Curtains** on a wall takes no floor.' },
        { kind: 'p', text: 'Table, booth, bar, bench and desk furniture is empty. People loads bring their own tables and chairs (see **Loads**), so use one or the other.' },
        { kind: 'p', text: 'The **Project** tab lists the fixtures of each space.' },
      ],
    },
  ],
};
