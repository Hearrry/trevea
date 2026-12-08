import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { safeFetch } from '@/lib/extractors';
import { collectEntryScripts, looksLikeJsApp } from '@/lib/extractors/spa';
import { buildShopifyLiquidSection } from '@/lib/storefront-packages';
import { sanitizeStoreRow } from '@/lib/store-sync';
import type { StoreCredentials, StoreEmbedConfig } from '@/lib/types';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

function resolveAppOrigin(req: NextRequest): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/+$/, '');
  }
  const host =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    'localhost:3000';
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: store, error } = await admin
    .from('stores')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error || !store) {
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const action = String(body.action || '');
  const appOrigin = resolveAppOrigin(req);
  const creds = (store.credentials || {}) as StoreCredentials;
  const embedCfg: StoreEmbedConfig = { ...(store.embed_config || {}) };
  const nowIso = new Date().toISOString();

  let storeOrigin: string;
  try {
    storeOrigin = new URL(store.store_url).origin;
  } catch {
    return NextResponse.json(
      { error: 'Store does not have a valid public URL.' },
      { status: 400 }
    );
  }

  // ==========================================================================
  // Action 1: 1-Click Install to Live Shopify Store via ScriptTag API
  // ==========================================================================
  if (action === 'shopify_install_script') {
    const token = creds.shopifyAccessToken?.trim();
    if (!token) {
      return NextResponse.json(
        {
          error:
            'Add a Shopify Admin API token (shpat_... with write_script_tags scope) to enable 1-Click Live Auto-Install.',
        },
        { status: 400 }
      );
    }

    if (appOrigin.includes('localhost')) {
      return NextResponse.json(
        {
          error:
            'Shopify requires an HTTPS public APP_URL for ScriptTags. Set APP_URL to your deployed HTTPS domain or preview host.',
        },
        { status: 400 }
      );
    }

    const scriptSrc = `${appOrigin}/sdk/trevea.js?store=${store.id}`;

    // Check if already installed
    const listRes = await safeFetch(
      `${storeOrigin}/admin/api/2024-10/script_tags.json`,
      { headers: { 'X-Shopify-Access-Token': token } }
    );
    if (!listRes.ok) {
      return NextResponse.json(
        {
          error: `Shopify Admin API returned ${listRes.status}. Ensure your shpat_ token includes read_script_tags & write_script_tags scopes.`,
        },
        { status: 422 }
      );
    }
    const listJson = await listRes.json();
    const existingTag = (listJson.script_tags ?? []).find(
      (t: any) => typeof t.src === 'string' && t.src.includes(store.id)
    );

    let scriptTagId: string;
    if (existingTag) {
      scriptTagId = String(existingTag.id);
    } else {
      const createRes = await safeFetch(
        `${storeOrigin}/admin/api/2024-10/script_tags.json`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': token,
          },
          body: JSON.stringify({
            script_tag: {
              event: 'onload',
              src: scriptSrc,
              display_scope: 'online_store',
            },
          }),
        }
      );
      const createJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson.script_tag?.id) {
        return NextResponse.json(
          {
            error:
              createJson.errors
                ? JSON.stringify(createJson.errors)
                : `Shopify ScriptTag creation failed (${createRes.status}).`,
          },
          { status: 422 }
        );
      }
      scriptTagId = String(createJson.script_tag.id);
    }

    const nextEmbed: StoreEmbedConfig = {
      ...embedCfg,
      enabled: true,
      shopifyScriptTagId: scriptTagId,
      verifiedLive: true,
      lastVerifiedAt: nowIso,
    };

    const { data: updated } = await admin
      .from('stores')
      .update({ embed_config: nextEmbed, updated_at: nowIso })
      .eq('id', store.id)
      .select('*')
      .single();

    return NextResponse.json({
      ok: true,
      message: `Live! Trevea auto-injector installed on ${store.name} (ScriptTag #${scriptTagId}).`,
      store: sanitizeStoreRow(updated ?? { ...store, embed_config: nextEmbed }),
    });
  }

  // ==========================================================================
  // Action 2: 1-Click Uninstall Shopify ScriptTag
  // ==========================================================================
  if (action === 'shopify_uninstall_script') {
    const token = creds.shopifyAccessToken?.trim();
    if (token && embedCfg.shopifyScriptTagId) {
      await safeFetch(
        `${storeOrigin}/admin/api/2024-10/script_tags/${embedCfg.shopifyScriptTagId}.json`,
        {
          method: 'DELETE',
          headers: { 'X-Shopify-Access-Token': token },
        }
      ).catch(() => null);
    }

    const nextEmbed: StoreEmbedConfig = {
      ...embedCfg,
      shopifyScriptTagId: null,
      verifiedLive: false,
    };

    const { data: updated } = await admin
      .from('stores')
      .update({ embed_config: nextEmbed, updated_at: nowIso })
      .eq('id', store.id)
      .select('*')
      .single();

    return NextResponse.json({
      ok: true,
      message: 'Removed automatic ScriptTag from Shopify storefront.',
      store: sanitizeStoreRow(updated ?? { ...store, embed_config: nextEmbed }),
    });
  }

  // ==========================================================================
  // Action 3: 1-Click Push Shopify Online Store 2.0 Section to Active Theme
  // ==========================================================================
  if (action === 'shopify_push_section') {
    const token = creds.shopifyAccessToken?.trim();
    if (!token) {
      return NextResponse.json(
        {
          error:
            'Add a Shopify Admin API token (shpat_... with write_themes scope) to push a native Theme Customizer section.',
        },
        { status: 400 }
      );
    }

    const themesRes = await safeFetch(
      `${storeOrigin}/admin/api/2024-10/themes.json`,
      { headers: { 'X-Shopify-Access-Token': token } }
    );
    if (!themesRes.ok) {
      return NextResponse.json(
        {
          error: `Could not read Shopify themes (${themesRes.status}). Ensure token has read_themes & write_themes scopes.`,
        },
        { status: 422 }
      );
    }
    const themesJson = await themesRes.json();
    const mainTheme = (themesJson.themes ?? []).find(
      (t: any) => t.role === 'main'
    );
    if (!mainTheme) {
      return NextResponse.json(
        { error: 'No active main theme found on this Shopify store.' },
        { status: 422 }
      );
    }

    const liquidValue = buildShopifyLiquidSection(store.id, appOrigin);
    const assetKey = 'sections/trevea-spatial-viewer.liquid';

    const putRes = await safeFetch(
      `${storeOrigin}/admin/api/2024-10/themes/${mainTheme.id}/assets.json`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token,
        },
        body: JSON.stringify({
          asset: {
            key: assetKey,
            value: liquidValue,
          },
        }),
      }
    );

    if (!putRes.ok) {
      const putErr = await putRes.json().catch(() => ({}));
      return NextResponse.json(
        {
          error: putErr.errors
            ? JSON.stringify(putErr.errors)
            : `Shopify Theme Asset upload returned ${putRes.status}.`,
        },
        { status: 422 }
      );
    }

    const nextEmbed: StoreEmbedConfig = {
      ...embedCfg,
      shopifyThemeId: String(mainTheme.id),
      shopifyThemeName: String(mainTheme.name || 'Live Theme'),
      shopifyThemeAssetKey: assetKey,
    };

    const { data: updated } = await admin
      .from('stores')
      .update({ embed_config: nextEmbed, updated_at: nowIso })
      .eq('id', store.id)
      .select('*')
      .single();

    const shopHost = new URL(storeOrigin).hostname;
    return NextResponse.json({
      ok: true,
      themeEditorUrl: `https://${shopHost}/admin/themes/${mainTheme.id}/editor?template=product`,
      message: `Pushed "Trevea Spatial 3D & AR" section into active theme "${mainTheme.name}".`,
      store: sanitizeStoreRow(updated ?? { ...store, embed_config: nextEmbed }),
    });
  }

  // ==========================================================================
  // Action 4: Live Storefront Installation Verifier
  // ==========================================================================
  if (action === 'verify_live') {
    let detected = false;
    let checkedUrl = store.store_url;
    let detail = '';

    // Check a real synced product URL first (since product templates often host the snippet)
    const { data: sampleProd } = await admin
      .from('products')
      .select('product_url')
      .eq('store_id', store.id)
      .not('product_url', 'is', null)
      .limit(1)
      .maybeSingle();

    const urlsToCheck = Array.from(
      new Set([sampleProd?.product_url, store.store_url].filter(Boolean))
    ) as string[];

    for (const u of urlsToCheck) {
      try {
        const res = await safeFetch(u, {}, 9000);
        if (!res.ok) continue;
        checkedUrl = u;
        const html = await res.text();
        if (
          html.includes('/sdk/trevea.js') ||
          html.includes('/sdk/3dify.js') ||
          html.includes(store.id) ||
          html.includes('trevea-viewer') ||
          html.includes('/embed/store/')
        ) {
          detected = true;
          detail = `Detected active Trevea snippet on ${u}`;
          break;
        }
        // JavaScript-built sites (React/Vite/Next) may load the SDK from their bundle
        if (looksLikeJsApp(html) || /<script[^>]+type=["']module["']/i.test(html)) {
          const scripts = collectEntryScripts(html, new URL(u))
            .filter((s) => new URL(s).origin === new URL(u).origin)
            .slice(0, 6);
          for (const s of scripts) {
            try {
              const r = await safeFetch(s, {}, 9000);
              if (!r.ok) continue;
              const code = await r.text();
              if (code.includes('/sdk/trevea.js') || code.includes('/sdk/3dify.js') || code.includes(store.id)) {
                detected = true;
                detail = `Detected Trevea in your site's app code (${new URL(s).pathname})`;
                break;
              }
            } catch {
              /* next */
            }
          }
          if (detected) break;
        }
      } catch {
        /* try next */
      }
    }

    // Also check active Shopify ScriptTags if Admin token is present
    if (!detected && creds.shopifyAccessToken) {
      try {
        const stRes = await safeFetch(
          `${storeOrigin}/admin/api/2024-10/script_tags.json`,
          { headers: { 'X-Shopify-Access-Token': creds.shopifyAccessToken } }
        );
        if (stRes.ok) {
          const stJson = await stRes.json();
          const hit = (stJson.script_tags ?? []).find(
            (t: any) => typeof t.src === 'string' && (t.src.includes('trevea.js') || t.src.includes('3dify.js'))
          );
          if (hit) {
            detected = true;
            detail = `Verified active Shopify ScriptTag #${hit.id}`;
          }
        }
      } catch {
        /* ignore */
      }
    }

    const nextEmbed: StoreEmbedConfig = {
      ...embedCfg,
      verifiedLive: detected,
      lastVerifiedAt: nowIso,
    };

    const { data: updated } = await admin
      .from('stores')
      .update({ embed_config: nextEmbed, updated_at: nowIso })
      .eq('id', store.id)
      .select('*')
      .single();

    return NextResponse.json({
      ok: true,
      verifiedLive: detected,
      checkedUrl,
      message: detected
        ? detail
        : `Checked ${checkedUrl}: Trevea isn't detected yet. Add the install code for your platform, redeploy your site, then verify again.`,
      store: sanitizeStoreRow(updated ?? { ...store, embed_config: nextEmbed }),
    });
  }

  return NextResponse.json({ error: 'Unknown deploy action.' }, { status: 400 });
}
