import type { TutorialSection } from '../types';

export const SYSTEMS: TutorialSection = {
  id: 'systems',
  title: 'Systems',
  summary: 'Place a rooftop unit with its ducts, set its outdoor air, find things by tag and branch a duct.',
  minutes: 7,
  steps: [
    {
      id: 'rtu',
      title: 'Drag in the rooftop unit',
      image: '11-drag-rtu.webp',
      alt: 'Dragging the 4-ton rooftop unit onto the plan',
      callouts: [
        'Click phase **Systems**.',
        'Click the **Catalogue** tab, then open **System equipment → Rooftop unit** in the tree (the **+** opens a group).',
        'Find the **Rooftop unit** with **1,600 CFM** and **4 ton** (Carrier 48FC*M05). Drag it onto the left third of the room.',
        'While you drag, a note at the cursor says what the drop will do.',
      ],
      after: [
        { kind: 'p', text: 'To compare products first, open **Library** (top centre): **Space equipment**, **System equipment** and **Ducts** show each product on the plan and in 3D, and **System templates** shows the layout of each. To place your own products, see the guide **Use your own data** (the **Import** button above the Catalogue tree takes you there).' },
      ],
    },
    {
      id: 'pregenerated',
      title: 'Choose a pregenerated system',
      intro: 'When you drop a unit, the app asks how to place it.',
      image: '12-place-menu.webp',
      alt: 'The placement menu for the rooftop unit',
      callouts: [
        'Choose **Pregenerated system: Rooftop unit, ducted supply and return**. You get the unit, 6 supply diffusers and 3 return grilles sized to its 1,600 CFM, the ducts that join them, and its control sensors (see **Controls**).',
        'Or choose **… only, in a new system** to lay out every diffuser and duct yourself.',
      ],
    },
    {
      id: 'system',
      title: 'Name the system',
      intro: 'The new system is selected, so the right panel shows it. The app names a new system by what it does and the spaces it serves, here **Heating and cooling · Open office**, and keeps that name up to date until you type your own.',
      image: '13-system.webp',
      alt: 'The placed rooftop system',
      callouts: [
        'Change **Name** to "Office RTU".',
        'The rooftop unit. Its symbol is its true-size outline with the parts inside it, in the order the air meets them: filter (zigzag), cooling coil (diagonal, −), burner (flame), fan, and the condenser fans along the side. Arrowheads show where air goes in and out, in the colour of that air.',
        'A supply diffuser: blue, supply air.',
        'A return grille: orange, return air. Drag diffusers and grilles to spread them evenly; their ducts follow.',
      ],
      after: [{ kind: 'p', text: 'Every unit is drawn this way: a make-up air unit has no condenser, an energy recovery unit has its crossed core, a hood its filters, a fan its wheel. Zoomed out, the smaller parts drop away and the outline and main parts stay.' }, { kind: 'p', text: 'Ducts are coloured by the air they carry: **blue supply**, **orange return**, **green outdoor air in** and **brown air out**. The key is at the bottom right of the canvas.' }],
    },
    {
      id: 'outdoor-air',
      title: 'Set the fresh (outdoor) air',
      intro: 'Codes require a minimum of fresh air for the people and the floor area.',
      image: '14-outdoor-air.webp',
      alt: 'The rooftop unit selected, with its outdoor air setting',
      callouts: [
        'Click the rooftop unit on the plan. The right panel shows the unit.',
        '**Supply airflow** is the unit’s total airflow, 1,600 CFM. Leave it.',
        'Set **Minimum outdoor air** to **300 CFM** and press Enter.',
      ],
      after: [
        {
          kind: 'table',
          head: ['ASHRAE 62.1 / IMC office rates', 'CFM'],
          rows: [
            ['People: 5 CFM × 15', '75'],
            ['Floor: 0.06 CFM/ft² × 2,400 ft²', '144'],
            ['Total, ÷ 0.8 for ceiling supply in heating', '274 → **300**'],
          ],
        },
        {
          kind: 'p',
          text: 'You don’t have to work this out by hand: **Check** does it for every space, and the **Ventilation** table in **Schedule** shows the numbers. Both use these rates for the space’s **Use**.',
        },
        {
          kind: 'p',
          text: '**Why 4 tons?** The room needs about 2.75 tons and the 300 CFM of outdoor air about one more. The unit’s gas heat (110 kBtu/h input, about 88 kBtu/h output) covers the room’s 32,300 Btu/h plus warming the outdoor air (about 24,000 Btu/h).',
        },
      ],
    },
    {
      id: 'tree',
      title: 'Find things by their tag',
      intro: 'Every unit, diffuser and grille gets a tag, as on a drawing: RTU-1, SD-1, RG-1. The plan, the 3D view and the Systems tree all use it.',
      image: '14b-tree.webp',
      alt: 'A supply diffuser selected on the plan and in the Systems tree',
      callouts: [
        'Click a diffuser on the plan. Its label is its tag.',
        'The left panel’s **Project** tab opens the tree to the same diffuser, scrolls to it and highlights it. With a row selected by the keyboard, the arrow keys move through the tree.',
        'The tree lists each system by the air it moves (supply, return, outdoor air, exhaust), then by room. Each row shows its symbol, tag, what it is and its airflow.',
        'Each air has its ducts folded into one group, such as **Supply ducts**. Open it to see each run by what it serves, with its size in inches. Every duct is listed once, here. **Equipment** and **Ducts** at the top of the tree show only one kind; **All** shows both.',
        'To rename an item, change **Tag** in the right panel. New items get the next free number.',
      ],
      after: [{ kind: 'p', text: 'A red **!** on a system, air group or duct row means a clash; **Check** lists it. Anything that belongs to no system is listed under **Not in a system** at the bottom of the tree.' }],
    },
    {
      id: 'branch',
      title: 'Optional: branch a duct to a new diffuser',
      intro: 'You can build pieces yourself. Anything you drop joins the right system on its own.',
      image: '15-branch.webp',
      alt: 'Dragging a duct onto an existing supply duct',
      callouts: [
        'Drag **Supply diffuser, 24 × 24 in** (under **Space equipment → Air terminal**) into the room. While you drag, the note says **"Joins Office RTU"**: it becomes part of your system.',
        'Drag **G90 galvanized single-wall round spiral** (under **Ducts**) onto a blue **supply** duct. The note says **"Branch off Office RTU · supply"**.',
      ],
      after: [
        {
          kind: 'list',
          items: [
            'Let go: a branch starts there, with the same air, duct type and size.',
            'Click along the route you want, then click the new diffuser. The duct connects and the run ends.',
            'Press **Esc** to stop at any time.',
            'Also: right-click any duct and choose **Draw branch**, then click the duct where the branch should start.',
          ],
        },
        {
          kind: 'p',
          text: '**Check** may list the new diffuser, for example while it has no duct, or because the diffusers now add up to more than the unit’s 1,600 CFM. Click the issue to see what to change (such as the diffusers’ **Terminal airflow**), or press **Undo** to take the diffuser out. The next sections continue without it.',
        },
      ],
    },
  ],
};
