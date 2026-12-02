/**
 * When a space is in use, and what stays on outside those hours. The usual hours go by the use's group; a space or a
 * single load can have its own. Inside the hours everything counts in full, as design loads do. Planning values.
 */
import type { LoadCategory } from './loadCatalog';
import { SPACE_USE_GROUPS } from './spaceUses';
import type { Project, Room, UseHours } from './types';

export const ALL_DAY: UseHours = { from: 0, to: 24 };

const GROUP_HOURS: Record<string, UseHours> = {
  office: { from: 8, to: 18 },
  retail: { from: 9, to: 21 },
  food: { from: 10, to: 22 },
  education: { from: 8, to: 16 },
  assembly: { from: 9, to: 22 },
  lodging: ALL_DAY,
  industrial: { from: 7, to: 18 },
};

const COOKING_HOURS: UseHours = { from: 8, to: 23 };

/** Left on outside the hours, as a share. Refrigeration never stops. */
const LEFT_ON: Record<LoadCategory, number> = { people: 0, cooking: 0, warewashing: 0, refrigeration: 1, lighting: 0.1, plug: 0.3, fixtures: 0 };

const USE_GROUP = new Map(SPACE_USE_GROUPS.flatMap(group => group.uses.map(use => [use.name, { group: group.id, use }] as const)));

export function isAllDay(hours: UseHours): boolean {
  return hours.from === hours.to || (hours.from === 0 && hours.to === 24);
}

/** A corridor or a restroom is in use while the rest of the building is. */
function buildingHours(project: Pick<Project, 'rooms'>): UseHours {
  const known = project.rooms.flatMap(room => room.hours ?? ownHours(room.use) ?? []);
  if (known.length === 0) return GROUP_HOURS.office;
  if (known.some(hours => isAllDay(hours) || hours.from > hours.to)) return ALL_DAY;
  return { from: Math.min(...known.map(hours => hours.from)), to: Math.max(...known.map(hours => hours.to)) };
}

function ownHours(use: string): UseHours | null {
  const known = USE_GROUP.get(use);
  if (!known || known.use.cold) return null;
  if (known.use.cooking || known.use.name === 'Prep' || known.use.name === 'Dish') return COOKING_HOURS;
  return GROUP_HOURS[known.group] ?? null;
}

/** The hours its use has when none are set. */
export function usualHours(project: Pick<Project, 'rooms'>, room: Pick<Room, 'use'>): UseHours {
  return ownHours(room.use) ?? buildingHours(project);
}

export function hoursOf(project: Pick<Project, 'rooms'>, room: Pick<Room, 'use' | 'hours'>): UseHours {
  return room.hours ?? usualHours(project, room);
}

export function inHours(hours: UseHours, clockHour: number): boolean {
  if (isAllDay(hours)) return true;
  const h = clockHour % 24;
  return hours.from < hours.to ? h >= hours.from && h < hours.to : h >= hours.from || h < hours.to;
}

/** Share of a load that is on at a clock hour. A load with hours of its own is off outside them. */
export function shareOn(category: LoadCategory, loadHours: UseHours | undefined, roomHours: UseHours, clockHour: number): number {
  if (loadHours) return inHours(loadHours, clockHour) ? 1 : 0;
  return inHours(roomHours, clockHour) ? 1 : LEFT_ON[category];
}

/** "8 am", "noon", "10:30 pm". */
export function clockLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const minutes = Math.round((h - Math.floor(h)) * 60);
  if (minutes === 0 && h === 12) return 'noon';
  if (minutes === 0 && h === 0) return 'midnight';
  const whole = Math.floor(h);
  return `${whole % 12 === 0 ? 12 : whole % 12}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''} ${whole < 12 ? 'am' : 'pm'}`;
}

export function hoursLabel(hours: UseHours): string {
  return isAllDay(hours) ? 'All day' : `${clockLabel(hours.from)} to ${clockLabel(hours.to)}`;
}
