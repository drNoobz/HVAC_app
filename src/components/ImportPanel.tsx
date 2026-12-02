'use client';

/**
 * Library → Your databases: bring in a file of equipment, materials or stackups (match its columns, check its rows, see
 * what changes, add), and look after the databases already here. What is added shows in the Catalogue at once.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { CATALOG, type CatalogProduct } from '@/domain/catalog';
import { equipmentSearchText, matchesSearch } from '@/domain/catalogSearch';
import { ASSEMBLY_FAMILIES, BUILTIN_ASSEMBLIES, BUILTIN_MATERIALS, constructionCategoryLabel, formatR, formatResistance, formatThickness, formatU, stackResistance, allMaterials, type ConstructionAssembly, type ConstructionMaterial } from '@/domain/constructionLibrary';
import { downloadBlob, downloadText, fileSlug } from '@/domain/download';
import { getEquipmentType } from '@/domain/equipmentTypes';
import { createId, nowIso } from '@/domain/ids';
import { unknownMaterials } from '@/domain/importConstruction';
import {
  checkRows,
  compare,
  databaseCsv,
  databaseJson,
  itemsFrom,
  itemsOfKind,
  KIND_HINT,
  KIND_LABEL,
  KIND_ORDER,
  kindsIn,
  materialsFor,
  merged,
  templateCsv,
  TYPE_LABEL,
  typeChoices,
  unknownTypes,
  type AnyItem,
} from '@/domain/importKinds';
import {
  columnsWithoutUnit,
  guessMapping,
  IMPORT_FIELDS,
  importField,
  readFile,
  rememberedMapping,
  rememberMapping,
  unitsFor,
  type FilePart,
  type ImportKind,
  type ImportRow,
  type Mapping,
  type RawTable,
} from '@/domain/importTable';
import { databasesNeeding, freshName, isBuiltinOn, itemCount, projectsUsing, removeDatabase, saveDatabase, setBuiltinOn, setDatabaseOn, storeProblem, type ItemDatabase, type ItemSet } from '@/domain/itemStore';
import type { Project } from '@/domain/types';
import { addNamedFiles, isModelName, isPictureName, matchKnownFiles, type FilesAdded } from './addItemFiles';
import { ProductPictures } from './ItemPictures';
import { makeBackup, readBackup, restoreBackup, type LibraryBackup } from './libraryBackup';
import { MaterialPictures, StackPictures } from './StackPictures';
import { useItemDatabases } from './useItemDatabases';

const CSV = 'text/csv;charset=utf-8';
const PAGE = 100;

/** Excel saves CSV in UTF-8, UTF-16 or Windows-1252. */
function decode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const counted: Record<ImportKind, [string, string]> = { equipment: ['piece of equipment', 'equipment'], materials: ['material', 'materials'], stackups: ['stackup', 'stackups'] };

/** "12 equipment, 8 materials". */
const contents = (items: ItemSet): string =>
  kindsIn(items)
    .map(kind => count(itemsOfKind(kind, items).length, ...counted[kind]))
    .join(', ') || 'Empty';

/** One list of a file being read in. */
interface Job {
  fileName: string;
  kind: ImportKind;
  table: RawTable;
  /** The other lists of the same file, after this one. */
  rest: FilePart[];
  /** Which of the file's lists this is, "2 of 3". */
  part: string;
  others: { key: string; count: number }[];
  mapping: Mapping;
  types: Record<string, string>;
  /** Material picked for each layer text that names none. */
  materials: Record<string, string>;
  /** The file lists layers from the other side. */
  reversed: boolean;
  /** Take out the items of the database that the file no longer has. */
  dropGone: boolean;
  /** Types picked for single rows, and rows the user left out, by row index. */
  rowTypes: Record<number, string>;
  left: ReadonlySet<number>;
  stage: 'match' | 'check';
  /** The mapping came from an earlier import of a file with these columns. */
  remembered: boolean;
  /** Database the items go into; null makes a new one. */
  into: string | null;
  newName: string;
}

/** The import being worked on, kept while the user looks at something else in the app. */
let unfinished: { job: Job; queue: File[] } | null = null;

interface Done {
  databaseId: string;
  name: string;
  added: number;
  changed: number;
  removed: number;
  left: number;
  kinds: ImportKind[];
  others: { key: string; count: number }[];
}

function jobFor(fileName: string, parts: FilePart[], at: number, others: Job['others'], into: string | null, newName: string): Job {
  const { kind: guessed, table } = parts[at];
  const earlier = rememberedMapping(table.headers);
  const kind = earlier?.kind ?? guessed;
  return {
    fileName,
    kind,
    table,
    rest: parts.slice(at + 1),
    part: parts.length > 1 ? `${at + 1} of ${parts.length}` : '',
    others,
    mapping: earlier?.mapping ?? guessMapping(kind, table),
    types: earlier?.types ?? {},
    materials: earlier?.materials ?? {},
    reversed: false,
    dropGone: false,
    rowTypes: {},
    left: new Set(),
    stage: 'match',
    remembered: !!earlier,
    into,
    newName,
  };
}

