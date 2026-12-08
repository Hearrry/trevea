'use client';

import { useMemo, useState } from 'react';

type Framework = 'vite' | 'next' | 'component' | 'html';

const FRAMEWORKS: { id: Framework; label: string }[] = [
  { id: 'vite', label: 'React / Vite' },
  { id: 'next', label: 'Next.js' },
  { id: 'component', label: 'React component' },
  { id: 'html', label: 'HTML · Webflow · Wix · GTM' },
];

function isLocalOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (
      u.protocol !== 'https:' ||
      /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) ||
      u.hostname.endsWith('.local')
    );
  } catch {
    return true;
  }
}

function CopyBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto whitespace-pre rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3 pr-20 font-mono text-[11px] leading-relaxed">
        {code}
      </pre>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(code).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
        className="absolute right-2 top-2 rounded-full bg-[#E04F33] px-2.5 py-1 font-mono text-[10px] font-semibold text-white"
      >
        {copied ? '✓ Copied' : label || 'Copy'}
      </button>
    </div>
  );
}

/**
 * Installer for custom-built storefronts (React / Vite / Next.js / plain HTML).
 * There is no store admin API to push into, so we give the exact file + line for
 * the merchant's framework, a no-code live preview (bookmarklet) and rely on
 * "Verify Live" to confirm the install after they redeploy.
 */
export default function CustomSiteInstaller({
  storeId,
  origin,
  storeUrl,
  defaultFramework = 'vite',
}: {
  storeId: string;
  origin: string;
  storeUrl: string;
  defaultFramework?: Framework;
}) {
  const [fw, setFw] = useState<Framework>(defaultFramework);
  const local = isLocalOrigin(origin);
  const sdkSrc = `${origin}/sdk/trevea.js?store=${storeId}`;

  const snippets = useMemo(() => {
    const tag = `<script src="${sdkSrc}" data-store="${storeId}" async></script>`;
    return {
      vite: {
        file: 'index.html (project root, next to package.json)',
        where: 'Paste just before the closing </body> tag:',
        code: tag,
      },
      next: {
        file: 'app/layout.tsx (App Router) — or pages/_app.tsx',
        where: 'Add the import at the top and the <Script> inside <body>:',
        code: `import Script from 'next/script';

// inside <body> … </body>
<Script
  src="${sdkSrc}"
  data-store="${storeId}"
  strategy="afterInteractive"
/>`,
      },
      component: {
        file: 'src/App.jsx (or any component that is always mounted)',
        where: 'Add this hook once — it loads the 3D button on every product page:',
        code: `import { useEffect } from 'react';

useEffect(() => {
  if (document.getElementById('trevea-sdk')) return;
  const s = document.createElement('script');
  s.id = 'trevea-sdk';
  s.src = '${sdkSrc}';
  s.dataset.store = '${storeId}';
  s.async = true;
  document.body.appendChild(s);
}, []);`,
      },
      html: {
        file: 'Site-wide footer / custom code / Google Tag Manager (Custom HTML tag, All Pages)',
        where: 'Paste this one line:',
        code: tag,
      },
    } as Record<Framework, { file: string; where: string; code: string }>;
  }, [sdkSrc, storeId]);

  const bookmarklet = `javascript:(function(){if(document.getElementById('trevea-sdk'))return;var s=document.createElement('script');s.id='trevea-sdk';s.src='${sdkSrc}';s.setAttribute('data-store','${storeId}');s.async=true;document.body.appendChild(s);})();`;
  const consoleSnippet = bookmarklet.replace(/^javascript:/, '');
  const active = snippets[fw];

  return (
    <div className="mb-4 space-y-4 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs" data-testid="custom-site-installer">
      <div>
        <div className="font-semibold">Custom website (React, Vite, Next.js, HTML)</div>
        <div className="mt-0.5 text-[11px] opacity-65">
          Add one line to your site&apos;s code and redeploy. Trevea then detects each product page
          (including <span className="font-mono">#product/…</span> links) and adds the 3D button automatically.
        </div>
      </div>

      {local && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300" data-testid="local-origin-warning">
          <div className="font-semibold">Your Trevea dashboard is running on this computer ({origin}).</div>
          You can preview on your live store right now with the button below. Shoppers, though,
          can&apos;t reach <span className="font-mono">{new URL(origin).host}</span>. Before the permanent
          install, put Trevea online at a public <b>https://</b> address (for example on Vercel, with
          <span className="font-mono"> APP_URL</span> set to that address). Then open this page from there and copy
          the code again; it will automatically use the public address.
        </div>
      )}

      {/* Step 1 — zero-code live preview */}
      <div className="rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3">
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E04F33]">Step 1 · Preview on your live store (no code)</div>
        <p className="mb-2 text-[11px] opacity-70">
          Drag this button to your bookmarks bar. Open{' '}
          <a href={storeUrl} target="_blank" rel="noreferrer" className="underline">
            your store
          </a>
          , go to a product with a published 3D model, and click the bookmark.
          {local && ' If your browser asks to allow access to devices on your local network, click Allow.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            ref={(el) => {
              if (el) el.setAttribute('href', bookmarklet);
            }}
            onClick={(e) => e.preventDefault()}
            draggable
            className="cursor-grab rounded-full bg-[#0C0C0D] px-4 py-2 font-semibold text-[#FAF9F6] hover:bg-[#E04F33]"
            title="Drag me to your bookmarks bar"
          >
            ✦ Preview Trevea
          </a>
          <span className="text-[11px] opacity-55">or paste this in the browser console on your store:</span>
        </div>
        <div className="mt-2">
          <CopyBlock code={consoleSnippet} label="Copy" />
        </div>
      </div>

      {/* Step 2 — permanent install */}
      <div className="rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E04F33]">Step 2 · Install permanently</div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {FRAMEWORKS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFw(f.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                fw === f.id ? 'bg-[#0C0C0D] text-[#FAF9F6]' : 'border border-[var(--st-border)] opacity-75 hover:opacity-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <ol className="mb-3 list-decimal space-y-1 pl-4 text-[11px] opacity-80">
          <li>
            Open <span className="font-mono font-semibold">{active.file}</span>.
          </li>
          <li>{active.where}</li>
        </ol>
        <CopyBlock code={active.code} label="Copy code" />
        <ol start={3} className="mt-3 list-decimal space-y-1 pl-4 text-[11px] opacity-80">
          <li>Commit and push (Vercel and Netlify redeploy automatically), or rebuild and upload.</li>
          <li>
            Click <b>Verify Live</b> at the top of this page to confirm Trevea is detected on your store.
          </li>
        </ol>
      </div>
    </div>
  );
}
