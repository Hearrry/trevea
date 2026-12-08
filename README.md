# Trevea — B2B Store-to-3D Catalog & Embed Platform

Turn any online store's 2D product catalog into interactive, AR-ready 3D models — with automatic store sync, bulk queue management, a collapsible Left-Sidebar Spatial Atelier Studio, and a single auto-matching storefront snippet.

> **Full Documentation & SaaS Roadmap:** See [**`PRODUCT_BLUEPRINT.md`**](./PRODUCT_BLUEPRINT.md) for the complete feature inventory, technical & database architecture, production SaaS gap analysis, and prioritized implementation roadmap.

## Core Capabilities

1. **Multi-Platform Store Connector (`/dashboard/stores`)**
   - **Shopify:** Zero-key URL sync (`/products.json` / collection feeds) + optional Admin API token (`shpat_...`) for private/draft catalogs.
   - **WooCommerce:** Public WooCommerce Store API (`/wp-json/wc/store/v1/products`) + optional REST v3 Consumer Key & Secret (`ck_...` / `cs_...`).
   - **Universal Website Scraper:** Sitemap XML + collection crawler + `schema.org/Product` JSON-LD + OpenGraph extractor for any custom storefront or single product page.
   - **Idempotent Re-Sync:** Preserves each product's native `external_id`, `external_handle`, `sku`, `price`, and `product_url` without duplicating items or overwriting generated 3D models.

2. **Configurable Bulk Queue & Tripo V3 Pipeline (`/dashboard`)**
   - **Draft Import Mode (Default):** Imports store catalogs as `imported` (0 Tripo credits spent) so merchants can search, filter by store/status, multi-select items, and click **Generate 3D for Selected** or **Queue All**.
   - **Auto-Queue on Sync (Optional):** Per-store toggle with a configurable safety cap (`auto_generate_limit`) so newly discovered store items automatically enter the generation queue.
   - **Concurrency-Controlled Worker (`lib/worker.ts`):** Re-hosts external store images to Supabase Storage (preventing CDN hotlink blocks), dispatches up to 2 concurrent Tripo V3 tasks at a time, downloads `.glb` + `.webp`/`.png` previews before Tripo's URL expiry, and marks items `ready`. Runs automatically during dashboard polling (`npm run dev`) or standalone (`npm run worker`).

3. **Universal Storefront Auto-Match Embed + Per-Product Iframe**
   - **Universal `<script>` SDK (`/sdk/trevea.js`):** Paste once into any storefront; auto-detects Shopify product analytics, JSON-LD `Product` SKU/ID, OpenGraph retailer ID, or URL handle, queries `/api/embed/lookup`, and mounts an inline 3D viewer (`#trevea-viewer`) or floating **"View in 3D"** modal button.
   - **Dynamic Store Iframe (`/embed/store/[storeId]`):** Ready-made Shopify Liquid & WooCommerce PHP snippets that pass `external_id`, `handle`, and `sku`.
   - **Direct Product Iframe (`/embed/[id]`):** Copy-paste `<iframe>` and direct `.glb` URL for any individual product.

## Going live on threvea.com

See **[`DEPLOY.md`](./DEPLOY.md)** for step-by-step guides (VPS + PM2 + Nginx, cPanel/Hostinger Node.js apps, and Vercel).
`npm run build:release` produces a self-contained server in `.next/standalone` (website + background worker).

## Quick Start (Local PC or Cloud)

1. Copy `.env.local.example` → `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `TRIPO_API_KEY`
2. Run `supabase/schema.sql` (or `supabase/migration_002_stores.sql` if upgrading from v1) in the Supabase SQL Editor.
3. Install & start:
   ```bash
   npm install
   npm run dev
   ```
   *(Optional dedicated poller for production servers: `npm run worker` — or hit `GET /api/worker?secret=WORKER_SECRET` via cron.)*