export function ImportPanel({ projects, onShowInCatalogue, onLook }: { projects: readonly Project[]; onShowInCatalogue?: (databaseId: string, phase: 'spaces' | 'systems') => void; onLook: (productId: string, part: 'picture' | 'model') => void }) {
  const databases = useItemDatabases();
  const fileRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<File[]>(() => unfinished?.queue ?? []);
  const [target, setTarget] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(() => unfinished?.job ?? null);
  useEffect(() => {
    unfinished = job ? { job, queue } : null;
  }, [job, queue]);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<FilesAdded | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [backup, setBackup] = useState<LibraryBackup | null>(null);
  const [told, setTold] = useState<string | null>(null);
  /** Databases are read; images and STEP files go to the items they are named after. */
  const take = async (files: File[], into: string | null = target) => {
    const own = files.filter(file => isPictureName(file.name) || isModelName(file.name));
    setDrawn(null);
    if (own.length > 0) {
      setDone(null);
      setError(null);
      const result = await addNamedFiles(own, databases.flatMap(item => item.products), setBusy);
      setBusy(null);
      setDrawn(result);
    }
    await start(files.filter(file => !own.includes(file)), into);
  };

  const start = async (files: File[], into: string | null = target) => {
    const [file, ...rest] = files;
    if (!file) return;
    setDone(null);
    setError(null);
    setTold(null);
    setBackup(null);
    setQueue(rest);
    setTarget(null);
    let text: string;
    try {
      text = decode(await file.arrayBuffer());
    } catch {
      setError(`${file.name} could not be opened.`);
      return;
    }
    const saved = readBackup(text);
    if (saved) {
      setJob(null);
      setBackup(saved);
      return;
    }
    const result = readFile(file.name, text);
    if (!result.ok) {
      setJob(null);
      setError(`${file.name}: ${result.error}`);
      return;
    }
    setJob(jobFor(file.name, result.parts, 0, result.others, into, freshName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'My database')));
  };
  const choose = (into: string | null) => {
    setTarget(into);
    fileRef.current?.click();
  };
  const finish = async (rows: ImportRow[], table: RawTable) => {
    if (!job) return;
    const existing = databases.find(item => item.id === job.into);
    const identity = existing ? { id: existing.id, name: existing.name } : { id: createId('user'), name: freshName(job.newName.trim() || 'My database') };
    const incoming = itemsFrom(rows, identity);
    const before: ItemSet = existing ?? { products: [], materials: [], assemblies: [] };
    const found = compare(job.kind, before, incoming);
    const gone = job.dropGone ? found.gone : [];
    const now = nowIso();
    const database: ItemDatabase = { ...(existing?.off ? { off: true } : {}), ...identity, fileName: job.fileName, createdAt: existing?.createdAt ?? now, updatedAt: now, ...merged(before, incoming, gone) };
    try {
      await saveDatabase(database);
    } catch {
      setError('The browser refused to store this database: its storage may be full. Nothing was added.');
      return;
    }
    rememberMapping(table.headers, { mapping: job.mapping, types: job.types, materials: job.materials, kind: job.kind });
    await matchKnownFiles(incoming.products);
    const earlier = done?.databaseId === identity.id ? done : null;
    setDone({
      databaseId: identity.id,
      name: identity.name,
      added: (earlier?.added ?? 0) + found.fresh.size,
      changed: (earlier?.changed ?? 0) + found.changed.size,
      removed: (earlier?.removed ?? 0) + gone.length,
      left: (earlier?.left ?? 0) + table.rows.length - rows.reduce((sum, row) => sum + (row.rows?.length ?? 1), 0),
      kinds: [...(earlier?.kinds ?? []), job.kind],
      others: job.others,
    });
    if (job.rest.length === 0) {
      setJob(null);
      return;
    }
    const [at, of] = job.part.split(' of ').map(Number);
    const next = jobFor(job.fileName, job.rest, 0, job.others, identity.id, identity.name);
    setJob({ ...next, part: `${at + 1} of ${of}` });
  };

  if (job) {
    return (
      <div className="import-panel">
        <header className="import-head">
          <h3>
            {job.fileName}
            {job.part ? ` · ${KIND_LABEL[job.kind]}, list ${job.part}` : ''}
          </h3>
          <ol className="import-steps" aria-label="Import steps">
            <li aria-current={job.stage === 'match' ? 'step' : undefined}>1 Match columns</li>
            <li aria-current={job.stage === 'check' ? 'step' : undefined}>2 Check items</li>
          </ol>
          <span className="import-meta">{count(job.table.rows.length, 'row')}{queue.length > 0 ? ` · ${count(queue.length, 'more file')} after this` : ''}</span>
        </header>
        {error && <p className="flag amber">{error}</p>}
        {job.stage === 'match' ? (
          <MatchStep job={job} databases={databases} onChange={setJob} onCancel={() => setJob(null)} onNext={() => setJob({ ...job, stage: 'check' })} />
        ) : (
          <CheckStep job={job} databases={databases} onBack={() => setJob({ ...job, stage: 'match' })} onChange={setJob} onAdd={finish} />
        )}
      </div>
    );
  }

  const problem = storeProblem();
  return (
    <div className="import-panel">
      <p className="import-lead">Bring in your own equipment, materials and stackups (floors, walls, ceilings and roofs). Equipment appears in the Catalogue under Systems, stackups under Spaces, and materials in their layers.</p>
      {problem && <p className="flag amber">{problem}</p>}
      {error && <p className="flag amber" role="alert">{error}</p>}
      {done && (
        <div className="import-done" role="status">
          <p>
            <strong>{[done.added > 0 ? `${count(done.added, 'item')} added` : '', done.changed > 0 ? `${count(done.changed, 'item')} updated` : '', done.removed > 0 ? `${count(done.removed, 'item')} removed` : ''].filter(Boolean).join(', ') || 'Nothing new'}</strong> in {done.name}.
            {done.left > 0 ? ` ${count(done.left, 'row')} left out.` : ''}
            {done.others.length > 0 ? ` Also in the file, and not read: ${done.others.map(item => `${item.count} ${item.key}`).join(', ')}.` : ''}
            {done.kinds.every(kind => kind === 'materials') ? ' Pick them in the layers of a floor, wall or ceiling, or in stackups you import.' : onShowInCatalogue ? '' : ` Open a project to use them: they are in the Catalogue, under ${[done.kinds.includes('equipment') ? 'Systems' : '', done.kinds.includes('stackups') ? 'Spaces' : ''].filter(Boolean).join(' and ')}.`}
          </p>
          <div className="button-row">
            {onShowInCatalogue && done.kinds.some(kind => kind !== 'materials') && (
              <button type="button" className="btn primary" onClick={() => onShowInCatalogue(done.databaseId, done.kinds.includes('equipment') ? 'systems' : 'spaces')}>
                See them in the Catalogue
              </button>
            )}
            {queue.length > 0 && (
              <button type="button" className="btn" onClick={() => void start(queue, null)}>
                Next file: {queue[0].name}
              </button>
            )}
          </div>
        </div>
      )}
      {told && (
        <div className="import-done" role="status">
          <p>{told}</p>
        </div>
      )}
      {backup && (
        <RestoreBackup
          backup={backup}
          databases={databases}
          onCancel={() => setBackup(null)}
          onDone={text => {
            setBackup(null);
            setTold(text);
          }}
          onError={setError}
        />
      )}
      <div
        className={`import-drop${over ? ' is-over' : ''}`}
        onDragOver={(event: DragEvent) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          setOver(false);
          void take([...event.dataTransfer.files], null);
        }}
      >
        <p>
          <strong>Drop your files here</strong>
          <span className="cell-sub">A CSV or JSON list with your own columns and units. Images and STP models go to the equipment whose ID, model or name they carry.</span>
        </p>
        <div className="button-row">
          <button type="button" className="btn primary" onClick={() => choose(null)}>
            Choose files
          </button>
        </div>
        <div className="import-templates">
          <span>Templates:</span>
          {KIND_ORDER.map(kind => (
            <button key={kind} type="button" className="link-button" title={KIND_HINT[kind]} onClick={() => downloadText(`${kind}-template.csv`, templateCsv(kind), CSV)}>
              {KIND_LABEL[kind]}
            </button>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt,.json,.stp,.step,.svg,.png,.jpg,.jpeg,.webp"
          multiple
          hidden
          onChange={event => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            void take(files);
          }}
        />
      </div>
      {busy && <p className="import-info" role="status">{busy}</p>}
      {drawn && (
        <div className="import-done" role="status">
          <p>
            <strong>{drawn.items > 0 ? `${count(drawn.items, 'item')} given pictures or models` : 'No item was given a picture or model'}</strong> from {count(drawn.files, 'file')}.
            {drawn.unmatched.length > 0 ? ` No item is named after ${drawn.unmatched.slice(0, 5).join(', ')}${drawn.unmatched.length > 5 ? ` and ${drawn.unmatched.length - 5} more` : ''}: open a database and press an item’s picture to use ${drawn.unmatched.length === 1 ? 'it' : 'them'}.` : ''}
            {drawn.errors.length > 0 ? ` ${drawn.errors.join(' ')}` : ''}
          </p>
        </div>
      )}
      <table className="data-table import-databases">
        <thead>
          <tr>
            <th title="An item of a database that is off is left out of the Catalogue and the pickers. What projects already use stays.">On</th>
            <th>Database</th>
            <th>Holds</th>
            <th>Last file</th>
            <th>Used in</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <BuiltinRow />
          {databases.map(database => (
            <DatabaseRow key={database.id} database={database} projects={projects} open={opened === database.id} onOpen={() => setOpened(opened === database.id ? null : database.id)} onLook={onLook} onUpdate={() => choose(database.id)} onShow={onShowInCatalogue ? phase => onShowInCatalogue(database.id, phase) : undefined} onError={setError} />
          ))}
        </tbody>
      </table>
      <div className="import-backup">
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError(null);
            void makeBackup().then(
              blob => downloadBlob(`hvac-library-${nowIso().slice(0, 10)}.json`, blob),
              () => setError('The backup could not be made.'),
            );
          }}
        >
          Back up the Library
        </button>
        <p className="muted import-note">
          One file with every database, picture, STP model and system template, to keep or take to another browser: drop it above to restore it. Projects are not in it. Databases stay in this browser, and their figures are planning values: confirm them on a current submittal.
        </p>
      </div>
    </div>
  );
}

