'use client';

/** Library: what an item is drawn with. Its 2D picture on the plan, and its 3D model. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { databaseProduct, equipmentSizeM, getProduct, isBuiltinProduct, prototypeOf, type CatalogProduct } from '@/domain/catalog';
import { downloadText, fileSlug } from '@/domain/download';
import { EQUIPMENT_TYPES } from '@/domain/equipmentTypes';
import { choiceOf, itemsWithFile, listModels, listPictures, modelFile, modelSource, removeItemFile, setChoices, turnedSize, type ItemChoice, type ModelTurn } from '@/domain/itemFiles';
import { equipmentLook } from '@/domain/itemLooks';
import { listDatabases, saveDatabase } from '@/domain/itemStore';
import { addModelFile, addPictureFile, modelChoiceFor } from './addItemFiles';
import { EquipmentPictures, ModelFilePicture } from './ItemPictures';
import { builtinModelUrl, lookStep } from './modelFile';
import { useItemDatabases } from './useItemDatabases';
import { useItemFiles } from './useItemFiles';

type Part = 'picture' | 'model';

/** The built-in items, one of each type: their symbols and models are there for any item. */
const BUILT_IN = EQUIPMENT_TYPES.filter(type => type.base && isBuiltinProduct(type.base)).filter((type, i, all) => all.findIndex(other => other.base === type.base) === i);

const inches = (m: number) => `${Number((m / 0.0254).toFixed(1))}`;
const sizeText = (size: readonly number[]) => `${size.map(inches).join(' × ')} in`;

/** The type, or the built-in item, an item is drawn as when nothing is picked. */
const standard = (product: CatalogProduct) => (isBuiltinProduct(product.id) ? 'Its own' : `As its type: ${EQUIPMENT_TYPES.find(type => type.id === product.typeId)?.label ?? prototypeOf(product).name}`);

function Option({ on, label, detail, onPick, children, onRemove }: { on: boolean; label: string; detail?: string; onPick: () => void; children: ReactNode; onRemove?: () => void }) {
  return (
    <div className={`look-option${on ? ' is-on' : ''}`}>
      <button type="button" aria-pressed={on} onClick={onPick} title={label}>
        <span className="look-option-picture">{children}</span>
        <strong>{label}</strong>
        {detail && <span className="cell-sub">{detail}</span>}
      </button>
      {onRemove && (
        <button type="button" className="look-remove" aria-label={`Remove the file ${label}`} title="Remove this file" onClick={onRemove}>
          ×
        </button>
      )}
    </div>
  );
}

