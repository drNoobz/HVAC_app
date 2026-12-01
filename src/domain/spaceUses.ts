/**
 * Space uses for the Use picker, grouped the way ASHRAE 62.1 Table 6-1 and IMC Table 403.3.1.1 group occupancy
 * categories, so the list covers every building type and not only restaurants.
 *
 * Names are short and plain; the restaurant names (Dining, Hot line, Walk-in…) are kept exactly, because saved
 * projects and the templates use them. Each use carries the few facts the app reads today:
 * - occupied: people are expected, so Check asks for occupants;
 * - wet: tile floor and a washable ceiling are suggested;
 * - cold: insulated panels are suggested.
 * - cooking: Check asks for a hood;
 * - air: the outdoor air and exhaust Check and the Schedule compare with what is placed (src/domain/ventilation.ts).
 */
import type { BuildingType } from './types';

/** CFM, as the tables give them: ASHRAE 62.1 Table 6-1 outdoor air, and Table 6-2 / IMC Table 403.3.1.1 exhaust. */
export interface SpaceAir {
  perPerson?: number;
  perFt2?: number;
  /** People per 1,000 ft², for a space whose number is not known. */
  per1000?: number;
  exhaustPerFt2?: number;
  exhaustPerToilet?: number;
}

const air = (perPerson: number, perFt2: number, per1000: number, exhaust: Pick<SpaceAir, 'exhaustPerFt2' | 'exhaustPerToilet'> = {}): SpaceAir => ({ perPerson, perFt2, per1000, ...exhaust });

export interface SpaceUse {
  name: string;
  occupied?: boolean;
  wet?: boolean;
  cold?: boolean;
  /** Cooking happens here, so Check asks for a hood. */
  cooking?: boolean;
  /** Ventilation it asks for (planning values). Missing: none of its own. */
  air?: SpaceAir;
  /** Plan fill. Missing uses the group's. */
  fill?: string;
}

export interface SpaceUseGroup {
  id: string;
  label: string;
  /** Plan fill for uses in this group that have none of their own. */
  fill: string;
  uses: SpaceUse[];
}

