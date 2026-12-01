/** Small line icons for the phases and for the branches of the Catalogue. Drawn in a 24×24 box, in the text's colour. */
import type { BuildStep } from '@/domain/checks';

const PATH = {
  /** A plan: rooms with a door. */
  spaces: 'M3.5 4.5h17v15h-17z M12.5 4.5v6.5 M12.5 15v4.5 M12.5 11h8 M3.5 13.5h4',
  /** A sofa. */
  fixtures: 'M5.5 11V7.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2V11 M3.5 11.5a1.8 1.8 0 0 1 3.6 0V14h9.8v-2.5a1.8 1.8 0 0 1 3.6 0v6h-17z M6 17.5v2 M18 17.5v2',
  /** Heat: a person and the warmth they give off. */
  loads: 'M9 8.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z M4.5 20v-5.2a4.5 4.5 0 0 1 9 0V20 M17 8c1.4 1.2-1.2 2.4 0 4s1.2 2.6 0 4 M20.5 6.5c1.4 1.5-1.2 3 0 5s1.2 3.4 0 5',
  /** A unit, its duct and an outlet. */
  systems: 'M3.5 5h7.5v8H3.5z M7.25 9m-1.9 0a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0 M11 7.5h8v6.5 M11 10.5h5v3.5 M14.2 14h6.6v2.5h-6.6z M15.5 19v1.5 M17.5 19v1.5 M19.5 19v1.5',
  /** A wall thermostat with its dial, and the wire to it. */
  controls: 'M12 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M12 10.5l3-3 M12 17.5v3.5 M7.5 10.5a4.5 4.5 0 0 1 2-3.7 M16.5 10.5h-.01',
  check: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8 12.2l2.8 2.8 5.2-5.6',
  walls: 'M3.5 6h17v12h-17z M3.5 10h17 M3.5 14h17 M9 6v4 M15 6v4 M6 10v4 M12 10v4 M18 10v4 M9 14v4 M15 14v4',
  openings: 'M3 20h4 M17 20h4 M7 20V4 M7 4a16 16 0 0 1 10 16',
  door: 'M6.5 20.5V3.5h11v17 M4 20.5h16 M14.5 12v1',
  window: 'M4.5 4.5h15v15h-15z M12 4.5v15 M4.5 12h15',
  floors: 'M3.5 12.5l8.5-5 8.5 5-8.5 5z M3.5 12.5v3l8.5 5 8.5-5v-3',
  ceilings: 'M3.5 5h17 M3.5 9h17 M7 5v4 M12 5v4 M17 5v4 M6 9v11 M18 9v11',
  roofs: 'M3 12.5L12 5l9 7.5 M5.5 11v9h13v-9',
  areas: 'M3.5 7l6-2.5 5 2 6-2.5v13l-6 2.5-5-2-6 2.5z M9.5 4.5v13 M14.5 6.5v13',
  objects: 'M12 20.5v-6 M12 14.5a5 5 0 0 1-4.6-7A4.8 4.8 0 0 1 12 3.5a4.8 4.8 0 0 1 4.6 4 5 5 0 0 1-4.6 7z M7.5 20.5h9',
  templates: 'M3.5 4.5h7v6h-7z M13.5 4.5h7v6h-7z M8.5 14h7v6h-7z M7 10.5V12h10v-1.5 M12 12v2',
  /** Moving air. */
  air: 'M3.5 9h10.5a2.6 2.6 0 1 0-2.6-2.6 M3.5 13h14a2.6 2.6 0 1 1-2.6 2.6 M3.5 17h7',
  ducts: 'M3.5 8h9a3 3 0 0 1 3 3v9 M3.5 15h4a1.5 1.5 0 0 1 1.5 1.5V20 M3.5 6.5v10 M7.5 20h9.5 M14 4.5h6.5v5H14z',
  'space-equipment': 'M6 4h12v4l3 5v3H3v-3l3-5z M6 8h12 M3 13h18 M8 19v1.5 M12 19v1.5 M16 19v1.5',
  'system-equipment': 'M3.5 6.5h17v11h-17z M3.5 17.5V20 M20.5 17.5V20 M9 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M15 10h3 M15 12h3 M15 14h3',
  /** A list to tick off. */
  list: 'M4 6.5l1.2 1.2L7.5 5.4 M4 12.5l1.2 1.2 2.3-2.3 M4 18.5l1.2 1.2 2.3-2.3 M11 6.5h9.5 M11 12.5h9.5 M11 18.5h9.5',
} as const;

export type LineIconName = keyof typeof PATH;

export function LineIcon({ name }: { name: LineIconName }) {
  return (
    <svg className="line-icon" data-icon={name} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATH[name]} />
    </svg>
  );
}

/** Each phase has the same sign wherever it is named. */
export function PhaseIcon({ phase }: { phase: BuildStep }) {
  return <LineIcon name={phase} />;
}