export function LookDialog({ productId, start, onClose }: { productId: string; start: Part; onClose: () => void }) {
  useItemDatabases();
  const version = useItemFiles();
  const [part, setPart] = useState<Part>(start);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  // The database's data, not the copy an open project keeps.
  const product = databaseProduct(productId) ?? getProduct(productId);
  const choice = choiceOf(productId) ?? { id: productId };
  const ownModel = choice.model?.from === 'file' ? { file: modelFile(choice.model.id), turn: choice.model as ModelTurn } : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version: files come and go.
  const [pictures, models] = useMemo(() => [listPictures(), listModels()], [version]);
  if (!product) return null;
  const save = (next: Partial<ItemChoice>) => {
    setError(null);
    setChoices([{ ...choice, ...next }]).catch(() => setError('The choice could not be stored: this browser’s storage may be full.'));
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(`Reading ${file.name}…`);
    if (part === 'picture') {
      const added = await addPictureFile(file);
      if (added.ok) save({ picture: { from: 'file', id: added.file.id } });
      else setError(added.error);
    } else {
      const added = await addModelFile(file);
      if (added.ok) save({ model: modelChoiceFor(product, added.file) });
      else setError(added.error);
    }
    setBusy(null);
  };
  const remove = (id: string) => {
    setAsking(null);
    removeItemFile(id).catch(() => setError('The file could not be removed.'));
  };
  const size = equipmentSizeM(product);
  const database = product.database ? listDatabases().find(item => item.id === product.database!.id) : undefined;
  const standing = ownModel?.file ? turnedSize(ownModel.file.size, ownModel.turn) : null;
  const differs = !!standing && (!size.stated || [size.lengthM, size.widthM, size.heightM].some((side, i) => Math.abs(side - standing[i]) > Math.max(0.01, side * 0.02)));
  const takeSize = () => {
    if (!database || !standing) return;
    const [lengthM, widthM, heightM] = standing;
    const dimensions = { stated: sizeText(standing), status: 'assumption' as const, lengthM, widthM, heightM };
    const gaps = product.gaps.filter(gap => !gap.startsWith('Size not stated'));
    saveDatabase({ ...database, products: database.products.map(item => (item.id === product.id ? { ...item, dimensions, gaps } : item)) }).catch(() => setError('The size could not be stored.'));
  };
  const download = async () => {
    if (ownModel?.file) {
      const source = await modelSource(ownModel.file.id);
      if (!source) {
        setError('The file is not kept in this browser.');
        return;
      }
      const address = URL.createObjectURL(new Blob([source], { type: 'model/step' }));
      const link = document.createElement('a');
      link.href = address;
      link.download = ownModel.file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), 1000);
      return;
    }
    const look = equipmentLook({ catalogId: product.id });
    if (look) downloadText(`${fileSlug(product.name)}.stp`, lookStep(product.name, look), 'model/step');
  };
  const ownFiles = part === 'picture' ? pictures : models;
  return (
    <dialog ref={dialogRef} className="look-dialog" aria-label={`Pictures of ${product.name}`} onClose={onClose} onCancel={onClose}>
      <header className="look-head">
        <div>
          <h2>{product.name}</h2>
          <span className="muted">
            {[product.manufacturer === 'Not stated' ? '' : product.manufacturer, product.model === product.name ? '' : product.model, product.database?.name ?? 'Built in'].filter(Boolean).join(' · ')}
          </span>
        </div>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </header>
      <div className="look-body">
        <aside className="look-now">
          <EquipmentPictures item={{ catalogId: product.id }} size="card" />
          {part === 'model' && (
            <>
              {ownModel?.file && standing && (
                <>
                  <label className="field">
                    <span>Up in the file</span>
                    <select value={ownModel.turn.up} onChange={event => save({ model: { ...choice.model, up: event.target.value } as ItemChoice['model'] })}>
                      <option value="z">Z axis</option>
                      <option value="y">Y axis</option>
                      <option value="x">X axis</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Turned</span>
                    <select value={ownModel.turn.turn} onChange={event => save({ model: { ...choice.model, turn: Number(event.target.value) } as ItemChoice['model'] })}>
                      {[0, 90, 180, 270].map(turn => (
                        <option key={turn} value={turn}>
                          {turn}°
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Size</span>
                    <select value={ownModel.turn.stretch ? 'stretch' : 'keep'} onChange={event => save({ model: { ...choice.model, stretch: event.target.value === 'stretch' } as ItemChoice['model'] })}>
                      <option value="keep">Fit in the item’s size</option>
                      <option value="stretch">Stretch to the item’s size</option>
                    </select>
                  </label>
                  <p className="look-size">
                    Model: {sizeText(standing)}
                    <br />
                    Item: {size.stated ? sizeText([size.lengthM, size.widthM, size.heightM]) : 'size not stated'}
                  </p>
                  {differs && database && (
                    <button type="button" className="btn" onClick={takeSize}>
                      Use the model’s size
                    </button>
                  )}
                </>
              )}
              {isBuiltinProduct(product.id) && !choice.model ? (
                <a className="btn" href={builtinModelUrl(product.id)} download={`${product.id}.stp`}>
                  Download STP
                </a>
              ) : (
                <button type="button" className="btn" onClick={() => void download()}>
                  Download STP
                </button>
              )}
            </>
          )}
        </aside>
        <section className="look-choices">
          <div className="look-tabs" role="tablist">
            {(['picture', 'model'] as const).map(id => (
              <button key={id} type="button" role="tab" aria-selected={part === id} className={part === id ? 'active' : ''} onClick={() => setPart(id)}>
                {id === 'picture' ? '2D picture' : '3D model'}
              </button>
            ))}
            <button type="button" className="btn primary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
              {part === 'picture' ? 'Add an image' : 'Add an STP file'}
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={part === 'picture' ? '.svg,.png,.jpg,.jpeg,.webp,image/*' : '.stp,.step,.p21'}
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void upload(file);
              }}
            />
          </div>
          {busy && <p className="import-info" role="status">{busy}</p>}
          {error && <p className="flag amber" role="alert">{error}</p>}
          {asking && (
            <div className="import-ask">
              <span>
                Remove this file? {itemsWithFile(asking).length} {itemsWithFile(asking).length === 1 ? 'item is' : 'items are'} drawn with it and will be drawn as usual again.
              </span>
              <button type="button" className="btn danger" onClick={() => remove(asking)}>
                Remove
              </button>
              <button type="button" className="btn" onClick={() => setAsking(null)}>
                Keep
              </button>
            </div>
          )}
          <div className="look-grid">
            <Option on={!choice[part]} label="Usual" detail={standard(product)} onPick={() => save({ [part]: undefined })}>
              <UsualPicture product={product} part={part} />
            </Option>
            {ownFiles.map(file => (
              <Option
                key={file.id}
                on={choice[part]?.from === 'file' && choice[part]?.id === file.id}
                label={file.name}
                detail={file.kind === 'model' ? sizeText(file.size) : file.line ? 'Line drawing' : 'Picture'}
                onPick={() => save(file.kind === 'picture' ? { picture: { from: 'file', id: file.id } } : { model: modelChoiceFor(product, file) })}
                onRemove={() => (itemsWithFile(file.id).length > 0 ? setAsking(file.id) : remove(file.id))}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {file.kind === 'picture' ? <img src={file.url} alt="" className={file.line ? 'is-line' : undefined} /> : <ModelFilePicture file={file} />}
              </Option>
            ))}
          </div>
          <h3>{part === 'picture' ? 'Built-in symbols' : 'Built-in STP models'}</h3>
          <div className="look-grid">
            {BUILT_IN.map(type => (
              <Option
                key={type.id}
                on={choice[part]?.from === 'item' && choice[part]?.id === type.base}
                label={type.label}
                detail={part === 'model' ? `${type.base}.stp` : undefined}
                onPick={() => save(part === 'picture' ? { picture: { from: 'item', id: type.base! } } : { model: { from: 'item', id: type.base! } })}
              >
                <EquipmentPictures item={{ catalogId: type.base! }} size="row" only={part} plain />
              </Option>
            ))}
          </div>
        </section>
      </div>
    </dialog>
  );
}

/** What the item is drawn with when nothing is picked. */
function UsualPicture({ product, part }: { product: CatalogProduct; part: Part }) {
  return <EquipmentPictures item={{ catalogId: prototypeOf(product).id }} size="row" only={part} plain />;
}
