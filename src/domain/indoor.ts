/** How each space is kept: heated and cooled, a cold room, or neither. Temperatures °C. */
import { isColdUse } from './spaceUses';
import { siteOf } from './climate';
import type { IndoorKind, Project, Room, WindowShade } from './types';

/** 35 °F: a walk-in cooler. A freezer has its own temperature typed in. */
export const COLD_ROOM_C = (35 - 32) / 1.8;

export const INDOOR_KIND_LABEL: Record<IndoorKind, string> = {
  conditioned: 'Heated and cooled',
  unconditioned: 'Not heated or cooled',
  cold: 'Cold room',
};

export const SHADE_LABEL: Record<WindowShade, string> = {
  'blinds-light': 'Blinds, light',
  'blinds-dark': 'Blinds, dark',
  'roller-light': 'Roller shade, light',
  'roller-dark': 'Roller shade, dark',
  drapes: 'Drapes',
};

export function usualIndoorKind(room: Pick<Room, 'use'>): IndoorKind {
  return isColdUse(room.use) ? 'cold' : 'conditioned';
}

export function indoorKind(room: Pick<Room, 'use' | 'indoor'>): IndoorKind {
  return room.indoor?.kind ?? usualIndoorKind(room);
}

/** What the space is kept at. A space that is not heated or cooled drifts: its figure here is only where to start. */
export function indoorTemps(project: Pick<Project, 'site'>, room: Pick<Room, 'use' | 'indoor'>): { kind: IndoorKind; coolC: number; heatC: number } {
  const kind = indoorKind(room);
  const site = siteOf(project);
  if (kind === 'cold') {
    const cold = room.indoor?.coolC ?? COLD_ROOM_C;
    return { kind, coolC: cold, heatC: cold };
  }
  if (kind === 'unconditioned') return { kind, coolC: site.indoorCoolC, heatC: site.indoorHeatC };
  return { kind, coolC: room.indoor?.coolC ?? site.indoorCoolC, heatC: room.indoor?.heatC ?? site.indoorHeatC };
}
