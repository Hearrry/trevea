'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  authFetch,
  createClient,
  handleUnauthorizedRedirect,
} from '@/lib/supabase/client';
import {
  MODEL_CHOICES,
  type Store,
  type StorePlatform,
} from '@/lib/types';
import type { ExtractedProduct, StoreProbeResult } from '@/lib/extractors';
import { useStudio } from '@/components/studio/StudioContext';
import StoreEmbedModal from '@/components/StoreEmbedModal';
import { useConfirm } from '@/components/studio/ConfirmDialog';

type IntakeMode = 'url' | 'file' | 'url_batch';

const PLATFORM_CHOICES: {
  id: StorePlatform | 'auto';
  label: string;
  badge: string;
  placeholder: string;
  hint: string;
}[] = [
  {
    id: 'auto',
    label: 'Auto-Detect (Recommended)',
    badge: 'SMART',
    placeholder: 'https://thursdayboots.com or collection / feed URL',
    hint: 'Automatically detects Shopify, WooCommerce, Squarespace, BigCommerce, XML Merchant Feeds, Headless Next.js, or Schema.org catalogs.',
  },
  {
    id: 'shopify',
    label: 'Shopify / Shopify Plus',
    badge: 'SHOPIFY',
    placeholder: 'https://brand.com or https://store.myshopify.com',
    hint: 'Zero-key sync (/products.json, collections, or sitemap+.js) + optional Admin shpat_ token or Headless Storefront GraphQL token.',
  },
  {
    id: 'woocommerce',
    label: 'WooCommerce / WordPress',
    badge: 'WOOCOMMERCE',
    placeholder: 'https://your-woocommerce-shop.com',
    hint: 'Multi-page Store API v1 + REST v3 Consumer Key/Secret (supports both Basic Auth and query-param auth) + Sitemap fallback.',
  },
  {
    id: 'squarespace',
    label: 'Squarespace Commerce',
    badge: 'SQUARESPACE',
    placeholder: 'https://your-squarespace-site.com/shop',
    hint: 'Extracts high-resolution product assets, SKUs, and prices via native Squarespace ?format=json endpoints.',
  },
  {
    id: 'bigcommerce',
    label: 'BigCommerce',
    badge: 'BIGCOMMERCE',
    placeholder: 'https://your-bigcommerce-store.com',
    hint: 'Supports BigCommerce Catalog REST v3 API (Store Hash + X-Auth-Token) or public storefront schema & sitemap.',
  },
  {
    id: 'xml_feed',
    label: 'Google Merchant / XML Feed',
    badge: 'XML / RSS',
    placeholder: 'https://brand.com/feeds/google-shopping.xml',
    hint: 'Universal RSS 2.0 & Atom Merchant Center feed parser (<g:id>, <g:image_link>, <g:additional_image_link>, <g:mpn>) for Magento, PrestaShop, Wix, Salesforce.',
  },
  {
    id: 'custom',
    label: 'Headless / Custom Website',
    badge: 'UNIVERSAL',
    placeholder: 'https://customstore.com/products',
    hint: 'Deep crawls JSON-LD (@graph / ProductGroup), Next.js __NEXT_DATA__, robots.txt sitemaps, and OpenGraph tags.',
  },
];

