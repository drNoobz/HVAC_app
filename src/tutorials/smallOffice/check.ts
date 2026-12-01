import type { TutorialSection } from '../types';

export const CHECK: TutorialSection = {
  id: 'check',
  title: 'Check',
  summary: 'See what is missing or clashes, and fix it.',
  minutes: 2,
  steps: [
    {
      id: 'check',
      title: 'Check your work',
      image: '16-check.webp',
      alt: 'The Check phase',
      callouts: [
        'Click phase **Check**. When everything is in order, it says **OK**.',
        'Otherwise the left panel lists what is missing or inconsistent, for example a wall without construction, missing climate data, a unit with no thermostat, or two ducts that clash where they cross at the same height. Click an issue to jump to it on the plan, fix it, and watch the count go down.',
        '**Air balance**: the outdoor air that comes in, the exhaust that goes out, and whether the building is positive (more in than out), which is what you want.',
      ],
      after: [
        { kind: 'p', text: 'A clash is also marked with a red **!** on the plan and in 3D; click it to select the duct. Its issue has a **Hop under** button that drops the smaller duct under the other where they cross.' },
        {
          kind: 'table',
          head: ['Check also compares', 'With'],
          rows: [
            ['Outdoor air of each space and unit', 'ASHRAE 62.1 / IMC rates for its use, people and area'],
            ['Exhaust of kitchens and restrooms', 'The rate for the use, or for each toilet'],
            ['Heating and cooling of each unit', 'The design loads of its spaces and its outdoor air'],
            ['Exhaust outlets', '10 ft from outdoor-air intakes'],
            ['Ducts in rooms', '6 ft 8 in of headroom'],
          ],
        },
        { kind: 'p', text: 'These are planning checks with typical rates. They don’t replace the code your building falls under.' },
      ],
    },
  ],
};
