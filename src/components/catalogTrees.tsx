'use client';

/** The Spaces and Loads catalogues, and the loads of a project by space: the same trees as the Systems phase has. */
import { useEffect, useRef, type ReactNode } from 'react';
import { catalogToken } from '@/domain/catalogDrag';
import { getLoadProduct, LOAD_CATEGORY_LABEL, LOAD_CATEGORY_ORDER, loadGroups, type LoadCategory, type LoadProduct } from '@/domain/loadCatalog';
import { loadGains, loadHeat, loadLabel, loadSpec, roomLoads, sumLoads } from '@/domain/loads';
import { buildOutdoor, OUTDOOR_CATALOG, type OutdoorGroup, type OutdoorProduct } from '@/domain/outdoor';
import { wash } from '@/domain/theme';
import type { EditorTool, LoadItem, Project, Selection } from '@/domain/types';
import { formatPower } from '@/domain/units';
import { roomFill, WALL_TYPES } from '@/domain/walls';
import { LoadIcon } from './LoadIcon';
import { LoadItemPicture, LoadPicture, OpeningPicture, OutdoorPicture, WallPicture } from './itemSymbols';
import { TreeNode, useExpanded } from './TreeNode';

const CATALOG_KEY = 'hvac-tree-catalog';

/** A branch of a catalogue: its sign if it has one, its name, and how many it holds. */
function Branch({ id, label, count, icon, tree, all, children }: { id: string; label: string; count: number; icon?: ReactNode; tree: ReturnType<typeof useExpanded>; all: boolean; children: ReactNode }) {
  return (
    <TreeNode
      collapsed={!all && tree.closed(id)}
      toggleLabel={label}
      onToggle={() => tree.toggle(id)}
      onSelect={() => tree.toggle(id)}
      content={
        <>
          {icon}
          <span className="tree-label">{label}</span>
          <span className="tree-meta">{count}</span>
        </>
      }
    >
      {children}
    </TreeNode>
  );
}

const loadRow = (product: LoadProduct, meta: string | null, title: string) => (
  <TreeNode
    key={product.id}
    dragId={catalogToken({ kind: 'load', id: product.id })}
    title={title}
    onSelect={() => undefined}
    content={
      <>
        <LoadPicture product={product} />
        <span className="tree-label">{product.name}</span>
        {meta && <span className="tree-meta">{meta}</span>}
      </>
    }
  />
);

