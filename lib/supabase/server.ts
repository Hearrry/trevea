import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { http1Fetch, serverWsTransport } from './http1-fetch';

type CookieToSet = { name: string; value: string; options: CookieOptions };

export async function createClient() {
  const cookieStore = await cookies();
  let isHttps = false;
  try {
    const hdrs = await headers();
    isHttps = hdrs.get('x-forwarded-proto') === 'https';
  } catch {
    /* headers() unavailable in static contexts */
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: isHttps
        ? { sameSite: 'none', secure: true }
        : undefined,
      global: { fetch: http1Fetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component — safe to ignore.
          }
        },
      },
      realtime: {
        transport: serverWsTransport,
      },
    }
  );
}
