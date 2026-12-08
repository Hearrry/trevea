import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { saveFile } from '@/lib/storage';
import { maybeProcessPendingTasks } from '@/lib/worker';
import { DEFAULT_OPTIONS, GenerationOptions } from '@/lib/types';

export const dynamic = 'force-dynamic';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('products')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }

  if (data?.some((p) => p.status === 'queued' || p.status === 'processing')) {
    maybeProcessPendingTasks();
  }

  return NextResponse.json({ products: data }, { headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const form = await req.formData();
  const file = form.get('image') as File | null;
  const name = (form.get('name') as string) || 'Untitled product';
  let options: GenerationOptions = { ...DEFAULT_OPTIONS };
  try {
    const raw = form.get('options');
    if (raw) options = { ...DEFAULT_OPTIONS, ...JSON.parse(raw as string) };
  } catch {
    /* ignore bad options, fall back to defaults */
  }

  if (!file || file.size === 0) {
    return NextResponse.json({ error: 'image required' }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('studio_settings, queue_paused')
      .eq('id', user.id)
      .maybeSingle();

    const rawSettings = (profile?.studio_settings || {}) as Record<string, any>;
    const autoPublish =
      rawSettings.autoPublishOnReady === undefined
        ? true
        : Boolean(rawSettings.autoPublishOnReady);
    const defaultViewerCfg = rawSettings.defaultViewerConfig || {};
    const queuePaused = Boolean(profile?.queue_paused);

    // 1) Host the source photo in our own storage.
    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = (file.name.split('.').pop() || 'png').toLowerCase();
    const imgPath = `${user.id}/${crypto.randomUUID()}/source.${ext}`;
    const imageUrl = await saveFile(imgPath, bytes, file.type || 'image/png');

    // 2) Add it to the studio queue. The worker dispatches it immediately when
    //    the queue is running (respecting pause + parallel-slot limits).
    const { data, error } = await admin
      .from('products')
      .insert({
        user_id: user.id,
        name,
        original_image: imageUrl,
        images: [imageUrl],
        task_id: null,
        status: 'queued',
        progress: 0,
        published: autoPublish,
        viewer_config: defaultViewerCfg,
        options,
      })
      .select()
      .single();

    if (error) {
      console.error('[products] insert failed', error.message);
      return NextResponse.json(
        { error: 'We could not save this product. Please try again.' },
        { status: 500 }
      );
    }
    maybeProcessPendingTasks(0);
    return NextResponse.json(
      { product: data, queuePaused },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('[products] upload failed', err);
    return NextResponse.json(
      { error: 'We could not upload this photo. Please try again.' },
      { status: 502 }
    );
  }
}
