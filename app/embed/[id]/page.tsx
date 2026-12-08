import { createAdminClient } from '@/lib/supabase/admin';
import ModelViewer from '@/components/ModelViewer';

export const dynamic = 'force-dynamic';

type SearchParamsRecord = Record<string, string | string[] | undefined>;

export default async function Embed({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }> | { id: string };
  searchParams?: Promise<SearchParamsRecord> | SearchParamsRecord;
}) {
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const isPreview = sp?.preview === '1';

  const admin = createAdminClient();
  const { data: product } = await admin
    .from('products')
    .select('*')
    .eq('id', id)
    .single();

  if (
    !product ||
    !product.model_url ||
    (!isPreview && product.published === false)
  ) {
    return (
      <div className="grid h-screen place-items-center bg-slate-50 text-sm text-slate-400">
        3D view not available yet.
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
        trackProductId={isPreview ? undefined : product.id}
        allowFullscreen={sp?.fs === '0' ? false : undefined}
      />
    </div>
  );
}
