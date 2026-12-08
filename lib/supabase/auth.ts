import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createAdminClient } from './admin';
import { createClient as createServerCookieClient } from './server';
import { http1Fetch } from './http1-fetch';

interface CachedJwks {
  fetchedAt: number;
  keys: crypto.JsonWebKey[];
}

const JWKS_TTL_MS = 60 * 60 * 1000; // 1 hour

const globalForJwks = globalThis as unknown as {
  __supabaseJwksCache?: CachedJwks;
  __supabaseJwksPromise?: Promise<crypto.JsonWebKey[]>;
};

async function getSupabaseJwks(forceRefresh = false): Promise<crypto.JsonWebKey[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    globalForJwks.__supabaseJwksCache &&
    now - globalForJwks.__supabaseJwksCache.fetchedAt < JWKS_TTL_MS
  ) {
    return globalForJwks.__supabaseJwksCache.keys;
  }

  if (!forceRefresh && globalForJwks.__supabaseJwksPromise) {
    return globalForJwks.__supabaseJwksPromise;
  }

  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const jwksUrl = `${baseUrl}/auth/v1/.well-known/jwks.json`;

  const p = (async () => {
    const res = await http1Fetch(jwksUrl);
    if (!res.ok) throw new Error(`JWKS fetch returned ${res.status}`);
    const json = await res.json();
    const keys = Array.isArray(json?.keys) ? (json.keys as crypto.JsonWebKey[]) : [];
    globalForJwks.__supabaseJwksCache = { fetchedAt: Date.now(), keys };
    return keys;
  })();

  globalForJwks.__supabaseJwksPromise = p;
  try {
    return await p;
  } finally {
    globalForJwks.__supabaseJwksPromise = undefined;
  }
}

function decodeBase64UrlJson(segment: string): any {
  const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(jsonStr);
}

/**
 * Verifies a Supabase asymmetric JWT (ES256 / RS256) locally using cached JWKS.
 * Zero network round-trips per API request!
 */
async function verifyJwtLocally(token: string): Promise<User | null | 'fallback'> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header: any;
  let payload: any;
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch {
    return null;
  }

  if (!payload?.sub || typeof payload.sub !== 'string') return null;
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    return null; // Token expired
  }

  const expectedIssPrefix = `${(process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(
    /\/+$/,
    ''
  )}/auth/v1`;
  if (payload.iss && !String(payload.iss).startsWith(expectedIssPrefix)) {
    return null;
  }

  const alg = String(header?.alg || '');
  if (alg !== 'ES256' && alg !== 'RS256') {
    return 'fallback'; // Symmetric HS256 projects verify via Supabase Auth API
  }

  try {
    let keys = await getSupabaseJwks(false);
    let jwk = keys.find((k: any) => !header.kid || k.kid === header.kid);
    if (!jwk) {
      keys = await getSupabaseJwks(true);
      jwk = keys.find((k: any) => !header.kid || k.kid === header.kid);
    }
    if (!jwk) return 'fallback';

    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const sigBuf = Buffer.from(parts[2], 'base64url');

    const ok =
      alg === 'ES256'
        ? crypto.verify(
            'sha256',
            signingInput,
            { key: publicKey, dsaEncoding: 'ieee-p1363' },
            sigBuf
          )
        : crypto.verify('RSA-SHA256', signingInput, publicKey, sigBuf);

    if (!ok) return null;

    return {
      id: payload.sub,
      email: payload.email ?? undefined,
      role: payload.role ?? 'authenticated',
      aud: payload.aud ?? 'authenticated',
      app_metadata: payload.app_metadata ?? {},
      user_metadata: payload.user_metadata ?? {},
      created_at: '',
    } as User;
  } catch {
    return 'fallback';
  }
}

/**
 * Resolves the authenticated Supabase user from:
 * 1) `Authorization: Bearer <jwt>` verified locally via cached JWKS (0ms, no HTTP/2 errors),
 *    falling back to `admin.auth.getUser(token)` over HTTP/1.1 if needed, or
 * 2) SSR session cookies.
 */
export async function getRequestUser(req: NextRequest): Promise<User | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const localResult = await verifyJwtLocally(token);
      if (localResult !== 'fallback') {
        return localResult;
      }

      const admin = createAdminClient();
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) return data.user;
      return null;
    }
  }

  try {
    const cookieClient = await createServerCookieClient();
    const {
      data: { user },
    } = await cookieClient.auth.getUser();
    return user ?? null;
  } catch {
    return null;
  }
}
