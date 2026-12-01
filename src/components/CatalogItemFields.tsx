'use client';

/** A catalogue item in the inspector, before it is in the project: what it looks like, its figures, and how to add it. */
import { SECTION_LABEL, unitSections } from '@/domain/airUnits';
import { CATEGORY_LABEL, getProduct, shelfOf } from '@/domain/catalog';
import { parseCatalogDrag } from '@/domain/catalogDrag';
import { CONTROL_HOW, getControlProduct } from '@/domain/controlCatalog';
import { IO_LABEL, SENSOR_IO, SENSOR_LABEL, VALVE_LABEL } from '@/domain/controls';
import { plainName } from '@/domain/catalogNames';
import { ASSEMBLY_FAMILIES, findConstruction, formatThickness, getAssembly, stackResistance, type ConstructionAssembly, type ConstructionMaterial } from '@/domain/constructionLibrary';
import { getDuctProduct, roughnessLabel, sizeSummary, streamLabels } from '@/domain/ductCatalog';
import { getLoadProduct, LOAD_CATEGORY_LABEL } from '@/domain/loadCatalog';
import { loadSpec } from '@/domain/loads';
import { buildOutdoor, getOutdoorProduct } from '@/domain/outdoor';
import { getSystemPackage, packageSummary } from '@/domain/systemPackages';
import type { LoadItem, Project } from '@/domain/types';
import { formatLength, formatPower } from '@/domain/units';
import { WALL_TYPES } from '@/domain/walls';
import { ConstructionSpecSummary, productSpecRows, stackThicknessMm } from './Inspector';
import { ControlPictures, DuctPictures, EquipmentPictures, LoadPictures, OutdoorPictures } from './ItemPictures';
import { OpeningPicture, PackagePicture } from './itemSymbols';
import { StackBlock, StackPicture } from './StackPictures';

type Row = { label: string; value: string };

