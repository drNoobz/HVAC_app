'use client';

/**
 * Sensors and valves on the plan, as ISA-5.1 bubbles: room sensors on their wall, duct sensors on their duct, and, in
 * Controls and Check, what is inside a unit in a row beside it. A dashed line ties a point to the unit it is for.
 */
import { equipmentSizeM, getProduct } from '@/domain/catalog';
import type { BuildStep } from '@/domain/checks';
import { pointName } from '@/domain/controlCatalog';
import { ductPointAt, onRoomWall, pointUnit, roomPointAt } from '@/domain/controlDrops';
import { VALVE_LABEL } from '@/domain/controls';
import { footprintHalfExtents } from '@/domain/projectOps';
import { equipmentTag } from '@/domain/tags';
import { ink, PLAN_COLOR } from '@/domain/theme';
import type { ControlPoint, EditorTool, PlacedEquipment, Project, Selection } from '@/domain/types';
import { MARK_COLOR } from '@/domain/walls';
import { InstrumentBubble, UprightText, Valve } from './hvacSymbols';

interface Spot {
  x: number;
  y: number;
}

export function ControlMarks({
  project,
  step,
  open,
  selection,
  tool,
  fontM,
  onSelect,
  onContextMenu,
}: {
  project: Project;
  step: BuildStep;
  /** Its internals are drawn, sensors and valves with them. */
  open: (item: PlacedEquipment) => boolean;
  selection: Selection;
  tool: EditorTool;
  fontM: number;
  onSelect: (selection: Selection) => void;
  onContextMenu: (selection: Selection, x: number, y: number) => void;
}) {
  const points = project.controlPoints ?? [];
  // Zoomed out, it stays a mark in its space: no more than 0.8 m across.
  const r = Math.min(fontM * 0.95, 0.4);
  const working = step === 'controls' || step === 'check';
  const unitPicked = selection.kind === 'equipment' ? selection.id : selection.kind === 'section' || selection.kind === 'unit-duct' ? selection.equipmentId : null;
  const press = (next: Selection) => ({
    role: 'button',
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation();
      if (tool.kind === 'select') onSelect(next);
    },
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onContextMenu(next, event.clientX, event.clientY);
    },
  });
  const bubble = (point: ControlPoint, at: Spot, from: Spot | null, moves: boolean) => {
    const active = selection.kind === 'point' && selection.id === point.id;
    const unit = pointUnit(project, point);
    const lit = active || (!!unit && unit.id === unitPicked);
    const color = ink(lit ? PLAN_COLOR.select : MARK_COLOR.equipment);
    return (
      <g key={point.id}>
        {unit && moves && (lit || step === 'controls') && (
          <line x1={at.x} y1={at.y} x2={unit.xM} y2={unit.yM} stroke={color} strokeWidth={lit ? 1.4 : 0.9} strokeOpacity={lit ? 0.9 : 0.45} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" pointerEvents="none" data-control-line={point.id} />
        )}
        <g data-hit="sensor" data-id={point.id} data-moves={moves ? '' : undefined} aria-label={`Sensor ${point.tag}`} style={{ cursor: 'pointer' }} {...press({ kind: 'point', id: point.id })}>
          <title>{`${point.tag} · ${pointName(point)}${unit ? ` · ${equipmentTag(unit)}` : ''}`}</title>
          {from && <line x1={from.x} y1={from.y} x2={at.x} y2={at.y} stroke={color} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
          {from && <circle cx={from.x} cy={from.y} r={r * 0.22} fill={color} />}
          <InstrumentBubble x={at.x} y={at.y} r={r} sensor={point.sensor} tag={point.tag} color={lit ? PLAN_COLOR.select : MARK_COLOR.equipment} strokeWidth={active ? 2.25 : 1.2} />
        </g>
      </g>
    );
  };
  return (
    <g>
      {points.map(point => {
        if (point.location.kind === 'room') {
          const { roomId } = point.location;
          const room = project.rooms.find(item => item.id === roomId);
          const at = roomPointAt(project, point);
          if (!room || !at) return null;
          const wall = point.location.xM != null ? onRoomWall(room, at, 0.25).yawDeg : null;
          if (wall == null) return bubble(point, { x: at.xM, y: at.yM }, null, true);
          const turn = (wall * Math.PI) / 180;
          return bubble(point, { x: at.xM - Math.sin(turn) * r * 1.5, y: at.yM + Math.cos(turn) * r * 1.5 }, { x: at.xM, y: at.yM }, true);
        }
        if (point.location.kind === 'duct') {
          const at = ductPointAt(project, point);
          return at && bubble(point, { x: at.xM, y: at.yM + r * 2 }, { x: at.xM, y: at.yM }, true);
        }
        return null;
      })}
      {working &&
        project.equipment.map(item => {
          const inside = points.filter(point => point.location.kind === 'station' && point.location.equipmentId === item.id);
          const valves = (item.sections ?? []).flatMap(section => (section.valves ?? []).map(valve => ({ valve, section })));
          const picked = selection.kind === 'section' && selection.equipmentId === item.id;
          if (inside.length + valves.length === 0 || open(item) || picked) return null;
          const product = getProduct(item.catalogId);
          const size = equipmentSizeM(product);
          const { hy } = footprintHalfExtents(size.lengthM, size.widthM, item.yawDeg);
          const step = r * 2.3;
          const y = item.yM + hy + r * 1.5;
          const x0 = item.xM - ((inside.length + valves.length - 1) * step) / 2;
          const color = ink(unitPicked === item.id ? PLAN_COLOR.select : MARK_COLOR.equipment);
          return (
            <g key={item.id}>
              <line x1={item.xM} y1={item.yM + hy} x2={item.xM} y2={y - r} stroke={color} strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              {inside.map((point, index) => bubble(point, { x: x0 + index * step, y }, null, false))}
              {valves.map(({ valve, section }, index) => {
                const x = x0 + (inside.length + index) * step;
                return (
                  <g key={valve.id} data-hit="sensor" aria-label={`Valve ${valve.tag}`} style={{ cursor: 'pointer' }} {...press({ kind: 'section', equipmentId: item.id, id: section.id })}>
                    <title>{`${valve.tag} · ${VALVE_LABEL[valve.kind]} · ${equipmentTag(item)}`}</title>
                    <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx={r * 0.3} fill={PLAN_COLOR.halo} stroke={color} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
                    <Valve x={x - r * 0.25} y={y + r * 0.25} size={r * 0.42} kind={valve.kind} color={unitPicked === item.id ? PLAN_COLOR.select : MARK_COLOR.equipment} />
                    <UprightText x={x} y={y - r * 0.6} size={r * 0.46} color={color}>
                      {valve.tag}
                    </UprightText>
                  </g>
                );
              })}
            </g>
          );
        })}
    </g>
  );
}
