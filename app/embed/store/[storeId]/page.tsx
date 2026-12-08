import { findReadyStoreProduct } from '@/lib/embed-lookup';
import ModelViewer from '@/components/ModelViewer';

export const dynamic = 'force-dynamic';

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function firstParam(val: string | string[] | undefined): string | null {
  if (Array.isArray(val)) return val[0] ?? null;
  return val ?? null;
}

export default async function StoreAutoEmbed({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }> | { storeId: string };
  searchParams: Promise<SearchParamsRecord> | SearchParamsRecord;
}) {
  const { storeId } = await params;
  const sp = await searchParams;

  const product = await findReadyStoreProduct({
    storeId,
    externalId: firstParam(sp.external_id) || firstParam(sp.product_id),
    handle: firstParam(sp.handle) || firstParam(sp.slug),
    sku: firstParam(sp.sku),
    url: firstParam(sp.url),
  });

  if (!product || !product.model_url) {
    return (
      <div className="grid h-screen place-items-center bg-transparent text-xs text-slate-400">
        No 3D model published for this product yet.
      </div>
    );
  }

  return (
    <div className="h-screen w-screen">
      <ModelViewer
        src={product.model_url}
        poster={product.preview_url ?? undefined}
        alt={product.name ?? '3D product'}
        title={product.name ?? undefined}
        viewerConfig={product.viewer_config}
        trackProductId={product.id}
        allowFullscreen={sp?.fs === '0' ? false : undefined}
      />
    </div>
  );
}
