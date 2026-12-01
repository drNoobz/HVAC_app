'use client';

/** The Spaces and Loads catalogues, and the loads of a project by space: the same trees as the Systems phase has. */
import { useEffect, type ReactNode } from 'react';
import { catalogToken } from '@/domain/catalogDrag';
import { loadSearchText, matchesSearch, outdoorSearchText } from '@/domain/catalogSearch';
import type { AssemblyCategory, ConstructionAssembly } from '@/domain/constructionLibrary';
import { getLoadProduct, isFixtureLoad, LOAD_CATEGORY_LABEL, LOAD_CATEGORY_ORDER, loadGroups, type LoadCategory, type LoadProduct } from '@/domain/loadCatalog';
import { loadGains, loadHeat, loadLabel, loadSpec, roomLoads, sumLoads } from '@/domain/loads';
import { byFamily, plainOpenings, shelf, showsBuiltin, wallTypes, type CatalogSource } from '@/domain/spaceShelves';
import { buildOutdoor, OUTDOOR_CATALOG, type OutdoorGroup, type OutdoorProduct } from '@/domain/outdoor';
import type { EditorTool, LoadItem, Project, Selection } from '@/domain/types';
import { formatPower } from '@/domain/units';
import { LineIcon, type LineIconName } from './LineIcon';
import { LoadIcon } from './LoadIcon';
import { LoadItemPicture, LoadPicture, OpeningPicture, OutdoorPicture, RoomPicture, TREE_H, TREE_W, WallPicture } from './itemSymbols';
import { StackPicture } from './StackPictures';
import { TreeNode, useExpanded } from './TreeNode';
import { useItemDatabases } from './useItemDatabases';

export const CATALOG_KEY = 'hvac-tree-catalog';

/** A branch of a catalogue: its sign if it has one, its name, and how many it holds. */
export function Branch({ id, label, count, icon, tree, all, children }: { id: string; label: string; count: number; icon?: ReactNode; tree: ReturnType<typeof useExpanded>; all: boolean; children: ReactNode }) {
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
    content={
      <>
        <LoadPicture product={product} />
        <span className="tree-label">{product.name}</span>
        {meta && <span className="tree-meta">{meta}</span>}
      </>
    }
  />
);

const stackToken = (item: ConstructionAssembly): string => {
  if (item.category === 'wall') return catalogToken({ kind: 'wall', id: item.id });
  if (item.category === 'door' || item.category === 'window') return catalogToken({ kind: 'opening', opening: item.category, assemblyId: item.id });
  return catalogToken({ kind: 'stackup', id: item.id });
};

/** One construction. A user's has its database on the second line. */
const stackRow = (item: ConstructionAssembly) => (
  <TreeNode
    key={item.id}
    dragId={stackToken(item)}
    title={[item.name, item.typicalUse, item.database?.name].filter(Boolean).join('. ')}
    content={
      <>
        <StackPicture layers={item.layers} category={item.category} />
        <span className="tree-label">
          <span>{item.name}</span>
          {item.database && <small>{item.database.name}</small>}
        </span>
      </>
    }
  />
);

const SURFACES: readonly { id: string; category: AssemblyCategory; label: string; icon: LineIconName }[] = [
  { id: 'space:floors', category: 'floor', label: 'Floors', icon: 'floors' },
  { id: 'space:ceilings', category: 'ceiling', label: 'Ceilings', icon: 'ceilings' },
  { id: 'space:roofs', category: 'roof', label: 'Roofs', icon: 'roofs' },
];

const FIXTURE_NOTE = 'Drag fixtures and furniture into a space: they have no heat gain, and toilets, sinks and shelves turn their backs to a wall they are dropped beside.';

