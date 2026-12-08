import { createClient } from '@supabase/supabase-js';
import { http1Fetch, serverWsTransport } from './http1-fetch';

/**
 * Service-role client. Bypasses Row Level Security.
 * Uses pure HTTP/1.1 (`http1Fetch`) so Node.js never hits Cloudflare HTTP/2
 * `NGHTTP2_ENHANCE_YOUR_CALM` stream resets, and zero-dependency `serverWsTransport`
 * so `ws` is never needed on any Node/Next version.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: http1Fetch },
      realtime: {
        transport: serverWsTransport,
      },
    }
  );
}