export default function ConnectedStoresPage() {
  const router = useRouter();
  const { refreshAll, runQueueAction, products: studioProducts } = useStudio();
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDialog, askConfirm] = useConfirm();

  // Connection mode tabs
  const [intakeMode, setIntakeMode] = useState<IntakeMode>('url');
  const [platform, setPlatform] = useState<StorePlatform | 'auto'>('auto');
  const [storeUrl, setStoreUrl] = useState('');
  const [storeName, setStoreName] = useState('');

  // Smart Probe state
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<StoreProbeResult | null>(null);

  // CSV / JSON / XML / Multi-URL state
  const [importPayload, setImportPayload] = useState('');
  const [urlBatchText, setUrlBatchText] = useState('');

  // Optional API Credentials
  const [showCreds, setShowCreds] = useState(false);
  const [shopifyToken, setShopifyToken] = useState('');
  const [shopifyStorefrontToken, setShopifyStorefrontToken] = useState('');
  const [wcKey, setWcKey] = useState('');
  const [wcSecret, setWcSecret] = useState('');
  const [bcHash, setBcHash] = useState('');
  const [bcToken, setBcToken] = useState('');
  const [customAuthHeader, setCustomAuthHeader] = useState('');

  // Extraction & Queue options
  const [maxItems, setMaxItems] = useState(250);
  const [preferCleanImages, setPreferCleanImages] = useState(true);
  const [autoGenerate, setAutoGenerate] = useState(false);
  const [autoLimit, setAutoLimit] = useState(5);
  const [model, setModel] = useState(MODEL_CHOICES[0].value);
  const [quality, setQuality] = useState<'standard' | 'detailed' | 'extreme'>(
    'standard'
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [busyStoreId, setBusyStoreId] = useState<string | null>(null);
  const [embedModalStore, setEmbedModalStore] = useState<Store | null>(null);

  // Append Import Modal for existing store
  const [appendStore, setAppendStore] = useState<Store | null>(null);
  const [appendMode, setAppendMode] = useState<'structured' | 'url_list'>(
    'structured'
  );
  const [appendPayload, setAppendPayload] = useState('');
  const [appending, setAppending] = useState(false);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const prefill = sp.get('prefill');
    if (prefill) {
      const normalized = prefill.startsWith('http')
        ? prefill
        : `https://${prefill}`;
      setStoreUrl(normalized);
    }
  }, []);

  const loadStores = useCallback(
    async (syncGlobal = false) => {
      const res = await authFetch('/api/stores');
      if (res.status === 401) {
        await handleUnauthorizedRedirect(router);
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setStores(json.stores ?? []);
        if (syncGlobal) refreshAll();
      }
      setLoading(false);
    },
    [router, refreshAll]
  );

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace('/login');
        return;
      }
      loadStores();
    });
  }, [router, loadStores]);

  // Keep per-store status pills (imported / queued / processing / ready) live as products progress
  useEffect(() => {
    if (!studioProducts.length) return;
    setStores((prev) =>
      prev.map((st) => {
        const linked = studioProducts.filter((p) => p.store_id === st.id);
        if (!linked.length && !st.stats?.total) return st;
        const stats = {
          total: linked.length,
          imported: 0,
          queued: 0,
          processing: 0,
          ready: 0,
          failed: 0,
        };
        for (const p of linked) {
          stats[p.status] = (stats[p.status] ?? 0) + 1;
        }
        return { ...st, stats };
      })
    );
  }, [studioProducts]);

  async function handleSmartProbe() {
    if (!storeUrl.trim()) return;
    setProbing(true);
    setFormError(null);
    setProbeResult(null);
    const res = await authFetch('/api/stores/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_url: storeUrl.trim() }),
    });
    const json = await res.json().catch(() => ({}));
    setProbing(false);
    if (res.ok && json.probe) {
      setProbeResult(json.probe);
      if (!storeName.trim() && json.probe.suggestedName) {
        setStoreName(json.probe.suggestedName);
      }
    } else {
      setFormError(json.error || 'Could not auto-detect URL. Try adding API keys or CSV/URL batch mode.');
    }
  }

  function handleCatalogFileRead(file: File | null) {
    if (!file) return;
    if (!storeName.trim()) {
      setStoreName(file.name.replace(/\.(csv|json|xml)$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImportPayload(String(reader.result || ''));
    };
    reader.readAsText(file);
  }

  async function onConnectStore(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setBanner(null);
    setSubmitting(true);

    const body: Record<string, unknown> = {
      name: storeName,
      platform:
        intakeMode === 'file'
          ? 'csv_import'
          : intakeMode === 'url_batch'
            ? 'custom'
            : platform,
      store_url: storeUrl,
      max_items: maxItems,
      prefer_clean_images: preferCleanImages,
      auto_generate: autoGenerate,
      auto_generate_limit: autoLimit,
      default_options: {
        model,
        texture: true,
        pbr: true,
        texture_quality: quality,
      },
      credentials: {
        shopifyAccessToken: shopifyToken,
        shopifyStorefrontToken,
        wcConsumerKey: wcKey,
        wcConsumerSecret: wcSecret,
        bigcommerceStoreHash: bcHash,
        bigcommerceAccessToken: bcToken,
        customAuthHeader,
      },
    };

    if (intakeMode === 'file') {
      if (!importPayload.trim()) {
        setSubmitting(false);
        setFormError('Upload a CSV/JSON/XML file or paste catalog data.');
        return;
      }
      body.import_payload = importPayload;
    } else if (intakeMode === 'url_batch') {
      const urls = urlBatchText
        .split(/[\r\n]+/)
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length === 0) {
        setSubmitting(false);
        setFormError('Paste at least one product page URL.');
        return;
      }
      body.url_list = urls;
      if (!storeUrl.trim()) body.store_url = urls[0];
    }

    const res = await authFetch('/api/stores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const json = await res.json().catch(() => ({}));
    setSubmitting(false);

    if (!res.ok) {
      setFormError(json.error ?? 'Could not connect store.');
      return;
    }

    setStoreUrl('');
    setStoreName('');
    setProbeResult(null);
    setImportPayload('');
    setUrlBatchText('');
    setBanner(
      `Connected "${json.store.name}" (${json.store.platform.toUpperCase()}) — extracted ${json.sync.extracted} products (${json.sync.inserted} imported, ${json.sync.updated} re-linked/updated, ${json.sync.queued} auto-queued).`
    );
    loadStores(true);
  }

  async function handleSyncNow(store: Store) {
    setBusyStoreId(store.id);
    setBanner(null);
    const res = await authFetch(`/api/stores/${store.id}/sync`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    setBusyStoreId(null);
    if (res.ok && json.sync) {
      setBanner(
        `Synced "${store.name}": ${json.sync.extracted} scanned (${json.sync.inserted} new, ${json.sync.updated} updated, ${json.sync.queued} auto-queued).`
      );
      loadStores(true);
    } else {
      setFormError(json.error ?? 'Sync failed.');
    }
  }

  async function handleQueueStoreImported(store: Store) {
    const count = store.stats?.imported ?? 0;
    if (count === 0) return;
    setBusyStoreId(store.id);
    const ok = await runQueueAction({
      action: 'enqueue',
      storeId: store.id,
      allImported: true,
    });
    setBusyStoreId(null);
    if (ok) {
      setBanner(
        `Queued ${count} specimen(s) from "${store.name}" for 3D reconstruction.`
      );
      loadStores(false);
    }
  }

  async function handleAppendImport() {
    if (!appendStore || !appendPayload.trim()) return;
    setAppending(true);
    const res = await authFetch(`/api/stores/${appendStore.id}/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: appendMode, payload: appendPayload }),
    });
    const json = await res.json().catch(() => ({}));
    setAppending(false);
    if (res.ok && json.sync) {
      setBanner(
        `Imported ${json.sync.extracted} products into "${appendStore.name}" (${json.sync.inserted} new, ${json.sync.updated} updated).`
      );
      setAppendStore(null);
      setAppendPayload('');
      loadStores(true);
    } else {
      alert(json.error || 'Import failed.');
    }
  }

  async function handleDisconnect(store: Store) {
    const confirmed = await askConfirm({
      title: `Disconnect "${store.name}"?`,
      message: 'Imported products and their 3D models stay in your catalog.',
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!confirmed) return;
    setBusyStoreId(store.id);
    await authFetch(`/api/stores/${store.id}`, { method: 'DELETE' });
    setBusyStoreId(null);
    loadStores(true);
  }

  const activeChoice =
    PLATFORM_CHOICES.find((c) => c.id === platform) || PLATFORM_CHOICES[0];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      {confirmDialog}
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
            All-Scenario Catalog Ingestion · Zero-Duplicate Sync
          </div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
            Storefront <span className="italic text-[#E04F33]">Origins.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-xs opacity-65">
            Connect Shopify, WooCommerce, Squarespace, BigCommerce, Google Merchant XML Feeds, Headless Next.js sites, or import CSV/JSON &amp; product URL batches when a site sits behind bot protection.
          </p>
        </div>

        <Link
          href="/dashboard/deploy"
          className="rounded-full bg-[#0C0C0D] px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] transition hover:bg-[#E04F33]"
        >
          ⚡ 1-Click Storefront Deploy →
        </Link>
      </div>

      {banner && (
        <div className="mb-6 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-5 py-3.5 text-xs font-medium text-emerald-700">
          ✓ {banner}
        </div>
      )}

      {formError && (
        <div className="mb-6 rounded-2xl border border-red-500/35 bg-red-500/10 px-5 py-3.5 text-xs font-medium text-red-600">
          {formError}
        </div>
      )}

      {/* Multi-Mode Store Connection Card */}
      <section className="mb-10 rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
        {/* Intake Mode Tabs */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--st-border)] pb-5">
          <div className="flex flex-wrap gap-2">
            {(
              [
                {
                  id: 'url',
                  title: '01 · Live Store or Feed URL',
                  sub: 'Auto-Detect, Shopify, Woo, XML, Custom',
                },
                {
                  id: 'file',
                  title: '02 · CSV / JSON / XML File',
                  sub: 'Shopify/Woo export or protected catalog',
                },
                {
                  id: 'url_batch',
                  title: '03 · Product URL Batch',
                  sub: 'Paste specific product page URLs',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setIntakeMode(tab.id)}
                className={`rounded-2xl border px-4 py-2.5 text-left transition ${
                  intakeMode === tab.id
                    ? 'border-[#E04F33] bg-[#E04F33]/10'
                    : 'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-75 hover:opacity-100'
                }`}
              >
                <div className="text-xs font-semibold">{tab.title}</div>
                <div className="text-[10px] opacity-60">{tab.sub}</div>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={onConnectStore} className="space-y-6">
          {intakeMode === 'url' && (
            <>
              {/* Platform Pills */}
              <div>
                <label className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] opacity-60">
                  Connector Engine
                </label>
                <div className="flex flex-wrap gap-2">
                  {PLATFORM_CHOICES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPlatform(c.id)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                        platform === c.id
                          ? 'border-[#0C0C0D] bg-[#0C0C0D] text-[#FAF9F6]'
                          : 'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-75 hover:opacity-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs opacity-60">{activeChoice.hint}</p>
              </div>

              {/* URL + Smart Probe */}
              <div className="grid gap-4 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label className="mb-1.5 block text-xs font-semibold">
                    Storefront, Collection, or Product Feed URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={storeUrl}
                      onChange={(e) => setStoreUrl(e.target.value)}
                      placeholder={activeChoice.placeholder}
                      className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none focus:border-[#E04F33]"
                    />
                    <button
                      type="button"
                      disabled={probing || !storeUrl.trim()}
                      onClick={handleSmartProbe}
                      className="shrink-0 rounded-xl border border-[#E04F33]/40 bg-[#E04F33]/10 px-4 py-2.5 text-xs font-semibold text-[#E04F33] transition hover:bg-[#E04F33] hover:text-white disabled:opacity-45"
                    >
                      {probing ? 'Detecting…' : '✦ Smart Detect'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1.5 block text-xs font-semibold">
                    Display Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="e.g., Thursday Boot Co. — Flagship"
                    className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none focus:border-[#E04F33]"
                  />
                </div>
              </div>

              {/* Smart Probe Live Preview Panel */}
              {probeResult && (
                <div className="rounded-2xl border border-[#E04F33]/30 bg-[var(--st-pedestal)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-full bg-[#E04F33] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
                        {probeResult.detectedPlatform}
                      </span>
                      <span className="font-semibold">
                        {probeResult.strategyLabel}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] opacity-65">
                      {probeResult.hasExistingTreveaScript
                        ? '● Trevea SDK already detected on storefront'
                        : `${probeResult.sampleProducts.length} sample items verified`}
                    </span>
                  </div>

                  {probeResult.sampleProducts.length > 0 && (
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
                      {probeResult.sampleProducts.map((sp: ExtractedProduct) => (
                        <div
                          key={sp.external_id}
                          className="overflow-hidden rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-2"
                        >
                          <div className="aspect-square overflow-hidden rounded-lg bg-[var(--st-pedestal)] p-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={sp.image_url}
                              alt={sp.name}
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="mt-1.5 truncate text-[11px] font-medium">
                            {sp.name}
                          </div>
                          <div className="truncate font-mono text-[9px] opacity-55">
                            {sp.sku || sp.price || sp.external_id}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Optional API Credentials Vault */}
              <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4">
                <button
                  type="button"
                  onClick={() => setShowCreds((v) => !v)}
                  className="flex w-full items-center justify-between text-left text-xs font-semibold"
                >
                  <span>
                    🔐 Optional Store API Credentials (Private Drafts, Password Stores &amp; 1-Click Shopify Auto-Install)
                  </span>
                  <span className="font-mono text-[11px] text-[#E04F33]">
                    {showCreds ? 'Hide ▲' : 'Configure ▼'}
                  </span>
                </button>

                {showCreds && (
                  <div className="mt-4 grid gap-4 border-t border-[var(--st-border)] pt-4 sm:grid-cols-2 text-xs">
                    <div>
                      <label className="mb-1 block font-medium">
                        Shopify Admin API Token (`shpat_...`)
                      </label>
                      <input
                        type="password"
                        value={shopifyToken}
                        onChange={(e) => setShopifyToken(e.target.value)}
                        placeholder="shpat_•••••••••••••••• (enables 1-Click Theme/Script Install)"
                        className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        Shopify Headless Storefront Token (Optional)
                      </label>
                      <input
                        type="password"
                        value={shopifyStorefrontToken}
                        onChange={(e) =>
                          setShopifyStorefrontToken(e.target.value)
                        }
                        placeholder="X-Shopify-Storefront-Access-Token"
                        className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        WooCommerce Consumer Key (`ck_...`)
                      </label>
                      <input
                        type="text"
                        value={wcKey}
                        onChange={(e) => setWcKey(e.target.value)}
                        placeholder="ck_••••••••••••••••"
                        className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        WooCommerce Consumer Secret (`cs_...`)
                      </label>
                      <input
                        type="password"
                        value={wcSecret}
                        onChange={(e) => setWcSecret(e.target.value)}
                        placeholder="cs_••••••••••••••••"
                        className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        BigCommerce Store Hash + X-Auth-Token
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={bcHash}
                          onChange={(e) => setBcHash(e.target.value)}
                          placeholder="Store hash"
                          className="w-1/3 rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                        />
                        <input
                          type="password"
                          value={bcToken}
                          onChange={(e) => setBcToken(e.target.value)}
                          placeholder="X-Auth-Token"
                          className="w-2/3 rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        Custom Feed Authorization Header
                      </label>
                      <input
                        type="password"
                        value={customAuthHeader}
                        onChange={(e) => setCustomAuthHeader(e.target.value)}
                        placeholder="Bearer ••••••••••••"
                        className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {intakeMode === 'file' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    Store / Catalog Name
                  </label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="e.g., Autumn/Winter 2026 Collection"
                    className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    Storefront Base Domain (Optional — for live URL matching)
                  </label>
                  <input
                    type="text"
                    value={storeUrl}
                    onChange={(e) => setStoreUrl(e.target.value)}
                    placeholder="https://yourstore.com"
                    className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-dashed border-[var(--st-border)] bg-[var(--st-pedestal)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <div className="font-semibold">
                      Upload Shopify CSV, WooCommerce CSV, JSON, or Google Merchant XML
                    </div>
                    <div className="opacity-60">
                      Automatically groups multi-angle rows by Handle/ID and upscales CDN thumbnails.
                    </div>
                  </div>
                  <label className="cursor-pointer rounded-full bg-[#0C0C0D] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#E04F33]">
                    Choose .CSV / .JSON / .XML
                    <input
                      type="file"
                      accept=".csv,.json,.xml,.txt"
                      onChange={(e) =>
                        handleCatalogFileRead(e.target.files?.[0] || null)
                      }
                      className="hidden"
                    />
                  </label>
                </div>

                <textarea
                  rows={5}
                  value={importPayload}
                  onChange={(e) => setImportPayload(e.target.value)}
                  placeholder='Or paste CSV / JSON / XML directly here (e.g., Handle,Title,Variant SKU,Image Src)...'
                  className="mt-4 w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3 font-mono text-xs outline-none"
                />
              </div>
            </div>
          )}

          {intakeMode === 'url_batch' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    Origin / Collection Label
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="e.g., Hero Footwear Line"
                    className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none"
                  />
                </div>
                <div className="flex items-end text-xs opacity-65">
                  Paste up to 40 direct product page URLs (one per line). Trevea extracts schema, SKU, gallery angles, and canonical handles from each page.
                </div>
              </div>
              <textarea
                rows={6}
                value={urlBatchText}
                onChange={(e) => setUrlBatchText(e.target.value)}
                placeholder={'https://brand.com/products/executive-chestnut\nhttps://brand.com/products/chairman-cinnamon'}
                className="w-full rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 font-mono text-xs outline-none focus:border-[#E04F33]"
              />
            </div>
          )}

          {/* Extraction & Queue Controls Row */}
          <div className="grid gap-4 border-t border-[var(--st-border)] pt-5 sm:grid-cols-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3">
              <div>
                <div className="font-semibold">Smart Studio Photo Ranker</div>
                <div className="text-[11px] opacity-60">
                  Prefer clean white packshots over lifestyle shots
                </div>
              </div>
              <input
                type="checkbox"
                checked={preferCleanImages}
                onChange={(e) => setPreferCleanImages(e.target.checked)}
                className="h-4 w-4 accent-[#E04F33]"
              />
            </label>

            <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3">
              <div className="flex items-center justify-between font-semibold">
                <span>Max Sync Cap</span>
                <select
                  value={maxItems}
                  onChange={(e) => setMaxItems(Number(e.target.value))}
                  className="rounded-lg border border-[var(--st-border)] bg-[var(--st-surface)] px-2 py-1 font-mono text-xs"
                >
                  <option value={50}>50 SKUs</option>
                  <option value={150}>150 SKUs</option>
                  <option value={250}>250 SKUs</option>
                  <option value={500}>500 SKUs</option>
                </select>
              </div>
              <div className="mt-1 text-[11px] opacity-60">
                Imported as drafts — nothing is generated until you queue them
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3">
              <label className="flex cursor-pointer items-center justify-between font-semibold">
                <span>Auto-Queue on Sync</span>
                <input
                  type="checkbox"
                  checked={autoGenerate}
                  onChange={(e) => setAutoGenerate(e.target.checked)}
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>
              {autoGenerate ? (
                <div className="mt-2 flex items-center gap-2 text-[11px]">
                  <span>Cap:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={autoLimit}
                    onChange={(e) => setAutoLimit(Number(e.target.value))}
                    className="w-16 rounded border border-[var(--st-border)] bg-[var(--st-surface)] px-2 py-0.5 font-mono"
                  />
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as any)}
                    className="rounded border border-[var(--st-border)] bg-[var(--st-surface)] px-2 py-0.5"
                  >
                    <option value="standard">Standard</option>
                    <option value="detailed">HD 4K</option>
                  </select>
                </div>
              ) : (
                <div className="mt-1 text-[11px] opacity-60">
                  Review &amp; pick items manually in Catalog
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#0C0C0D] px-7 py-3 text-xs font-semibold text-[#FAF9F6] shadow-lg transition hover:bg-[#E04F33] disabled:opacity-50"
            >
              {submitting
                ? 'Extracting & Syncing Catalog…'
                : 'Connect & Extract Products →'}
            </button>
          </div>
        </form>
      </section>

      {/* Connected Storefront Origins List */}
      <section className="space-y-4">
        <h2 className="font-serif text-3xl">
          Connected Origins ({stores.length})
        </h2>

        {loading ? (
          <div className="h-36 animate-pulse rounded-[24px] bg-[var(--st-surface)]" />
        ) : stores.length === 0 ? (
          <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-10 text-center text-xs opacity-65">
            No storefronts connected yet. Paste any store URL above or upload a CSV export to begin.
          </div>
        ) : (
          stores.map((st) => {
            const isBusy = busyStoreId === st.id;
            const liveVerified = Boolean(st.embed_config?.verifiedLive);
            return (
              <div
                key={st.id}
                className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 transition hover:border-[#E04F33]/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--st-pedestal)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase">
                        {st.platform}
                      </span>
                      {liveVerified ? (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-600">
                          ● Live 3D Active on Store
                        </span>
                      ) : (
                        <span className="rounded-full border border-[var(--st-border)] px-2.5 py-0.5 font-mono text-[10px] opacity-60">
                          ○ Embed Not Verified Yet
                        </span>
                      )}
                      {st.has_credentials && (
                        <span className="font-mono text-[10px] text-[#E04F33]">
                          🔐 API Key Linked
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-serif text-2xl">{st.name}</h3>
                    <div className="font-mono text-xs opacity-55">
                      {st.store_url}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      href={`/dashboard/deploy?store=${st.id}`}
                      className="rounded-full bg-[#E04F33] px-4 py-2 font-semibold text-white transition hover:bg-[#c84127]"
                    >
                      ⚡ 1-Click Deploy
                    </Link>
                    <button
                      type="button"
                      onClick={() => setEmbedModalStore(st)}
                      className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2 font-medium hover:border-[#E04F33]"
                    >
                      &lt;/&gt; Snippets
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppendStore(st)}
                      className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2 font-medium hover:border-[#E04F33]"
                    >
                      + CSV / URLs
                    </button>
                    {st.platform !== 'csv_import' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSyncNow(st)}
                        className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2 font-medium hover:border-[#E04F33] disabled:opacity-50"
                      >
                        {isBusy ? 'Syncing…' : '↻ Re-Sync'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDisconnect(st)}
                      className="px-2 py-2 text-xs opacity-45 hover:text-red-500 hover:opacity-100"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>

                {/* Store Pipeline Pills */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--st-border)] pt-4 text-xs">
                  <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
                    <span>Total: {st.stats?.total ?? st.product_count}</span>
                    <span className="text-emerald-600">
                      Ready 3D: {st.stats?.ready ?? 0}
                    </span>
                    <span>Imported: {st.stats?.imported ?? 0}</span>
                    {(st.stats?.processing ?? 0) + (st.stats?.queued ?? 0) >
                      0 && (
                      <span className="text-[#E04F33]">
                        Active Queue:{' '}
                        {(st.stats?.processing ?? 0) + (st.stats?.queued ?? 0)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {(st.stats?.imported ?? 0) > 0 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQueueStoreImported(st)}
                        className="font-mono text-[11px] font-semibold text-[#E04F33] hover:underline"
                      >
                        Queue All {st.stats?.imported} Imported →
                      </button>
                    )}
                    <Link
                      href={`/dashboard/catalog?store=${st.id}`}
                      className="font-mono text-[11px] opacity-70 hover:text-[#E04F33] hover:opacity-100"
                    >
                      Open in Catalog →
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Append CSV / URL Batch Modal */}
      {appendStore && (
        <div
          onClick={() => setAppendStore(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-2xl">
                Import Products into {appendStore.name}
              </h3>
              <button
                type="button"
                onClick={() => setAppendStore(null)}
                className="text-xs opacity-60 hover:opacity-100"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAppendMode('structured')}
                className={`rounded-full px-3.5 py-1.5 font-medium ${
                  appendMode === 'structured'
                    ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                    : 'bg-[var(--st-pedestal)]'
                }`}
              >
                CSV / JSON / XML
              </button>
              <button
                type="button"
                onClick={() => setAppendMode('url_list')}
                className={`rounded-full px-3.5 py-1.5 font-medium ${
                  appendMode === 'url_list'
                    ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                    : 'bg-[var(--st-pedestal)]'
                }`}
              >
                Product URL List
              </button>
            </div>

            <textarea
              rows={7}
              value={appendPayload}
              onChange={(e) => setAppendPayload(e.target.value)}
              placeholder={
                appendMode === 'url_list'
                  ? 'Paste one product page URL per line...'
                  : 'Paste Shopify/WooCommerce CSV rows, JSON product array, or Google Merchant XML...'
              }
              className="mt-4 w-full rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 font-mono text-xs outline-none"
            />

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAppendStore(null)}
                className="rounded-full border border-[var(--st-border)] px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={appending || !appendPayload.trim()}
                onClick={handleAppendImport}
                className="rounded-full bg-[#E04F33] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {appending ? 'Importing…' : 'Import & Merge SKUs'}
              </button>
            </div>
          </div>
        </div>
      )}

      {embedModalStore && (
        <StoreEmbedModal
          store={embedModalStore}
          onClose={() => setEmbedModalStore(null)}
        />
      )}
    </main>
  );
}
