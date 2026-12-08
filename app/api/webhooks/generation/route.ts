import { NextRequest, NextResponse } from 'next/server';
import { processPendingTasks } from '@/lib/worker';

/**
 * The 3D generation service can POST here when a task finishes. We don't depend on the exact
 * payload shape — we just run one idempotent poll cycle that picks up any
 * completed tasks (including this one).
 */
export async function POST(_req: NextRequest) {
  try {
    await processPendingTasks();
  } catch (e) {
    console.error('[webhook] poll failed', e);
  }
  return NextResponse.json({ ok: true });
}