/** What a backup holds, and which of its databases to put back. */
function RestoreBackup({ backup, databases, onCancel, onDone, onError }: { backup: LibraryBackup; databases: readonly ItemDatabase[]; onCancel: () => void; onDone: (text: string) => void; onError: (text: string | null) => void }) {
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const chosen = backup.databases.filter(item => !left.has(item.id));
  const others = [count(backup.pictures.length, 'picture'), count(backup.models.length, 'STP model'), count(backup.templates.length, 'system template')].join(', ');
  return (
    <section className="import-restore" aria-label="Restore a backup">
      <h4>Library backup{backup.savedAt ? ` of ${new Date(backup.savedAt).toLocaleString()}` : ''}</h4>
      {backup.databases.length > 0 ? (
        <ul>
          {backup.databases.map(item => {
            const here = databases.find(database => database.id === item.id);
            return (
              <li key={item.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!left.has(item.id)}
                    onChange={() => {
                      const next = new Set(left);
                      if (!next.delete(item.id)) next.add(item.id);
                      setLeft(next);
                    }}
                  />
                  <span>
                    <strong>{item.name}</strong> <span className="muted">{contents(item)}</span>
                  </span>
                </label>
                <span className={here ? 'import-state is-look' : 'import-state is-ready'}>{here ? `Replaces ${here.name} as it is here` : 'New'}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">It holds no databases.</p>
      )}
      <p className="muted">Also in it: {others}. Those already here are kept.</p>
      <div className="button-row">
        <button type="button" className="btn" disabled={busy != null} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy != null}
          onClick={() => {
            onError(null);
            setBusy('Restoring…');
            restoreBackup(backup, new Set(chosen.map(item => item.id)), setBusy).then(
              errors => onDone(`Restored ${count(chosen.length, 'database')}, ${others}.${errors.length > 0 ? ` Could not be restored: ${errors.join(', ')}.` : ''}`),
              () => {
                setBusy(null);
                onError('The browser refused to store the backup: its storage may be full. Nothing was restored.');
              },
            );
          }}
        >
          Restore
        </button>
        {busy && <span className="import-meta" role="status">{busy}</span>}
      </div>
    </section>
  );
}

function BuiltinRow() {
  const on = isBuiltinOn();
  const products = CATALOG.filter(item => !item.legacy);
  return (
    <tr className={on ? undefined : 'is-off'}>
      <td>
        <input type="checkbox" aria-label="List the built-in items" checked={on} onChange={() => setBuiltinOn(!on)} />
      </td>
      <td className="import-fixed">Built in</td>
      <td>{contents({ products, materials: BUILTIN_MATERIALS, assemblies: BUILTIN_ASSEMBLIES })}</td>
      <td>
        Starter set
        <div className="cell-sub">Ducts, loads, site items and system templates always show.</div>
      </td>
      <td></td>
      <td></td>
    </tr>
  );
}

function DatabaseRow({ database, projects, open, onOpen, onLook, onUpdate, onShow, onError }: { database: ItemDatabase; projects: readonly Project[]; open: boolean; onOpen: () => void; onLook: (productId: string, part: 'picture' | 'model') => void; onUpdate: () => void; onShow?: (phase: 'spaces' | 'systems') => void; onError: (message: string | null) => void }) {
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState(database.name);
  useEffect(() => setName(database.name), [database.name]);
  const users = useMemo(() => projectsUsing(projects, database), [projects, database]);
  const needing = asking ? databasesNeeding(database) : [];
  const kinds = kindsIn(database);
  const total = itemCount(database);
  const on = !database.off;
  const rename = () => {
    const next = name.trim();
    if (!next || next === database.name) {
      setName(database.name);
      return;
    }
    const identity = { id: database.id, name: freshName(next) };
    const own = <T extends object>(items: T[]): T[] => items.map(item => ({ ...item, database: identity }));
    saveDatabase({ ...database, name: identity.name, products: own(database.products), materials: own(database.materials), assemblies: own(database.assemblies) }).catch(() => onError('The new name could not be stored.'));
  };
  const download = () => {
    if (kinds.length === 1) downloadText(`${fileSlug(database.name)}.csv`, databaseCsv(kinds[0], database), CSV);
    else downloadText(`${fileSlug(database.name)}.json`, databaseJson(database), 'application/json');
  };
  return (
    <>
    <tr className={on ? undefined : 'is-off'}>
      <td>
        <input type="checkbox" aria-label={`List the items of ${database.name}`} checked={on} onChange={() => void setDatabaseOn(database.id, !on).catch(() => onError('That could not be stored.'))} />
      </td>
      <td>
        <input
          className="import-name"
          aria-label="Database name"
          value={name}
          onChange={event => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </td>
      <td>{contents(database)}</td>
      <td>
        {database.fileName || 'Added by hand'}
        <div className="cell-sub">{database.updatedAt ? new Date(database.updatedAt).toLocaleDateString() : ''}</div>
      </td>
      <td>{users.length === 0 ? 'No project' : users.length > 2 ? `${users.slice(0, 2).join(', ')} and ${users.length - 2} more` : users.join(', ')}</td>
      <td>
        {asking ? (
          <div className="import-ask">
            <span>
              Remove {count(total, 'item')} from the Catalogue? This can’t be undone.
              {users.length > 0 ? ` ${users.length === 1 ? 'The project that uses them keeps its copy.' : `The ${users.length} projects that use them keep their copies.`}` : ''}
              {needing.length > 0 ? ` Stackups in ${needing.map(item => item.name).join(', ')} have layers of its materials and lose those figures.` : ''}
            </span>
            <button type="button" className="btn danger" onClick={() => void removeDatabase(database.id).catch(() => onError('The database could not be removed.'))}>
              Remove
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Keep
            </button>
          </div>
        ) : (
          <div className="button-row import-row-actions">
            <button type="button" className="btn" aria-expanded={open} onClick={onOpen}>
              {open ? 'Hide items' : 'Items and pictures'}
            </button>
            {onShow && on && (kinds.includes('equipment') || database.assemblies.length > 0) && (
              <button type="button" className="btn" onClick={() => onShow(kinds.includes('equipment') ? 'systems' : 'spaces')}>
                See in Catalogue
              </button>
            )}
            <button type="button" className="btn" onClick={onUpdate}>
              Import newer file
            </button>
            <button type="button" className="btn" onClick={download}>
              Download {kinds.length > 1 ? 'JSON' : 'CSV'}
            </button>
            <button type="button" className="btn danger" onClick={() => setAsking(true)}>
              Remove
            </button>
          </div>
        )}
      </td>
    </tr>
    {open && (
      <tr className="import-items">
        <td colSpan={6}>
          <DatabaseItems database={database} onLook={onLook} />
        </td>
      </tr>
    )}
    </>
  );
}

const asProduct = (item: AnyItem) => item as CatalogProduct;
const asMaterial = (item: AnyItem) => item as ConstructionMaterial;
const asAssembly = (item: AnyItem) => item as ConstructionAssembly;

function itemText(kind: ImportKind, item: AnyItem): string {
  if (kind === 'equipment') return equipmentSearchText(asProduct(item));
  if (kind === 'materials') return `${item.name} ${constructionCategoryLabel[asMaterial(item).category]} ${asMaterial(item).potentialSupplier}`;
  return `${item.name} ${constructionCategoryLabel[asAssembly(item).category]} ${ASSEMBLY_FAMILIES.find(family => family.id === asAssembly(item).family)?.label ?? ''}`;
}

/** The items of one database, each in 2D and 3D, one kind at a time. */
function DatabaseItems({ database, onLook }: { database: ItemDatabase; onLook: (productId: string, part: 'picture' | 'model') => void }) {
  const kinds = kindsIn(database);
  const [picked, setPicked] = useState<ImportKind | null>(null);
  const kind = picked && kinds.includes(picked) ? picked : (kinds[0] ?? 'equipment');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const all = itemsOfKind(kind, database);
  const items = all.filter(item => matchesSearch(query, itemText(kind, item)));
  const heads: Record<ImportKind, string[]> = { equipment: ['Item', 'Type', 'Size'], materials: ['Material', 'Category', 'Thickness', 'R', 'U'], stackups: ['Stackup', 'Surface and class', 'Layers', 'R'] };
  const cells = (item: AnyItem): ReactNode[] => {
    if (kind === 'equipment') {
      const product = asProduct(item);
      return [
        <>
          <strong>{product.name}</strong>
          <div className="cell-sub">{[product.manufacturer === 'Not stated' ? '' : product.manufacturer, product.model === product.name ? '' : product.model].filter(Boolean).join(' ')}</div>
        </>,
        getEquipmentType(product.typeId)?.label ?? '',
        product.dimensions?.stated ?? 'Not stated',
      ];
    }
    if (kind === 'materials') {
      const material = asMaterial(item);
      return [<strong key="name">{material.name}</strong>, constructionCategoryLabel[material.category], formatThickness(material.thicknessMm, 'IP'), formatR(material, 'IP'), formatU(material, 'IP')];
    }
    const assembly = asAssembly(item);
    return [
      <strong key="name">{assembly.name}</strong>,
      <>
        {constructionCategoryLabel[assembly.category]}
        <div className="cell-sub">{ASSEMBLY_FAMILIES.find(family => family.id === assembly.family)?.label ?? ''}</div>
      </>,
      assembly.layers.map(layer => allMaterials().find(material => material.id === layer.materialId)?.name ?? 'Missing material').join(' · '),
      formatResistance(stackResistance(assembly.layers, allMaterials(), assembly.series), 'IP'),
    ];
  };
  if (kinds.length === 0) return <p className="muted">This database is empty.</p>;
  return (
    <>
      {kinds.length > 1 && (
        <div className="chip-row import-kinds" role="group" aria-label="Kind">
          {kinds.map(id => (
            <button
              key={id}
              type="button"
              className={id === kind ? 'active' : ''}
              aria-pressed={id === kind}
              onClick={() => {
                setPicked(id);
                setShown(PAGE);
              }}
            >
              {KIND_LABEL[id]} {itemsOfKind(id, database).length}
            </button>
          ))}
          <button type="button" className="link-button" onClick={() => downloadText(`${fileSlug(database.name)}-${kind}.csv`, databaseCsv(kind, database), CSV)}>
            Download {KIND_LABEL[kind].toLowerCase()} as CSV
          </button>
        </div>
      )}
      {all.length > 8 && <input type="search" className="import-search" aria-label={`Search ${database.name}`} placeholder="Search this database" value={query} onChange={event => setQuery(event.target.value)} />}
      <table className="data-table">
        <thead>
          <tr>
            <th className="import-pictures">2D and 3D</th>
            {heads[kind].map(head => (
              <th key={head}>{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.slice(0, shown).map(item => (
            <tr key={item.id}>
              <td>{kind === 'equipment' ? <ProductPictures product={asProduct(item)} onPick={part => onLook(item.id, part)} /> : kind === 'materials' ? <MaterialPictures item={asMaterial(item)} /> : <StackPictures item={asAssembly(item)} />}</td>
              {cells(item).map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={1 + heads[kind].length}>No items match.</td>
            </tr>
          )}
        </tbody>
      </table>
      {items.length > shown && (
        <button type="button" className="btn import-more" onClick={() => setShown(shown + PAGE)}>
          Show {Math.min(PAGE, items.length - shown)} more
        </button>
      )}
    </>
  );
}

function TypeSelect({ kind, value, label, onChange }: { kind: ImportKind; value: string; label: string; onChange: (id: string) => void }) {
  return (
    <select aria-label={label} value={value} className={value ? undefined : 'is-missing'} onChange={event => onChange(event.target.value)}>
      <option value="">Pick a type</option>
      {typeChoices(kind).map(group => (
        <optgroup key={group.label} label={group.label}>
          {group.types.map(type => (
            <option key={type.id} value={type.id}>
              {type.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Every material a layer can be, the likely one first. */
function MaterialSelect({ known, value, suggested, label, onChange }: { known: readonly ConstructionMaterial[]; value: string; suggested: string | null; label: string; onChange: (id: string) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, ConstructionMaterial[]>();
    for (const item of known) {
      const key = item.database?.name ?? 'Built in';
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map];
  }, [known]);
  const likely = known.find(item => item.id === suggested);
  return (
    <select aria-label={label} value={value} className={value ? undefined : 'is-missing'} onChange={event => onChange(event.target.value)}>
      <option value="">Pick a material</option>
      {likely && (
        <optgroup label="Likely">
          <option value={likely.id}>{likely.name}</option>
        </optgroup>
      )}
      {groups.map(([name, items]) => (
        <optgroup key={name} label={name}>
          {items.filter(item => item !== likely).map(item => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function MatchStep({ job, databases, onChange, onCancel, onNext }: { job: Job; databases: readonly ItemDatabase[]; onChange: (job: Job) => void; onCancel: () => void; onNext: () => void }) {
  const { kind, table, mapping } = job;
  const missing = useMemo(() => new Set(columnsWithoutUnit(kind, table, mapping)), [kind, table, mapping]);
  const unknown = useMemo(() => unknownTypes(kind, table, mapping), [kind, table, mapping]);
  const known = useMemo(() => materialsFor(job.into), [job.into]);
  const strange = useMemo(() => (kind === 'stackups' ? unknownMaterials(table, mapping, known) : []), [kind, table, mapping, known]);
  const has = (id: string) => mapping.fields.includes(id);
  const samples = useMemo(() => table.headers.map((_, i) => [...new Set(table.rows.map(row => row[i]).filter(Boolean))].slice(0, 3)), [table]);
  const guesses = useMemo(() => guessMapping(kind, table), [kind, table]);
  const fieldOf = (id: string) => importField(kind, id);
  const setField = (column: number, id: string | null) => {
    const fields = mapping.fields.map((field, i) => (i === column ? id : id != null && field === id && !fieldOf(id).many ? null : field));
    const units = mapping.units.map((unit, i) => {
      if (i !== column) return fields[i] ? unit : null;
      return id && unitsFor(fieldOf(id).kind).includes(unit ?? '') ? unit : id && guesses.fields[i] === id ? guesses.units[i] : null;
    });
    onChange({ ...job, mapping: { fields, units } });
  };
  const setUnit = (column: number, unit: string | null) => onChange({ ...job, mapping: { ...mapping, units: mapping.units.map((item, i) => (i === column ? unit : item)) } });
  const need =
    kind === 'equipment'
      ? !has('name') && !has('manufacturer') && !has('model')
        ? 'Match a column to Name, Manufacturer or Model.'
        : ''
      : !has('name') && !(kind === 'stackups' && has('id'))
        ? 'Match a column to Name.'
        : kind === 'stackups' && !has('layer')
          ? 'Match a column to Layer.'
          : '';
  const blocked = need !== '' || missing.size > 0;
  return (
    <>
      <div className="import-scroll">
        <section className="import-into">
          <label className="field">
            <span>This list holds</span>
            <select value={kind} onChange={event => {
              const next = event.target.value as ImportKind;
              onChange({ ...job, kind: next, mapping: guessMapping(next, table), types: {}, rowTypes: {}, left: new Set(), remembered: false });
            }}>
              {KIND_ORDER.map(id => (
                <option key={id} value={id}>
                  {KIND_LABEL[id]}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">{KIND_HINT[kind]}</p>
        </section>
        {job.remembered && <p className="import-info">Matched as last time, for a file with the same columns.</p>}
        <table className="data-table import-match">
          <thead>
            <tr>
              <th>Column in your file</th>
              <th>First values</th>
              <th>What it is</th>
              <th>Unit</th>
            </tr>
          </thead>
          <tbody>
            {table.headers.map((header, i) => {
              const field = mapping.fields[i] ? fieldOf(mapping.fields[i]!) : null;
              const units = field ? unitsFor(field.kind) : [];
              return (
                <tr key={i} className={field ? undefined : 'is-unused'}>
                  <td>
                    <strong>{header}</strong>
                  </td>
                  <td className="import-samples">{samples[i].join(' · ') || <span className="muted">Empty</span>}</td>
                  <td>
                    <select aria-label={`What ${header} is`} value={field?.id ?? ''} onChange={event => setField(i, event.target.value || null)}>
                      <option value="">Not used</option>
                      {IMPORT_FIELDS[kind].map(item => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    {field?.hint && <div className="cell-sub">{field.hint}</div>}
                  </td>
                  <td>
                    {units.length > 0 && (
                      <select aria-label={`Unit of ${header}`} className={missing.has(i) ? 'is-missing' : undefined} value={mapping.units[i] ?? ''} onChange={event => setUnit(i, event.target.value || null)}>
                        <option value="">{missing.has(i) ? 'Choose a unit' : 'Written in the cells'}</option>
                        {units.map(unit => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {unknown.length > 0 && (
          <section className="import-types">
            <h4>{kind === 'equipment' ? 'Types' : kind === 'materials' ? 'Categories' : 'Surfaces'} the app doesn’t know by that name</h4>
            <p className="muted">{kind === 'equipment' ? 'A type gives an item its connections, plan symbol and 3D model.' : kind === 'materials' ? 'A category says where a material is listed.' : 'A surface says what a stackup can be put on, and its class how it is drawn.'}</p>
            <ul>
              {unknown.slice(0, 60).map(item => (
                <li key={item.text}>
                  <span>
                    <strong>{item.text}</strong> <span className="muted">{count(item.count, 'row')}</span>
                  </span>
                  <TypeSelect
                    kind={kind}
                    label={`${TYPE_LABEL[kind]} for ${item.text}`}
                    value={job.types[item.text] ?? item.suggested ?? ''}
                    onChange={id => {
                      const { [item.text]: _old, ...rest } = job.types;
                      onChange({ ...job, types: id ? { ...rest, [item.text]: id } : rest });
                    }}
                  />
                </li>
              ))}
            </ul>
            {unknown.length > 60 && <p className="muted">And {unknown.length - 60} more. Pick those in the next step.</p>}
          </section>
        )}
        {strange.length > 0 && (
          <section className="import-types">
            <h4>Layers whose material isn’t in the Library by that name</h4>
            <p className="muted">Pick the material each one is, or import your materials first. A stackup with a layer left open can’t be used.</p>
            <ul>
              {strange.slice(0, 60).map(item => (
                <li key={item.text}>
                  <span>
                    <strong>{item.text}</strong> <span className="muted">{count(item.count, 'layer')}</span>
                  </span>
                  <MaterialSelect
                    label={`Material for ${item.text}`}
                    known={known}
                    value={job.materials[item.text] ?? ''}
                    suggested={item.suggested}
                    onChange={id => {
                      const { [item.text]: _old, ...rest } = job.materials;
                      onChange({ ...job, materials: id ? { ...rest, [item.text]: id } : rest });
                    }}
                  />
                </li>
              ))}
            </ul>
            {strange.length > 60 && <p className="muted">And {strange.length - 60} more.</p>}
          </section>
        )}
        {!has('type') && <p className="import-info">{kind === 'equipment' ? 'No column says what type each item is. The app suggests types from the names; you check them in the next step.' : kind === 'materials' ? 'No column says each material’s category. The app suggests one from the names; you check them in the next step.' : 'No column says what surface each stackup is for. The app suggests one from the names; you check them in the next step.'}</p>}
        {kind === 'stackups' && (
          <label className="import-reversed">
            <input type="checkbox" checked={job.reversed} onChange={event => onChange({ ...job, reversed: event.target.checked })} />
            <span>
              My layers run the other way
              <span className="cell-sub">The app lists walls and roofs from outside to inside, floors from the top down, and ceilings from the room up.</span>
            </span>
          </label>
        )}
        <section className="import-into">
          <label className="field">
            <span>Add to</span>
            <select value={job.into ?? ''} onChange={event => onChange({ ...job, into: event.target.value || null })}>
              <option value="">A new database</option>
              {databases.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {job.into == null && (
            <label className="field">
              <span>Name</span>
              <input value={job.newName} onChange={event => onChange({ ...job, newName: event.target.value })} />
            </label>
          )}
        </section>
      </div>
      <footer className="import-foot">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <span className="import-meta">
          {need ? need : missing.size > 0 ? `Choose a unit for ${[...missing].map(i => table.headers[i]).join(', ')}.` : ''}
        </span>
        <button type="button" className="btn primary" disabled={blocked} onClick={onNext}>
          Check items
        </button>
      </footer>
    </>
  );
}

const STATUS = { ready: 'Ready', look: 'Check', stop: 'Can’t be used' } as const;
const EDITED: Record<ImportKind, string[]> = { equipment: ['airflow', 'cooling', 'heating', 'length', 'width', 'height'], materials: ['thickness', 'resistance', 'transmittance', 'conductivity', 'density', 'specificHeat', 'shgc'], stackups: [] };
type Filter = 'all' | ImportRow['status'] | 'fresh' | 'changed' | 'same';

function CheckStep({ job, databases, onBack, onChange, onAdd }: { job: Job; databases: readonly ItemDatabase[]; onBack: () => void; onChange: (job: Job) => void; onAdd: (rows: ImportRow[], table: RawTable) => Promise<void> }) {
  const { kind, table, mapping, rowTypes, left } = job;
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [saving, setSaving] = useState(false);
  const types = useMemo(() => {
    const suggested = Object.fromEntries(unknownTypes(kind, table, mapping).flatMap(item => (item.suggested ? [[item.text, item.suggested]] : [])));
    // Suggestions shown in the first step were accepted by going on.
    return { ...suggested, ...job.types };
  }, [kind, table, mapping, job.types]);
  const rows = useMemo(
    () => checkRows(kind, table, mapping, { types, rowTypes, fileName: job.fileName, known: materialsFor(job.into), materials: job.materials, reversed: job.reversed }),
    [kind, table, mapping, types, rowTypes, job.fileName, job.into, job.materials, job.reversed],
  );
  const totals = { all: rows.length, ready: 0, look: 0, stop: 0 };
  for (const row of rows) totals[row.status] += 1;
  // A row being put right stays in view until the filter is picked again.
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const going = useMemo(() => rows.filter(row => row.make && !left.has(row.index)), [rows, left]);
  const columnOf = (id: string) => mapping.fields.indexOf(id);
  const columns = EDITED[kind].filter(id => columnOf(id) >= 0);
  const nameColumn = columnOf('name');
  const setCell = (row: ImportRow, column: number, value: string) => {
    setHeld(current => new Set(current).add(row.index));
    const those = new Set(row.rows ?? [row.index]);
    onChange({ ...job, table: { ...table, rows: table.rows.map((cells, i) => (those.has(i) ? cells.map((cell, j) => (j === column ? value : cell)) : cells)) } });
  };
  const existing = databases.find(item => item.id === job.into);
  /** What adding these rows does to the database they go into, and each row's item. */
  const { found, idOf } = useMemo(() => {
    const ids = new Map<number, string>();
    if (!existing) return { found: null, idOf: ids };
    const incoming: ItemSet = { products: [], materials: [], assemblies: [] };
    for (const row of going) {
      const made = itemsFrom([row], existing);
      incoming.products.push(...made.products);
      incoming.materials.push(...made.materials);
      incoming.assemblies.push(...made.assemblies);
      const item = kind === 'equipment' ? made.products[0] : kind === 'materials' ? made.materials[0] : made.assemblies[0];
      if (item) ids.set(row.index, item.id);
    }
    return { found: compare(kind, existing, incoming), idOf: ids };
  }, [existing, going, kind]);
  const changeOf = (row: ImportRow): { id: 'fresh' | 'changed' | 'same'; notes: string[] } | null => {
    const id = idOf.get(row.index);
    if (!found || !id) return null;
    const changes = found.changed.get(id);
    return found.fresh.has(id) ? { id: 'fresh', notes: [] } : changes ? { id: 'changed', notes: changes } : { id: 'same', notes: [] };
  };
  const listed = rows.filter(row => filter === 'all' || row.status === filter || changeOf(row)?.id === filter || held.has(row.index));
  const filters: { id: Filter; label: string }[] = [
    ...(['all', 'ready', 'look', 'stop'] as const).map(id => ({ id, label: `${id === 'all' ? 'All' : STATUS[id]} ${totals[id]}` })),
    ...(found
      ? ([
          { id: 'fresh', label: `New ${found.fresh.size}` },
          { id: 'changed', label: `Changed ${found.changed.size}` },
          { id: 'same', label: `The same ${found.same.size}` },
        ] as const)
      : []),
  ];
  return (
    <>
      <div className="chip-row import-filters" role="group" aria-label="Show">
        {filters.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={filter === id ? 'active' : ''}
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              setHeld(new Set());
              setShown(PAGE);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="import-scroll">
        <table className="data-table import-check">
          <thead>
            <tr>
              <th>Add</th>
              <th>Line</th>
              <th>State</th>
              <th>Name</th>
              <th>{TYPE_LABEL[kind]}</th>
              {kind === 'stackups' && <th>Layers</th>}
              {columns.map(id => (
                <th key={id}>
                  {importField(kind, id).label}
                  {mapping.units[columnOf(id)] ? ` (${mapping.units[columnOf(id)]})` : ''}
                </th>
              ))}
              {found && <th>What changes</th>}
              <th>What to know</th>
            </tr>
          </thead>
          <tbody>
            {listed.slice(0, shown).map(row => {
              const change = changeOf(row);
              return (
              <tr key={row.index} className={left.has(row.index) ? 'is-unused' : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Add ${row.name || `line ${row.line}`}`}
                    disabled={!row.make}
                    checked={!!row.make && !left.has(row.index)}
                    onChange={() => {
                      const next = new Set(left);
                      if (!next.delete(row.index)) next.add(row.index);
                      onChange({ ...job, left: next });
                    }}
                  />
                </td>
                <td className="num">{row.line}</td>
                <td>
                  <span className={`import-state is-${row.status}`}>{STATUS[row.status]}</span>
                </td>
                <td>
                  {nameColumn >= 0 ? <input className="import-cell is-name" aria-label={`Name, line ${row.line}`} value={table.rows[row.index][nameColumn]} placeholder={row.name} onChange={event => setCell(row, nameColumn, event.target.value)} /> : row.name}
                </td>
                <td>
                  <TypeSelect
                    kind={kind}
                    label={`${TYPE_LABEL[kind]}, line ${row.line}`}
                    value={row.typeId ?? ''}
                    onChange={id => {
                      setHeld(current => new Set(current).add(row.index));
                      const { [row.index]: _old, ...rest } = rowTypes;
                      onChange({ ...job, rowTypes: id ? { ...rest, [row.index]: id } : rest });
                    }}
                  />
                </td>
                {kind === 'stackups' && (
                  <td className="import-layers">
                    <ol>
                      {(row.layers ?? []).map((layer, i) => (
                        <li key={i} className={layer.known ? undefined : 'is-missing'}>
                          {layer.text}
                        </li>
                      ))}
                    </ol>
                  </td>
                )}
                {columns.map(id => (
                  <td key={id}>
                    <input className="import-cell" aria-label={`${importField(kind, id).label}, line ${row.line}`} value={table.rows[row.index][columnOf(id)]} placeholder="Not stated" onChange={event => setCell(row, columnOf(id), event.target.value)} />
                  </td>
                ))}
                {found && (
                  <td className="import-changes">
                    {change && <span className={`import-change is-${change.id}`}>{change.id === 'fresh' ? 'New' : change.id === 'changed' ? 'Changed' : 'The same'}</span>}
                    {change?.notes.map(note => (
                      <div key={note} className="cell-sub">
                        {note}
                      </div>
                    ))}
                  </td>
                )}
                <td className="import-notes">{row.notes.join(' ')}</td>
              </tr>
              );
            })}
            {listed.length === 0 && (
              <tr>
                <td colSpan={6 + columns.length + (kind === 'stackups' ? 1 : 0) + (found ? 1 : 0)}>No rows here.</td>
              </tr>
            )}
          </tbody>
        </table>
        {listed.length > shown && (
          <button type="button" className="btn import-more" onClick={() => setShown(shown + PAGE)}>
            Show {Math.min(PAGE, listed.length - shown)} more of {(listed.length - shown).toLocaleString('en-US')}
          </button>
        )}
        {found && found.gone.length > 0 && (
          <section className="import-gone">
            <h4>
              {count(found.gone.length, 'item')} in {existing!.name} {found.gone.length === 1 ? 'isn’t' : 'aren’t'} in this file
            </h4>
            <p className="muted">
              {found.gone.slice(0, 12).map(item => item.name).join(', ')}
              {found.gone.length > 12 ? ` and ${found.gone.length - 12} more` : ''}
            </p>
            <label>
              <input type="checkbox" checked={job.dropGone} onChange={event => onChange({ ...job, dropGone: event.target.checked })} />
              <span>Remove {found.gone.length === 1 ? 'it' : 'them'} from the database. Projects that use {found.gone.length === 1 ? 'it keep their copy' : 'them keep their copies'}.</span>
            </label>
          </section>
        )}
      </div>
      <footer className="import-foot">
        <button type="button" className="btn" onClick={onBack}>
          Back
        </button>
        <span className="import-meta">
          {found
            ? `${found.fresh.size} new, ${found.changed.size} changed, ${found.same.size} the same${found.gone.length > 0 ? `, ${found.gone.length} ${job.dropGone ? 'removed' : 'kept though not in this file'}` : ''}.`
            : rows.length - going.length > 0
              ? `${count(rows.length - going.length, kind === 'stackups' ? 'stackup' : 'row')} will be left out.`
              : ''}
        </span>
        <button
          type="button"
          className="btn primary"
          disabled={going.length === 0 || saving}
          onClick={() => {
            setSaving(true);
            void onAdd(going, table).finally(() => setSaving(false));
          }}
        >
          {existing && job.rest.length === 0 && job.part === '' ? `Update ${existing.name}` : `Add ${count(going.length, ...counted[kind])}`}
        </button>
      </footer>
    </>
  );
}