function Specs({ rows }: { rows: readonly (Row | null)[] }) {
  return (
    <dl className="spec-list">
      {rows.map(row => row && (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const times = (count: number) => (count === 0 ? 'Not used yet' : `${count} placed`);

function Frame({ kind, name, used, pictures, how, children }: { kind: string; name: string; used?: number; pictures: React.ReactNode; how: string; children?: React.ReactNode }) {
  return (
    <div className="stack props">
      <header className="prop-head">
        <p className="prop-kicker">Catalogue · {kind}</p>
        <h2>{name}</h2>
      </header>
      {pictures}
      {used != null && (
        <div className="stat-row">
          <span>{times(used)}</span>
        </div>
      )}
      <p className="catalog-how">{how}</p>
      {children}
    </div>
  );
}

function StackFrame({ name, kind, item, how, note, project, materials }: { name: string; kind: string; item: ConstructionAssembly; how: string; note?: string; project: Project; materials: ConstructionMaterial[] }) {
  const family = ASSEMBLY_FAMILIES.find(entry => entry.id === item.family)?.label;
  return (
    <Frame
      kind={kind}
      name={name}
      how={how}
      pictures={
        <div className="item-pictures is-card" role="img" aria-label={`${name} in 2D and 3D`}>
          <figure>
            <StackPicture layers={item.layers} category={item.category} w={124} h={84} />
            <figcaption>2D</figcaption>
          </figure>
          <figure>
            <StackBlock layers={item.layers} category={item.category} w={118} h={84} />
            <figcaption>3D</figcaption>
          </figure>
        </div>
      }
    >
      {note && <p className="muted">{note}</p>}
      <section className="prop-block">
        <p className="prop-section">Specs</p>
        <ConstructionSpecSummary layers={item.layers} materials={materials} series={item.series} units={project.units} thicknessMm={stackThicknessMm(item.layers, materials)} />
      </section>
      <section className="prop-block">
        <p className="prop-section">Layers</p>
        <ol className="catalog-layers">
          {item.layers.map((layer, index) => {
            const material = findConstruction(materials, layer.materialId);
            const mm = layer.thicknessMm ?? material?.thicknessMm ?? null;
            const r = stackResistance([layer], materials, true);
            return (
              <li key={index}>
                {material?.name ?? 'Missing material'}
                <small>{[mm == null ? null : formatThickness(mm, project.units), r == null ? null : `R-${r.toFixed(1)}`].filter(Boolean).join(' · ')}</small>
              </li>
            );
          })}
        </ol>
      </section>
      <Specs
        rows={[
          name !== item.name ? { label: 'Construction', value: item.name } : null,
          family ? { label: 'Class', value: family } : null,
          item.typicalUse ? { label: 'Use', value: item.typicalUse } : null,
          { label: 'Source', value: item.source || 'Not stated' },
          item.notes ? { label: 'Notes', value: item.notes } : null,
          item.database ? { label: 'Database', value: item.database.name } : null,
        ]}
      />
    </Frame>
  );
}

const GONE = <p className="muted">This item is no longer in the Library.</p>;

export function CatalogItemFields({ project, token, materials }: { project: Project; token: string; materials: ConstructionMaterial[] }) {
  const pick = parseCatalogDrag(token);
  const units = project.units;
  if (pick?.kind === 'equipment') {
    const product = getProduct(pick.id);
    if (!product) return GONE;
    const sections = product.unit ? unitSections({ catalogId: product.id }).map(section => SECTION_LABEL[section.kind]) : [];
    const used = project.equipment.filter(item => item.catalogId === product.id).reduce((sum, item) => sum + item.quantity, 0);
    return (
      <Frame kind={CATEGORY_LABEL[shelfOf(product)]} name={plainName(product)} used={used} pictures={<EquipmentPictures item={{ catalogId: product.id }} />} how={product.terminal ? 'Drag it into a space. It joins the nearest system that carries its air.' : 'Drag it onto the plan.'}>
        <section className="prop-block">
          <p className="prop-section">Specs</p>
          <Specs
            rows={[
              ...productSpecRows(product, units),
              sections.length > 0 ? { label: 'Inside', value: sections.join(', ') } : null,
              product.gaps.length > 0 ? { label: 'Gaps', value: product.gaps.join(' ') } : null,
            ]}
          />
        </section>
        <p className="muted">Planning values. Confirm them on a current submittal.</p>
      </Frame>
    );
  }
  if (pick?.kind === 'load') {
    const product = getLoadProduct(pick.id);
    if (!product) return GONE;
    const fixture = product.category === 'fixtures';
    const shown: LoadItem = { id: `catalog-${product.id}`, loadId: product.id, roomId: null, quantity: 1, xM: 0, yM: 0, yawDeg: 0, lengthM: product.size?.lengthM ?? null, widthM: product.size?.widthM ?? null, heightM: product.size?.heightM ?? null, override: null, notes: '' };
    const size = product.size && [product.size.lengthM, product.size.widthM, product.size.heightM].map(side => (side == null ? '–' : formatLength(side, units, 2))).join(' × ');
    return (
      <Frame
        kind={`${LOAD_CATEGORY_LABEL[product.category]} · ${product.group}`}
        name={product.name}
        used={(project.loads ?? []).filter(item => item.loadId === product.id).length}
        pictures={<LoadPictures item={shown} name={product.name} />}
        how="Drag it into a space."
      >
        <section className="prop-block">
          <p className="prop-section">Specs</p>
          <Specs
            rows={[
              { label: 'Heat gain', value: loadSpec(product, units) },
              fixture || product.radiantW == null ? null : { label: 'Radiant part', value: formatPower(product.radiantW, units) },
              product.ratedW == null ? null : { label: 'Rated input', value: formatPower(product.ratedW, units) },
              product.standbyW == null ? null : { label: 'Idle input', value: formatPower(product.standbyW, units) },
              product.fuel ? { label: 'Fuel', value: product.fuel } : null,
              product.hooded == null ? null : { label: 'Hood', value: product.hooded ? 'Under a hood' : 'No hood' },
              size ? { label: 'Size', value: size } : null,
              { label: 'Source', value: product.source },
              product.note ? { label: 'Notes', value: product.note } : null,
            ]}
          />
        </section>
      </Frame>
    );
  }
  if (pick?.kind === 'duct') {
    const product = getDuctProduct(pick.id);
    if (!product) return GONE;
    return (
      <Frame kind="Ducts" name={product.name} used={(project.ducts ?? []).filter(run => run.catalogId === product.id).length} pictures={<DuctPictures product={product} />} how="Drag it onto the plan to start a run, or onto a duct to branch off it. Then click to bend.">
        <section className="prop-block">
          <p className="prop-section">Specs</p>
          <Specs
            rows={[
              { label: 'Manufacturer', value: product.manufacturer },
              { label: 'Model', value: product.model },
              { label: 'Kind', value: product.group },
              { label: 'Sizes', value: sizeSummary(product) },
              { label: 'Carries', value: [...new Set(streamLabels(product).split(', '))].join(', ') },
              { label: 'Material', value: product.material },
              { label: 'Pressure', value: product.pressure },
              { label: 'Roughness', value: roughnessLabel(product) },
              { label: 'Document', value: product.documentUrl ?? 'None' },
              product.gaps.length > 0 ? { label: 'Gaps', value: product.gaps.join(' ') } : null,
            ]}
          />
        </section>
      </Frame>
    );
  }
  if (pick?.kind === 'package') {
    const item = getSystemPackage(pick.id);
    if (!item) return GONE;
    const counts = new Map<string, number>();
    for (const member of item.members) {
      const product = getProduct(member.catalogId);
      const name = product ? plainName(product) : 'Missing product';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return (
      <Frame
        kind={`System templates · ${item.group}`}
        name={item.name}
        pictures={
          <div className="item-pictures is-card">
            <figure>
              <PackagePicture item={item} w={250} h={92} />
              <figcaption>2D</figcaption>
            </figure>
          </div>
        }
        how="Drag it onto the plan. Everything in it lands together, with its ducts."
      >
        <p className="muted">{item.description}</p>
        <section className="prop-block">
          <p className="prop-section">What is in it</p>
          <ul className="catalog-layers">
            {[...counts].map(([name, count]) => (
              <li key={name}>
                {name}
                <small>{count}</small>
              </li>
            ))}
          </ul>
          <p className="muted">{packageSummary(item)}</p>
        </section>
      </Frame>
    );
  }
  if (pick?.kind === 'outdoor') {
    const product = getOutdoorProduct(pick.id);
    const shown = buildOutdoor(pick.id, { xM: 0, yM: 0 }, { id: pick.id });
    if (!product || !shown) return GONE;
    const side = (metres: number) => formatLength(metres, units, 1);
    return (
      <Frame
        kind={product.group === 'area' ? 'Site areas' : 'Site objects'}
        name={product.name}
        used={(project.outdoor ?? []).filter(item => item.kind === product.id).length}
        pictures={<OutdoorPictures item={shown} name={product.name} />}
        how={product.form === 'area' ? 'Drag it onto the plan, or drag on the plan now to draw it. Esc stops.' : 'Drag it onto the plan, or click on the plan now where each one goes. Esc stops.'}
      >
        <section className="prop-block">
          <p className="prop-section">Specs</p>
          <Specs rows={[{ label: 'Size', value: `${side(product.lengthM)} × ${side(product.widthM)}` }, product.heightM > 0 ? { label: 'Height', value: side(product.heightM) } : null, { label: 'Walking in 3D', value: product.solid ? 'Stops you' : 'You can walk over it or past it' }]} />
        </section>
        <p className="muted">Drawn only: it does not change loads or checks. Sizes are planning assumptions.</p>
      </Frame>
    );
  }
  if (pick?.kind === 'control') {
    const product = getControlProduct(pick.id);
    if (!product) return GONE;
    const used = product.valve
      ? project.equipment.reduce((sum, item) => sum + (item.sections ?? []).reduce((inner, section) => inner + (section.valves ?? []).filter(valve => valve.kind === product.valve).length, 0), 0)
      : (project.controlPoints ?? []).filter(point => point.controlId === product.id).length;
    const io = product.sensor ? SENSOR_IO[product.sensor] : product.valve === 'solenoid' ? 'DO' : 'AO';
    return (
      <Frame kind={product.group} name={product.name} used={used} pictures={<ControlPictures product={product} />} how={CONTROL_HOW[product.place]}>
        <section className="prop-block">
          <p className="prop-section">Specs</p>
          <Specs rows={[product.sensor ? { label: 'Reads', value: SENSOR_LABEL[product.sensor] } : { label: 'Kind', value: VALVE_LABEL[product.valve!] }, { label: 'Point', value: `${io} · ${IO_LABEL[io]}` }, { label: 'Tags', value: `${product.prefix}-1, ${product.prefix}-2` }]} />
          <p className="muted">{product.note}</p>
        </section>
        <p className="muted">A placeholder for planning: no product is chosen and no sequence is run.</p>
      </Frame>
    );
  }
  if (pick?.kind === 'wall' || pick?.kind === 'stackup' || (pick?.kind === 'opening' && pick.assemblyId)) {
    const type = pick.kind === 'wall' ? WALL_TYPES.find(item => item.id === pick.id) : undefined;
    const item = getAssembly(type?.assemblyId ?? (pick.kind === 'opening' ? pick.assemblyId! : pick.id));
    if (!item) return GONE;
    const how =
      pick.kind === 'wall' ? 'Drag it onto a wall.' : pick.kind === 'stackup' ? 'Drag it into a space.' : `Drag it onto a wall, or onto a ${pick.opening} that is there to swap its construction.`;
    const kind = { wall: 'Walls', floor: 'Floors', ceiling: 'Ceilings', roof: 'Roofs', door: 'Doors', window: 'Windows' }[item.category];
    return <StackFrame name={type?.label ?? item.name} kind={kind} item={item} how={how} note={type?.detail} project={project} materials={materials} />;
  }
  if (pick?.kind === 'opening') {
    const used = project.rooms.reduce((sum, room) => sum + room.openings.filter(item => item.kind === pick.opening).length, 0);
    return (
      <Frame
        kind="Openings"
        name={pick.opening === 'door' ? 'Door' : 'Window'}
        used={used}
        pictures={
          <div className="item-pictures is-card">
            <figure>
              <OpeningPicture kind={pick.opening} w={124} h={84} />
              <figcaption>2D</figcaption>
            </figure>
            <figure>
              <StackBlock layers={[]} category={pick.opening} w={118} h={84} />
              <figcaption>3D</figcaption>
            </figure>
          </div>
        }
        how="Drag it onto a wall. Its construction, size and place can be changed once it is there."
      />
    );
  }
  return GONE;
}
