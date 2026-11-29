'use client';

/** What an item looks like on the plan and in the 3D view, side by side: in the inspector and the Library. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getProduct, type CatalogProduct } from '@/domain/catalog';
import type { DuctProduct } from '@/domain/ductCatalog';
import { ductLook, equipmentLook, loadLook, outdoorLook, type ItemLook } from '@/domain/itemLooks';
import type { SystemPackage } from '@/domain/systemPackages';
import { useTheme } from '@/domain/theme';
import type { LoadItem, OutdoorItem, PlacedEquipment } from '@/domain/types';
import { DuctPicture, LoadItemPicture, OutdoorPicture, PackagePicture } from './itemSymbols';
import { ProductSymbol } from './unitSymbols';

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

function Pictures({ plan, look, name, size }: { plan: ReactNode; look: ItemLook | null; name: string; size: PictureSize }) {
  const row = size === 'row';
  return (
    <div className={`item-pictures is-${size}`}>
      <figure title={`${name} on the plan`}>
        {plan}
        {!row && <figcaption>2D</figcaption>}
      </figure>
      {look && (
        <figure title={`${name} in 3D`}>
          <ModelPicture look={look} name={name} />
          {!row && <figcaption>3D</figcaption>}
        </figure>
      )}
    </div>
  );
}

/** A placed unit shows its own sections; a product shows its usual ones. */
export function EquipmentPictures({ item, size = 'card' }: { item: Pick<PlacedEquipment, 'catalogId' | 'sections'>; size?: PictureSize }) {
  const product = getProduct(item.catalogId);
  const look = useMemo(() => equipmentLook({ catalogId: item.catalogId, sections: item.sections }), [item.catalogId, item.sections]);
  if (!product) return null;
  return <Pictures plan={<ProductSymbol product={product} item={item} {...PLAN_SIZE[size]} />} look={look} name={product.name} size={size} />;
}

export function ProductPictures({ product, size }: { product: CatalogProduct; size?: PictureSize }) {
  return <EquipmentPictures item={{ catalogId: product.id }} size={size} />;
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

/** A template's layout on the plan. */
export function PackagePictures({ item }: { item: SystemPackage }) {
  return <Pictures plan={<PackagePicture item={item} w={104} h={52} />} look={null} name={item.name} size="row" />;
}