/** Spaces: walls, openings, fixtures and furniture, and what stands on the site. */
export function SpaceCatalogTree({ query, tool, onArmOutdoor }: { query: string; tool: EditorTool; onArmOutdoor: (kind: string) => void }) {
  const tree = useExpanded(CATALOG_KEY);
  const needle = query.trim().toLowerCase();
  const all = needle !== '';
  const walls = WALL_TYPES.filter(type => `${type.label} ${type.detail}`.toLowerCase().includes(needle));
  const openings = (['door', 'window'] as const).filter(kind => kind.includes(needle));
  const fixtures = loadGroups('fixtures')
    .map(({ group, items }) => ({ group, items: items.filter(item => `${item.name} ${group} fixture furniture`.toLowerCase().includes(needle)) }))
    .filter(({ items }) => items.length > 0);
  const site = (group: OutdoorGroup) => OUTDOOR_CATALOG.filter(item => item.group === group && `${item.name} ${item.hint} site`.toLowerCase().includes(needle));
  const siteRow = (item: OutdoorProduct) => {
    const shown = buildOutdoor(item.id, { xM: 0, yM: 0 }, { id: item.id });
    return (
      <TreeNode
        key={item.id}
        active={tool.kind === 'outdoor' && tool.outdoorId === item.id}
        dragId={catalogToken({ kind: 'outdoor', id: item.id })}
        title={item.form === 'area' ? `${item.hint}. Drag it in, or click it and draw on the plan.` : `${item.hint}. Drag it in, or click it and click where it goes.`}
        onSelect={() => onArmOutdoor(item.id)}
        content={
          <>
            {shown && <OutdoorPicture item={shown} />}
            <span className="tree-label">{item.name}</span>
            <span className="tree-meta">{item.hint}</span>
          </>
        }
      />
    );
  };
  const areas = site('area');
  const objects = site('object');
  const fixtureCount = fixtures.reduce((sum, { items }) => sum + items.length, 0);
  if (walls.length + openings.length + fixtureCount + areas.length + objects.length === 0) return <p className="panel-empty">Nothing matches.</p>;
  return (
    <>
      <ul className="tn-tree">
        {walls.length > 0 && (
          <Branch id="space:walls" label="Walls" count={walls.length} tree={tree} all={all}>
            {walls.map(type => (
              <TreeNode
                key={type.id}
                dragId={catalogToken({ kind: 'wall', id: type.id })}
                title={type.detail}
                onSelect={() => undefined}
                content={
                  <>
                    <WallPicture id={type.id} assemblyId={type.assemblyId} />
                    <span className="tree-label">{type.label}</span>
                  </>
                }
              />
            ))}
          </Branch>
        )}
        {openings.length > 0 && (
          <Branch id="space:openings" label="Openings" count={openings.length} tree={tree} all={all}>
            {openings.map(kind => (
              <TreeNode
                key={kind}
                dragId={catalogToken({ kind: 'opening', opening: kind })}
                title="Drag onto a wall"
                onSelect={() => undefined}
                content={
                  <>
                    <OpeningPicture kind={kind} />
                    <span className="tree-label">{kind === 'door' ? 'Door' : 'Window'}</span>
                  </>
                }
              />
            ))}
          </Branch>
        )}
        {fixtureCount > 0 && (
          <Branch id="space:fixtures" label={LOAD_CATEGORY_LABEL.fixtures} count={fixtureCount} tree={tree} all={all}>
            {fixtures.map(({ group, items }) => (
              <Branch key={group} id={`space:fixtures:${group}`} label={group} count={items.length} tree={tree} all={all}>
                {items.map(item => loadRow(item, null, `${item.name}. ${item.note}`))}
              </Branch>
            ))}
          </Branch>
        )}
        {areas.length > 0 && (
          <Branch id="space:areas" label="Site areas" count={areas.length} tree={tree} all={all}>
            {areas.map(siteRow)}
          </Branch>
        )}
        {objects.length > 0 && (
          <Branch id="space:objects" label="Site objects" count={objects.length} tree={tree} all={all}>
            {objects.map(siteRow)}
          </Branch>
        )}
      </ul>
      <p className="panel-note">Drag a wall type, door, or window onto a wall, and fixtures and furniture into a space: they have no heat gain, and toilets, sinks and shelves turn their backs to a wall they are dropped beside. Site items: drag them in, or click one and place it. Sizes and heights are planning assumptions.</p>
    </>
  );
}

