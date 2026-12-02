'use client';

/**
 * The Schedule: everything in the project as tables. A list of tables on the left, the open one filling the page, and
 * the same inspector as in Build for the row picked. The tables are made in `scheduleTables.ts`.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getProduct } from '@/domain/catalog';
import type { BuildStep, CheckIssue } from '@/domain/checks';
import type { ConstructionAssembly, ConstructionMaterial } from '@/domain/constructionLibrary';
import { pointsList } from '@/domain/controls';
import { downloadBlob, downloadText, fileSlug } from '@/domain/download';
import {
  allTablesCsv,
  cellText,
  columnTitle,
  countText,
  defaultView,
  FIX_COLUMN,
  groupedRows,
  rowText,
  sameSelection,
  SCHEDULE_NOTE,
  scheduleHeading,
  scheduleNumber,
  scheduleTables,
  shownColumns,
  tableSheet,
  toCsv,
  totalOf,
  type ScheduleColumn,
  type SchedulePicture,
  type ScheduleRow,
  type ScheduleTable,
  type ScheduleTableId,
  type ScheduleView,
} from '@/domain/scheduleTables';
import { matchesSearch } from '@/domain/searchWords';
import type { Project, Selection } from '@/domain/types';
import { wallKindFor } from '@/domain/walls';
import { workbook } from '@/domain/xlsx';
import { PointPicture } from './ControlPictures';
import { DuctRunPicture, FacePicture, LoadItemPicture, OpeningPicture, RoomPicture, TREE_H, TREE_W, WallPicture } from './itemSymbols';
import { LineIcon, PhaseIcon, type LineIconName } from './LineIcon';
import { SearchBox } from './SideSearch';
import { ProductSymbol } from './unitSymbols';

const VIEWS_KEY = 'hvac-schedule-views';

const ICON: Record<ScheduleTableId, LineIconName> = {
  spaces: 'spaces',
  walls: 'walls',
  surfaces: 'floors',
  openings: 'openings',
  fixtures: 'fixtures',
  loads: 'loads',
  design: 'list',
  air: 'air',
  systems: 'systems',
  equipment: 'system-equipment',
  terminals: 'space-equipment',
  ducts: 'ducts',
  ventilation: 'air',
  points: 'controls',
  materials: 'list',
};

const PHASE_LABEL: Record<ScheduleTable['phase'], string> = { spaces: 'Spaces', fixtures: 'Fixtures', loads: 'Loads', systems: 'Systems', controls: 'Controls', materials: 'To order' };

type Views = Partial<Record<ScheduleTableId, ScheduleView>>;

/** How each table was last shown in this browser. */
function readViews(): Views {
  try {
    const raw = JSON.parse(window.localStorage.getItem(VIEWS_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const views: Views = {};
    for (const [id, view] of Object.entries(raw as Record<string, Partial<ScheduleView> | null>)) {
      if (!view || typeof view !== 'object') continue;
      views[id as ScheduleTableId] = {
        groupBy: typeof view.groupBy === 'string' ? view.groupBy : null,
        sort: view.sort && typeof view.sort.key === 'string' ? { key: view.sort.key, down: !!view.sort.down } : null,
        columns: view.columns && typeof view.columns === 'object' ? view.columns : {},
      };
    }
    return views;
  } catch {
    return {};
  }
}

function writeViews(views: Views) {
  try {
    window.localStorage.setItem(VIEWS_KEY, JSON.stringify(views));
  } catch {
    /* storage unavailable */
  }
}

/** A saved view may name a column that is gone. */
function viewIn(views: Views, table: ScheduleTable): ScheduleView {
  const view = views[table.id] ?? defaultView(table);
  const groupBy = table.columns.some(column => column.key === view.groupBy && column.group) ? view.groupBy : null;
  const sort = table.columns.some(column => column.key === view.sort?.key) ? view.sort : null;
  return { ...view, groupBy, sort };
}

/** Every table, for the app's Export menu. */
export function exportSchedule(project: Project, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[], checks: readonly CheckIssue[], as: 'csv' | 'xlsx') {
  const tables = scheduleTables({ project, assemblies, materials, checks });
  const views = readViews();
  const viewOf = (table: ScheduleTable) => viewIn(views, table);
  const name = `${fileSlug(project.name)}-schedule`;
  // The mark at the start tells Excel the file is UTF-8 (ft², ×).
  if (as === 'csv') return downloadText(`${name}.csv`, `﻿${allTablesCsv(project, tables, viewOf)}`, 'text/csv');
  downloadBlob(
    `${name}.xlsx`,
    workbook([
      { name: 'Project', plain: true, rows: scheduleHeading(project).map(text => [text]) },
      ...tables.filter(table => table.rows.length > 0).map(table => ({ name: table.label, rows: tableSheet(table, viewOf(table)) })),
    ]),
  );
}

function RowPicture({ project, picture, points }: { project: Project; picture: SchedulePicture | undefined; points: ReturnType<typeof pointsList> }) {
  if (!picture) return null;
  switch (picture.kind) {
    case 'room': {
      const room = project.rooms.find(item => item.id === picture.id);
      return room ? <RoomPicture room={room} /> : null;
    }
    case 'equipment': {
      const item = project.equipment.find(entry => entry.id === picture.id);
      const product = item && getProduct(item.catalogId);
      return product ? <ProductSymbol product={product} item={item} w={TREE_W} h={TREE_H} /> : null;
    }
    case 'duct': {
      const run = (project.ducts ?? []).find(item => item.id === picture.id);
      return run ? <DuctRunPicture run={run} /> : null;
    }
    case 'load': {
      const item = (project.loads ?? []).find(entry => entry.id === picture.id);
      return item ? <LoadItemPicture item={item} w={TREE_W} h={TREE_H} /> : null;
    }
    case 'wall':
      return <WallPicture id={wallKindFor(picture.assemblyId)} assemblyId={picture.assemblyId} w={TREE_W} h={TREE_H} />;
    case 'face':
      return <FacePicture face={picture.face} />;
    case 'opening':
      return <OpeningPicture kind={picture.opening} w={TREE_W} h={TREE_H} />;
    case 'point': {
      const row = points[picture.index];
      return row ? <PointPicture row={row} w={TREE_W} h={TREE_H} /> : null;
    }
  }
}

export function SchedulePanel({
  project,
  assemblies,
  materials,
  checks,
  selection,
  inspector,
  printRequest,
  onSelect,
  onShow,
  onGo,
}: {
  project: Project;
  assemblies: ConstructionAssembly[];
  materials: ConstructionMaterial[];
  checks: readonly CheckIssue[];
  selection: Selection;
  /** The app's inspector, shown for the row picked. */
  inspector: ReactNode;
  /** Goes up when the app's Export menu asks to print. */
  printRequest: number;
  onSelect: (selection: Selection) => void;
  /** Go to Build at this item. */
  onShow: (selection: Selection, scene: 'plan' | '3d') => void;
  onGo: (step: BuildStep) => void;
}) {
  const tables = useMemo(() => scheduleTables({ project, assemblies, materials, checks }), [project, assemblies, materials, checks]);
  const points = useMemo(() => pointsList(project), [project]);
  const holds = (table: ScheduleTable, item: Selection) => table.rows.some(row => sameSelection(row.selection, item));
  // The Schedule opens at what is selected on the plan.
  const [openId, setOpenId] = useState<ScheduleTableId | 'overview'>(() => tables.find(table => holds(table, selection))?.id ?? 'overview');
  const [query, setQuery] = useState('');
  const [onlyFix, setOnlyFix] = useState(false);
  const [views, setViews] = useState<Views>({});
  useEffect(() => setViews(readViews()), []);
  const keepViews = (next: Views) => {
    setViews(next);
    writeViews(next);
  };
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [printing, setPrinting] = useState<'ask' | ScheduleTableId[] | null>(null);
  const table = tables.find(item => item.id === openId) ?? null;
  const searching = query.trim() !== '';
  const found = useMemo(() => new Map(tables.map(item => [item.id, searching ? item.rows.filter(row => matchesSearch(query, rowText(row))) : item.rows])), [tables, query, searching]);
  const open = (id: ScheduleTableId | 'overview', fix = false) => {
    setOpenId(id);
    setOnlyFix(fix);
  };
  useEffect(() => {
    if (printRequest > 0) setPrinting('ask');
  }, [printRequest]);
  useEffect(() => {
    if (!Array.isArray(printing)) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done);
    const timer = window.setTimeout(() => window.print(), 60);
    return () => {
      window.removeEventListener('afterprint', done);
      window.clearTimeout(timer);
    };
  }, [printing]);

  // Beside a narrow page the list is one sideways row.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('button.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openId]);

  const inspected = selection.kind !== 'project' && selection.kind !== 'catalog' && selection.kind !== 'site';
  const selectedRow = inspected ? tables.flatMap(item => item.rows).find(row => sameSelection(row.selection, selection)) : undefined;
  const phases = [...new Set(tables.map(item => item.phase))];

  return (
    <div className={`sched${inspected ? ' is-inspecting' : ''}`}>
      <nav className="sched-nav" aria-label="Schedule tables">
        <div className="sched-search">
          <SearchBox label="Search all tables" value={query} onChange={setQuery} />
        </div>
        <div className="sched-nav-list" ref={list}>
          <button type="button" className={openId === 'overview' ? 'active' : ''} aria-current={openId === 'overview'} onClick={() => open('overview')}>
            <LineIcon name="templates" />
            <span>Overview</span>
          </button>
          {phases.map(phase => (
            <Fragment key={phase}>
              <p>{PHASE_LABEL[phase]}</p>
              {tables
                .filter(item => item.phase === phase)
                .map(item => {
                  const n = found.get(item.id)!.length;
                  const fix = item.rows.filter(row => row.fix.length > 0).length;
                  return (
                    <button key={item.id} type="button" className={`${openId === item.id ? 'active' : ''}${n === 0 ? ' is-empty' : ''}`} aria-current={openId === item.id} onClick={() => open(item.id)}>
                      <LineIcon name={ICON[item.id]} />
                      <span>{item.label}</span>
                      {fix > 0 && !searching && <i className="sched-dot" title={`${fix} to fix`} />}
                      <em>{n}</em>
                    </button>
                  );
                })}
            </Fragment>
          ))}
        </div>
      </nav>

      <section className="sched-main" aria-label={table?.label ?? 'Overview'}>
        {table ? (
          <TableView
            key={table.id}
            project={project}
            points={points}
            table={table}
            rows={found.get(table.id)!}
            view={viewIn(views, table)}
            onView={patch => keepViews({ ...views, [table.id]: { ...viewIn(views, table), ...patch } })}
            onResetView={() => {
              const next = { ...views };
              delete next[table.id];
              keepViews(next);
            }}
            query={query}
            elsewhere={searching ? tables.filter(item => item.id !== table.id && found.get(item.id)!.length > 0) : []}
            found={found}
            onOpen={open}
            onlyFix={onlyFix}
            onOnlyFix={setOnlyFix}
            closed={closed}
            onClosed={setClosed}
            expanded={expanded}
            onExpanded={setExpanded}
            selection={inspected ? selection : null}
            onSelect={onSelect}
            onGo={onGo}
            onPrint={() => setPrinting('ask')}
          />
        ) : (
          <Overview project={project} tables={tables} found={found} query={query} points={points} onOpen={open} onSelect={onSelect} onGo={onGo} onPrint={() => setPrinting('ask')} />
        )}
      </section>

      {inspected && (
        <div className="sched-side">
          <header>
            <button type="button" className="panel-btn" onClick={() => onShow(selection, 'plan')}>
              Show on plan
            </button>
            <button type="button" className="panel-btn" onClick={() => onShow(selection, '3d')}>
              Show in 3D
            </button>
            <button type="button" className="sched-close" aria-label="Close" title="Close" onClick={() => onSelect({ kind: 'project' })}>
              ×
            </button>
          </header>
          {selectedRow && selectedRow.fix.length > 0 && (
            <ul className="sched-fix">
              {selectedRow.fix.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          {inspector}
        </div>
      )}

      {printing === 'ask' && <PrintDialog tables={tables.filter(item => item.rows.length > 0)} open={table?.id ?? null} onCancel={() => setPrinting(null)} onPrint={setPrinting} />}
      {Array.isArray(printing) &&
        createPortal(
          <div className="print-doc">
            {tables
              .filter(item => printing.includes(item.id))
              .map(item => (
                <PrintTable key={item.id} project={project} table={item} view={viewIn(views, item)} />
              ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** A button with a panel under it. A click elsewhere or Escape closes it. */
function Menu({ label, title, children }: { label: string; title: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <button type="button" className="btn" title={title} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {label} ▾
      </button>
      {open && <div className="menu-panel">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function toggled(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
}

function TableView({
  project,
  points,
  table,
  rows: matching,
  view,
  onView,
  onResetView,
  query,
  elsewhere,
  found,
  onOpen,
  onlyFix,
  onOnlyFix,
  closed,
  onClosed,
  expanded,
  onExpanded,
  selection,
  onSelect,
  onGo,
  onPrint,
}: {
  project: Project;
  points: ReturnType<typeof pointsList>;
  table: ScheduleTable;
  /** The table's rows, or those a search finds. */
  rows: ScheduleRow[];
  view: ScheduleView;
  onView: (patch: Partial<ScheduleView>) => void;
  onResetView: () => void;
  query: string;
  /** Other tables a search finds something in. */
  elsewhere: ScheduleTable[];
  found: ReadonlyMap<ScheduleTableId, ScheduleRow[]>;
  onOpen: (id: ScheduleTableId) => void;
  onlyFix: boolean;
  onOnlyFix: (only: boolean) => void;
  closed: ReadonlySet<string>;
  onClosed: (closed: ReadonlySet<string>) => void;
  expanded: ReadonlySet<string>;
  onExpanded: (expanded: ReadonlySet<string>) => void;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  onGo: (step: BuildStep) => void;
  onPrint: () => void;
}) {
  const toFix = matching.filter(row => row.fix.length > 0).length;
  const filtering = onlyFix && toFix > 0;
  const rows = filtering ? matching.filter(row => row.fix.length > 0) : matching;
  const columns: ScheduleColumn[] = [...shownColumns(table, view), ...(filtering ? [FIX_COLUMN] : [])];
  const groups = groupedRows(table, rows, view);
  const firstTotal = columns.findIndex(column => column.total);
  const lead = firstTotal < 1 ? columns.length : firstTotal;
  const changed = JSON.stringify(view) !== JSON.stringify(defaultView(table));
  const scroll = useRef<HTMLDivElement>(null);
  const selectedId = selection ? (rows.find(row => sameSelection(row.selection, selection))?.id ?? null) : null;
  useEffect(() => {
    if (selectedId) scroll.current?.querySelector('tr.is-selected')?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);
  const sortBy = (key: string) => onView({ sort: view.sort?.key !== key ? { key, down: false } : view.sort.down ? null : { key, down: true } });
  const groupKey = (key: string) => `${table.id}:${view.groupBy}:${key}`;
  const fileName = `${fileSlug(project.name)}-${fileSlug(table.label)}`;
  const phase = table.phase;

  return (
    <>
      <header className="sched-head">
        <div className="sched-title">
          <LineIcon name={ICON[table.id]} />
          <h2>{table.label}</h2>
          <span>{rows.length === table.rows.length ? countText(rows.length, table.noun) : `${rows.length} of ${countText(table.rows.length, table.noun)}`}</span>
        </div>
        <div className="sched-tools">
          {toFix > 0 && (
            <button type="button" className={`sched-chip${filtering ? ' active' : ''}`} aria-pressed={filtering} title="Show only the rows with something missing or wrong" onClick={() => onOnlyFix(!filtering)}>
              {toFix} to fix
            </button>
          )}
          <label className="sched-group">
            <span>Group by</span>
            <select value={view.groupBy ?? ''} onChange={event => onView({ groupBy: event.target.value || null })}>
              <option value="">Nothing</option>
              {table.columns
                .filter(column => column.group)
                .map(column => (
                  <option key={column.key} value={column.key}>
                    {column.label}
                  </option>
                ))}
            </select>
          </label>
          <Menu label="Columns" title="Choose which columns show">
            {() => (
              <div className="sched-columns">
                {table.columns.slice(1).map(column => (
                  <label key={column.key} title={column.help}>
                    <input
                      type="checkbox"
                      disabled={column.key === view.groupBy}
                      checked={column.key === view.groupBy || (view.columns[column.key] ?? !column.off)}
                      onChange={event => onView({ columns: { ...view.columns, [column.key]: event.target.checked } })}
                    />
                    {column.label}
                  </label>
                ))}
                <button type="button" disabled={!changed} onClick={onResetView}>
                  Reset this table
                </button>
              </div>
            )}
          </Menu>
          <Menu label="Download" title="Download this table as it is shown">
            {close => (
              <>
                <button
                  type="button"
                  onClick={() => {
                    downloadBlob(
                      `${fileName}.xlsx`,
                      workbook([
                        { name: table.label, rows: tableSheet(table, view, rows) },
                        { name: 'Project', plain: true, rows: scheduleHeading(project).map(text => [text]) },
                      ]),
                    );
                    close();
                  }}
                >
                  This table, Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadText(`${fileName}.csv`, `﻿${toCsv(tableSheet(table, view, rows))}`, 'text/csv');
                    close();
                  }}
                >
                  This table, CSV
                </button>
              </>
            )}
          </Menu>
          <button type="button" className="btn" onClick={onPrint}>
            Print
          </button>
        </div>
      </header>
      {rows.length > 0 ? (
        <div className="sched-scroll" ref={scroll}>
          <table className="sched-table">
            <thead>
              <tr>
                {columns.map(column => {
                  const sorted = view.sort?.key === column.key ? (view.sort.down ? 'descending' : 'ascending') : undefined;
                  return (
                    <th key={column.key} scope="col" className={column.num ? 'num' : undefined} aria-sort={sorted}>
                      {column === FIX_COLUMN ? (
                        column.label
                      ) : (
                        <button type="button" title={`${column.help ? `${column.help} ` : ''}Click to sort.`} onClick={() => sortBy(column.key)}>
                          <span>
                            {column.label}
                            {column.unit && <small>{column.unit}</small>}
                          </span>
                          {sorted && <i aria-hidden="true">{sorted === 'descending' ? '↓' : '↑'}</i>}
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            {groups.map(group => {
              const shut = group.label != null && closed.has(groupKey(group.key)) && !query.trim();
              return (
                <tbody key={group.key}>
                  {group.label != null && (
                    <tr className="sched-grouprow">
                      <th scope="rowgroup" colSpan={lead}>
                        <button type="button" aria-expanded={!shut} onClick={() => onClosed(toggled(closed, groupKey(group.key)))}>
                          <i aria-hidden="true">{shut ? '+' : '−'}</i>
                          {group.label}
                          <em>{group.rows.length}</em>
                        </button>
                      </th>
                      <TotalCells columns={columns.slice(lead)} rows={group.rows} />
                    </tr>
                  )}
                  {!shut &&
                    group.rows.map(row => {
                      const partsOpen = expanded.has(`${table.id}:${row.id}`);
                      const pick = () => {
                        if (row.selection) onSelect(row.selection);
                        else onExpanded(toggled(expanded, `${table.id}:${row.id}`));
                      };
                      const first = row.cells[columns[0].key];
                      return (
                        <Fragment key={row.id}>
                          <tr className={row.id === selectedId ? 'is-selected' : undefined} onClick={pick}>
                            <th scope="row">
                              <button
                                type="button"
                                className="sched-name"
                                aria-expanded={row.parts ? partsOpen : undefined}
                                onClick={event => {
                                  event.stopPropagation();
                                  pick();
                                }}
                              >
                                {row.parts && <i aria-hidden="true">{partsOpen ? '−' : '+'}</i>}
                                <span className="sched-pic">
                                  <RowPicture project={project} picture={row.picture} points={points} />
                                </span>
                                <span className="sched-text">
                                  {cellText(first, columns[0]) ?? '—'}
                                  {first?.sub && <small>{first.sub}</small>}
                                </span>
                                {row.fix.length > 0 && (
                                  <b className="sched-warn" title={row.fix.join('\n')}>
                                    !<span className="sr-only"> {row.fix.join(' ')}</span>
                                  </b>
                                )}
                              </button>
                            </th>
                            {columns.slice(1).map(column => (
                              <Cell key={column.key} row={row} column={column} />
                            ))}
                          </tr>
                          {row.parts && partsOpen && (
                            <tr className="sched-parts">
                              <td colSpan={columns.length}>
                                <div>
                                  {row.parts.map((part, index) => (
                                    <button key={index} type="button" className={selection && sameSelection(part.selection, selection) ? 'active' : ''} onClick={() => onSelect(part.selection)}>
                                      {part.label}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                </tbody>
              );
            })}
            {columns.some(column => column.total === true) && (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={lead}>
                    Total
                  </th>
                  <TotalCells columns={columns.slice(lead)} rows={rows} foot />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : query.trim() && table.rows.length > 0 ? (
        <div className="sched-none">
          <p>
            Nothing in {table.label} matches “{query.trim()}”.
          </p>
          {elsewhere.length > 0 && (
            <div className="sched-else">
              {elsewhere.map(item => (
                <button key={item.id} type="button" className="panel-btn" onClick={() => onOpen(item.id)}>
                  {item.label} · {found.get(item.id)!.length}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="sched-none">
          <p>{table.empty}</p>
          {phase !== 'materials' && (
            <button type="button" className="panel-btn" onClick={() => onGo(phase)}>
              Go to {PHASE_LABEL[phase]}
            </button>
          )}
        </div>
      )}
      <p className="sched-note">{SCHEDULE_NOTE}</p>
    </>
  );
}

function TotalCells({ columns, rows, foot = false }: { columns: readonly ScheduleColumn[]; rows: readonly ScheduleRow[]; foot?: boolean }) {
  return columns.map(column => {
    const total = foot && column.total === 'group' ? null : totalOf(rows, column);
    return (
      <td key={column.key} className={column.num ? 'num' : undefined}>
        {total == null ? '' : scheduleNumber(total, column.digits ?? 0, true)}
      </td>
    );
  });
}

function Cell({ row, column }: { row: ScheduleRow; column: ScheduleColumn }) {
  if (column === FIX_COLUMN) return <td className="is-long is-fix">{row.fix.join(' ')}</td>;
  const cell = row.cells[column.key];
  const text = cellText(cell, column);
  const className = `${column.num ? 'num' : ''}${column.long ? ' is-long' : ''}${text == null ? ' is-blank' : ''}`.trim() || undefined;
  if (text == null) return <td className={className}>—</td>;
  if (cell?.href)
    return (
      <td className={className}>
        <a href={cell.href} target="_blank" rel="noreferrer" title={cell.href} onClick={event => event.stopPropagation()}>
          {text}
        </a>
      </td>
    );
  return (
    <td className={className} title={column.num ? undefined : text}>
      <span className="sched-text">
        {text}
        {cell?.sub && <small>{cell.sub}</small>}
      </span>
    </td>
  );
}

/** Figures on a table's card, and rows to fix listed for each table, in the overview. */
const FACTS = 3;
const FIXES = 5;

function Overview({
  project,
  tables,
  found,
  query,
  points,
  onOpen,
  onSelect,
  onGo,
  onPrint,
}: {
  project: Project;
  tables: ScheduleTable[];
  found: ReadonlyMap<ScheduleTableId, ScheduleRow[]>;
  query: string;
  points: ReturnType<typeof pointsList>;
  onOpen: (id: ScheduleTableId, fix?: boolean) => void;
  onSelect: (selection: Selection) => void;
  onGo: (step: BuildStep) => void;
  onPrint: () => void;
}) {
  const searching = query.trim() !== '';
  const fixing = tables.filter(table => table.rows.some(row => row.fix.length > 0));
  const shown = searching ? tables.filter(table => found.get(table.id)!.length > 0) : tables;
  return (
    <>
      <header className="sched-head">
        <div className="sched-title">
          <LineIcon name="templates" />
          <h2>Overview</h2>
          <span>{[project.name, project.location].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="sched-tools">
          <button type="button" className="btn" onClick={onPrint}>
            Print
          </button>
        </div>
      </header>
      <div className="sched-scroll sched-overview">
        {searching && shown.length === 0 && <p className="panel-empty">Nothing in this project matches “{query.trim()}”.</p>}
        <div className="sched-cards">
          {shown.map(table => {
            const n = found.get(table.id)!.length;
            const facts = searching
              ? []
              : table.columns.flatMap(column => {
                  const total = column.off || column.key === 'qty' || column.total !== true ? null : totalOf(table.rows, column);
                  return total ? [{ label: column.label, text: `${scheduleNumber(total, total < 100 ? Math.min(column.digits ?? 0, 1) : 0)}${column.unit ? ` ${column.unit}` : ''}` }] : [];
                });
            return (
              <button key={table.id} type="button" className={`sched-card${n === 0 ? ' is-empty' : ''}`} onClick={() => onOpen(table.id)}>
                <span className="sched-card-head">
                  <LineIcon name={ICON[table.id]} />
                  {table.label}
                </span>
                <strong>{countText(n, table.noun)}</strong>
                {facts.slice(0, FACTS).map(fact => (
                  <span key={fact.label} className="sched-fact">
                    <span>{fact.label}</span>
                    <span>{fact.text}</span>
                  </span>
                ))}
              </button>
            );
          })}
        </div>
        {!searching && (
          <section className="sched-tofix">
            <h3>To fix</h3>
            {fixing.length === 0 && <p className="panel-empty">Nothing in the tables is missing or wrong.</p>}
            {fixing.map(table => {
              const rows = table.rows.filter(row => row.fix.length > 0);
              return (
                <div key={table.id}>
                  <button type="button" className="sched-fixhead" onClick={() => onOpen(table.id, true)}>
                    <LineIcon name={ICON[table.id]} />
                    {table.label}
                    <em>{rows.length}</em>
                  </button>
                  <ul>
                    {rows.slice(0, FIXES).map(row => (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpen(table.id);
                            if (row.selection) onSelect(row.selection);
                          }}
                        >
                          <span className="sched-pic">
                            <RowPicture project={project} picture={row.picture} points={points} />
                          </span>
                          <strong>{cellText(row.cells[table.columns[0].key], table.columns[0]) ?? table.label}</strong>
                          <span>{row.fix.join(' ')}</span>
                        </button>
                      </li>
                    ))}
                    {rows.length > FIXES && (
                      <li>
                        <button type="button" className="is-more" onClick={() => onOpen(table.id, true)}>
                          {rows.length - FIXES} more
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}
            <button type="button" className="panel-btn" onClick={() => onGo('check')}>
              <PhaseIcon phase="check" /> All issues, in Check
            </button>
          </section>
        )}
      </div>
      <p className="sched-note">{SCHEDULE_NOTE}</p>
    </>
  );
}

function PrintDialog({ tables, open, onCancel, onPrint }: { tables: ScheduleTable[]; open: ScheduleTableId | null; onCancel: () => void; onPrint: (ids: ScheduleTableId[]) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<ScheduleTableId>>(() => new Set(open && tables.some(table => table.id === open) ? [open] : tables.map(table => table.id)));
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const all = picked.size === tables.length;
  return (
    <dialog ref={ref} className="sched-print" aria-label="Print schedules" onClose={onCancel}>
      <h2>Print schedules</h2>
      <p className="muted">Landscape pages, with the columns, order and groups each table has on screen. For a PDF, choose Save as PDF in the print window.</p>
      {tables.length === 0 ? (
        <p>Nothing to print yet.</p>
      ) : (
        <div className="sched-print-list">
          <label>
            <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(tables.map(table => table.id)))} />
            <strong>All tables</strong>
          </label>
          {tables.map(table => (
            <label key={table.id}>
              <input
                type="checkbox"
                checked={picked.has(table.id)}
                onChange={() => {
                  const next = new Set(picked);
                  if (!next.delete(table.id)) next.add(table.id);
                  setPicked(next);
                }}
              />
              {table.label}
              <em>{table.rows.length}</em>
            </label>
          ))}
        </div>
      )}
      <div className="button-row">
        <button type="button" className="btn primary" disabled={picked.size === 0} onClick={() => onPrint([...picked])}>
          Print {countText(picked.size, ['table', 'tables'])}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}

/** On paper, text this short stays on one line (tags, sizes). */
const SHORT = 24;

/** One table on paper: always black on white, whatever the theme. */
function PrintTable({ project, table, view }: { project: Project; table: ScheduleTable; view: ScheduleView }) {
  const columns = shownColumns(table, view);
  const firstTotal = columns.findIndex(column => column.total);
  const lead = firstTotal < 1 ? columns.length : firstTotal;
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return (
    <section>
      <header>
        <h1>{table.label}</h1>
        <p>{[project.name, project.location, today].filter(Boolean).join(' · ')}</p>
      </header>
      <table>
        <thead>
          <tr>
            {columns.map(column => (
              <th key={column.key} className={column.num ? 'num' : undefined}>
                {columnTitle(column)}
              </th>
            ))}
          </tr>
        </thead>
        {groupedRows(table, table.rows, view).map(group => (
          <tbody key={group.key}>
            {group.label != null && (
              <tr className="is-group">
                <th colSpan={lead}>
                  {group.label} ({group.rows.length})
                </th>
                <TotalCells columns={columns.slice(lead)} rows={group.rows} />
              </tr>
            )}
            {group.rows.map(row => (
              <tr key={row.id}>
                {columns.map(column => (
                  <td key={column.key} className={column.num ? 'num' : (cellText(row.cells[column.key], column)?.length ?? 0) <= SHORT ? 'is-short' : undefined}>
                    {row.cells[column.key]?.href ?? cellText(row.cells[column.key], column) ?? '—'}
                    {row.cells[column.key]?.sub && <small>{row.cells[column.key].sub}</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
        {columns.some(column => column.total === true) && (
          <tbody>
            <tr className="is-total">
              <th colSpan={lead}>Total</th>
              <TotalCells columns={columns.slice(lead)} rows={table.rows} foot />
            </tr>
          </tbody>
        )}
      </table>
      <footer>{SCHEDULE_NOTE}</footer>
    </section>
  );
}
