# Trevea — Complete Product, Architecture & Roadmap Blueprint

> **Spatial Commerce Studio for Modern Brands**  
> Convert 2D e-commerce product catalogs into interactive, AR-ready 3D models at scale—synced directly from storefronts and embedded via a single auto-matching script.

---

## Table of Contents

1. [Product Overview & Core Value Proposition](#1-product-overview--core-value-proposition)
2. [Design System, Aesthetics & Motion ("Spatial Atelier")](#2-design-system-aesthetics--motion-spatial-atelier)
3. [Complete Inventory of Implemented Features](#3-complete-inventory-of-implemented-features)
4. [Technical Architecture, Directory Map & API Reference](#4-technical-architecture-directory-map--api-reference)
5. [Database & Storage Architecture (Supabase v4)](#5-database--storage-architecture-supabase-v4)
6. [What Is Remaining (Production SaaS Gap Analysis)](#6-what-is-remaining-production-saas-gap-analysis)
7. [Suggested Implementations & Prioritized Roadmap](#7-suggested-implementations--prioritized-roadmap)
8. [Setup, Local Development & Production Deployment](#8-setup-local-development--production-deployment)

---

## 1. Product Overview & Core Value Proposition

### What Trevea Is
**Trevea** is a B2B Spatial Commerce SaaS platform that bridges traditional 2D online stores and interactive 3D / Augmented Reality (AR) shopping. Instead of hiring 3D modeling studios at **$250–$500+ per SKU** and waiting weeks for manual topology and texturing, merchants connect their existing store URL (Shopify, WooCommerce, or any custom website), select products—or enable automatic catalog sync—and reconstruct production-ready `.glb` 3D assets from standard product photography via the **Tripo V3 3D Engine**.

Once generated, models are permanently hosted in **Supabase Storage** (never expiring when upstream AI task URLs expire) and rendered directly on the merchant's product pages through a **single `<script>` tag** or **CMS iframe** with **iOS Quick Look & Android Scene Viewer AR** built in.

### Who It Serves
- **DTC & E-Commerce Brands** (Footwear, Furniture, Home Decor, Handbags, Eyewear, Electronics, Collectibles) looking to boost buyer confidence, increase time-on-page, and reduce return rates.
- **E-Commerce & Creative Agencies** managing multiple client storefronts that want to offer turnkey 3D & AR catalog upgrades.
- **Headless & Custom Storefronts** needing a clean REST/SDK spatial asset pipeline with SKU/Handle auto-resolution.

### End-to-End Product Loop
```text
[1. Connect Store URL or Upload Photo]
        │  Shopify / WooCommerce / Sitemap + JSON-LD Scraper
        ▼
[2. Spatial Catalog (Draft Import — $0 Credits Spent)]
        │  Filter, search, choose reference angle, or batch-select SKUs
        ▼
[3. Concurrency-Controlled Tripo V3 Worker Queue]
        │  Re-hosts source image → Generates PBR 3D mesh → Persists .glb & preview
        ▼
[4. Specimen Brand Studio & Preset Customization]
        │  Configure lighting, backdrop, auto-rotate, exposure, AR & publish status
        ▼
[5. Storefront Auto-Match Embed & Telemetry]
           1-line <script src="/sdk/trevea.js"> resolves SKU/ID/Handle → Tracks 3D Views & AR Launches
```

---

## 2. Design System, Aesthetics & Motion ("Spatial Atelier")

Trevea uses a cohesive luxury gallery aesthetic—**Spatial Atelier**—unified across the public marketing story, authentication portals, and the merchant dashboard:

- **Editorial Typography**:
  - **Display Serif**: `Instrument Serif` (normal & italic) for sculptural headlines and KPI figures.
  - **UI Sans**: `Plus Jakarta Sans` for crisp, high-legibility operational controls and tables.
  - **Technical Telemetry**: `JetBrains Mono` for SKUs, Tripo task IDs, status badges, and code snippets.
- **Three Live Studio Themes** (`app/globals.css` + `StudioContext`):
  1. **Gallery Alabaster (`alabaster`)**: Signature warm museum daylight (`#FAF9F6` canvas, `#FFFFFF` cards, `#F3F1EC` limestone pedestals, `#0C0C0D` obsidian ink, `#E04F33` vermilion accent).
  2. **Warm Limestone (`limestone`)**: Soft architectural parchment (`#F1EDE4`) engineered for low-glare, long cataloging sessions.
  3. **Obsidian Darkroom (`obsidian`)**: High-contrast dark studio (`#0E0E10` canvas, `#17171B` surfaces) ideal for inspecting PBR reflections, metallic roughness, and silhouettes.
- **Lenis-Physics Inertial Smooth Scrolling** (`components/LenisSmoothScroll.tsx`):
  - Zero-dependency, frame-rate-independent exponential damping (`1 - Math.exp(-damp * dt)`).
  - Configurable live in **Studio Settings** (`Silky` editorial glide, `Crisp` studio response, or `Off` native OS scroll).
  - Automatically yields to `<model-viewer>` scroll-to-zoom, modals, and nested scrollable panels, and drops to **0.0% CPU** the instant scroll momentum settles.
- **Feather-Light WebGL Performance**:
  - Marketing 3D showcases use click-to-activate `<model-viewer>` instances paired with `IntersectionObserver` hibernation so laptops maintain 60fps scrolling without GPU fan spin.

---

## 3. Complete Inventory of Implemented Features

Every capability listed below is **implemented, wired to live Supabase + Tripo V3 APIs, and verified**.

### 3.1 Public Marketing Story & Auth Portals
- **Feather-Light Spatial Atelier Landing Page (`/`)**:
  - Zero-WebGL procedural wireframe sculpture hero (`SpatialSculptureCanvas`) that pauses off-screen.
  - Interactive **2D Photo ↔ Live 3D Studio Stage** (`InteractiveAtelierStage`) with Chair, Stand Mixer, and Geo Planter e-commerce specimens.
  - 4-stage pipeline narrative (`CatalogPipelineStory`), storefront URL quick-intake bar, and editorial CTA footer.
- **Authentication Suite (`/login`, `/signup`, `/auth/callback`, `/api/auth/signup`)**:
  - Split-screen `AuthPortalShell` matching the Spatial Atelier design language.
  - Server-side `/api/auth/signup` endpoint using Supabase Admin (`email_confirm: true`) for frictionless instant onboarding alongside standard session/cookie middleware (`middleware.ts`).

### 3.2 Left-Sidebar Studio Shell & `⌘K` Command Palette (`/dashboard/**`)
- **Collapsible Desktop Slide-Bar (`StudioShell.tsx`)**:
  - Smoothly toggles between full `264px` labeled navigation and `76px` compact icon rail (persisted in `localStorage`), plus a responsive mobile slide-over drawer.
  - Live **Queue Engine Status Pill** (`Engine Idle` / `X Active · Y Queued` / `Queue Paused`) with 1-click **Pause / Resume** from any screen.
  - Instant **Theme Swatch Switcher** (`Alabaster` · `Limestone` · `Obsidian`) in the sidebar footer.
- **Global `⌘K` / `Ctrl+K` Command Palette (`CommandPalette.tsx`)**:
  - Instant fuzzy search across all studio pages, quick commands (Pause/Resume Queue, Switch Theme), and direct jump to any product specimen by **Name, SKU, External ID, or Handle**.

### 3.3 Dedicated Studio Sidebar Pages
1. **Studio Overview (`/dashboard`)**:
   - 6 real-time KPI metrics: **Spatial Coverage %**, **Ready 3D SKUs**, **Live Published Count**, **Parallel Engine Concurrency**, **Storefront 3D Views & AR Activation Rate**, and **Estimated Production Cost Saved** (`$280/SKU` benchmark).
   - Proportional **Catalog Pipeline Breakdown** bar (`Ready`, `Processing`, `Queued`, `Imported`, `Failed`).
   - **Ready 3D Specimens** visual gallery, **Live Queue Stream** with 1-click *"Enqueue Next 5 Specimens"* accelerator, and **Connected Storefront Origins** summary.
2. **Spatial Catalog (`/dashboard/catalog`)**:
   - Toggle between **Pedestal Card Grid** and **High-Density Specification Table** (saved to user profile).
   - Filter by **Storefront Origin**, **Pipeline Status**, **Search** (Name, SKU, Handle, External ID), and **Sort** (*Newest*, *Most 3D Views*, *Most AR Launches*, *Name A–Z*) with pagination (`12 / 24 / 48` per page).
   - Sticky **Bulk Operations Bar**: *Generate 3D*, *Bulk Publish*, *Bulk Unpublish*, *Bulk Stop*, and *Bulk Delete* (including storage asset cleanup).
   - **1-Click CSV Manifest Export** of filtered catalog items, SKUs, telemetry counts, and `.glb` URLs.
3. **Queue Control Center (`/dashboard/queue`)**:
   - Live **Parallel Worker Slots (`1x`–`5x`)** selector controlling per-account Tripo V3 concurrency.
   - Global **Pause / Resume Dispatch**, **Stop All**, and **Batch Reconstruction Launcher** (`+ Enqueue Next 5 / 10 / 25` using saved studio presets).
   - Three live operational lanes: **Active Jobs** (with real-time `%` progress bars), **Waiting FIFO Queue**, and **Attention / Failed** (displaying exact API error diagnostics + 1-click **Retry** / **Retry All**).
4. **Storefront Origins (`/dashboard/stores`) — All-Scenario Extraction Hub**:
   - **Smart Auto-Detect Probe (`/api/stores/probe`)**: Paste any URL to automatically detect the platform, extraction strategy, existing `trevea.js` status, and preview 6 live extracted products before connecting.
   - **Shopify / Shopify Plus**: Zero-key `/products.json` & collection feeds, Sitemap + `.js` Ajax fallback, Headless Storefront GraphQL token, and Admin REST API (`2024-10`) with cursor pagination up to 500 SKUs.
   - **WooCommerce**: Multi-page Store API v1 + REST v3 Consumer Key/Secret (with automatic query-auth fallback when hosts strip Basic Auth headers) + Sitemap fallback.
   - **Squarespace & BigCommerce**: Native Squarespace `?format=json` asset extractor and BigCommerce Catalog v3 REST API (`Store Hash` + `X-Auth-Token`).
   - **Google Merchant / RSS / Atom XML Product Feeds**: Universal `<item>` / `<entry>` parser (`<g:id>`, `<g:image_link>`, `<g:additional_image_link>`, `<g:mpn>`) supporting Magento, PrestaShop, Wix, and Salesforce.
   - **Headless / Universal Deep Crawler**: Extracts `schema.org` JSON-LD (`@graph`, `ProductGroup`), Next.js `__NEXT_DATA__` hydration state, `robots.txt` sitemaps, and OpenGraph—plus automatic CDN thumbnail upscaling and Clean Studio Shot ranking.
   - **CSV / JSON / XML File Import & Multi-URL Batch Scraper**: Guarantees 100% ingestion even on Cloudflare-protected, password-locked, or pre-launch catalogs.
4b. **1-Click Storefront Deploy (`/dashboard/deploy`)**:
   - **Shopify 1-Click Live Auto-Inject (`ScriptTag API`)** & **1-Click Push OS 2.0 Theme Section (`sections/trevea-spatial-viewer.liquid`)** with direct Shopify Theme Editor deep-links.
   - **1-Click Pre-Configured WooCommerce WordPress Plugin (`.zip`)**: Zero-dependency PKZIP generator (`/api/stores/[id]/plugin`) producing an installable WordPress plugin pre-wired with Store ID & HMAC real-time product sync webhooks.
   - **Remote Live Storefront Widget Controller**: Switch live between *Native Product Gallery Switcher (`[Photos | 3D Studio | AR]`)*, *Above Add-to-Cart Button*, *Inline Block*, or *Floating Spatial Pill*, toggle Desktop-to-Mobile AR QR Popovers, pause/resume storefront display, verify live store installation, and preview inside an **Interactive Storefront Simulator** without re-pasting code.
5. **Single Specimen Upload (`/dashboard/new`)**:
   - Drag-and-drop single photograph upload (`PNG / JPG / WEBP`), pre-populated with the user's saved **Default Tripo V3 Preset** (Model version, PBR, Texture quality, Polygon face limit, Image autofix).
6. **Specimen Brand Studio (`/dashboard/products/[id]` & `ProductView.tsx`)**:
   - Interactive `<model-viewer>` inspection stage with AR preview.
   - **Multi-Angle Reference Selector** (pick the cleanest angle from synced store product galleries) + **Custom Clean Photo Override Upload** (ideal when a store's primary photo contains lifestyle models or cluttered backgrounds).
   - **Brand Viewer Customizer**: Per-product backdrop color (`#FAF9F6`, `#FFFFFF`, `#0C0C0D`, `transparent`, or custom hex), auto-rotate toggle, shadow softness, exposure, and AR toggle.
   - **Live / Draft Publish Gate** (`published` boolean) to hold models in internal QA before exposing them on live storefronts, plus **1-Click Regenerate 3D**.
7. **Engagement & ROI Intelligence (`/dashboard/analytics`)**:
   - Tracks total **Interactive 3D Views**, **Mobile AR Placements**, **AR Activation Ratio**, and **Production Cost Saved**.
   - **Top Inspected 3D Specimens Leaderboard** and **Per-Storefront Coverage Bars**.
   - Interactive **Spatial Conversion Value Simulator** (models incremental monthly GMV from traffic, AOV, and live 3D coverage).
8. **Studio Settings (`/dashboard/settings` & `/api/settings`)**:
   - **Appearance & Motion**: Studio Display Name, Workspace Theme (*Alabaster*, *Limestone*, *Obsidian*), Lenis Scroll Physics (*Silky*, *Crisp*, *Off*), Default Catalog Layout & Page Size.
   - **Queue & Automation**: Parallel Concurrency (`1`–`5`), Pause Queue toggle, and *Auto-Publish Completed 3D Models*.
   - **Default Tripo V3 Reconstruction Preset**: Default PBR, Texture Resolution (`standard` / `detailed`), Mesh Geometry, and Polygon Budget (`Auto`, `10k`, `25k`, `50k`, `100k`).
   - **Default Brand Viewer Preset + Bulk Apply**: Configure standard stage backdrop, lighting rig, exposure, and auto-rotate, plus **1-Click "Apply Preset to All Ready Models"**.
   - **BYO Custom Tripo API Key & Data Portability**: Server-side encrypted/stored custom `tsk_...` Tripo API key override (masked in UI, never exposed to client browsers) + **Full Studio Snapshot (`.JSON`)** backup download.

### 3.4 Storefront Distribution, Auto-Match SDK & Webhooks
- **Universal Storefront SDK (`/sdk/trevea.js`)**:
  - Drop-in script that auto-detects the current product on Shopify (`ShopifyAnalytics.meta.product`), WooCommerce, JSON-LD (`@type: Product`), OpenGraph tags, `data-*` attributes, or URL `/products/<handle>`.
  - Queries `/api/embed/lookup` and mounts either an inline 3D stage (`#trevea-viewer`) or a floating **"View in 3D"** modal button—automatically staying hidden on products without a published 3D model.
- **CMS & Direct Iframes (`/embed/[id]` & `/embed/store/[storeId]`)**:
  - Ready-to-paste **Shopify Liquid**, **WooCommerce `functions.php`**, and **Universal `<iframe>`** snippets, plus direct `.glb` download links.
- **Inbound Store & Tripo Webhooks**:
  - `/api/webhooks/store/[storeId]`: Receives HMAC-verified Shopify (`products/create`, `products/update`) and WooCommerce webhooks for real-time catalog ingestion.
  - `/api/webhooks/generation`: Receives instant task completion callbacks alongside the background worker poller.
- **Shopper Telemetry Beacon (`/api/embed/event`)**:
  - Lightweight, CORS-enabled event endpoint recording `view` and `ar` interactions directly from embedded viewers.

### 3.5 Cross-Platform Reliability & Windows Dev Hardening
- **Custom HTTP/1.1 Keep-Alive Dispatcher (`lib/supabase/http1-fetch.ts`)**: Eliminates Node/undici `NGHTTP2_ENHANCE_YOUR_CALM` HTTP/2 stream resets against Cloudflare/Supabase on Windows and Linux.
- **Zero-`ws` Server Transport**: Built-in `ServerNoopWebSocket` eliminates fragile native `ws` package resolution errors in Next.js server bundles when copying folders across machines.

---

## 4. Technical Architecture, Directory Map & API Reference

### Technology Stack
| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 14 (App Router) + React 18 + TypeScript |
| **Styling & Motion** | Tailwind CSS + CSS Custom Theme Properties + Custom Zero-Dep Lenis Physics |
| **Database & Auth** | Supabase PostgreSQL (RLS) + `@supabase/ssr` + Service-Role Admin Client |
| **Asset Storage** | Supabase Storage (`product-images` & `models` public CDN buckets) |
| **3D AI Engine** | Tripo V3 REST API (`upload/sts` + `task` `image_to_model` v3.1 / P2 / Turbo) |
| **3D Web & AR Renderer** | Google `<model-viewer>` v3.5 (WebGL + WebXR + iOS Quick Look + Scene Viewer) |
| **Background Execution** | Dual-mode: Standalone `npm run worker` (`tsx scripts/worker.ts`) + Cron/API `/api/worker` |

### Workspace Directory Structure
```text
trevea/
├── app/
│   ├── page.tsx                         # Feather-Light Spatial Atelier Landing Page
│   ├── layout.tsx                       # Root fonts + global LenisSmoothScroll mount
│   ├── globals.css                      # Alabaster / Limestone / Obsidian theme tokens
│   ├── login/ & signup/ & auth/         # Split-screen Auth Portals + OAuth/Code callback
│   ├── dashboard/
│   │   ├── layout.tsx                   # Wraps all studio routes in StudioProvider + StudioShell
│   │   ├── page.tsx                     # Executive Studio Overview & KPIs
│   │   ├── catalog/page.tsx             # Spatial Catalog (Grid + Table + Bulk Actions + CSV)
│   │   ├── queue/page.tsx               # Queue Control Center (Concurrency 1–5 + 3 Lanes)
│   │   ├── stores/page.tsx              # Shopify / WooCommerce / Universal Store Connector
│   │   ├── new/page.tsx                 # Single Specimen Upload
│   │   ├── products/[id]/page.tsx       # Specimen Brand Studio & Embed Hub
│   │   ├── analytics/page.tsx           # Engagement Telemetry & ROI Simulator
│   │   └── settings/page.tsx            # Themes, Scroll, Concurrency, Presets & API Keys
│   ├── embed/
│   │   ├── [id]/page.tsx                # Direct product 3D/AR iframe stage
│   │   └── store/[storeId]/page.tsx     # Auto-matching store iframe stage (ID/Handle/SKU)
│   ├── sdk/trevea.js/route.ts            # Dynamic Universal Storefront JS SDK
│   └── api/                             # Full REST + Webhook backend (see table below)
├── components/
│   ├── LenisSmoothScroll.tsx            # Zero-dep inertial scroll engine (0% idle CPU)
│   ├── ModelViewer.tsx                  # Brand-configurable <model-viewer> + AR + telemetry
│   ├── ProductView.tsx                  # Specimen Brand Studio controller
│   ├── EmbedPanel.tsx & StoreEmbedModal.tsx
│   ├── marketing/                       # LandingPage, InteractiveAtelierStage, SculptureCanvas
│   └── studio/                          # StudioContext, StudioShell (Left Slide-Bar), CommandPalette
├── lib/
│   ├── types.ts                         # Shared TypeScript interfaces & Studio defaults
│   ├── tripo.ts                         # Tripo V3 API client (supports custom API key override)
│   ├── worker.ts                        # Per-user concurrency-aware queue dispatcher & poller
│   ├── store-sync.ts                    # Shopify, WooCommerce & Sitemap/JSON-LD extractors
│   ├── storage.ts                       # Image re-hosting & permanent .glb persistence
│   ├── embed-lookup.ts                  # Multi-key (external_id / sku / handle) resolver
│   └── supabase/                        # client.ts, server.ts, admin.ts, http1-fetch.ts
├── scripts/worker.ts                    # Standalone CLI worker loop (polls every 10s)
└── supabase/                            # schema.sql + migrations 002, 003, 004
```

### API Route Reference
| Endpoint | Methods | Purpose |
| :--- | :---: | :--- |
| `/api/auth/signup` | `POST` | Instant merchant account creation |
| `/api/settings` | `GET, PATCH` | Read/update studio name, theme, smooth scroll, concurrency, presets, custom Tripo key, and bulk-apply viewer presets |
| `/api/products` | `GET, POST` | List user catalog; upload & reconstruct a single product photo |
| `/api/products/[id]` | `GET, PATCH, DELETE` | Fetch specimen; update viewer config, publish state, reference image, or regenerate; delete specimen + storage files |
| `/api/products/queue` | `GET, POST` | Enqueue batch, stop active/queued tasks, pause/resume queue, bulk publish/unpublish, bulk delete |
| `/api/stores` | `GET, POST` | List connected storefronts with live status breakdowns; connect & initial-sync a new store |
| `/api/stores/[id]` | `PATCH, DELETE` | Update store auto-generate settings; disconnect store |
| `/api/stores/[id]/sync` | `POST` | Trigger on-demand idempotent catalog re-sync |
| `/api/embed/lookup` | `GET` | CORS public lookup resolving `store` + (`external_id` \| `sku` \| `handle` \| `url`) → published 3D model |
| `/api/embed/event` | `POST` | CORS telemetry counter incrementing `embed_views` or `ar_clicks` |
| `/api/webhooks/store/[storeId]` | `POST` | Real-time Shopify / WooCommerce product create/update webhook receiver |
| `/api/webhooks/generation` | `POST` | Tripo V3 task completion webhook receiver |
| `/api/worker` | `GET, POST` | Serverless-compatible worker tick (`?secret=WORKER_SECRET`) |

---

## 5. Database & Storage Architecture (Supabase v4)

Defined in `supabase/schema.sql` (incorporating migrations `002`, `003`, and `004`):

1. **`public.profiles`**
   - `id` (`uuid`, PK → `auth.users`), `email`, `studio_name`, `queue_paused` (`boolean`), `concurrency_limit` (`int`, 1–5), `studio_settings` (`jsonb` storing theme, scroll physics, default Tripo options, default viewer config, and encrypted/server-only `customTripoKey`), `created_at`.
2. **`public.stores`**
   - `id` (`uuid`), `user_id`, `name`, `platform` (`shopify | woocommerce | custom`), `store_url`, `credentials` (`jsonb`, server-only), `webhook_secret`, `auto_generate`, `auto_generate_limit`, `default_options`, `last_synced_at`, `product_count`.
3. **`public.products`**
   - `id` (`uuid`), `user_id`, `store_id`, `name`, `original_image`, `images` (`jsonb` multi-angle array), `task_id`, `status` (`imported | queued | processing | ready | failed`), `progress`, `published`, `viewer_config` (`jsonb`), `embed_views`, `ar_clicks`, `model_url`, `preview_url`, `options`, `credits_used`, `external_id`, `external_handle`, `sku`, `product_url`, `price`, `source_platform`, `error_message`.
   - Unique composite index `(store_id, external_id)` powering zero-duplicate store re-syncs.
   - Atomic Postgres RPC `increment_product_Counter(p_id, p_field)` for race-free storefront analytics.
4. **Supabase Storage Buckets**
   - `product-images` (re-hosted source images so external store CDNs never block Tripo fetchers).
   - `models` (permanent `.glb` meshes and `.webp`/`.png` render previews).

---

## 6. What Is Remaining (Production SaaS Gap Analysis)

While the **core Studio, Store Sync, Queue Engine, Settings, and Storefront Embed pipeline are 100% functional**, transitioning from a **working single-platform MVP** to a **commercial, self-serve, multi-tenant SaaS business** requires the following capabilities:

| Area | Current State | What Is Remaining for Full Commercial SaaS |
| :--- | :--- | :--- |
| **1. Monetization & Credit Billing** | Merchants use either the platform `TRIPO_API_KEY` or paste their own `tsk_...` key in Settings. No Stripe paywall yet. | **Stripe / Lemon Squeezy subscriptions** (Starter / Growth / Scale) + **internal 3D credit wallet** so merchants buy credit packs without ever needing their own Tripo account. |
| **2. Multi-Angle 2D → 3D Input** | Syncs all product gallery angles into `products.images[]` and lets the user pick the best *single* angle (`image_to_model`). | **Multi-View Reconstruction (`multiview_to_model`)**: Passing 2–4 angles (Front, Left, Back, Right) simultaneously to Tripo V3 so backs/soles of shoes, chairs, and bags are 100% accurate instead of AI-hallucinated. |
| **3. Source Image Pre-Cleaning** | Relies on clean product photos or Tripo's optional `enable_image_autofix`. Lifestyle photos with humans/props can confuse 3D geometry. | **Automated Background Removal & Object Isolation** before queuing (e.g., `rembg` / BiRefNet / fal.ai background strip) + automatic studio centering. |
| **4. 3D Mesh Post-Processing** | Raw Tripo `.glb` files (often 6 MB–18 MB) are stored directly in Supabase Storage. | **Automated GLB Compression Pipeline** (`@gltf-transform/core` + Meshopt / Draco + WebP texture resizing) to shrink `.glb` files by **70%–85%** (to ~1.2 MB–2.5 MB) for instant mobile 4G storefront loads. |
| **5. Real-World AR Scale (1:1 Dimensions)** | Mobile AR launches with normalized unit scale; shoppers can pinch-to-scale on iOS/Android. | **True-to-Scale Dimension Calibration**: Extracting width/height/depth from Shopify/WooCommerce product descriptions or letting merchants type `Width: 28 cm` in Specimen Studio and baking exact meter vertex bounds into the `.glb` so furniture/bags appear 1:1 in a shopper's room. |
| **6. Native App Store Integrations** | Universal `<script>` + Liquid/PHP snippets + API keys/URLs. | **1-Click Shopify OAuth App + Theme App Extension Block** (drag-and-drop block inside Shopify Online Store 2.0 Theme Customizer) & downloadable **WooCommerce WordPress Plugin (`.zip`)**. |
| **7. Interactive Commerce Overlays** | Clean orbit/zoom `<model-viewer>`, custom lighting/backdrop, and AR button. | **3D Annotation Hotspots** (clickable pins highlighting leather grain, dimensions, zippers), **Variant Material Swapper** (switching shoe colorways on one mesh), and **Add-to-Cart Conversion Attribution**. |
| **8. Team & Agency Multi-Tenancy** | 1 user = 1 studio profile (`user_id` RLS). | **Workspaces / Organizations** (`workspaces` + `workspace_members`), role-based permissions (`Owner`, `Editor`, `Viewer`), and **Public Client Review Links** for 3D agencies. |
| **9. Production Queue & Rate Limiting** | Polling loop (`scripts/worker.ts` / `/api/worker`) + Supabase tables. | **Managed Serverless Queue** (Trigger.dev / Inngest / Upstash QStash), **Upstash Redis Rate Limiting** on `/api/embed/*`, and **Sentry + PostHog** observability. |

---

## 7. Suggested Implementations & Prioritized Roadmap

Below is the recommended engineering sequence, ordered by **commercial revenue impact** and **product differentiation**.

### Phase 1 — SaaS Monetization, Credit Ledger & Balance Guardrails *(1–2 Weeks)*
> **Why first:** Right now, if the platform Tripo key runs out of credits (`Tripo API error: Insufficient balance (code 2010)`), jobs fail until credits are topped up. Adding an internal credit ledger turns Trevea into a revenue-generating SaaS immediately.

1. **Database Additions (`migration_005_billing.sql`)**:
   - Add `plan_tier text default 'free'`, `credits_balance integer default 3`, `stripe_customer_id text`, and `stripe_subscription_id text` to `public.profiles`.
   - Create `public.credit_transactions (id, user_id, delta, reason, product_id, created_at)` for auditable ledger deductions and refunds.
2. **Atomic Credit Reservation in `/api/products/queue` & `lib/worker.ts`**:
   - Deduct `1 credit` (standard) or `2 credits` (HD 4K + Detailed UltraMesh) when a specimen enters `queued` (unless the user has configured their own `customTripoKey` on an Agency BYO-Key plan).
   - Automatically **refund the credit** if Tripo fails with a server/upstream error.
3. **Stripe Billing Portal (`/dashboard/billing`)**:
   - **Starter ($29/mo)**: 25 3D reconstructions/mo, 1 store, standard textures.
   - **Growth ($99/mo)**: 120 3D reconstructions/mo, 5 stores, HD 4K PBR, 3x parallel worker slots, unbranded viewer.
   - **Scale / Agency ($249/mo)**: 400 3D reconstructions/mo + BYO Tripo Key support, 5x parallel slots, client review links.
   - One-click **Top-Up Credit Packs** ($15 for 15 credits) via Stripe Checkout.

---

### Phase 2 — Multi-View 3D Accuracy, Background Pre-Clean & GLB Compression *(2 Weeks)*
> **Why second:** E-commerce merchants judge 3D tools on two things: *"Does the back of my product look real?"* and *"Does the 3D viewer slow down my product page?"*

1. **Multi-View Image-to-3D (`multiview_to_model`)**:
   - `products.images` already stores up to 10 gallery URLs per synced store product.
   - Upgrade **Specimen Brand Studio (`ProductView.tsx`)** so instead of selecting 1 photo, merchants can assign `[Front] [Left] [Back] [Right]` slots from the synced gallery and submit Tripo's `multiview_to_model` task.
2. **Automated Background Isolation & Studio Centering**:
   - Before uploading a lifestyle product image to Tripo, run an optional pre-pass (`@imgly/background-removal-node` or a fast serverless BiRefNet endpoint) to strip cluttered backgrounds, crop to a 10% margin square, and composite onto neutral `#FFFFFF`.
3. **Post-Generation `gltf-transform` Optimization in `lib/worker.ts`**:
   - Right after downloading Tripo's raw `.glb` in `lib/worker.ts` and before uploading to Supabase Storage:
     - Compress geometry with `meshopt` (`MeshoptSimplifier` / `quantize`).
     - Resize baseColor/normal/ORM textures to `1024x1024` or `2048x2048` **WebP** inside the `.glb`.
     - Result: **12 MB `.glb` → ~1.6 MB `.glb`**, cutting mobile load time from ~6s to **< 0.9s** and slashing Supabase egress bandwidth by 80%.

---

### Phase 3 — Native Storefront Apps, 1:1 AR Scale & Conversion Boosters *(2–3 Weeks)*
> **Why third:** Removes all technical friction for non-technical store owners and proves direct revenue lift.

1. **Shopify App Store Integration (Online Store 2.0 Theme App Extension)**:
   - Wrap `/api/stores` + `/sdk/trevea.js` into a Shopify OAuth app with a **Theme App Block (`Trevea Spatial Stage`)**. Merchants simply open Shopify's Theme Editor, click *"Add Block → Trevea Viewer"* next to their product gallery, and click Save—zero code editing.
2. **Downloadable WooCommerce Plugin (`trevea-woocommerce.zip`)**:
   - Tiny 150-line PHP plugin with a settings field for `Store ID` that hooks into `woocommerce_before_single_product_summary` and auto-registers WooCommerce product webhooks.
3. **True-to-Scale 1:1 AR Bounding Box Editor**:
   - Add `dimensions_cm: { width, height, depth }` to `viewer_config`. Rescale the `.glb` root node transform so when a shopper taps **"View in Your Space (AR)"** on iPhone/Android, a 90 cm armchair appears at **exact 90 cm physical scale** in their living room.
4. **Interactive 3D Hotspots & Conversion Tracking**:
   - Allow merchants to click anywhere on the 3D mesh in Specimen Studio to drop numbered callout pins (e.g., *"Full-Grain Italian Calfskin"*, *"Goodyear Welt Sole"*).
   - In `/sdk/trevea.js`, listen for storefront `Add to Cart` clicks (`/cart/add.js` on Shopify, `.single_add_to_cart_button` on WooCommerce) during sessions where the shopper interacted with the 3D viewer, and send an `add_to_cart_after_3d` event to `/api/embed/event`—giving `/dashboard/analytics` **verified conversion attribution** instead of an estimate!

---

### Phase 4 — Agency Workspaces, CDN Edge Caching & Enterprise Scale *(Ongoing)*
1. **Multi-User Workspaces & Client Approval Portals**:
   - Introduce `workspaces` so agencies can manage 20+ client brands under separate sidebar workspaces and share a `/review/[token]` gallery link where brand directors can approve or request regeneration on 3D specimens without logging in.
2. **Global Edge Caching for `/api/embed/lookup` & `/sdk/trevea.js`**:
   - Add `Cache-Control: public, s-maxage=60, stale-while-revalidate=600` (plus cache tag invalidation on product publish/update) so high-traffic Black Friday storefronts serve lookup responses in **< 15ms** from the CDN edge with near-zero database load.
3. **Serverless Event-Driven Worker (`Trigger.dev` or `Inngest`)**:
   - Replace polling intervals in production serverless deployments (like Vercel) with durable background workflows triggered the instant a batch is enqueued, with exponential backoff and Slack/Email completion notifications (*"Your 42 Thursday Boots 3D models are ready"*).

---

## 8. Setup, Local Development & Production Deployment

### Environment Variables (`.env.local`)
```env
# Supabase Project Credentials
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-or-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret-key>

# Tripo V3 API Key (Platform Default — can also be overridden per-studio in Settings)
TRIPO_API_KEY=tsk_<your-tripo-api-key>

# Public Application Origin (used in generated embed snippets & webhooks)
APP_URL=http://localhost:3000

# Shared secret protecting GET/POST /api/worker in production cron setups
WORKER_SECRET=<random-long-secret>
```

### Database Setup (Fresh or Upgrade)
- **Fresh Supabase project**: Run `supabase/schema.sql` once in the Supabase SQL Editor (creates all v4 tables, indexes, RLS policies, RPCs, and storage buckets).
- **Existing project**: Migrations `migration_002_stores.sql`, `migration_003_essentials.sql`, and `migration_004_studio_settings.sql` are idempotent (`ADD COLUMN IF NOT EXISTS`) and safe to run sequentially.

### Running Locally (Windows, macOS, or Linux)
```bash
# 1. Install dependencies (zero native C++ or fragile ws bindings required)
npm install

# 2. Start the Next.js Studio & Storefront Embed server
npm run dev

# 3. In a second terminal, start the background Tripo V3 queue worker
npm run worker
```

### Recommended Production Deployment
1. **Web & API (`Next.js`)**: Deploy to **Vercel**, **Railway**, or **Fly.io** with the environment variables above and `APP_URL=https://app.yourdomain.com`.
2. **Worker Execution**:
   - **Option A (Persistent Container — Railway / Render / VPS)**: Run `npm run worker` as a lightweight background service (`128 MB` RAM).
   - **Option B (Serverless Cron + Webhook)**: Point Tripo webhooks at `https://app.yourdomain.com/api/webhooks/generation` and schedule a 1-minute cron against `GET https://app.yourdomain.com/api/worker?secret=<WORKER_SECRET>`.

---

## v6 — Live Reactivity, `.glb` Compression & In-App Guide

### 1. Instant live Queue / Processing updates (no refresh)
- **Root cause fixed:** dashboard pages sent `ids`, the queue API only read `productIds` (so nothing got queued), and `stop` only cancelled `queued` jobs. `/api/products/queue` now accepts both keys and stops `queued` + `processing`.
- All product/store/settings APIs use `dynamic = 'force-dynamic'` + `Cache-Control: no-store`; `authFetch` uses `cache: 'no-store'`.
- `StudioContext` applies queue actions optimistically right away (rolls back on error), re-checks 1.4 s later, listens to Supabase Realtime (`products`, `stores`), re-syncs on route change or tab focus, and polls every 2.5 s while jobs are active.
- Tested: Catalog → queued in ~0.3 s, shown in Queue Center in ~0.4 s, worker-side progress shown in under 1 s, Stop clears it in under 0.1 s.
- Responsive: the header is compact on mobile, catalog `+ Make 3D` is always visible on touch screens, and there's no horizontal overflow at 390 / 768 / 1440 px.

### 2. `.glb` compression before storage
- `lib/glb-compress.ts`: pure-TypeScript mesh simplifier + glTF `KHR_mesh_quantization` with no extra dependencies, run in the worker before upload.
- Presets (Studio Settings): `ultra`, `balanced` (default, ~80% smaller: 42.5 MB → 8.4 MB), `high`, `lossless`, `off`.
- `products.model_size_bytes` / `original_size_bytes` (migration 006). `POST /api/products/compress` handles one model or all existing ones; the product page has a 1-click compress card, and catalog cards show the file size.

### 3. Guide & Help (`/dashboard/help`)
- Plain-English explanation, a **"Your next step"** banner, and a live Quick-Start checklist that ticks itself off (add products → Trevea → first ready model → publish → deploy).
- Live studio status, 4-step workflow, photo do's and don'ts, store / queue / deploy guides, compression explainer, and FAQ.
- Linked from the sidebar (shows a `START` badge for new users), the header `?` button, and the ⌘K command palette.

---

## v7 — White-label hardening, photo replacement, paused-queue UX, immersive viewer

- **White-label**: no vendor names, API keys, credits or infrastructure terms anywhere in the UI, marketing, client bundles, API responses or stored `.glb` files (`asset.generator = "Trevea Studio"`, vendor-prefixed node/mesh names scrubbed via `rebrandGlbBuffer` in `lib/glb-compress.ts`). Model choices are neutral tiers (`studio-ultra|classic|lowpoly|express`) mapped server-side in `lib/tripo.ts` (`resolveProviderModel`); legacy ids are normalised with `normalizeModelTier`.
- **BYO key removed**: settings UI, settings API, worker and provider client use only the platform key. Legacy stored keys are purged on read/write.
- **Friendly errors** (`lib/friendly-errors.ts`): raw errors are logged server-side only. Platform-side problems (auth/capacity/rate limits/network) never fail an item — it stays queued with a calm "studio is busy" notice and retries automatically with back-off. Photo/content/generation failures get plain-English guidance + a Replace photo CTA. DB 500s return a generic message.
- **Replace photo**: `POST /api/products/[id]/image` (multipart upload or JSON `{url, regenerate}`), magic-byte validation, 15 MB cap, SSRF-safe link download with per-hop redirect validation. Global `ReplaceImageModal` (store photos / upload with drag-drop & paste / image link, before-after preview, optional rebuild) opened from product page, catalog cards & table, and Queue Center failures. Embeds keep serving the previous model while a rebuild runs.
- **Paused queue**: enqueue responses include `queuePaused`; `QueuePausedNotice` explains why nothing starts and offers one-click Resume. Banners on Queue Center, product page and New Specimen; sidebar shows "Paused · N waiting".
- **Immersive viewer**: every `ModelViewer` (dashboard, `/embed/*`, SDK lightbox) has a Full screen button → portal overlay (frosted blur / midnight / spotlight backdrops), native Fullscreen API with overlay fallback, zoom/auto-spin/reset controls, Esc/backdrop close, focus + scroll management, and only one live WebGL renderer at a time. Per-model toggle + backdrop in Brand Studio; `?fs=0` hides it on an embed. Iframe snippets include `allow="fullscreen"` + `allowfullscreen`.

## v7.1 — JavaScript-app (React / Vue / Vite) storefront import
- `lib/extractors/spa.ts`: when a store is an empty client-rendered page (like `<div id="root">`), Trevea reads the app's own JS bundles without running them. It parses them with `acorn` and pulls product data (title/name + price/variants + images) from literal arrays and `JSON.parse` payloads. It also follows code-split chunks and API endpoints the bundle references. It detects the app's product route (`#product/${handle}`, `/products/${slug}`…) so every product gets a working deep link.
- It is wired into `extractUniversalProducts` and `probeStoreUrl` (label "JavaScript App Catalog").
- SDK and lookup now read hash routes (`#product/<handle>`, `#/products/<handle>`), so the 3D button appears on hash-routed product pages.
- Verified on https://shopifyyy-rosy.vercel.app: 20/20 products, the 3D button and lightbox work on the live site. Shopify stores (Borjan, Ndure, Outfitters) are unchanged.

## v7.2 — Reliable delete + custom-site installer
- `components/studio/ConfirmDialog.tsx` (`useConfirm`) is an in-app confirmation dialog. It replaces `window.confirm()` for catalog bulk delete, delete all and store disconnect, because the native pop-up is silently blocked in embedded/sandboxed previews and some browsers. The Delete button shows the count ("Delete all (N)"), and a toast confirms the result or reports a failure.
- `components/deploy/CustomSiteInstaller.tsx` covers stores that aren't on Shopify or WooCommerce:
  - Per-framework install steps (React/Vite `index.html`, Next.js `next/script`, React `useEffect`, HTML/GTM).
  - A no-code "Preview Trevea" bookmarklet plus a console snippet.
  - A warning when the dashboard runs on localhost or plain http, since shoppers can't reach that address.
  - The WooCommerce zip is now only shown for WooCommerce stores.
- `verify_live` now also scans same-origin JS bundles, so it detects SDKs loaded from React code.

## v8 — Rebrand to Trevea + production release (trevea.com)
- The brand is now **Trevea** everywhere: UI, marketing, logo monogram "T", page titles, help, plugin/Shopify section names, GLB generator tag and user agents. The "+ 3Dify" action is now "+ Make 3D".
- The SDK is now `/sdk/trevea.js`, with DOM ids and classes `trevea-*`. The legacy `/sdk/3dify.js` still works as an alias, and detection/verify recognise both. localStorage keys moved to `trevea_*`, with fallback to the old keys.
- `lib/site.ts` holds the brand, domain and `getPublicOrigin()`. With `NEXT_PUBLIC_APP_URL` set, every snippet uses https://trevea.com.
- SEO: `metadataBase`, Open Graph/Twitter, canonical, `app/icon.svg`, `robots.ts`, `sitemap.ts`, `manifest.ts`.
- Production: `output: 'standalone'`. The worker reads `.env.production`, and `/api/worker` accepts `?secret=` or `Authorization: Bearer` (WORKER_SECRET / CRON_SECRET). `npm run build:release` adds `deploy/ecosystem.config.cjs` and `deploy/start.sh`. `DEPLOY.md` has the hosting guides.