/** Loads, by what they are and where the source lists them. */
export function LoadCatalogTree({ query, category, units }: { query: string; category: LoadCategory | 'all'; units: Project['units'] }) {
  const tree = useExpanded(CATALOG_KEY);
  const needle = query.trim().toLowerCase();
  const all = needle !== '';
  const { open } = tree;
  // Picking a category opens it and its groups.
  useEffect(() => {
    if (category !== 'all') open([`load:${category}`, ...loadGroups(category).map(({ group }) => `load:${category}:${group}`)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);
  const sections = (category === 'all' ? LOAD_CATEGORY_ORDER : [category])
    .map(id => ({
      id,
      groups: loadGroups(id)
        .map(group => ({ ...group, items: group.items.filter(item => !needle || `${item.name} ${item.group}`.toLowerCase().includes(needle)) }))
        .filter(group => group.items.length > 0),
    }))
    .filter(section => section.groups.length > 0);
  if (sections.length === 0) return <p className="panel-empty">No loads match.</p>;
  return (
    <ul className="tn-tree">
      {sections.map(({ id, groups }) => (
        <Branch key={id} id={`load:${id}`} label={LOAD_CATEGORY_LABEL[id]} count={groups.reduce((sum, group) => sum + group.items.length, 0)} tree={tree} all={all}>
          {groups.map(({ group, items }) => (
            <Branch key={group} id={`load:${id}:${group}`} label={group} count={items.length} icon={<LoadIcon category={id} />} tree={tree} all={all}>
              {items.map(item => loadRow(item, loadHeat(item, units), `${item.name}. ${loadSpec(item, units)}. ${item.source}`))}
            </Branch>
          ))}
        </Branch>
      ))}
    </ul>
  );
}

/** A project's loads: each space, then each kind of load in it. A lone load of its kind needs no branch of its own. */
export function LoadsTree({ project, selection, onSelect, onContextMenu }: { project: Project; selection: Selection; onSelect: (selection: Selection) => void; onContextMenu: (selection: Selection, x: number, y: number) => void }) {
  const tree = useExpanded(`hvac-tree-loads:${project.id}`);
  const chosen = selection.kind === 'load' ? (project.loads ?? []).find(item => item.id === selection.id) : undefined;
  const chosenCategory = chosen ? getLoadProduct(chosen.loadId)?.category : undefined;
  /** The unit is on every load's own row. */
  const shortPower = (watts: number) => formatPower(watts, project.units).replace(/ \S+$/, '');
  const { open } = tree;
  const first = useRef(true);
  // Selecting a load on the canvas opens the branches above it.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (chosen?.roomId) open([`room:${chosen.roomId}`, `room:${chosen.roomId}:${chosenCategory}`]);
    else if (selection.kind === 'room') open([`room:${selection.id}`]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen?.id, chosen?.roomId, chosenCategory, selection.kind === 'room' ? selection.id : null]);
  const row = (item: LoadItem) => {
    const product = getLoadProduct(item.loadId);
    const gains = loadGains(project, item);
    return (
      <TreeNode
        key={item.id}
        active={chosen?.id === item.id}
        onSelect={() => onSelect({ kind: 'load', id: item.id })}
        onMenu={event => onContextMenu({ kind: 'load', id: item.id }, event.clientX, event.clientY)}
        content={
          <>
            {product ? <LoadItemPicture item={item} w={24} h={18} /> : <i className="load-dot" />}
            <span className="tree-label">{loadLabel(item, product)}</span>
            {item.override && <span className="pick-tag">{item.override.source === 'manufacturer' ? 'Mfr' : 'Manual'}</span>}
            {gains && product?.category !== 'fixtures' && <span className="tree-meta">{formatPower(gains.sensibleW + gains.latentW, project.units)}</span>}
          </>
        }
      />
    );
  };
  return (
    <ul className="tn-tree">
      {project.rooms.map(room => {
        const items = roomLoads(project, room.id);
        const totals = sumLoads(project, items);
        const key = `room:${room.id}`;
        const closed = tree.closed(key);
        const known = LOAD_CATEGORY_ORDER.map(id => ({ id, mine: items.filter(item => getLoadProduct(item.loadId)?.category === id) })).filter(({ mine }) => mine.length > 0);
        const missing = items.filter(item => !getLoadProduct(item.loadId));
        const name = room.name || 'Space';
        return (
          <TreeNode
            key={room.id}
            active={selection.kind === 'room' && selection.id === room.id}
            collapsed={closed}
            toggleLabel={`${closed ? 'Expand' : 'Collapse'} ${name}`}
            title={totals.count ? `${name}: ${formatPower(totals.sensibleW, project.units)} sensible, ${formatPower(totals.latentW, project.units)} latent` : name}
            onToggle={() => tree.toggle(key)}
            onSelect={() => onSelect({ kind: 'room', id: room.id })}
            onMenu={event => onContextMenu({ kind: 'room', id: room.id }, event.clientX, event.clientY)}
            content={
              <>
                <strong>
                  <i className="room-dot" style={{ background: wash(roomFill(room.use)) }} />
                  <span>{name}</span>
                </strong>
                <span className="tree-meta">{totals.count ? `${shortPower(totals.sensibleW)} S · ${shortPower(totals.latentW)} L` : 'No loads'}</span>
              </>
            }
          >
            {items.length === 0 && <li className="tree-empty">No loads. Drag one in from the Catalogue.</li>}
            {known.map(({ id, mine }) =>
              mine.length === 1 ? (
                row(mine[0])
              ) : (
                <TreeNode
                  key={id}
                  collapsed={tree.closed(`${key}:${id}`)}
                  toggleLabel={`${tree.closed(`${key}:${id}`) ? 'Expand' : 'Collapse'} ${LOAD_CATEGORY_LABEL[id]} in ${name}`}
                  onToggle={() => tree.toggle(`${key}:${id}`)}
                  onSelect={() => tree.toggle(`${key}:${id}`)}
                  content={
                    <>
                      <LoadIcon category={id} />
                      <span className="tree-label">{LOAD_CATEGORY_LABEL[id]}</span>
                      <span className="tree-meta">{mine.length}</span>
                    </>
                  }
                >
                  {mine.map(row)}
                </TreeNode>
              ),
            )}
            {missing.map(row)}
          </TreeNode>
        );
      })}
    </ul>
  );
}
