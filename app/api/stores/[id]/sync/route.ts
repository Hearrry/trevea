import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { syncStoreProducts } from '@/lib/store-sync';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  try {
    const sync = await syncStoreProducts(id, user.id);
    return NextResponse.json({ ok: true, sync });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Sync failed.' },
      { status: 502 }
    );
  }
}
