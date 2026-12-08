import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const host =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    'localhost:3000';
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https');
  const defaultOrigin = `${proto}://${host}`;
  const queryStoreId = req.nextUrl.searchParams.get('store') || '';

  const js = `(function () {
  if (window.__treveaSdkLoaded) return;
  window.__treveaSdkLoaded = true;

  var currentScript =
    document.currentScript ||
    document.querySelector('script[data-store]') ||
    document.querySelector('script[src*="trevea.js"]') ||
    document.querySelector('script[src*="3dify.js"]');

  var scriptSrc = (currentScript && currentScript.getAttribute('src')) || '';
  var apiOrigin = ${JSON.stringify(defaultOrigin)};
  var storeId = (currentScript && currentScript.getAttribute('data-store')) || ${JSON.stringify(queryStoreId)};

  try {
    if (scriptSrc) {
      var parsedSrc = new URL(scriptSrc, window.location.href);
      if (scriptSrc.indexOf('http') === 0) {
        apiOrigin = parsedSrc.origin;
      }
      if (!storeId && parsedSrc.searchParams.get('store')) {
        storeId = parsedSrc.searchParams.get('store');
      }
    }
  } catch (e) {}

  if (!storeId) return;

  var engagedProductId = null;
  var cartAttributed = false;

  function sendMetric(productId, metric) {
    try {
      fetch(apiOrigin + '/api/embed/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: productId, metric: metric }),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  function detectSignals() {
    var anchor =
      document.getElementById('trevea-viewer') ||
      document.getElementById('trevea-wc-anchor') ||
      currentScript;

    var externalId = (anchor && anchor.getAttribute('data-product-id')) || '';
    var handle = (anchor && anchor.getAttribute('data-handle')) || '';
    var sku = (anchor && anchor.getAttribute('data-sku')) || '';

    // 1. Shopify global product metadata
    try {
      var shopifyProd =
        (window.ShopifyAnalytics && window.ShopifyAnalytics.meta && window.ShopifyAnalytics.meta.product) ||
        (window.meta && window.meta.product);
      if (shopifyProd) {
        if (!externalId && shopifyProd.id) externalId = String(shopifyProd.id);
        if (!sku && shopifyProd.variants && shopifyProd.variants[0] && shopifyProd.variants[0].sku) {
          sku = String(shopifyProd.variants[0].sku);
        }
      }
    } catch (e) {}

    // 2. WooCommerce DOM signals
    if (!externalId) {
      var wcBtn = document.querySelector('[name="add-to-cart"][value], input[name="product_id"][value]');
      if (wcBtn) externalId = wcBtn.getAttribute('value') || '';
    }
    if (!sku) {
      var wcSku = document.querySelector('.product_meta .sku');
      if (wcSku && wcSku.textContent) sku = wcSku.textContent.trim();
    }

    // 3. Schema.org JSON-LD Product / ProductGroup
    if (!externalId || !sku) {
      var ldNodes = document.querySelectorAll('script[type="application/ld+json"]');
      for (var i = 0; i < ldNodes.length; i++) {
        try {
          var parsed = JSON.parse(ldNodes[i].textContent || '');
          var items = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
          for (var j = 0; j < items.length; j++) {
            var it = items[j];
            if (it && (it['@type'] === 'Product' || it['@type'] === 'ProductGroup')) {
              if (!externalId && it.productID) externalId = String(it.productID);
              if (!sku && it.sku) sku = String(it.sku);
            }
          }
        } catch (e) {}
      }
    }

    // 4. Hash-routed single-page apps (#product/handle, #/products/handle)
    if (!handle) {
      var hm = /^#!?\\/?(?:shop\\/)?(?:products?|items?|p)\\/([^\\/?#&]+)/i.exec(window.location.hash || '');
      if (hm) {
        try { handle = decodeURIComponent(hm[1]); } catch (e) { handle = hm[1]; }
      }
    }

    // 5. OpenGraph retailer ID
    if (!externalId) {
      var metaItem = document.querySelector('meta[property="product:retailer_item_id"]');
      if (metaItem) externalId = metaItem.getAttribute('content') || '';
    }

    return {
      external_id: externalId,
      handle: handle,
      sku: sku,
      url: window.location.href
    };
  }

  function findStorefrontGallery(customSelector) {
    var selectors = [
      customSelector,
      'media-gallery',
      '.product__media-wrapper',
      '[data-media-gallery]',
      '[data-product-single-media-wrapper]',
      '.product-single__media-group',
      '.product-gallery',
      '.woocommerce-product-gallery',
      '.ProductItem-gallery',
      '.productView-images'
    ].filter(Boolean);

    for (var i = 0; i < selectors.length; i++) {
      try {
        var el = document.querySelector(selectors[i]);
        if (el && el.offsetHeight >= 180) return el;
      } catch (e) {}
    }
    return null;
  }

  function findAddToCartForm() {
    var forms = [
      'product-form form[action*="/cart/add"]',
      'form[action*="/cart/add"]',
      'form.cart',
      '[data-product-form]'
    ];
    for (var i = 0; i < forms.length; i++) {
      var el = document.querySelector(forms[i]);
      if (el) return el;
    }
    return null;
  }

  function openLightboxModal(product, cfg, openArQr) {
    engagedProductId = product.id;
    var overlay = document.createElement('div');
    overlay.id = 'trevea-modal-overlay';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483646;background:rgba(12,12,13,0.76);backdrop-filter:blur(6px);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;';

    var card = document.createElement('div');
    card.style.cssText =
      'position:relative;width:min(920px,96vw);height:min(640px,86vh);background:#FAF9F6;' +
      'border-radius:24px;overflow:hidden;box-shadow:0 28px 70px rgba(0,0,0,0.45);border:1px solid rgba(12,12,13,0.12);';

    var topBar = document.createElement('div');
    topBar.style.cssText =
      'position:absolute;top:14px;left:16px;right:16px;z-index:3;display:flex;align-items:center;justify-content:space-between;pointer-events:none;';

    var titlePill = document.createElement('div');
    titlePill.textContent = (product.name || '3D Studio') + ' · Interactive 3D';
    titlePill.style.cssText =
      'pointer-events:auto;padding:7px 14px;border-radius:999px;background:rgba(255,255,255,0.92);' +
      'color:#0C0C0D;font:600 12px/1 system-ui,-apple-system,sans-serif;border:1px solid rgba(12,12,13,0.1);';

    var actions = document.createElement('div');
    actions.style.cssText = 'pointer-events:auto;display:flex;gap:8px;align-items:center;';

    if (cfg.enableArQr !== false) {
      var arBtn = document.createElement('button');
      arBtn.type = 'button';
      arBtn.textContent = '📱 View in Room (AR)';
      arBtn.style.cssText =
        'padding:8px 14px;border-radius:999px;background:' + (cfg.accentColor || '#E04F33') + ';color:#fff;' +
        'font:600 12px/1 system-ui,-apple-system,sans-serif;border:none;cursor:pointer;';
      arBtn.onclick = function () {
        sendMetric(product.id, 'ar');
        toggleQrBox(card, product.embed_url);
      };
      actions.appendChild(arBtn);
    }

    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕ Close';
    close.style.cssText =
      'padding:8px 14px;border-radius:999px;background:#0C0C0D;color:#FAF9F6;' +
      'font:600 12px/1 system-ui,-apple-system,sans-serif;border:none;cursor:pointer;';
    function dismiss() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onEsc);
    }
    function onEsc(ev) {
      if (ev.key === 'Escape') dismiss();
    }
    document.addEventListener('keydown', onEsc);
    close.onclick = dismiss;
    overlay.onclick = function (ev) {
      if (ev.target === overlay) dismiss();
    };
    actions.appendChild(close);

    topBar.appendChild(titlePill);
    topBar.appendChild(actions);

    var iframe = document.createElement('iframe');
    iframe.src = product.embed_url;
    iframe.title = product.name || '3D View';
    iframe.style.cssText = 'width:100%;height:100%;border:0;';
    iframe.setAttribute('allow', 'fullscreen; xr-spatial-tracking; accelerometer; gyroscope');
    iframe.setAttribute('allowfullscreen', '');

    card.appendChild(topBar);
    card.appendChild(iframe);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    if (openArQr) {
      toggleQrBox(card, product.embed_url);
    }
  }

  function toggleQrBox(parentCard, embedUrl) {
    var existing = parentCard.querySelector('.trevea-qr-popover');
    if (existing) {
      parentCard.removeChild(existing);
      return;
    }
    var pop = document.createElement('div');
    pop.className = 'trevea-qr-popover';
    pop.style.cssText =
      'position:absolute;top:56px;right:16px;z-index:5;width:220px;padding:16px;border-radius:20px;' +
      'background:#FFFFFF;color:#0C0C0D;box-shadow:0 20px 45px rgba(0,0,0,0.22);text-align:center;' +
      'border:1px solid rgba(12,12,13,0.1);font:500 12px/1.4 system-ui,-apple-system,sans-serif;';

    var qrImg = document.createElement('img');
    qrImg.src =
      'https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&data=' +
      encodeURIComponent(embedUrl);
    qrImg.alt = 'Scan for Mobile AR';
    qrImg.style.cssText = 'width:156px;height:156px;border-radius:12px;display:block;margin:0 auto 10px;';

    var cap = document.createElement('div');
    cap.textContent = 'Scan with your iPhone or Android camera to place true-to-scale in your room.';

    pop.appendChild(qrImg);
    pop.appendChild(cap);
    parentCard.appendChild(pop);
  }

  function mountGallerySwitcher(galleryEl, product, cfg) {
    if (galleryEl.querySelector('.trevea-gallery-pillbar')) return true;
    var computedPos = window.getComputedStyle(galleryEl).position;
    if (computedPos === 'static') {
      galleryEl.style.position = 'relative';
    }

    var stageOverlay = document.createElement('div');
    stageOverlay.className = 'trevea-gallery-stage';
    stageOverlay.style.cssText =
      'display:none;position:absolute;inset:0;z-index:25;background:#FAF9F6;border-radius:16px;overflow:hidden;';

    var bar = document.createElement('div');
    bar.className = 'trevea-gallery-pillbar';
    bar.style.cssText =
      'position:absolute;bottom:14px;left:50%;transform:translateX(-50%);z-index:30;display:inline-flex;' +
      'gap:4px;padding:4px;border-radius:999px;background:rgba(255,255,255,0.94);' +
      'box-shadow:0 10px 28px rgba(12,12,13,0.18);border:1px solid rgba(12,12,13,0.12);backdrop-filter:blur(8px);';

    var accent = cfg.accentColor || '#E04F33';
    var btnPhotos = document.createElement('button');
    btnPhotos.type = 'button';
    btnPhotos.textContent = 'Photos';

    var btn3d = document.createElement('button');
    btn3d.type = 'button';
    btn3d.textContent = '3D Studio';

    var baseBtnCss =
      'padding:7px 14px;border-radius:999px;font:600 12px/1 system-ui,-apple-system,sans-serif;border:none;cursor:pointer;transition:all .18s ease;';

    function setTab(active3d) {
      if (active3d) {
        engagedProductId = product.id;
        stageOverlay.style.display = 'block';
        if (!stageOverlay.querySelector('iframe')) {
          var iframe = document.createElement('iframe');
          iframe.src = product.embed_url;
          iframe.title = product.name || 'Interactive 3D';
          iframe.style.cssText = 'width:100%;height:100%;border:0;';
          iframe.setAttribute('allow', 'fullscreen; xr-spatial-tracking');
          iframe.setAttribute('allowfullscreen', '');
          stageOverlay.appendChild(iframe);
        }
        btn3d.style.cssText = baseBtnCss + 'background:' + accent + ';color:#fff;';
        btnPhotos.style.cssText = baseBtnCss + 'background:transparent;color:#0C0C0D;';
      } else {
        stageOverlay.style.display = 'none';
        btnPhotos.style.cssText = baseBtnCss + 'background:#0C0C0D;color:#FAF9F6;';
        btn3d.style.cssText = baseBtnCss + 'background:transparent;color:#0C0C0D;';
      }
    }

    btnPhotos.onclick = function (e) { e.preventDefault(); e.stopPropagation(); setTab(false); };
    btn3d.onclick = function (e) { e.preventDefault(); e.stopPropagation(); setTab(true); };

    bar.appendChild(btnPhotos);
    bar.appendChild(btn3d);

    if (cfg.enableArQr !== false) {
      var btnAr = document.createElement('button');
      btnAr.type = 'button';
      btnAr.textContent = 'AR';
      btnAr.style.cssText = baseBtnCss + 'background:rgba(12,12,13,0.06);color:#0C0C0D;';
      btnAr.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        sendMetric(product.id, 'ar');
        openLightboxModal(product, cfg, true);
      };
      bar.appendChild(btnAr);
    }

    galleryEl.appendChild(stageOverlay);
    galleryEl.appendChild(bar);
    setTab(Boolean(cfg.autoOpen3d));
    return true;
  }

  function mountAboveCartButton(formEl, product, cfg) {
    if (document.getElementById('trevea-above-cart')) return true;
    var wrap = document.createElement('div');
    wrap.id = 'trevea-above-cart';
    wrap.style.cssText = 'margin:12px 0;display:flex;gap:8px;';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '✦ ' + (cfg.buttonLabel || 'Inspect in 3D & AR');
    btn.style.cssText =
      'width:100%;padding:13px 18px;border-radius:12px;background:#FAF9F6;color:#0C0C0D;' +
      'border:1.5px solid ' + (cfg.accentColor || '#E04F33') + ';font:600 13px/1 system-ui,-apple-system,sans-serif;' +
      'cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;';
    btn.onclick = function () {
      openLightboxModal(product, cfg, false);
    };

    wrap.appendChild(btn);
    formEl.parentNode.insertBefore(wrap, formEl);
    return true;
  }

  function mountInline(container, product, cfg) {
    engagedProductId = product.id;
    container.innerHTML = '';
    var iframe = document.createElement('iframe');
    iframe.src = product.embed_url;
    iframe.title = product.name || 'Interactive 3D View';
    iframe.style.width = '100%';
    iframe.style.height = container.getAttribute('data-height') || cfg.inlineHeight || '480px';
    iframe.style.border = '0';
    iframe.style.borderRadius = '16px';
    iframe.setAttribute('allow', 'fullscreen; xr-spatial-tracking');
    iframe.setAttribute('loading', 'lazy');
    container.appendChild(iframe);
  }

  function mountFloatingButton(product, cfg) {
    var existing = document.getElementById('trevea-fab');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var btn = document.createElement('button');
    btn.id = 'trevea-fab';
    btn.type = 'button';
    btn.textContent = '✦ ' + (cfg.buttonLabel || 'Inspect in 3D & AR');
    var sideCss = cfg.position === 'bottom-left' ? 'left:24px;' : 'right:24px;';
    btn.style.cssText =
      'position:fixed;bottom:24px;' + sideCss + 'z-index:2147483640;padding:13px 22px;border-radius:999px;' +
      'background:' + (cfg.accentColor || '#E04F33') + ';color:#fff;font:600 13px/1 system-ui,-apple-system,sans-serif;' +
      'border:none;cursor:pointer;box-shadow:0 14px 32px rgba(12,12,13,0.28);';

    btn.onclick = function () {
      openLightboxModal(product, cfg, false);
    };
    document.body.appendChild(btn);
  }

  function bindAddToCartAttribution(cfg) {
    if (cfg.trackCartConversions === false) return;
    document.addEventListener(
      'submit',
      function (ev) {
        if (!engagedProductId || cartAttributed) return;
        var t = ev.target;
        if (t && t.action && t.action.indexOf('cart') !== -1) {
          cartAttributed = true;
          sendMetric(engagedProductId, 'cart');
        }
      },
      true
    );
    document.addEventListener(
      'click',
      function (ev) {
        if (!engagedProductId || cartAttributed) return;
        var el = ev.target && ev.target.closest
          ? ev.target.closest('[name="add"], [name="add-to-cart"], .single_add_to_cart_button, [data-add-to-cart]')
          : null;
        if (el) {
          cartAttributed = true;
          sendMetric(engagedProductId, 'cart');
        }
      },
      true
    );
  }

  function cleanupMounts() {
    var ids = ['trevea-fab', 'trevea-above-cart', 'trevea-modal-overlay'];
    for (var i = 0; i < ids.length; i++) {
      var n = document.getElementById(ids[i]);
      if (n && n.parentNode) n.parentNode.removeChild(n);
    }
    var bars = document.querySelectorAll('.trevea-gallery-pillbar, .trevea-gallery-stage');
    for (var j = 0; j < bars.length; j++) {
      if (bars[j].parentNode) bars[j].parentNode.removeChild(bars[j]);
    }
  }

  function init() {
    cleanupMounts();
    engagedProductId = null;
    cartAttributed = false;

    var sig = detectSignals();
    var qs =
      'store_id=' + encodeURIComponent(storeId) +
      '&external_id=' + encodeURIComponent(sig.external_id) +
      '&handle=' + encodeURIComponent(sig.handle) +
      '&sku=' + encodeURIComponent(sig.sku) +
      '&url=' + encodeURIComponent(sig.url);

    fetch(apiOrigin + '/api/embed/lookup?' + qs)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ready || !data.product) return;
        var cfg = data.embed_config || {};
        var scriptMode = currentScript && currentScript.getAttribute('data-mode');
        var mode = (scriptMode && scriptMode !== 'auto' ? scriptMode : cfg.mode) || 'gallery_tab';

        bindAddToCartAttribution(cfg);

        var explicitContainer = document.getElementById('trevea-viewer');
        if (explicitContainer && (mode === 'inline' || scriptMode === 'inline')) {
          mountInline(explicitContainer, data.product, cfg);
          return;
        }

        if (mode === 'gallery_tab') {
          var gal = findStorefrontGallery(cfg.customSelector);
          if (gal && mountGallerySwitcher(gal, data.product, cfg)) return;
        }

        if (mode === 'above_cart') {
          var formEl = findAddToCartForm();
          if (formEl && mountAboveCartButton(formEl, data.product, cfg)) return;
        }

        if (explicitContainer) {
          mountInline(explicitContainer, data.product, cfg);
          return;
        }

        mountFloatingButton(data.product, cfg);
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Watch SPA route changes for Headless Next.js / Shopify Hydrogen storefronts
  var lastHref = window.location.href;
  setInterval(function () {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      setTimeout(init, 350);
    }
  }, 1000);
})();
`;

  return new NextResponse(js, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=30',
    },
  });
}
