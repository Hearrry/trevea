import { NextRequest, NextResponse } from 'next/server';
import { processPendingTasks } from '@/lib/worker';

/**
 * Manual / cron trigger: GET /api/worker?secret=WORKER_SECRET
 * Runs one poll cycle. Useful on serverless where a long-lived loop isn't
 * possible (e.g. a Vercel Cron hitting this endpoint every minute).
 */
export async function GET(req: NextRequest) {
  const expected = process.env.WORKER_SECRET;
  const secret =
    req.nextUrl.searchParams.get('secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    '';
  // Vercel Cron sends `Authorization: Bearer $CRON_SECRET`
  const ok = Boolean(expected && secret === expected) ||
    Boolean(process.env.CRON_SECRET && secret === process.env.CRON_SECRET);
  if (!ok) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const processed = await processPendingTasks();
  return NextResponse.json({ ok: true, processed });
}
