'use client';

/** What an item looks like on the plan and in the 3D view, side by side: in the inspector and the Library. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getProduct, type CatalogProduct } from '@/domain/catalog';
import type { ControlProduct } from '@/domain/controlCatalog';
import type { DuctProduct } from '@/domain/ductCatalog';
import type { ModelFile } from '@/domain/itemFiles';
import { controlLook, ductLook, equipmentLook, loadLook, modelFileLook, outdoorLook, type ItemLook } from '@/domain/itemLooks';
import type { SystemPackage } from '@/domain/systemPackages';
import { useTheme } from '@/domain/theme';
import type { LoadItem, OutdoorItem, PlacedEquipment } from '@/domain/types';
import { ControlPicture } from './ControlPictures';
import { DuctPicture, LoadItemPicture, OutdoorPicture, PackagePicture } from './itemSymbols';
import { ProductSymbol } from './unitSymbols';
import { useItemFiles } from './useItemFiles';

type PictureSize = 'card' | 'row';

/** Room for the plan symbol in each size, pixels. */
const PLAN_SIZE: Record<PictureSize, { w: number; h: number }> = { card: { w: 124, h: 84 }, row: { w: 64, h: 44 } };

/** The model's picture, once it is drawn. Nothing is drawn until it comes near the screen. */
function ModelPicture({ look, name }: { look: ItemLook; name: string }) {
  const theme = useTheme();
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [made, setMade] = useState<{ key: string; image: string | null } | null>(null);
  const key = `${theme}|${look.key}`;
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const watch = new IntersectionObserver(entries => entries.some(entry => entry.isIntersecting) && setNear(true), { rootMargin: '300px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let live = true;
    let stop = () => {};
    void import('./modelPictures').then(({ wantPicture }) => {
      if (live) stop = wantPicture(look, theme, image => live && setMade({ key, image }));
    });
    return () => {
      live = false;
      stop();
    };
    // The key says what is drawn, and in which theme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, key]);
  // Not another item's picture while this one is being drawn.
  const image = made?.key === key ? made.image : null;
  // eslint-disable-next-line @next/next/no-img-element
  return <span ref={ref} className="item-picture-model">{image && <img src={image} alt={`${name} in 3D`} draggable={false} />}</span>;
}

function Pictures({ plan, look, name, size }: { plan: ReactNode | null; look: ItemLook | null; name: string; size: PictureSize }) {
  const row = size === 'row';
  return (
    <div className={`item-pictures is-${size}`}>
      {plan && (
        <figure title={`${name} on the plan`}>
          {plan}
          {!row && <figcaption>2D</figcaption>}
        </figure>
      )}
      {look && (
        <figure title={`${name} in 3D`}>
          <ModelPicture look={look} name={name} />
          {!row && <figcaption>3D</figcaption>}
        </figure>
      )}
    </div>
  );
}

/** A placed unit shows its own sections; a product shows its usual ones. `plain` leaves out what the user picked for it. */
export function EquipmentPictures({ item, size = 'card', only, plain = false }: { item: Pick<PlacedEquipment, 'catalogId' | 'sections'>; size?: PictureSize; only?: 'picture' | 'model'; plain?: boolean }) {
  const product = getProduct(item.catalogId);
  const files = useItemFiles();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- files: what the item is drawn with.
  const look = useMemo(() => equipmentLook({ catalogId: item.catalogId, sections: item.sections }, plain), [item.catalogId, item.sections, files, plain]);
  if (!product) return null;
  return <Pictures plan={only === 'model' ? null : <ProductSymbol product={product} item={item} plain={plain} {...PLAN_SIZE[size]} />} look={only === 'picture' ? null : look} name={product.name} size={size} />;
}

/** In the Library: a press on either picture opens what the item can be drawn with. */
export function ProductPictures({ product, size = 'row', onPick }: { product: CatalogProduct; size?: PictureSize; onPick: (part: 'picture' | 'model') => void }) {
  return (
    <div className="pick-pictures">
      {(['picture', 'model'] as const).map(part => (
        <button key={part} type="button" aria-label={`Change the ${part === 'picture' ? '2D picture' : '3D model'} of ${product.name}`} title={part === 'picture' ? 'Change the 2D picture' : 'Change the 3D model'} onClick={() => onPick(part)}>
          <EquipmentPictures item={{ catalogId: product.id }} size={size} only={part} />
        </button>
      ))}
    </div>
  );
}

/** A user's own STEP model on its own. */
export function ModelFilePicture({ file }: { file: ModelFile }) {
  const files = useItemFiles();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- files: the model may still be read.
  const look = useMemo(() => modelFileLook(file), [file, files]);
  return <Pictures plan={null} look={look} name={file.name} size="row" />;
}

export function LoadPictures({ item, name }: { item: LoadItem; name: string }) {
  return <Pictures plan={<LoadItemPicture item={item} {...PLAN_SIZE.card} />} look={loadLook(item)} name={name} size="card" />;
}

export function OutdoorPictures({ item, name }: { item: OutdoorItem; name: string }) {
  return <Pictures plan={<OutdoorPicture item={item} {...PLAN_SIZE.card} />} look={outdoorLook(item)} name={name} size="card" />;
}

export function DuctPictures({ product, size = 'card' }: { product: DuctProduct; size?: PictureSize }) {
  return <Pictures plan={<DuctPicture product={product} {...PLAN_SIZE[size]} />} look={ductLook(product)} name={product.name} size={size} />;
}

export function ControlPictures({ product }: { product: ControlProduct }) {
  return <Pictures plan={<ControlPicture product={product} {...PLAN_SIZE.card} />} look={controlLook(product)} name={product.name} size="card" />;
}

/** A template's layout on the plan. */
export function PackagePictures({ item }: { item: SystemPackage }) {
  return <Pictures plan={<PackagePicture item={item} w={104} h={52} />} look={null} name={item.name} size="row" />;
}
