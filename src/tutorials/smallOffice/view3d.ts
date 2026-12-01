import type { TutorialSection } from '../types';

export const VIEW_3D: TutorialSection = {
  id: '3d',
  title: '3D view',
  summary: 'See the project in 3D, look through walls, add the surroundings, run it and walk inside.',
  minutes: 6,
  steps: [
    {
      id: '3d',
      title: 'See it in 3D',
      image: '17-3d.webp',
      alt: 'The 3D view',
      callouts: ['Click **3D** at the top of the canvas to see the building, the loads, the equipment and the ducts in their air colours. Click **Plan** to go back.'],
      after: [
        {
          kind: 'list',
          items: [
            'Drag to orbit, right-drag to pan, scroll to zoom toward the pointer. **Fit** frames the whole project again.',
            'Click anything to select it, as on the plan. Layers outside the current phase recede, and a click goes through them to what is behind.',
            'Walls, floors and roofs show the materials of the constructions you picked: brick, block, metal, carpet, tile, roof membrane. Wall tops and roof edges keep the plan’s colours, and a surface with no construction stays plain. Doors stand open the way the plan shows. It is a picture of the assembly, not a finish schedule.',
            'Units, fans and hoods are drawn as the kind of equipment they are, in their catalogue size: doors, coils, fans and hoods. They are generic shapes, not a manufacturer’s drawing. Diffusers and grilles keep the colour of their air.',
            'Loads look like what they are too: appliances in their own size, with an outline on the floor in their category colour, and people, tables, desks, lights, fixtures and furniture. The plan shows the same things from above, in the same places. The numbers come from the load itself. Click any of them to select the load.',
            'Green arrows show outside air coming in, brown arrows air going out, as on the plan.',
            'Pale chevrons painted on each duct point the way the air flows, like the Flow mark in the air key. Diffusers and grilles hang from the end of their duct.',
          ],
        },
      ],
    },
    {
      id: '3d-graphics',
      title: 'See through walls in 3D',
      image: '17b-3d-graphics.webp',
      alt: 'The Layers menu in the 3D view, with Visibility and graphics',
      callouts: [
        'In 3D, open **Layers**.',
        '**Fade by phase** makes what belongs to other phases recede, as on the plan. **Ghost surfaces** makes walls, floors, ceilings, roofs, doors and windows see-through, so the equipment and ducts inside show. **Realistic materials** draws walls, doors, windows, floors and roofs as their constructions look; off gives plain plan colours. **Shadows** turns the sun shadows on or off. **Sky and horizon** draws a sky behind the project.',
        'Each category has its own tick box to hide it and a **Transparency** slider. **Reset visibility and graphics** puts them all back.',
      ],
    },
    {
      id: 'site',
      title: 'Optional: add the surroundings',
      intro: 'Grass, a street, parking and trees around the building make the 3D view and the walk easier to read. They are drawn only: loads, schedules and checks do not change.',
      image: '17d-site.webp',
      alt: 'The office in 3D with a lawn, a street, parking and trees around it',
      callouts: [
        'Click phase **Spaces** and the **Project** tab.',
        'Under **Site**, click **Default surroundings**. A street runs past the entrance door, with a path to it and a row of parking beside the building. Every item is listed here, grouped by type. **Remove all** takes them away again.',
        'Tick **Site** off in **Layers** to hide everything around the building, on the plan and in 3D.',
      ],
      after: [
        {
          kind: 'list',
          items: [
            'To add your own, open **Catalogue** in Spaces, then **Site areas** (lawn, road, parking, sidewalk, water and more) and **Site objects** (trees, cars, lamps, fences, neighbouring buildings). Drag one onto the plan or the 3D view.',
            'Or click an area in the Catalogue and drag on the plan to draw it. Click an object, then click where each one goes; **Esc** stops.',
            'Click a site item to select it. On the plan, drag it to move it, drag a corner to resize it and the round handle to turn it. Sizes, height and name are in the right panel. A lawn or road moves only once it is selected, so dragging over it still pans.',
            'Right-click a site item for **Duplicate** and **Delete**. Site items can be changed in Spaces and Check; in the other phases they only show.',
            'Sizes and heights are planning assumptions. Heights are kept so that shading can use them later.',
          ],
        },
      ],
    },
    {
      id: 'simulate',
      title: 'See it run',
      intro: 'Simulation sets the 3D view in motion: air moves the way it is planned to, people walk and doors open for them, and cars drive by. It is a picture, not a calculation.',
      image: '17e-simulate.webp',
      alt: 'The office in 3D with air marks in the ducts and rooms, people walking and cars on the street',
      callouts: [
        'In 3D, click **Simulate** at the top of the canvas. Click it again, or the cross, to stop.',
        '**Pause** holds everything still. **½×**, **1×** and **2×** set the pace.',
        'Choose what moves: **Air**, **People** and **Vehicles**. **See inside** makes roofs and ceilings nearly clear.',
      ],
      after: [
        {
          kind: 'list',
          items: [
            'Air marks point the way the air moves, in the colours of the air key: along each duct from its flow direction, from diffusers to grilles across a space, through doors from a space with air to spare to one that is short of it, and in and out of the building. Ducts are see-through so the air shows.',
            'In a duct, faster marks mean faster air. In a space, more marks mean more airflow. Nothing is solved: paths across a space are drawn from the planned airflows and the balance of each space, and speeds are for show.',
            'Standing staff move about their space; seated people and tables of guests stay put. Passers-by, visitors and the cars on the street are scenery: they are not in the loads. Cars need a road in **Site**.',
            'It keeps running while you walk, and while you edit. Nothing it moves is saved in the project.',
          ],
        },
      ],
    },
    {
      id: 'walk',
      title: 'Walk inside',
      image: '17c-walk.webp',
      alt: 'Walking inside the office in the 3D view',
      callouts: [
        'In 3D, click **Walk** at the top of the canvas. Press **W A S D** to walk and move the mouse to look around; the cursor is hidden while you walk. Hold **Shift** to go faster. **C** shows or hides the ceilings, **F** switches full view on or off. Press **Esc** to leave and go back to the view you had.',
        'The map shows where you are and which way you face.',
        'The name of the space you are in.',
      ],
      after: [
        {
          kind: 'list',
          items: [
            'The walk starts in the space you selected, or at the way in when nothing is selected. Or right-click a space, on the plan or in the tree, and choose **Walk in here**.',
            'Walls and windows stop you; doors and openings let you through, outside too, where you can walk on the site. People, furniture and equipment do not stop you; cars, fences, hedges, tree trunks and neighbouring buildings do. A space with no door can only be entered with **Walk in here**.',
            'The arrow keys work too: up and down walk, left and right turn.',
            'Start **Simulate** first to walk among moving people and air.',
            'For the walk to fill the screen from the start, click the corners button next to **Walk**.',
            'Ducts run hidden above a hung ceiling, with the diffusers set in it. A space has one when its **Ceiling** construction has an acoustic tile or gypsum layer. This office has a bare roof, so its ducts show, as they would. Press **C**, or untick **Ceilings** in **Layers**, to see the ducts above a ceiling.',
            'The height of a hung ceiling is drawn just under the ducts, and hoods are drawn at their usual height over the cooking line. Both are only for the picture; the space keeps its own height.',
          ],
        },
      ],
    },
  ],
};
