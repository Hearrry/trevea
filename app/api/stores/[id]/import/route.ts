import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  extractProductUrlList,
  parseStructuredCatalogPayload,
} from '@/lib/extractors';
import { upsertExtractedProductsForStore } from '@/lib/store-sync';
import {
  DEFAULT_OPTIONS,
  type GenerationOptions,
  type StorePlatform,
} from '@/lib/types';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: store, error } = await admin
    .from('stores')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error || !store) {
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  try {
    const mode = body.mode === 'url_list' ? 'url_list' : 'structured';
    let items = [];

    if (mode === 'url_list') {
      const urls = String(body.payload || '')
        .split(/[\r\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!urls.length) {
        return NextResponse.json(
          { error: 'Paste at least one product URL.' },
          { status: 400 }
        );
      }
      items = await extractProductUrlList(urls);
    } else {
      items = parseStructuredCatalogPayload(
        String(body.payload || ''),
        store.store_url
      );
    }

    if (items.length === 0) {
      return NextResponse.json(
        {
          error:
            'No valid products with images were found in the provided import data.',
        },
        { status: 422 }
      );
    }

    const defaultOptions: GenerationOptions = {
      ...DEFAULT_OPTIONS,
      ...(store.default_options || {}),
    };

    const sync = await upsertExtractedProductsForStore({
      storeId: store.id,
      userId: user.id,
      extracted: items,
      platform: store.platform as StorePlatform,
      autoGenerate: Boolean(store.auto_generate),
      autoLimit: Math.max(0, Number(store.auto_generate_limit ?? 5)),
      defaultOptions,
    });

    return NextResponse.json({ sync });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Import failed.' },
      { status: 422 }
    );
  }
}
