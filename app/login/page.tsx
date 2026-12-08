'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthPortalShell from '@/components/marketing/AuthPortalShell';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s && (!s.expires_at || s.expires_at * 1000 > Date.now() + 5_000)) {
        router.replace('/dashboard');
      }
    });
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push('/dashboard');
  }

  return (
    <AuthPortalShell
      mode="login"
      title={
        <>
          Return to your <span className="italic text-[#E04F33]">studio.</span>
        </>
      }
      subtitle="Sign in to manage your synced stores, 3D generation queue, and live storefront embeds."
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
              Password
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
            autoComplete="current-password"
            placeholder="••••••••"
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
          {loading ? 'Entering studio…' : 'Enter Studio →'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#0C0C0D]/55">
        New to Trevea?{' '}
        <Link
          href="/signup"
          className="font-medium text-[#0C0C0D] underline decoration-[#E04F33] underline-offset-4 hover:text-[#E04F33]"
        >
          Create your studio
        </Link>
      </p>
    </AuthPortalShell>
  );
}
