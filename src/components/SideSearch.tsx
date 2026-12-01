'use client';

/** The search boxes of the sidebar, what a search of the project finds, and what a catalogue search finds elsewhere. */
import { useMemo } from 'react';
import { getProduct } from '@/domain/catalog';
import { catalogMatches, type CatalogPhase } from '@/domain/catalogSearch';
import { projectHits, type ProjectHit } from '@/domain/projectSearch';
import type { SystemPackage } from '@/domain/systemPackages';
import type { Project, Selection } from '@/domain/types';
import { wallKindFor } from '@/domain/walls';
import { DuctRunPicture, LoadItemPicture, LoopPicture, OpeningPicture, OutdoorPicture, RoomPicture, SensorPicture, TREE_H, TREE_W, WallPicture } from './itemSymbols';
import { ValvePicture } from './ControlPictures';
import { PhaseIcon } from './LineIcon';
import { TreeNode } from './TreeNode';
import { ProductSymbol } from './unitSymbols';

const PHASE_LABEL: Record<CatalogPhase, string> = { spaces: 'Spaces', fixtures: 'Fixtures', loads: 'Loads', systems: 'Systems', controls: 'Controls' };
const PHASES: CatalogPhase[] = ['spaces', 'fixtures', 'loads', 'systems', 'controls'];
/** Rows shown for each phase. */
const MOST = 40;

export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="panel-search-box">
      <input
        className="panel-search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !value) return;
          event.stopPropagation();
          onChange('');
        }}
      />
      {value && (
        <button type="button" aria-label="Clear search" title="Clear search" onClick={() => onChange('')}>
          ×
        </button>
      )}
    </div>
  );
}

function HitPicture({ project, hit, loopColor }: { project: Project; hit: ProjectHit; loopColor: (id: string) => string }) {
  const { selection } = hit;
  if (hit.equipmentId) {
    const item = project.equipment.find(entry => entry.id === hit.equipmentId);
    const product = item && getProduct(item.catalogId);
    return item && product ? <ProductSymbol product={product} item={item} w={TREE_W} h={TREE_H} /> : null;
  }
  if (hit.ductId) {
    const run = (project.ducts ?? []).find(entry => entry.id === hit.ductId);
    return run ? <DuctRunPicture run={run} /> : null;
  }
  if (hit.roomId) {
    const room = project.rooms.find(entry => entry.id === hit.roomId);
    return room ? <RoomPicture room={room} /> : null;
  }
  if (hit.wall) return <WallPicture id={wallKindFor(hit.wall.constructionId)} assemblyId={hit.wall.constructionId} w={TREE_W} h={TREE_H} />;
  if (selection.kind === 'opening') {
    const opening = project.rooms.find(room => room.id === selection.roomId)?.openings.find(entry => entry.id === selection.id);
    return opening ? <OpeningPicture kind={opening.kind} w={TREE_W} h={TREE_H} /> : null;
  }
  if (selection.kind === 'outdoor') {
    const item = (project.outdoor ?? []).find(entry => entry.id === selection.id);
    return item ? <OutdoorPicture item={item} w={TREE_W} h={TREE_H} /> : null;
  }
  if (selection.kind === 'load') {
    const item = (project.loads ?? []).find(entry => entry.id === selection.id);
    return item ? <LoadItemPicture item={item} w={TREE_W} h={TREE_H} /> : null;
  }
  if (hit.valve) return <ValvePicture valve={hit.valve} />;
  if (selection.kind === 'loop') return <LoopPicture color={loopColor(selection.id)} />;
  if (selection.kind === 'point') {
    const point = (project.controlPoints ?? []).find(entry => entry.id === selection.id);
    return point ? <SensorPicture sensor={point.sensor} /> : null;
  }
  return null;
}

