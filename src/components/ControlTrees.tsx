'use client';

/** The Controls phase in the sidebar: the points of a project by system and unit, and the Catalogue of controls. */
import { useEffect } from 'react';
import { catalogToken } from '@/domain/catalogDrag';
import { getProduct } from '@/domain/catalog';
import { matchesSearch } from '@/domain/catalogSearch';
import { CONTROL_CATALOG, CONTROL_GROUPS, controlSearchText } from '@/domain/controlCatalog';
import { pointsList, type PointRow } from '@/domain/controls';
import { systemOutline } from '@/domain/systemTree';
import { equipmentTag } from '@/domain/tags';
import type { Project, Selection } from '@/domain/types';
import { Branch, CATALOG_KEY } from './catalogTrees';
import { ControlPicture, PointPicture } from './ControlPictures';
import { TREE_H, TREE_W } from './itemSymbols';
import { LineIcon } from './LineIcon';
import { TreeNode, useExpanded } from './TreeNode';
import { ProductSymbol } from './unitSymbols';

export function ControlCatalogTree({ query }: { query: string }) {
  const tree = useExpanded(CATALOG_KEY);
  const all = query.trim() !== '';
  const groups = CONTROL_GROUPS.map(group => ({ group, items: CONTROL_CATALOG.filter(item => item.group === group && matchesSearch(query, controlSearchText(item))) })).filter(({ items }) => items.length > 0);
  if (groups.length === 0) return <p className="panel-empty">Nothing in Controls matches.</p>;
  return (
    <>
      <ul className="tn-tree">
        {groups.map(({ group, items }) => (
          <Branch key={group} id={`controls:${group}`} label={group} count={items.length} icon={<ControlPicture product={items[0]} />} tree={tree} all={all}>
            {items.map(item => (
              <TreeNode
                key={item.id}
                dragId={catalogToken({ kind: 'control', id: item.id })}
                title={`${item.name}. ${item.note}`}
                content={
                  <>
                    <ControlPicture product={item} />
                    <span className="tree-label">{item.name}</span>
                  </>
                }
              />
            ))}
          </Branch>
        ))}
      </ul>
      <p className="panel-note">Drag a room sensor into a space, a duct sensor onto a duct or a unit, and a valve onto a unit with a piped coil.</p>
    </>
  );
}

const selected = (row: PointRow, selection: Selection) =>
  selection.kind === 'point' ? row.pointId === selection.id : selection.kind === 'section' && row.selection.kind === 'section' && !row.pointId && row.selection.equipmentId === selection.equipmentId && row.selection.id === selection.id;

/** Every point, by system and then by unit. A row selects the sensor, or the unit's section it is part of. */
export function PointsTree({ project, rows, selection, onSelect, onContextMenu }: { project: Project; rows: readonly PointRow[]; selection: Selection; onSelect: (selection: Selection) => void; onContextMenu: (selection: Selection, x: number, y: number) => void }) {
  const tree = useExpanded(`hvac-tree-controls:${project.id}`);
  const { open } = tree;
  const chosen = rows.find(row => selected(row, selection));
  const keyOf = (row: PointRow) => (row.systemId && project.systems.some(system => system.id === row.systemId) ? row.systemId : 'none');
  // Selecting a point on the canvas opens the branches above it.
  useEffect(() => {
    if (chosen) open([`system:${keyOf(chosen)}`, `unit:${keyOf(chosen)}:${chosen.equipmentId ?? 'none'}`]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen?.tag, chosen?.pointId, chosen?.equipmentId]);
  const order = [...systemOutline(project).flatMap(node => (node.selection?.kind === 'system' ? [node.selection.id] : [])), 'none'];
  const groups = order.map(id => ({ id, system: project.systems.find(item => item.id === id), mine: rows.filter(row => keyOf(row) === id) })).filter(group => group.mine.length > 0);
  const row = (point: PointRow, index: number) => (
    <TreeNode
      key={point.pointId ?? `${point.equipmentId}:${point.tag}:${point.device}:${index}`}
      active={selected(point, selection)}
      title={`${point.tag} · ${point.device} · ${point.location} · ${point.io}`}
      onSelect={() => onSelect(point.selection)}
      onMenu={point.pointId ? event => onContextMenu(point.selection, event.clientX, event.clientY) : undefined}
      content={
        <>
          <PointPicture row={point} />
          <span className="tree-label is-point">
            <span>{point.tag}</span>
            <small>{point.pointId ? `${point.device} · ${point.location}` : point.device}</small>
          </span>
          <span className="tree-meta">{point.io}</span>
        </>
      }
    />
  );
  return (
    <ul className="tn-tree">
      {groups.map(({ id, system, mine }) => {
        const key = `system:${id}`;
        const closed = tree.closed(key);
        const name = system?.name ?? 'Not tied to a unit';
        const units = [...new Set(mine.map(point => point.equipmentId))];
        return (
          <TreeNode
            key={key}
            collapsed={closed}
            toggleLabel={`${closed ? 'Expand' : 'Collapse'} ${name}`}
            title={name}
            onToggle={() => tree.toggle(key)}
            onSelect={() => tree.toggle(key)}
            content={
              <>
                <LineIcon name="controls" />
                <span className="tree-label">{name}</span>
                <span className="tree-meta">{mine.length}</span>
              </>
            }
          >
            {units.map(unitId => {
              const item = project.equipment.find(entry => entry.id === unitId);
              const product = item && getProduct(item.catalogId);
              const points = mine.filter(point => point.equipmentId === unitId);
              if (!item) return points.map(row);
              const unitKey = `unit:${id}:${unitId}`;
              const shut = tree.closed(unitKey);
              return (
                <TreeNode
                  key={unitKey}
                  collapsed={shut}
                  toggleLabel={`${shut ? 'Expand' : 'Collapse'} ${equipmentTag(item)}`}
                  title={product?.name}
                  onToggle={() => tree.toggle(unitKey)}
                  onSelect={() => tree.toggle(unitKey)}
                  content={
                    <>
                      {product && <ProductSymbol product={product} item={item} w={TREE_W} h={TREE_H} />}
                      <strong>
                        <span>{equipmentTag(item)}</span>
                      </strong>
                      <span className="tree-meta">{points.length}</span>
                    </>
                  }
                >
                  {points.map(row)}
                </TreeNode>
              );
            })}
          </TreeNode>
        );
      })}
    </ul>
  );
}

/** How many of each kind of point: AI 6 · AO 4. */
export function ioCounts(rows: ReturnType<typeof pointsList>): string {
  return (['AI', 'AO', 'DI', 'DO'] as const).flatMap(io => {
    const count = rows.filter(row => row.io === io).length;
    return count > 0 ? [`${io} ${count}`] : [];
  }).join(' · ');
}