export const SPACE_USE_GROUPS: SpaceUseGroup[] = [
  {
    id: 'office',
    label: 'Office',
    fill: '#d9e7dc',
    uses: [
      { name: 'Office', occupied: true, air: air(5, 0.06, 5) },
      { name: 'Conference room', occupied: true, air: air(5, 0.06, 50) },
      { name: 'Reception', occupied: true, air: air(5, 0.06, 30) },
      { name: 'Break room', occupied: true, air: air(5, 0.12, 50) },
      { name: 'Copy and print', occupied: true, air: air(5, 0.06, 4, { exhaustPerFt2: 0.5 }) },
      { name: 'Server room', fill: '#dfe5ea' },
    ],
  },
  {
    id: 'retail',
    label: 'Retail',
    fill: '#f2dde3',
    uses: [
      { name: 'Sales floor', occupied: true, air: air(7.5, 0.12, 15) },
      { name: 'Checkout', occupied: true, air: air(7.5, 0.12, 15) },
      { name: 'Fitting rooms', occupied: true, air: air(7.5, 0.12, 15) },
      { name: 'Mall common area', occupied: true, air: air(7.5, 0.06, 40) },
      { name: 'Stockroom', fill: '#e5e3d4', air: air(0, 0.12, 0) },
    ],
  },
  {
    id: 'food',
    label: 'Food and beverage',
    fill: '#f3e4c4',
    uses: [
      { name: 'Dining', occupied: true, fill: '#f3e4c4', air: air(7.5, 0.18, 70) },
      { name: 'Bar', occupied: true, fill: '#ead7b4', air: air(7.5, 0.18, 100) },
      { name: 'Cafeteria', occupied: true, fill: '#f3e4c4', air: air(7.5, 0.18, 100) },
      { name: 'Kitchen', cooking: true, occupied: true, wet: true, fill: '#f3cfc2', air: air(7.5, 0.12, 20, { exhaustPerFt2: 0.7 }) },
      { name: 'Hot line', cooking: true, occupied: true, wet: true, fill: '#f0c0ae', air: air(7.5, 0.12, 20, { exhaustPerFt2: 0.7 }) },
      { name: 'Prep', occupied: true, wet: true, fill: '#f6ddd2', air: air(7.5, 0.12, 20) },
      { name: 'Dish', occupied: true, wet: true, fill: '#d5e4ea', air: air(7.5, 0.12, 20) },
      { name: 'Walk-in', cold: true, fill: '#d2e2f2' },
      { name: 'Dry storage', fill: '#e5e3d4', air: air(0, 0.12, 0) },
    ],
  },
  {
    id: 'education',
    label: 'Education',
    fill: '#dbe3f4',
    uses: [
      { name: 'Classroom', occupied: true, air: air(10, 0.12, 35) },
      { name: 'Lecture hall', occupied: true, air: air(7.5, 0.06, 150) },
      { name: 'Science lab', occupied: true, wet: true, air: air(10, 0.18, 25, { exhaustPerFt2: 1 }) },
      { name: 'Library', occupied: true, air: air(5, 0.12, 10) },
      { name: 'Daycare', occupied: true, air: air(10, 0.18, 25) },
    ],
  },
  {
    id: 'assembly',
    label: 'Assembly and recreation',
    fill: '#e9dcf0',
    uses: [
      { name: 'Auditorium', occupied: true, air: air(5, 0.06, 150) },
      { name: 'Cinema', occupied: true, air: air(5, 0.06, 150) },
      { name: 'Lobby', occupied: true, air: air(5, 0.06, 150) },
      { name: 'Gym', occupied: true, air: air(20, 0.18, 7) },
      { name: 'Spectator seating', occupied: true, air: air(7.5, 0.06, 150) },
      { name: 'Place of worship', occupied: true, air: air(5, 0.06, 120) },
      { name: 'Museum or gallery', occupied: true, air: air(7.5, 0.06, 40) },
    ],
  },
  {
    id: 'lodging',
    label: 'Lodging and healthcare',
    fill: '#d8ecec',
    uses: [
      { name: 'Hotel room', occupied: true, air: air(5, 0.06, 10) },
      { name: 'Dormitory', occupied: true, air: air(5, 0.06, 20) },
      { name: 'Exam room', occupied: true, air: air(7.5, 0.12, 20) },
      { name: 'Waiting room', occupied: true, air: air(5, 0.06, 30) },
    ],
  },
  {
    id: 'industrial',
    label: 'Industrial and storage',
    fill: '#e3e1d2',
    uses: [
      { name: 'Manufacturing', occupied: true, air: air(10, 0.18, 7) },
      { name: 'Workshop', occupied: true, air: air(10, 0.18, 20, { exhaustPerFt2: 0.5 }) },
      { name: 'Warehouse', air: air(10, 0.06, 0) },
      { name: 'Loading dock', air: air(10, 0.12, 2) },
      { name: 'Cold storage', cold: true, fill: '#d2e2f2' },
    ],
  },
  {
    id: 'shared',
    label: 'Shared and support',
    fill: '#e6eaec',
    uses: [
      { name: 'Corridor', fill: '#e6eaec', air: air(0, 0.06, 0) },
      { name: 'Vestibule', fill: '#e6eaec' },
      { name: 'Restroom', wet: true, fill: '#e2dff2', air: air(0, 0, 0, { exhaustPerToilet: 50 }) },
      { name: 'Locker and shower', wet: true, fill: '#e2dff2', air: air(0, 0, 0, { exhaustPerFt2: 0.5 }) },
      { name: 'Janitor closet', wet: true, air: air(0, 0, 0, { exhaustPerFt2: 1 }) },
      { name: 'Storage', fill: '#e5e3d4', air: air(0, 0.12, 0) },
      { name: 'Service', fill: '#e6eaec' },
      { name: 'Mechanical room', fill: '#e1e4e8' },
      { name: 'Electrical room', fill: '#e1e4e8' },
      { name: 'Stair', fill: '#e6eaec' },
    ],
  },
];

/** Picker values outside the groups: the first entry for a new room, and a catch-all. */
export const UNASSIGNED_USE = 'Unassigned';
export const OTHER_USE = 'Other';

const BY_NAME = new Map(SPACE_USE_GROUPS.flatMap(group => group.uses.map(use => [use.name, { use, group }] as const)));

export function findSpaceUse(name: string): SpaceUse | undefined {
  return BY_NAME.get(name)?.use;
}

export function isOccupiedUse(name: string): boolean {
  return Boolean(findSpaceUse(name)?.occupied);
}

export function isWetUse(name: string): boolean {
  return Boolean(findSpaceUse(name)?.wet);
}

export function isColdUse(name: string): boolean {
  return Boolean(findSpaceUse(name)?.cold);
}

/** Plan fill for a use: its own, else its group's. Unknown uses get a neutral grey-blue. */
export function spaceUseFill(name: string): string {
  const hit = BY_NAME.get(name);
  return hit ? (hit.use.fill ?? hit.group.fill) : '#e4ebf0';
}

const GROUP_FIRST: Partial<Record<BuildingType, string>> = { restaurant: 'food', commercial: 'office' };

/** Groups in picker order: the one that matches the project's building type first. */
export function spaceUseGroupsFor(buildingType: BuildingType): SpaceUseGroup[] {
  const first = GROUP_FIRST[buildingType];
  if (!first) return SPACE_USE_GROUPS;
  return [...SPACE_USE_GROUPS.filter(group => group.id === first), ...SPACE_USE_GROUPS.filter(group => group.id !== first)];
}

export function isCookingUse(name: string): boolean {
  return Boolean(findSpaceUse(name)?.cooking);
}
