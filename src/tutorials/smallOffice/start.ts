import type { TutorialSection } from '../types';

export const START: TutorialSection = {
  id: 'start',
  title: 'Getting started',
  summary: 'Start a blank project, learn the parts of the workspace and set up the project.',
  minutes: 4,
  intro: [
    {
      kind: 'p',
      text: 'This guide assumes you have never used the app. You will build one open-plan office, **60 × 40 ft (2,400 ft²) for 15 people**, heated, cooled and ventilated by one packaged **rooftop unit (RTU)**.',
    },
    {
      kind: 'p',
      text: 'Each picture has **orange numbered markers**. The numbered list under it says what to do at each marker, in order. When a number appears twice, both places belong to the same action, for example a catalogue item and where it lands on the plan.',
    },
    {
      kind: 'note',
      text: 'Every number the app gives (airflows, capacities, loads) is a **planning value**, not a final design. Confirm equipment and code requirements with a mechanical engineer before construction.',
    },
  ],
  steps: [
    {
      id: 'start',
      title: 'Start a blank project',
      intro: 'The start page is the first thing you see. It lists the ways to begin, and your saved projects.',
      image: '01-start.webp',
      alt: 'The start page with Blank project marked',
      callouts: [
        'Click **Blank project**. The app opens an empty workspace.',
        'Projects you create are listed here. Click one to open it again later. Its **⋯** duplicates it, saves it to a file or deletes it.',
      ],
      after: [
        { kind: 'p', text: 'Your work **saves automatically** in this browser. If it ever can’t, a message says so. To keep a copy somewhere else, see **Keep your projects safe** at the end of this guide.' },
        { kind: 'p', text: 'The **Full-service restaurant** card builds a complete example project. Open it later to see what a finished project looks like.' },
      ],
    },
    {
      id: 'workspace',
      title: 'Find your way around',
      intro: 'Every project uses the same workspace. Take a moment to learn its parts.',
      image: '02-workspace.webp',
      alt: 'The empty workspace with its main areas marked',
      callouts: [
        '**Phase bar.** You work through the phases from left to right: **Spaces** (rooms and walls), **Loads** (what heats the rooms), **Systems** (equipment and ducts), **Controls** (sensors and valves) and **Check** (what is missing). **+ Fixtures** adds an optional phase for toilets, furniture and decor. The number beside each phase is how many items it has.',
        '**Left panel.** **Project** lists what is in your project. **Catalogue** lists what you can drag onto the plan. Click a Catalogue item to see its pictures and figures on the right; drag it to use it. In both, each row has a picture of how the plan draws it. Both are trees: the **+** opens a group. They change with the phase. Drag the panel’s right edge to make it wider.',
        '**Canvas.** The floor plan. Everything happens here: drag items onto it, click to select, drag to move. Scroll or pinch to zoom; drag empty space to pan.',
        '**Right panel.** The settings of whatever is selected, or the Catalogue item you clicked. Equipment, ducts, loads, furniture and site items show how they look on the plan (**2D**) and in the 3D view (**3D**). Nothing selected shows the project.',
        '**Undo and Redo** (or Ctrl/Cmd + Z; while you type in a field, that undoes the typing). Press **Esc** at any time to stop the tool you are using.',
        '**Settings**, at the bottom left: the units of new projects, and a light or dark theme.',
        '**Help**, at the top right of every screen: these guides, a search over all of them, and what to do when something goes wrong. It opens where you left off.',
      ],
      after: [
        { kind: 'p', text: '**Search.** **Find in this project**, on top of the Project tab, finds anything in any phase by name, tag, kind, space or system (try **SD-1** or a space’s name); click a result to select it. The Catalogue’s search knows short forms such as **RTU**, **MAU**, **AHU** and **ERV**, and points to the phase that has an item when this one has not.' },
      ],
    },
    {
      id: 'project',
      title: 'Name the project',
      intro: 'With nothing selected, the right panel shows the project.',
      image: '03-project.webp',
      alt: 'Project settings in the right panel',
      callouts: [
        'Type a **Name**, for example "Small office". **Location** is a label for now.',
        'Leave **Building type** on **Commercial**.',
        'Set **Construction** to **Steel frame, brick or panel cladding**: how the shell is built. The floors, walls and ceilings that fit it are suggested first later on. Leave it **Not set** if you don\'t know yet.',
        'Pick your **Display units**: **IP (ft, CFM, Btu/h)** or **SI (m, L/s, kW)**. This guide uses IP.',
      ],
      after: [
        { kind: 'p', text: '**North** sets which way the plan faces. Walls are named by compass from it: an outside wall is the **North wall**, **East wall** and so on, and a wall shared with another space is named after it, such as **Wall to Corridor**. Change North and every wall is renamed. This guide keeps north at the top of the plan.' },
        { kind: 'p', text: 'To get back here later, click an empty part of the canvas, or use **⋯ → Project settings** at the top right.' },
      ],
    },
  ],
};
