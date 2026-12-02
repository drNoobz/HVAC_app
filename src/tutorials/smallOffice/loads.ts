import type { TutorialSection } from '../types';

export const LOADS: TutorialSection = {
  id: 'loads',
  title: 'Loads',
  summary: 'People, lights, computers and the climate, and what the room needs because of them.',
  minutes: 8,
  steps: [
    {
      id: 'people',
      title: 'Add the people',
      intro: 'Loads are what heat and humidify the room from the inside: people, lights and equipment.',
      image: '07-people.webp',
      alt: 'The Loads catalogue with an office people load placed',
      callouts: [
        'Click phase **Loads**.',
        'In the **Catalogue** tab, click the **People** chip. It opens every group of people; the heat beside each is sensible and latent together.',
        'Drag **Moderately active office work** into the room.',
        'In the right panel, set **People** to **15** and press Enter.',
        '**Type** changes the activity level if your office is busier or quieter.',
        '**Seating** is how people sit: desks, tables of four or two, booths, a bar counter, waiting benches, auditorium rows, or standing. **Automatic** goes by the space’s use.',
        '**Clothing** is what they wear: everyday, service staff, kitchen uniform, office, or work gear. **Automatic** goes by the space’s use too.',
      ],
      after: [
        { kind: 'p', text: 'Seating and clothing only change the drawing, on the plan and in 3D, not the heat gain.' },
        { kind: 'p', text: 'A large people load is spread out for you, with ways between the tables and clear of the doors. To put each table, booth, bar or bench where you want it, use one load for each (for example **People** 4, **Tables of four**): drag it to move it and drag the handle to turn it. A load of one standing person, such as a bartender or a host, stands exactly where you drop it.' },
      ],
    },
    {
      id: 'lights',
      title: 'Lights and computers',
      image: '08-lights.webp',
      alt: 'The Lighting chip, the lights on the plan and the Lights settings',
      callouts: [
        'Click the **Lighting** chip.',
        'Drag **Office, 13.9 m² or less** into the room. It covers the whole room, and the plan shows the lights spread over it.',
        'Click **Office and plug loads**, then drag **Office, medium, 100% laptop docking** into the room (or **100% desktop** if staff use desktop PCs).',
        'Click any light to select the lighting load. **Lights** picks panels, pendants or round lights; **Columns** and **Rows** set how many. Leave them empty for an automatic layout.',
        'Drag a single light to move it. **Put moved lights back** undoes that for the whole room.',
      ],
      after: [
        {
          kind: 'p',
          text: 'The lights only show where the lighting is: the heat comes from the watts per area, so more lights mean fewer watts each, not more heat. The lighting entry is written for small private offices, so it is a little higher than an open-plan allowance and errs on the safe side. If you know the installed lighting watts, choose **Manual** in the right panel and enter them.',
        },
        { kind: 'p', text: 'With these three loads, the room gives off about **13,500 Btu/h sensible** and **3,000 Btu/h latent** (moisture) heat.' },
      ],
    },
    {
      id: 'climate',
      title: 'Set the climate',
      intro: 'The app needs local weather to work out the heat coming through walls, windows and the roof.',
      image: '09-climate.webp',
      alt: 'The site climate panel',
      callouts: [
        'In phase **Loads**, on the **Project** tab, click **Site climate**. Once the climate is set, this row shows the station name and design temperatures instead.',
        'Easiest: **Import** the weather file for the station nearest your site. Free `.ddy` design-day files are published for thousands of stations by EnergyPlus and climate.onebuilding.org.',
        'Or type the **Station** name and the location by hand …',
        '… and the design-day temperatures. The table below has example values.',
      ],
      after: [
        { kind: 'p', text: 'Example values for Chicago O\'Hare:' },
        {
          kind: 'table',
          head: ['Field', 'Value'],
          rows: [
            ['Latitude / Longitude', '41.98 / −87.92'],
            ['Time zone / Elevation', '−6 / 659 ft'],
            ['Heating dry bulb (99.6%)', '−4 °F'],
            ['Cooling dry bulb (0.4%) / Coincident wet bulb', '91.9 °F / 74.7 °F'],
            ['Daily range', '18.9 °F'],
            ['taub / taud', '0.455 / 2.05'],
            ['Infiltration default', '0.25 ACH'],
          ],
        },
      ],
    },
    {
      id: 'design-loads',
      title: 'Read the heating and cooling needs',
      image: '10-design-loads.webp',
      alt: 'Design loads at the bottom of the climate panel, with the space listed under them',
      callouts: [
        'Once nothing is "still needed", **Design loads** shows what the spaces need together. For the Chicago example: about **24,400 Btu/h sensible + 5,600 Btu/h latent** for cooling, highest in July at 3 pm, and **32,300 Btu/h** for heating.',
        'Each space is listed under it with its own total. Click **Open office** to see where its load comes from.',
      ],
      after: [
        {
          kind: 'p',
          text: 'Heat soaks into floors, walls and furniture and comes out later, so a room’s cooling peaks after the sun and the people do. The app works this out hour by hour from the layers of each wall, roof and floor (the radiant time series method of ASHRAE Fundamentals, Ch. 18). Each space takes its own worst hour; the building’s is usually lower than the sum. Every number is a planning estimate.',
        },
        {
          kind: 'p',
          text: 'A space facing south can need more cooling in autumn, when the sun is low. Under **Solar**, **Other months** takes the design day of other months; a `.ddy` file fills them in for you. **Method** lists what the calculation assumes.',
        },
        {
          kind: 'p',
          text: 'The **Project** tab lists the loads the same way as the other phases: each space with its sensible (S) and latent (L) heat, then each kind of load in it. Open a space with the **+**, click a load to select it, or right-click it for more. Click a load on the plan and the tree opens to it.',
        },
        {
          kind: 'p',
          text: 'These are the spaces alone. The outdoor air you bring in (set in **Systems**) adds roughly another ton of cooling, so this office needs a unit of about **4 tons**. Once the unit is placed, the line under **Design loads** says how much its outdoor air adds.',
        },
      ],
    },
    {
      id: 'space-load',
      title: 'Set how a space is used',
      intro: 'A space’s load depends on how warm it is kept and when people are in it. The usual values come from its **Use**; change them where yours differ.',
      image: '10a-space-load.webp',
      alt: 'A space’s Conditions and its design load with the hour-by-hour chart',
      callouts: [
        '**Kept** says whether the space is heated and cooled, a cold room, or neither. **Cooled to** and **Heated to** are empty until you type your own; then they replace the targets under Climate for this space.',
        '**Hours of use**: people, lights and equipment count in full in these hours. Outside them most lights and equipment are off. An office is usually used from 8 am to 6 pm. **Air leakage** is the outdoor air that leaks in, in air changes per hour.',
        'The chart is the space’s cooling through the design day, hour by hour. Its worst hour is darker; point at a bar to read an hour.',
        '**What the cooling is made of** splits the worst hour into walls, roof, windows, sun, people, lights and the rest.',
      ],
      after: [
        { kind: 'p', text: 'Clicking a space opens it in **Spaces**, where its conditions are set. A load can have its own **Hours on** as well, for a fryer used only at lunch, say. A window can have an **Inside shade** (blinds, roller shades or drapes), which keeps out part of the sun.' },
        { kind: 'p', text: 'A space that is not heated or cooled has no load of its own. It finds its own temperature, which the spaces beside it count. A cold room counts apart from the building, as refrigeration.' },
      ],
    },
  ],
};
