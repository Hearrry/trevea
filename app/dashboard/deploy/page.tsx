'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { getPublicOrigin, SITE_URL } from '@/lib/site';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { authFetch } from '@/lib/supabase/client';
import { useStudio } from '@/components/studio/StudioContext';
import CustomSiteInstaller from '@/components/deploy/CustomSiteInstaller';
import {
  DEFAULT_STORE_EMBED_CONFIG,
  type StoreEmbedConfig,
  type StoreEmbedPlacementMode,
} from '@/lib/types';

export default function StorefrontDeployPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-xs opacity-60">
          Loading Storefront Deployment Center…
        </div>
      }
    >
      <StorefrontDeployInner />
    </Suspense>
  );
}

function StorefrontDeployInner() {
  const searchParams = useSearchParams();
  const { stores, products, refreshAll } = useStudio();

  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [origin, setOrigin] = useState(SITE_URL);

  // Editable live embed_config state
  const [cfg, setCfg] = useState<StoreEmbedConfig>(DEFAULT_STORE_EMBED_CONFIG);
  const [shopifyAdminInput, setShopifyAdminInput] = useState('');

  // Simulator tab state
  const [simView3d, setSimView3d] = useState(false);
  const [simShowQr, setSimShowQr] = useState(false);

  // Action states
  const [savingCfg, setSavingCfg] = useState(false);
  const [deployBusy, setDeployBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
    editorUrl?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(getPublicOrigin());
  }, []);

  useEffect(() => {
    if (!stores.length) return;
    const fromQuery = searchParams.get('store');
    if (fromQuery && stores.some((s) => s.id === fromQuery)) {
      setSelectedStoreId(fromQuery);
    } else if (!selectedStoreId || !stores.some((s) => s.id === selectedStoreId)) {
      setSelectedStoreId(stores[0].id);
    }
  }, [stores, searchParams, selectedStoreId]);

  const activeStore = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) || null,
    [stores, selectedStoreId]
  );

  useEffect(() => {
    if (!activeStore) return;
    setCfg({
      ...DEFAULT_STORE_EMBED_CONFIG,
      ...(activeStore.embed_config || {}),
    });
    setSimView3d(Boolean(activeStore.embed_config?.autoOpen3d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStore?.id]);

  // Pick a real ready 3D product from this store (or any ready product) for the Live Simulator!
  const sampleReadyProduct = useMemo(() => {
    if (!products.length) return null;
    return (
      products.find(
        (p) => p.store_id === selectedStoreId && p.status === 'ready'
      ) ||
      products.find((p) => p.status === 'ready') ||
      products.find((p) => p.store_id === selectedStoreId) ||
      products[0]
    );
  }, [products, selectedStoreId]);

  const storeReadyCount = useMemo(
    () =>
      products.filter(
        (p) =>
          p.store_id === selectedStoreId &&
          p.status === 'ready' &&
          p.published !== false
      ).length,
    [products, selectedStoreId]
  );

  async function saveLiveEmbedConfig(patchOverride?: Partial<StoreEmbedConfig>) {
    if (!activeStore) return;
    setSavingCfg(true);
    setStatusMsg(null);
    const nextCfg = { ...cfg, ...(patchOverride || {}) };
    setCfg(nextCfg);

    const body: Record<string, unknown> = { embed_config: nextCfg };
    if (shopifyAdminInput.trim()) {
      body.credentials = { shopifyAccessToken: shopifyAdminInput.trim() };
    }

    const res = await authFetch(`/api/stores/${activeStore.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    setSavingCfg(false);

    if (res.ok) {
      setShopifyAdminInput('');
      await refreshAll();
      setStatusMsg({
        ok: true,
        text: 'Live storefront widget configuration saved. Changes apply immediately on your website without re-pasting code.',
      });
    } else {
      setStatusMsg({
        ok: false,
        text: json.error || 'Could not save storefront configuration.',
      });
    }
  }

  async function runDeployAction(action: string) {
    if (!activeStore) return;
    setDeployBusy(action);
    setStatusMsg(null);

    // If user typed a Shopify Admin token right before clicking 1-Click Install, save it first!
    if (shopifyAdminInput.trim()) {
      await authFetch(`/api/stores/${activeStore.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          credentials: { shopifyAccessToken: shopifyAdminInput.trim() },
        }),
      });
      setShopifyAdminInput('');
    }

    const res = await authFetch(`/api/stores/${activeStore.id}/deploy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    setDeployBusy(null);

    if (res.ok) {
      await refreshAll();
      setStatusMsg({
        ok: action === 'verify_live' ? Boolean(json.verifiedLive) : true,
        text: json.message || 'Action completed.',
        editorUrl: json.themeEditorUrl,
      });
    } else {
      setStatusMsg({
        ok: false,
        text: json.error || 'Storefront deployment action failed.',
      });
    }
  }

  async function downloadPackage(format: 'woocommerce_zip' | 'shopify_liquid') {
    if (!activeStore) return;
    setDeployBusy(format);
    const res = await authFetch(
      `/api/stores/${activeStore.id}/plugin?format=${format}`
    );
    setDeployBusy(null);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      format === 'shopify_liquid'
        ? 'trevea-spatial-viewer.liquid'
        : 'trevea-spatial-commerce.zip';
    a.click();
    URL.revokeObjectURL(url);
  }

  const universalTag = activeStore
    ? `<script src="${origin}/sdk/trevea.js?store=${activeStore.id}" data-store="${activeStore.id}" async></script>`
    : '';

  if (stores.length === 0) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-8">
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-12">
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
            Storefront Distribution
          </div>
          <h1 className="mt-2 font-serif text-4xl">
            Connect a Storefront Origin First
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-xs opacity-65">
            Once your Shopify, WooCommerce, or custom store catalog is connected, return here to 1-click auto-install interactive 3D &amp; AR across all product pages.
          </p>
          <Link
            href="/dashboard/stores"
            className="mt-6 inline-block rounded-full bg-[#0C0C0D] px-6 py-3 text-xs font-semibold text-[#FAF9F6] hover:bg-[#E04F33]"
          >
            + Connect Storefront Origin →
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Page Header + Store Switcher */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
            Automated Storefront Injection · Zero-Code Live Controls
          </div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
            1-Click Storefront <span className="italic text-[#E04F33]">Deploy.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedStoreId}
            onChange={(e) => setSelectedStoreId(e.target.value)}
            className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-2 text-xs font-semibold outline-none"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.platform.toUpperCase()})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={deployBusy === 'verify_live'}
            onClick={() => runDeployAction('verify_live')}
            className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-2 text-xs font-medium transition hover:border-[#E04F33]"
          >
            {deployBusy === 'verify_live'
              ? 'Checking Storefront…'
              : cfg.verifiedLive
                ? '● Verified Live (Re-Check)'
                : '◎ Verify Live Storefront'}
          </button>

          <button
            type="button"
            disabled={savingCfg}
            onClick={() => saveLiveEmbedConfig({ enabled: !cfg.enabled })}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              cfg.enabled !== false
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-stone-500 text-white hover:bg-stone-600'
            }`}
          >
            {cfg.enabled !== false
              ? `● Live on Store (${storeReadyCount} Ready SKUs)`
              : '○ Storefront Paused'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-xs font-medium ${
            statusMsg.ok
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700'
          }`}
        >
          <span>{statusMsg.text}</span>
          {statusMsg.editorUrl && (
            <a
              href={statusMsg.editorUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-[#0C0C0D] px-3.5 py-1.5 text-[11px] font-semibold text-[#FAF9F6]"
            >
              Open Shopify Theme Editor ↗
            </a>
          )}
        </div>
      )}

      {/* Main Split: Left 6 Cols (1-Click Installers + Live Config) | Right 6 Cols (Live Storefront Simulator) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-6 lg:col-span-6">
          {/* Card 1: Automated 1-Click Store Installers */}
          <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <div className="mb-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                Step 01 · Connect Storefront Once
              </div>
              <h2 className="font-serif text-2xl">
                Automated Storefront Installers
              </h2>
              <p className="mt-1 text-xs opacity-65">
                Install once—every product whose SKU, Product ID, or URL Handle matches a published 3D model in your catalog lights up automatically.
              </p>
            </div>

            {/* Shopify Native 1-Click Block */}
            {activeStore?.platform === 'shopify' && (
              <div className="mb-4 space-y-3 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Shopify 1-Click Live Auto-Deployment
                  </span>
                  {cfg.shopifyScriptTagId ? (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-600">
                      ScriptTag #{cfg.shopifyScriptTagId} Active
                    </span>
                  ) : activeStore.has_shopify_admin ? (
                    <span className="font-mono text-[10px] text-emerald-600">
                      Admin Token Ready
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] opacity-55">
                      Requires Admin Token
                    </span>
                  )}
                </div>

                {!activeStore.has_shopify_admin && (
                  <div>
                    <input
                      type="password"
                      value={shopifyAdminInput}
                      onChange={(e) => setShopifyAdminInput(e.target.value)}
                      placeholder="Paste shpat_... Admin API token (write_script_tags or write_themes)"
                      className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {cfg.shopifyScriptTagId ? (
                    <button
                      type="button"
                      disabled={Boolean(deployBusy)}
                      onClick={() =>
                        runDeployAction('shopify_uninstall_script')
                      }
                      className="rounded-full border border-red-500/35 bg-red-500/10 px-4 py-2 font-semibold text-red-500"
                    >
                      Remove Shopify ScriptTag
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(deployBusy)}
                      onClick={() => runDeployAction('shopify_install_script')}
                      className="rounded-full bg-[#E04F33] px-4 py-2 font-semibold text-white hover:bg-[#c84127] disabled:opacity-50"
                    >
                      {deployBusy === 'shopify_install_script'
                        ? 'Installing on Shopify…'
                        : '⚡ 1-Click Auto-Inject to Live Store'}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(deployBusy)}
                    onClick={() => runDeployAction('shopify_push_section')}
                    className="rounded-full bg-[#0C0C0D] px-4 py-2 font-semibold text-[#FAF9F6] hover:bg-[#E04F33] disabled:opacity-50"
                  >
                    {deployBusy === 'shopify_push_section'
                      ? 'Pushing OS 2.0 Section…'
                      : 'Push OS 2.0 Theme Section'}
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadPackage('shopify_liquid')}
                    className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-3.5 py-2 font-medium hover:border-[#E04F33]"
                  >
                    ↓ `.liquid` Section
                  </button>
                </div>
              </div>
            )}

            {/* Custom-built storefronts: React / Vite / Next.js / HTML */}
            {activeStore && !['shopify', 'woocommerce'].includes(activeStore.platform) && (
              <CustomSiteInstaller
                storeId={activeStore.id}
                origin={origin}
                storeUrl={activeStore.store_url}
                defaultFramework={activeStore.platform === 'custom' ? 'vite' : 'html'}
              />
            )}

            {/* WooCommerce Pre-Configured Plugin ZIP */}
            {activeStore?.platform === 'woocommerce' && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs">
              <div>
                <div className="font-semibold">
                  WordPress / WooCommerce 1-Click Plugin (`.zip`)
                </div>
                <div className="mt-0.5 text-[11px] opacity-65">
                  Pre-configured with Store ID &amp; HMAC real-time sync webhook. Upload in WP Admin → Plugins → Add New.
                </div>
              </div>
              <button
                type="button"
                disabled={deployBusy === 'woocommerce_zip'}
                onClick={() => downloadPackage('woocommerce_zip')}
                className="shrink-0 rounded-full bg-[#0C0C0D] px-4 py-2 font-semibold text-[#FAF9F6] hover:bg-[#E04F33]"
              >
                ↓ Download Plugin `.zip`
              </button>
            </div>
            )}

            {/* Universal 1-Line Auto-Injector Tag */}
            {activeStore && ['shopify', 'woocommerce'].includes(activeStore.platform) && (
            <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">
                  Universal Smart Auto-Injector Tag (Any Platform / GTM)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(universalTag);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="rounded-full bg-[#E04F33] px-3 py-1 font-mono text-[10px] font-semibold text-white"
                >
                  {copied ? '✓ Copied' : 'Copy 1-Line Tag'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3 font-mono text-[11px]">
                {universalTag}
              </pre>
              <p className="mt-2 text-[11px] opacity-60">
                Works on Shopify `theme.liquid`, Squarespace Code Injection, BigCommerce Script Manager, Webflow, Next.js, or Google Tag Manager.
              </p>
            </div>
            )}
          </section>

          {/* Card 2: Live Remote Widget Designer */}
          <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                  Step 02 · Remote Live Controls
                </div>
                <h2 className="font-serif text-2xl">
                  Storefront Placement &amp; Behavior
                </h2>
              </div>
              <button
                type="button"
                disabled={savingCfg}
                onClick={() => saveLiveEmbedConfig()}
                className="rounded-full bg-[#0C0C0D] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#E04F33] disabled:opacity-50"
              >
                {savingCfg ? 'Saving…' : 'Save Live Config'}
              </button>
            </div>

            {/* 4 Placement Modes */}
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              {(
                [
                  {
                    id: 'gallery_tab',
                    title: 'Native Gallery Switcher',
                    desc: 'Auto-injects [Photos | 3D Studio | AR] inside product gallery',
                  },
                  {
                    id: 'above_cart',
                    title: 'Above Add-to-Cart',
                    desc: 'Mounts branded 3D & AR button directly above Buy button',
                  },
                  {
                    id: 'floating',
                    title: 'Floating Spatial Pill',
                    desc: 'Corner pill opening a full-screen 3D & AR lightbox',
                  },
                  {
                    id: 'inline',
                    title: 'Explicit Inline Block',
                    desc: 'Mounts inside #trevea-viewer or OS 2.0 Theme Section',
                  },
                ] as {
                  id: StoreEmbedPlacementMode;
                  title: string;
                  desc: string;
                }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCfg((prev) => ({ ...prev, mode: m.id }))}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    cfg.mode === m.id
                      ? 'border-[#E04F33] bg-[#E04F33]/10 ring-1 ring-[#E04F33]/30'
                      : 'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="font-semibold">{m.title}</div>
                  <div className="mt-0.5 text-[11px] opacity-65">{m.desc}</div>
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <label className="mb-1 block font-semibold">
                  Button / Trigger Label
                </label>
                <input
                  type="text"
                  value={cfg.buttonLabel || ''}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, buttonLabel: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold">
                  Brand Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={cfg.accentColor || '#E04F33'}
                    onChange={(e) =>
                      setCfg((p) => ({ ...p, accentColor: e.target.value }))
                    }
                    className="h-9 w-11 cursor-pointer rounded-lg border border-[var(--st-border)] bg-transparent"
                  />
                  <input
                    type="text"
                    value={cfg.accentColor || '#E04F33'}
                    onChange={(e) =>
                      setCfg((p) => ({ ...p, accentColor: e.target.value }))
                    }
                    className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5">
                <span>
                  <strong>Desktop-to-Mobile AR QR Popover</strong> (iPhone/Android room placement)
                </span>
                <input
                  type="checkbox"
                  checked={cfg.enableArQr !== false}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, enableArQr: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5">
                <span>
                  <strong>Auto-Open 3D Stage on Load</strong> (in Gallery Switcher mode)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.autoOpen3d)}
                  onChange={(e) => {
                    const v = e.target.checked;
                    setCfg((p) => ({ ...p, autoOpen3d: v }));
                    setSimView3d(v);
                  }}
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5">
                <span>
                  <strong>Verified Add-to-Cart Conversion Attribution</strong>
                </span>
                <input
                  type="checkbox"
                  checked={cfg.trackCartConversions !== false}
                  onChange={(e) =>
                    setCfg((p) => ({
                      ...p,
                      trackCartConversions: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Interactive Live Storefront Product Page Simulator */}
        <div className="lg:col-span-6">
          <div className="sticky top-20 overflow-hidden rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] shadow-xl">
            {/* Mock Browser Chrome */}
            <div className="flex items-center justify-between border-b border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="max-w-[300px] truncate rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-3.5 py-1 font-mono text-[10px] opacity-70">
                {activeStore?.store_url.replace(/^https?:\/\//, '')}/products/
                {sampleReadyProduct?.external_handle || 'specimen'}
              </div>
              <span className="font-mono text-[10px] uppercase text-[#E04F33]">
                Live Preview
              </span>
            </div>

            {/* Simulated Storefront Product Page */}
            <div className="relative bg-[#FAF9F6] p-6 text-[#0C0C0D]">
              <div className="grid gap-6 sm:grid-cols-12">
                {/* Simulated Native Product Media Gallery */}
                <div className="sm:col-span-7">
                  <div className="relative aspect-square overflow-hidden rounded-2xl border border-black/10 bg-[#F3F1EC]">
                    {simView3d && sampleReadyProduct?.status === 'ready' ? (
                      <iframe
                        src={`/embed/${sampleReadyProduct.id}`}
                        title="Live 3D Preview"
                        className="h-full w-full border-0"
                        allow="fullscreen; xr-spatial-tracking"
                        allowFullScreen
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center p-6">
                        {(sampleReadyProduct?.preview_url ||
                          sampleReadyProduct?.original_image) && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={
                              sampleReadyProduct.preview_url ||
                              sampleReadyProduct.original_image ||
                              ''
                            }
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        )}
                      </div>
                    )}

                    {/* QR Popover inside Simulator */}
                    {simShowQr && sampleReadyProduct && (
                      <div className="absolute right-3 top-3 z-20 w-44 rounded-2xl border border-black/10 bg-white p-3 text-center shadow-xl">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&margin=4&data=${encodeURIComponent(
                            `${origin}/embed/${sampleReadyProduct.id}`
                          )}`}
                          alt="AR QR"
                          className="mx-auto h-28 w-28 rounded-lg"
                        />
                        <div className="mt-1.5 text-[10px] font-medium leading-tight text-[#0C0C0D]/75">
                          Scan with phone camera to view in room AR
                        </div>
                      </div>
                    )}

                    {/* Gallery Switcher Pill Bar when mode === 'gallery_tab' */}
                    {cfg.mode === 'gallery_tab' && (
                      <div className="absolute bottom-3.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-black/10 bg-white/95 p-1 shadow-lg">
                        <button
                          type="button"
                          onClick={() => {
                            setSimView3d(false);
                            setSimShowQr(false);
                          }}
                          className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                            !simView3d
                              ? 'bg-[#0C0C0D] text-white'
                              : 'text-[#0C0C0D]'
                          }`}
                        >
                          Photos
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimView3d(true)}
                          style={
                            simView3d
                              ? {
                                  backgroundColor:
                                    cfg.accentColor || '#E04F33',
                                  color: '#fff',
                                }
                              : undefined
                          }
                          className="rounded-full px-3 py-1.5 text-[11px] font-semibold transition"
                        >
                          3D Studio
                        </button>
                        {cfg.enableArQr !== false && (
                          <button
                            type="button"
                            onClick={() => setSimShowQr((v) => !v)}
                            className="rounded-full bg-black/5 px-2.5 py-1.5 text-[11px] font-semibold"
                          >
                            AR
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Simulated Storefront Buy Column */}
                <div className="flex flex-col justify-between sm:col-span-5">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-black/45">
                      {activeStore?.name}
                    </div>
                    <h3 className="mt-1 font-serif text-2xl leading-tight">
                      {sampleReadyProduct?.name || 'Sample Storefront Product'}
                    </h3>
                    <div className="mt-1 font-mono text-sm font-semibold">
                      {sampleReadyProduct?.price || '$199.00'}
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-black/60">
                      Auto-matched via SKU{' '}
                      <code className="rounded bg-black/5 px-1 font-mono">
                        {sampleReadyProduct?.sku ||
                          sampleReadyProduct?.external_id ||
                          'AUTO'}
                      </code>
                      . Shoppers inspect every stitch in 360° PBR 3D or room-scale AR before buying.
                    </p>
                  </div>

                  <div className="mt-5 space-y-2.5">
                    {cfg.mode === 'above_cart' && (
                      <button
                        type="button"
                        onClick={() => setSimView3d((v) => !v)}
                        style={{
                          borderColor: cfg.accentColor || '#E04F33',
                        }}
                        className="w-full rounded-xl border-2 bg-white py-2.5 text-xs font-semibold text-[#0C0C0D] transition hover:bg-[#F3F1EC]"
                      >
                        ✦ {cfg.buttonLabel || 'Inspect in 3D & AR'}
                      </button>
                    )}

                    <button
                      type="button"
                      className="w-full rounded-xl bg-[#0C0C0D] py-3 text-xs font-semibold text-white"
                    >
                      Add to Bag
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline Block Preview */}
              {cfg.mode === 'inline' && sampleReadyProduct?.status === 'ready' && (
                <div className="mt-5 overflow-hidden rounded-2xl border border-black/10">
                  <iframe
                    src={`/embed/${sampleReadyProduct.id}`}
                    title="Inline 3D Stage"
                    className="h-64 w-full border-0"
                    allow="fullscreen; xr-spatial-tracking"
                    allowFullScreen
                  />
                </div>
              )}

              {/* Floating Pill Preview */}
              {cfg.mode === 'floating' && (
                <div
                  className={`mt-4 flex ${
                    cfg.position === 'bottom-left'
                      ? 'justify-start'
                      : 'justify-end'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSimView3d((v) => !v)}
                    style={{ backgroundColor: cfg.accentColor || '#E04F33' }}
                    className="rounded-full px-5 py-2.5 text-xs font-semibold text-white shadow-lg"
                  >
                    ✦ {cfg.buttonLabel || 'Inspect in 3D & AR'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
