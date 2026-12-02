import type { TutorialSection } from '../types';

export const CONSTRUCTION: TutorialSection = {
  id: 'construction',
  title: 'Materials and stackups',
  summary: 'Load your own materials, and the floors, walls, ceilings and roofs built from them.',
  minutes: 4,
  steps: [
    {
      id: 'materials',
      title: 'Import your materials',
      intro: 'A material is one layer: a block, a board, an insulation, a glazing unit, a door leaf. In the Library, drop a CSV or JSON list of them on **Your databases**, the same way as equipment.',
      image: '06-materials.webp',
      alt: 'Matching the columns of a list of materials',
      callouts: [
        '**This list holds** says what kind of items the file has. The app works it out from your columns; change it here if it is wrong.',
        'Check **What it is** for each column. A material needs a name, and an **R-value**, a **U-factor** or a **conductivity** with a thickness.',
        'Pick the unit where it is orange.',
        'Choose the database under **Add to**, click **Check items**, then **Add**, as for equipment.',
      ],
      after: [
        { kind: 'p', text: 'A material with none of those figures is kept, but a stackup that uses it has no R-value. A single glazing unit or door leaf also becomes a window or door you can drag.' },
        { kind: 'p', text: 'A **Density** and a **Specific heat** say how much heat a layer stores, which delays the heat through a wall and back out of a room. Without them the app estimates both from how well the layer conducts.' },
        { kind: 'p', text: 'One JSON file can hold equipment, materials and stackups together: each part is checked in turn.' },
      ],
    },
    {
      id: 'stackups',
      title: 'Import your stackups',
      intro: 'A stackup is a floor, wall, ceiling or roof, layer by layer. Import the materials first, so its layers find them by name.',
      image: '07-stackups.webp',
      alt: 'Matching the columns of a list of stackups',
      callouts: [
        'Give each layer its own column, with its thickness beside it. One row per layer works too, or all layers in one cell with `;` between them.',
        'A layer whose material isn’t in the Library by that name: pick the one it means. Until then its stackup can’t be used.',
        '**Add to** puts the stackups in a database you have, or starts a new one.',
      ],
    },
    {
      id: 'use',
      title: 'Use them in a project',
      image: '08-use.webp',
      alt: 'An imported wall on the plan, with its layers in the right panel',
      callouts: [
        'In phase **Spaces**, open the **Catalogue**. **From** lists one database, the built-in items, or everything.',
        'Drag a wall onto a wall. Drag a floor, ceiling or roof into a space, and a window or door onto a wall or onto a window or door that is there already.',
        'The right panel shows the layers, thickness and R-value. They are planning values.',
      ],
      after: [{ kind: 'p', text: 'They are also in the **Floor**, **Ceiling** and **Component** lists of the right panel, and you can drop them in the 3D view.' }],
    },
  ],
};
