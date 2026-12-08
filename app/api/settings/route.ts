import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  maybeProcessPendingTasks,
  resetWorkerCreditBackoff,
} from '@/lib/worker';
import {
  DEFAULT_STUDIO_SETTINGS,
  type StudioProfile,
  type StudioSettings,
} from '@/lib/types';

export const dynamic = 'force-dynamic';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

function sanitizeProfileRow(
  row: any,
  fallbackEmail?: string | null
): StudioProfile {
  const rawSettings = (row?.studio_settings || {}) as Record<string, any>;
  // Legacy private fields are never exposed to the browser
  const { customTripoKey: _legacy, ...publicSettings } = rawSettings;

  const settings: StudioSettings = {
    ...DEFAULT_STUDIO_SETTINGS,
    ...publicSettings,
    defaultOptions: {
      ...DEFAULT_STUDIO_SETTINGS.defaultOptions,
      ...(publicSettings.defaultOptions || {}),
    },
    defaultViewerConfig: {
      ...DEFAULT_STUDIO_SETTINGS.defaultViewerConfig,
      ...(publicSettings.defaultViewerConfig || {}),
    },
  };

  return {
    email: row?.email ?? fallbackEmail ?? null,
    studio_name: row?.studio_name ?? null,
    queue_paused: Boolean(row?.queue_paused),
    concurrency_limit: Math.min(
      5,
      Math.max(1, Number(row?.concurrency_limit ?? 2))
    ),
    settings,
  };
}

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  return NextResponse.json(
    {
      profile: sanitizeProfileRow(row, user.email),
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const currentSettings = (existing?.studio_settings || {}) as Record<
    string,
    any
  >;
  const nextSettings: Record<string, any> = { ...currentSettings };

  if (body.settings && typeof body.settings === 'object') {
    const incoming = body.settings as Record<string, any>;
    for (const k of [
      'theme',
      'catalogLayout',
      'itemsPerPage',
      'smoothScroll',
      'sidebarCollapsed',
      'autoPublishOnReady',
      'autoQueueNewSyncs',
      'compressionPreset',
      'defaultOptions',
      'defaultViewerConfig',
    ]) {
      if (incoming[k] !== undefined) {
        nextSettings[k] = incoming[k];
      }
    }
  }

  // Bring-your-own-key support has been removed: purge any legacy stored value
  delete nextSettings.customTripoKey;

  const upsertPayload: Record<string, any> = {
    id: user.id,
    email: existing?.email ?? user.email ?? null,
    studio_settings: nextSettings,
  };

  if (typeof body.studio_name === 'string') {
    upsertPayload.studio_name = body.studio_name.trim() || null;
  }
  if (typeof body.queue_paused === 'boolean') {
    upsertPayload.queue_paused = body.queue_paused;
    if (!body.queue_paused) resetWorkerCreditBackoff();
  }
  if (body.concurrency_limit !== undefined) {
    upsertPayload.concurrency_limit = Math.min(
      5,
      Math.max(1, Number(body.concurrency_limit) || 2)
    );
  }

  const { data: saved, error } = await admin
    .from('profiles')
    .upsert(upsertPayload, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  }

  // Optional bulk action: apply defaultViewerConfig to all existing ready products!
  let appliedCount = 0;
  if (body.applyViewerConfigToAll && nextSettings.defaultViewerConfig) {
    const { data: updatedRows } = await admin
      .from('products')
      .update({
        viewer_config: nextSettings.defaultViewerConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .eq('status', 'ready')
      .select('id');
    appliedCount = updatedRows?.length ?? 0;
  }

  maybeProcessPendingTasks(0);

  return NextResponse.json({
    profile: sanitizeProfileRow(saved, user.email),
    appliedCount,
  });
}