const same = (a: Selection, b: Selection) =>
  a.kind === b.kind && ('id' in a && 'id' in b ? a.id === b.id : a.kind === 'surface' && b.kind === 'surface' && a.roomId === b.roomId && a.face === b.face && a.wallFace === b.wallFace && a.edge === b.edge);

/** What the project holds that matches, the phase you are in first. */
export function ProjectResults({
  project,
  query,
  phase,
  selection,
  onSelect,
  onContextMenu,
  onSearchCatalogue,
  loopColor,
}: {
  project: Project;
  query: string;
  phase: CatalogPhase;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onContextMenu: (selection: Selection, x: number, y: number) => void;
  onSearchCatalogue: () => void;
  loopColor: (id: string) => string;
}) {
  const hits = useMemo(() => projectHits(project, query), [project, query]);
  const order = [phase, ...PHASES.filter(item => item !== phase)];
  if (hits.length === 0)
    return (
      <section className="panel-section">
        <p className="panel-empty">Nothing in this project matches “{query.trim()}”.</p>
        <button type="button" className="panel-btn" onClick={onSearchCatalogue}>
          Search the Catalogue
        </button>
      </section>
    );
  return (
    <>
      {order.map(id => {
        const mine = hits.filter(hit => hit.phase === id);
        if (mine.length === 0) return null;
        return (
          <section className="panel-section" key={id}>
            <header className="panel-head">
              <h3>
                <PhaseIcon phase={id} />
                {PHASE_LABEL[id]}
              </h3>
              <span className="panel-meta">{mine.length}</span>
            </header>
            <ul className="tn-tree">
              {mine.slice(0, MOST).map(hit => (
                <TreeNode
                  key={hit.key}
                  active={same(hit.selection, selection)}
                  title={`${hit.label} · ${hit.detail}`}
                  onSelect={() => onSelect(hit.selection)}
                  onMenu={event => onContextMenu(hit.selection, event.clientX, event.clientY)}
                  content={
                    <>
                      <HitPicture project={project} hit={hit} loopColor={loopColor} />
                      <span className="tree-label">{hit.label}</span>
                      <span className="tree-meta is-note">{hit.detail}</span>
                    </>
                  }
                />
              ))}
            </ul>
            {mine.length > MOST && <p className="panel-note">{mine.length - MOST} more. Type more to narrow it down.</p>}
          </section>
        );
      })}
    </>
  );
}

/** Under a catalogue search: what the other phases' catalogues have that this one has not. */
export function OtherPhases({ phase, query, packages, fixturesPhase, onGo }: { phase: CatalogPhase; query: string; packages: readonly SystemPackage[]; fixturesPhase: boolean; onGo: (phase: CatalogPhase) => void }) {
  const found = useMemo(() => catalogMatches(query, packages, fixturesPhase), [query, packages, fixturesPhase]);
  const here = new Set(found[phase].map(item => item.id));
  const elsewhere = PHASES.filter(id => id !== phase)
    .map(id => ({ id, items: found[id].filter(item => !here.has(item.id)) }))
    .filter(entry => entry.items.length > 0);
  // Furniture is in Spaces and in Loads; one pointer is enough.
  const shown = new Set<string>();
  const entries = elsewhere.map(entry => ({ id: entry.id, items: entry.items.filter(item => !shown.has(item.id) && shown.add(item.id)) })).filter(entry => entry.items.length > 0);
  if (entries.length === 0) return here.size === 0 && query.trim() ? <p className="panel-note">No other phase has it either.</p> : null;
  return (
    <div className="other-phases">
      <p className="panel-note">In other phases</p>
      {entries.map(({ id, items }) => (
        <button key={id} type="button" onClick={() => onGo(id)}>
          <strong>
            <PhaseIcon phase={id} />
            {PHASE_LABEL[id]}
          </strong>
          <span>
            {items[0].name}
            {items.length > 1 ? ` and ${items.length - 1} more` : ''}
          </span>
          <i aria-hidden="true">›</i>
        </button>
      ))}
    </div>
  );
}
