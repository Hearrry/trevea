'use client';

import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

export default function SignOutButton() {
  const router = useRouter();

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  return (
    <button
      onClick={signOut}
      className="rounded-full border border-[#0C0C0D]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#0C0C0D]/70 transition hover:border-[#0C0C0D] hover:text-[#0C0C0D]"
    >
      Sign out
    </button>
  );
}
