import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { probeStoreUrl } from '@/lib/extractors';

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  try {
    const { store_url } = await req.json();
    if (!store_url || typeof store_url !== 'string') {
      return NextResponse.json(
        { error: 'Please provide a store or feed URL to inspect.' },
        { status: 400 }
      );
    }

    const probe = await probeStoreUrl(store_url);
    return NextResponse.json({ probe });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Could not probe store URL.' },
      { status: 422 }
    );
  }
}
