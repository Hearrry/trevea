import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

const memoryStore = new Map<string, string>();

/**
 * Storage adapter that uses localStorage when available and silently falls back
 * to an in-memory Map inside cross-origin preview iframes where browsers may
 * block third-party cookies and storage.
 */
const safeStorage = {
  getItem(key: string): string | null {
    if (typeof window !== 'undefined') {
      try {
        const val = window.localStorage.getItem(key);
        if (val !== null) return val;
      } catch {
        /* third-party storage blocked in iframe */
      }
    }
    return memoryStore.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    memoryStore.set(key, value);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        /* third-party storage blocked in iframe */
      }
    }
  },
  removeItem(key: string): void {
    memoryStore.delete(key);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* third-party storage blocked in iframe */
      }
    }
  },
};

let browserClient: SupabaseClient | null = null;

export function createClient(): SupabaseClient {
  if (browserClient) return browserClient;

  browserClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: typeof window !== 'undefined',
        detectSessionInUrl: typeof window !== 'undefined',
        storage: safeStorage,
      },
    }
  );

  return browserClient;
}

/**
 * Clears local session tokens before redirecting to `/login` so `/login` and
 * `/dashboard` can never enter an infinite redirect loop on a stale/invalid token.
 */
export async function handleUnauthorizedRedirect(router: {
  replace: (href: string) => void;
}): Promise<void> {
  try {
    const supabase = createClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    /* ignore */
  }
  router.replace('/login');
}

/**
 * Authenticated fetch wrapper that attaches `Authorization: Bearer <jwt>`
 * from the active Supabase session and refreshes once if near/past expiry.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const supabase = createClient();
  let {
    data: { session },
  } = await supabase.auth.getSession();

  if (
    session?.expires_at &&
    session.expires_at * 1000 < Date.now() + 30_000
  ) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data.session) {
      session = refreshed.data.session;
    }
  }

  const makeReq = (token?: string) => {
    const headers = new Headers(init.headers);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return fetch(input, {
      cache: 'no-store',
      ...init,
      headers,
    });
  };

  const res = await makeReq(session?.access_token);
  if (res.status === 401 && session?.refresh_token) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data.session?.access_token) {
      return makeReq(refreshed.data.session.access_token);
    }
  }

  return res;
}
