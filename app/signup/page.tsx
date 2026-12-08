'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthPortalShell from '@/components/marketing/AuthPortalShell';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [storePrefill, setStorePrefill] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const st = sp.get('store');
    if (st) setStorePrefill(st);

    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s && (!s.expires_at || s.expires_at * 1000 > Date.now() + 5_000)) {
        router.replace(
          st ? `/dashboard/stores?prefill=${encodeURIComponent(st)}` : '/dashboard'
        );
      }
    });
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      setLoading(false);
      setError(json.error ?? 'Could not create account.');
      return;
    }

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);

    if (signInError) {
      setError(signInError.message);
      return;
    }

    router.push(
      storePrefill
        ? `/dashboard/stores?prefill=${encodeURIComponent(storePrefill)}`
        : '/dashboard'
    );
  }

  return (
    <AuthPortalShell
      mode="signup"
      storePrefill={storePrefill}
      title={
        <>
          Open your 3D <span className="italic text-[#E04F33]">studio.</span>
        </>
      }
      subtitle="Connect Shopify, WooCommerce, or any storefront URL and turn flat catalog photos into living 3D objects."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
            Work Email
          </label>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="founder@yourstore.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-[#0C0C0D]/15 bg-white px-4 py-3 text-sm text-[#0C0C0D] placeholder:text-[#0C0C0D]/35 outline-none transition focus:border-[#0C0C0D]"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
              Create Password
            </label>
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#0C0C0D]/45 hover:text-[#0C0C0D]"
            >
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>
          <input
            type={showPw ? 'text' : 'password'}
            required
            minLength={6}
            autoComplete="new-password"
            placeholder="Minimum 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-[#0C0C0D]/15 bg-white px-4 py-3 text-sm text-[#0C0C0D] placeholder:text-[#0C0C0D]/35 outline-none transition focus:border-[#0C0C0D]"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-2 w-full rounded-full bg-[#0C0C0D] py-3.5 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] disabled:opacity-60"
        >
          {loading
            ? 'Creating your studio…'
            : storePrefill
              ? 'Create Studio & Connect Store →'
              : 'Create Your Studio →'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#0C0C0D]/55">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-medium text-[#0C0C0D] underline decoration-[#E04F33] underline-offset-4 hover:text-[#E04F33]"
        >
          Sign in
        </Link>
      </p>
    </AuthPortalShell>
  );
}