/** Spaces: walls, openings, floors, ceilings and roofs, fixtures and furniture, and what stands on the site. */
export function SpaceCatalogTree({ query, source, withFixtures, tool, onArmOutdoor }: { query: string; source: CatalogSource; /** Fixtures have no phase of their own. */ withFixtures: boolean; tool: EditorTool; onArmOutdoor: (kind: string) => void }) {
  useItemDatabases();
  const tree = useExpanded(CATALOG_KEY);
  const all = query.trim() !== '';
  const walls = wallTypes(query, source);
  const openings = plainOpenings(query, source);
  const stacks = (category: AssemblyCategory) => {
    const items = shelf(category, query, source);
    return { mine: items.filter(item => item.origin !== 'builtin'), more: items.filter(item => item.origin === 'builtin') };
  };
  const otherWalls = stacks('wall');
  const doors = stacks('door');
  const windows = stacks('window');
  const surfaces = SURFACES.map(surface => ({ ...surface, items: shelf(surface.category, query, source) })).filter(surface => surface.items.length > 0);
  const wallCount = walls.length + otherWalls.mine.length + otherWalls.more.length;
  const doorCount = doors.mine.length + doors.more.length;
  const windowCount = windows.mine.length + windows.more.length;
  const openingCount = openings.length + doorCount + windowCount;
  const { open } = tree;
  // Picking one of the user's databases opens what it holds.
  useEffect(() => {
    if (showsBuiltin(source)) return;
    const holds = (category: AssemblyCategory) => shelf(category, '', source).length > 0;
    open([
      ...(holds('wall') ? ['space:walls'] : []),
      ...(holds('door') || holds('window') ? ['space:openings', 'space:doors', 'space:windows'] : []),
      ...SURFACES.filter(surface => holds(surface.category)).flatMap(surface => [surface.id, ...byFamily(shelf(surface.category, '', source)).map(group => `${surface.id}:${group.key}`)]),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  // Fixtures, furniture and site items are built in only.
  const builtin = showsBuiltin(source);
  const fixtures = (builtin && withFixtures ? loadGroups('fixtures') : [])
    .map(({ group, items }) => ({ group, items: items.filter(item => matchesSearch(query, loadSearchText(item))) }))
    .filter(({ items }) => items.length > 0);
  const site = (group: OutdoorGroup) => (builtin ? OUTDOOR_CATALOG : []).filter(item => item.group === group && matchesSearch(query, outdoorSearchText(item)));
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
  if (wallCount + openingCount + surfaces.length + fixtureCount + areas.length + objects.length === 0)
    return <p className="panel-empty">{all ? 'Nothing in Spaces matches.' : 'This database holds nothing for Spaces.'}</p>;
  return (
    <>
      <ul className="tn-tree">
        {wallCount > 0 && (
          <Branch id="space:walls" label="Walls" count={wallCount} icon={<LineIcon name="walls" />} tree={tree} all={all}>
            {walls.map(type => (
              <TreeNode
                key={type.id}
                dragId={catalogToken({ kind: 'wall', id: type.id })}
                title={type.detail}
                content={
                  <>
                    <WallPicture id={type.id} assemblyId={type.assemblyId} />
                    <span className="tree-label">{type.label}</span>
                  </>
                }
              />
            ))}
            {otherWalls.mine.map(stackRow)}
            {otherWalls.more.length > 0 && (
              <Branch id="space:walls:more" label="More walls" count={otherWalls.more.length} icon={<LineIcon name="walls" />} tree={tree} all={all}>
                {otherWalls.more.map(stackRow)}
              </Branch>
            )}
          </Branch>
        )}
        {openingCount > 0 && (
          <Branch id="space:openings" label="Openings" count={openingCount} icon={<LineIcon name="openings" />} tree={tree} all={all}>
            {openings.map(kind => (
              <TreeNode
                key={kind}
                dragId={catalogToken({ kind: 'opening', opening: kind })}
                title="Drag onto a wall"
                content={
                  <>
                    <OpeningPicture kind={kind} />
                    <span className="tree-label">{kind === 'door' ? 'Door' : 'Window'}</span>
                  </>
                }
              />
            ))}
            {doorCount > 0 && (
              <Branch id="space:doors" label="Doors by construction" count={doorCount} icon={<LineIcon name="door" />} tree={tree} all={all}>
                {[...doors.mine, ...doors.more].map(stackRow)}
              </Branch>
            )}
            {windowCount > 0 && (
              <Branch id="space:windows" label="Windows by construction" count={windowCount} icon={<LineIcon name="window" />} tree={tree} all={all}>
                {[...windows.mine, ...windows.more].map(stackRow)}
              </Branch>
            )}
          </Branch>
        )}
        {surfaces.map(surface => (
          <Branch key={surface.id} id={surface.id} label={surface.label} count={surface.items.length} icon={<LineIcon name={surface.icon} />} tree={tree} all={all}>
            {byFamily(surface.items).map(group => (
              <Branch key={group.key} id={`${surface.id}:${group.key}`} label={group.label} count={group.items.length} icon={<StackPicture layers={group.items[0].layers} category={group.items[0].category} />} tree={tree} all={all}>
                {group.items.map(stackRow)}
              </Branch>
            ))}
          </Branch>
        ))}
        {fixtureCount > 0 && (
          <Branch id="space:fixtures" label={LOAD_CATEGORY_LABEL.fixtures} count={fixtureCount} icon={<LineIcon name="fixtures" />} tree={tree} all={all}>
            {fixtures.map(({ group, items }) => (
              <Branch key={group} id={`space:fixtures:${group}`} label={group} count={items.length} icon={<LoadPicture product={items[0]} />} tree={tree} all={all}>
                {items.map(item => loadRow(item, null, `${item.name}. ${item.note}`))}
              </Branch>
            ))}
          </Branch>
        )}
        {areas.length > 0 && (
          <Branch id="space:areas" label="Site areas" count={areas.length} icon={<LineIcon name="areas" />} tree={tree} all={all}>
            {areas.map(siteRow)}
          </Branch>
        )}
        {objects.length > 0 && (
          <Branch id="space:objects" label="Site objects" count={objects.length} icon={<LineIcon name="objects" />} tree={tree} all={all}>
            {objects.map(siteRow)}
          </Branch>
        )}
      </ul>
      <p className="panel-note">Drag a wall, door, or window onto a wall, and a floor, ceiling, or roof into a space.{withFixtures ? ` ${FIXTURE_NOTE}` : ''} Site items: drag them in, or click one and place it. Sizes and heights are planning assumptions.</p>
    </>
  );
}

/** Fixtures and furniture, by where they go. */
export function FixtureCatalogTree({ query }: { query: string }) {
  const tree = useExpanded(CATALOG_KEY);
  const all = query.trim() !== '';
  const groups = loadGroups('fixtures')
    .map(({ group, items }) => ({ group, items: items.filter(item => matchesSearch(query, loadSearchText(item))) }))
    .filter(({ items }) => items.length > 0);
  if (groups.length === 0) return <p className="panel-empty">Nothing in Fixtures matches.</p>;
  return (
    <>
      <ul className="tn-tree">
        {groups.map(({ group, items }) => (
          <Branch key={group} id={`fixtures:${group}`} label={group} count={items.length} icon={<LoadPicture product={items[0]} />} tree={tree} all={all}>
            {items.map(item => loadRow(item, null, `${item.name}. ${item.note}`))}
          </Branch>
        ))}
      </ul>
      <p className="panel-note">{FIXTURE_NOTE} People walk over rugs. Sizes are planning assumptions.</p>
    </>
  );
}

/** Loads, by what they are and where the source lists them. */
export function LoadCatalogTree({ query, category, units, withFixtures }: { query: string; category: LoadCategory | 'all'; units: Project['units']; withFixtures: boolean }) {
  const tree = useExpanded(CATALOG_KEY);
  const all = query.trim() !== '';
  const { open } = tree;
  // Picking a category opens it and its groups.
  useEffect(() => {
    if (category !== 'all') open([`load:${category}`, ...loadGroups(category).map(({ group }) => `load:${category}:${group}`)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);
  const sections = (category === 'all' ? LOAD_CATEGORY_ORDER.filter(id => withFixtures || id !== 'fixtures') : [category])
    .map(id => ({
      id,
      groups: loadGroups(id)
        .map(group => ({ ...group, items: group.items.filter(item => matchesSearch(query, loadSearchText(item))) }))
        .filter(group => group.items.length > 0),
    }))
    .filter(section => section.groups.length > 0)
    // "light" is lighting before it is light work.
    .sort((a, b) => (all ? Number(matchesSearch(query, LOAD_CATEGORY_LABEL[b.id])) - Number(matchesSearch(query, LOAD_CATEGORY_LABEL[a.id])) : 0));
  if (sections.length === 0) return <p className="panel-empty">Nothing in Loads matches.</p>;
  return (
    <ul className="tn-tree">
      {sections.map(({ id, groups }) => (
        <Branch key={id} id={`load:${id}`} label={LOAD_CATEGORY_LABEL[id]} count={groups.reduce((sum, group) => sum + group.items.length, 0)} icon={<LoadIcon category={id} />} tree={tree} all={all}>
          {groups.map(({ group, items }) => (
            <Branch key={group} id={`load:${id}:${group}`} label={group} count={items.length} icon={<LoadPicture product={items[0]} />} tree={tree} all={all}>
              {items.map(item => loadRow(item, loadHeat(item, units), `${item.name}. ${loadSpec(item, units)}. ${item.source}`))}
            </Branch>
          ))}
        </Branch>
      ))}
    </ul>
  );
}

/** A project's loads, or only its fixtures or only what is not one: each space, then each kind in it. A lone load of its kind needs no branch of its own. */
export function LoadsTree({ project, only = 'all', selection, onSelect, onContextMenu }: { project: Project; only?: 'all' | 'fixtures' | 'heat'; selection: Selection; onSelect: (selection: Selection) => void; onContextMenu: (selection: Selection, x: number, y: number) => void }) {
  const tree = useExpanded(`hvac-tree-${only === 'fixtures' ? 'fixtures' : 'loads'}:${project.id}`);
  const chosen = selection.kind === 'load' ? (project.loads ?? []).find(item => item.id === selection.id) : undefined;
  const chosenCategory = chosen ? getLoadProduct(chosen.loadId)?.category : undefined;
  /** The unit is on every load's own row. */
  const shortPower = (watts: number) => formatPower(watts, project.units).replace(/ \S+$/, '');
  const { open } = tree;
  // Selecting a load on the canvas opens the branches above it.
  useEffect(() => {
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
            {product ? <LoadItemPicture item={item} w={TREE_W} h={TREE_H} /> : <i className="load-dot" />}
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
        const items = roomLoads(project, room.id).filter(item => only === 'all' || isFixtureLoad(item.loadId) === (only === 'fixtures'));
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
            title={only === 'fixtures' ? name : totals.count ? `${name}: ${formatPower(totals.sensibleW, project.units)} sensible, ${formatPower(totals.latentW, project.units)} latent` : name}
            onToggle={() => tree.toggle(key)}
            onSelect={() => onSelect({ kind: 'room', id: room.id })}
            onMenu={event => onContextMenu({ kind: 'room', id: room.id }, event.clientX, event.clientY)}
            content={
              <>
                <strong>
                  <RoomPicture room={room} />
                  <span>{name}</span>
                </strong>
                <span className="tree-meta">{only === 'fixtures' ? items.length || 'None' : totals.count ? `${shortPower(totals.sensibleW)} S · ${shortPower(totals.latentW)} L` : 'No loads'}</span>
              </>
            }
          >
            {items.length === 0 && <li className="tree-empty">{only === 'fixtures' ? 'Nothing here. Drag fixtures in from the Catalogue.' : 'No loads. Drag one in from the Catalogue.'}</li>}
            {known.map(({ id, mine }) =>
              mine.length === 1 || only === 'fixtures' ? (
                mine.map(row)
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
