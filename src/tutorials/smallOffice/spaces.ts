import type { TutorialSection } from '../types';

export const SPACES: TutorialSection = {
  id: 'spaces',
  title: 'Spaces',
  summary: 'Add a room, say what it is used for and how it is built, and give it walls, a door and windows.',
  minutes: 5,
  steps: [
    {
      id: 'space',
      title: 'Add the office space',
      intro: 'Offices are usually planned at 150–175 ft² per person, including desks, aisles and a meeting corner. 15 people × 160 ft² ≈ 2,400 ft², so the office is 60 × 40 ft.',
      image: '04-add-space.webp',
      alt: 'The Add space by size form',
      callouts: [
        'Phase **Spaces** and the **Project** tab are selected. Click **+ By size**.',
        'Enter **Length X 60**, **Width Y 40** and **Height Z 10** (feet).',
        'Click **Add space**. The room appears on the canvas.',
      ],
      after: [
        { kind: 'p', text: 'Prefer to draw? Click **+ Draw** and drag a rectangle on the canvas instead. Its size shows as you drag and steps by 3 in (5 cm in a metric project). You can type exact sizes afterwards in the right panel. For a room that is not a rectangle, draw its walls one after another and end where you began. It takes doors and windows on all its walls, slanted ones too.' },
      ],
    },
    {
      id: 'space-settings',
      title: 'Describe the space',
      intro: 'The new room is selected, so the right panel shows its settings.',
      image: '05-space-settings.webp',
      alt: 'The space selected, with its settings in the right panel',
      callouts: [
        'Change **Name** to "Open office".',
        'Set **Use** to **Office**, in the **Office** group. Uses are grouped by kind of building (office, retail, food, education, assembly, lodging and healthcare, industrial, shared spaces). Wet rooms such as restrooms and cold rooms such as walk-ins also change what is suggested below.',
        '**People for ventilation** is the number Check uses for outdoor air. Leave it: the grey number is the usual one for the use, and the people you place in **Loads** take over. Type one when the space must be ventilated for more people than that, such as every seat of a dining room.',
        'Set **Floor** to "Slab on grade 4 in, carpet". Floors, walls and ceilings are named by how they are built and grouped by construction class. The **Suggested** group at the top fits where the surface sits (ground floor, top floor, outside or shared wall) and the project\'s **Construction**; hover a field to see why.',
        '**Floor finish** now reads **Carpet**. Change it to tile, vinyl, hardwood or bare concrete at any time; the floor under it stays the same.',
        'Set **Ceiling** to "Exposed roof deck, membrane on R-30 polyiso", for a single-storey building with no dropped ceiling.',
        'The room on the plan, with its size. Drag a wall to resize the room, or drag the room to move it.',
      ],
    },
    {
      id: 'walls',
      title: 'Walls, a door and windows',
      intro: 'Walls tell the app how much heat passes through the outside of the building.',
      image: '06-walls.webp',
      alt: 'The Spaces catalogue and a room with walls, a door and windows',
      callouts: [
        'Click the **Catalogue** tab, and open **Walls** and **Openings** with the **+**.',
        'Drag **Exterior wall** onto each of the four walls of the room. Drop it right on the wall line. A painted wall changes colour.',
        'Drag a **Door** onto the **South wall** (the bottom of the plan): the entrance.',
        'Drag a **Window** onto the **North wall** (the top of the plan). Do it twice for two windows.',
        'The door on the plan. Click any door or window to drag it along its wall or change its size.',
      ],
      after: [{ kind: 'p', text: 'The Catalogue also has more walls, doors and windows by construction, and **Floors**, **Ceilings** and **Roofs** by family: drag one of those into a space. Dropping a window or door on one that is there swaps its construction.' }, { kind: 'p', text: 'You can also right-click a wall and choose **Add door** or **Add window**: it goes where you clicked, or into the nearest gap. The same two buttons are under **Openings** when a wall is selected. Between two spaces, one door serves both: move it, change it or remove it from either side.' }, { kind: 'p', text: 'If you drop off a wall, a short message at the cursor says **"Drop on a wall"**. Try again closer to the line.' }],
    },
  ],
};
