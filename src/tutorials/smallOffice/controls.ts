import type { TutorialSection } from '../types';

export const CONTROLS: TutorialSection = {
  id: 'controls',
  title: 'Controls',
  summary: 'See the points of the rooftop unit, and drag in sensors.',
  minutes: 4,
  steps: [
    {
      id: 'points',
      title: 'See what controls the unit',
      intro: 'The Controls phase shows the sensors, the valves and the points: everything a controller reads or switches. Rooms, loads and equipment recede.',
      image: '15a-points.webp',
      alt: 'The Controls phase with the points of the rooftop unit',
      callouts: [
        'Click phase **Controls**. The number beside it is how many points the project has.',
        'The **Project** tab lists them by system and unit. Dampers and fans bring their own points. The letters on the right say what kind: **AI** and **DI** are read, **AO** and **DO** are sent.',
        'The thermostat, **T-1**. It came with the rooftop unit. A dashed line joins a sensor to its unit.',
        'The supply-air temperature sensor, **SAT**, inside the unit.',
      ],
      after: [
        { kind: 'note', text: 'Sensors, valves and points are placeholders for planning: no product is chosen, no sequence runs, and a controls engineer confirms the list.' },
      ],
    },
    {
      id: 'room-sensor',
      title: 'Drag a sensor into the room',
      image: '15b-room-sensor.webp',
      alt: 'Dragging a CO2 sensor to a wall of the office',
      callouts: [
        'Click the **Catalogue** tab. **Room sensors** go in spaces, **Duct and unit sensors** on ducts or units, and **Valves** on units with a piped coil.',
        'Drag **CO₂ sensor** into the office, beside a wall.',
        'The note says which space and which unit it will be for. Let go: it turns to the wall and gets the next free tag, **CO2-1**.',
      ],
      after: [
        { kind: 'p', text: 'A CO₂ sensor is for demand-controlled ventilation, where the outdoor air follows the people in the room. Drag a room sensor to move it, also into another space. Its unit is set under **For unit** on the right.' },
      ],
    },
    {
      id: 'duct-sensor',
      title: 'Put a smoke detector on the return duct',
      image: '15c-duct-sensor.webp',
      alt: 'A duct smoke detector on the return duct, selected',
      callouts: [
        'Drag **Duct smoke detector** onto an orange **return** duct. Drop it on a unit instead to place it in the unit’s airstream.',
        'It sits on the duct and follows it when the duct moves. Drag it to slide it along.',
        'The right panel shows what it is and where. **Reads** changes what it measures, and **Remove sensor** takes it out (or press Delete).',
      ],
      after: [
        { kind: 'p', text: 'Whether a detector is required, and where, is a code question: confirm it for the project.' },
        { kind: 'p', text: 'Valves go on coils piped to a plant loop, or on a refrigerant coil. This rooftop unit has neither, so a valve dropped on it says why it can’t go there.' },
        { kind: 'p', text: '**Check** asks for a thermostat or temperature sensor on every unit that heats or cools, and a control valve on every water coil. The **Schedule** lists all points in one table.' },
      ],
    },
  ],
};
