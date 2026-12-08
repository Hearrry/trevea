'use client';

import { useEffect, useState } from 'react';
import { getPublicOrigin, SITE_URL } from '@/lib/site';
import type { Store } from '@/lib/types';

export default function StoreEmbedModal({
  store,
  onClose,
}: {
  store: Store;
  onClose: () => void;
}) {
  const [origin, setOrigin] = useState(SITE_URL);
  const [tab, setTab] = useState<'script' | 'shopify' | 'woocommerce' | 'webhook'>(
    store.platform === 'shopify'
      ? 'shopify'
      : store.platform === 'woocommerce'
        ? 'woocommerce'
        : 'script'
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(getPublicOrigin());
  }, []);

  const scriptSnippet = `<!-- 1. Optional inline container (omit to show a floating "View in 3D" button instead) -->
<div id="trevea-viewer" data-height="480px"></div>

<!-- 2. Paste once in your product template or site footer -->
<script
  src="${origin}/sdk/trevea.js"
  data-store="${store.id}"
  async
></script>`;

  const shopifySnippet = `{% comment %}
  Paste inside Shopify Theme Customizer -> Product page -> Add block -> "Custom Liquid"
  Automatically matches each Shopify product by ID, Handle, or SKU!
{% endcomment %}
<iframe
  src="${origin}/embed/store/${store.id}?external_id={{ product.id }}&handle={{ product.handle }}&sku={{ product.selected_or_first_available_variant.sku | url_encode }}"
  width="100%"
  height="480"
  frameborder="0"
  allow="fullscreen; xr-spatial-tracking"
  allowfullscreen
  loading="lazy"
  style="border-radius: 16px;"
></iframe>`;

  const wooSnippet = `<?php
// Add to your theme's functions.php — auto-renders 3D viewer on products with a ready model
add_action('woocommerce_before_single_product_summary', function () {
  global $product;
  if (!$product) return;
  $src = sprintf(
    '${origin}/embed/store/${store.id}?external_id=%s&sku=%s',
    urlencode((string) $product->get_id()),
    urlencode((string) $product->get_sku())
  );
  echo '<iframe src="' . esc_url($src) . '" width="100%" height="480" frameborder="0" allow="fullscreen; xr-spatial-tracking" allowfullscreen loading="lazy" style="border-radius:16px;margin-bottom:16px;"></iframe>';
}, 25);`;

  const webhookSnippet = `# Auto-Sync Webhook URL (POST JSON)
# Shopify: Settings -> Notifications -> Webhooks -> Event: "Product creation" / "Product update"
# WooCommerce: Settings -> Advanced -> Webhooks -> Topic: "Product created" / "Product updated"

${origin}/api/webhooks/store/${store.id}?secret=${store.webhook_secret || ''}`;

  const activeCode =
    tab === 'shopify'
      ? shopifySnippet
      : tab === 'woocommerce'
        ? wooSnippet
        : tab === 'webhook'
          ? webhookSnippet
          : scriptSnippet;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0C0D]/70 p-4">
      <div className="w-full max-w-2xl rounded-[28px] border border-[#0C0C0D]/12 bg-[#FAF9F6] p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              Theme Auto-Match &amp; Webhooks
            </span>
            <h2 className="mt-1 font-serif text-3xl text-[#0C0C0D]">
              {store.name}
            </h2>
            <p className="mt-1 text-xs text-[#0C0C0D]/60">
              Install once in your storefront theme. Every{' '}
              <span className="font-semibold text-emerald-800">Published</span>{' '}
              3D specimen automatically pairs by Product ID, Handle, SKU, or URL.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full border border-[#0C0C0D]/12 bg-white px-3 py-1 text-xs text-[#0C0C0D]/60 hover:border-[#0C0C0D] hover:text-[#0C0C0D]"
          >
            ✕
          </button>
        </div>

        <div className="mt-5 flex flex-wrap gap-1.5 rounded-full border border-[#0C0C0D]/8 bg-[#F3F1EC] p-1">
          {[
            { id: 'script', label: 'Universal <script>' },
            { id: 'shopify', label: 'Shopify Liquid' },
            { id: 'woocommerce', label: 'WooCommerce PHP' },
            { id: 'webhook', label: '⚡ Auto-Sync Webhook' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                tab === t.id
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/60 hover:text-[#0C0C0D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <pre className="mt-5 max-h-72 overflow-auto rounded-2xl bg-[#0C0C0D] p-5 font-mono text-xs leading-relaxed text-[#FAF9F6]">
          {activeCode}
        </pre>

        <div className="mt-5 flex items-center justify-between">
          <span className="font-mono text-[11px] text-[#0C0C0D]/55">
            STORE ID ·{' '}
            <code className="rounded bg-[#F3F1EC] px-2 py-0.5 text-[#0C0C0D]">
              {store.id}
            </code>
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-full border border-[#0C0C0D]/15 bg-white px-5 py-2 text-xs font-medium text-[#0C0C0D] hover:border-[#0C0C0D]"
            >
              Done
            </button>
            <button
              onClick={copyCode}
              className="rounded-full bg-[#0C0C0D] px-5 py-2 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
            >
              {copied ? '✓ Copied' : 'Copy Snippet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
