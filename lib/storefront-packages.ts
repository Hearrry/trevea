/**
 * Generates ready-to-install Storefront Integration Packages:
 * 1. Shopify Online Store 2.0 Section (`sections/trevea-spatial-viewer.liquid`)
 * 2. Zero-dependency PKZIP WordPress / WooCommerce Plugin (`trevea-spatial-commerce.zip`)
 */

export function buildShopifyLiquidSection(
  storeId: string,
  appOrigin: string
): string {
  return `{% comment %}
  Trevea Spatial Commerce — Online Store 2.0 Product Section
  Auto-generated for Store ID: ${storeId}
{% endcomment %}
{% if product %}
<div
  class="trevea-os2-section"
  style="margin: {{ section.settings.margin_y }}px 0;"
>
  <div
    id="trevea-viewer"
    data-product-id="{{ product.id }}"
    data-handle="{{ product.handle }}"
    data-sku="{{ product.selected_or_first_available_variant.sku | escape }}"
    data-height="{{ section.settings.viewer_height }}px"
  ></div>
  <script
    src="${appOrigin}/sdk/trevea.js?store=${storeId}"
    data-store="${storeId}"
    data-mode="{{ section.settings.display_mode }}"
    async
  ></script>
</div>
{% endif %}

{% schema %}
{
  "name": "Trevea Spatial 3D & AR",
  "tag": "section",
  "class": "section-trevea-spatial",
  "settings": [
    {
      "type": "select",
      "id": "display_mode",
      "label": "Placement Mode",
      "default": "auto",
      "options": [
        { "value": "auto", "label": "Use Trevea Studio Live Setting" },
        { "value": "inline", "label": "Inline 3D Stage Here" },
        { "value": "gallery_tab", "label": "Inject 3D Tab in Product Gallery" },
        { "value": "floating", "label": "Floating 3D & AR Pill" }
      ]
    },
    {
      "type": "range",
      "id": "viewer_height",
      "min": 320,
      "max": 720,
      "step": 20,
      "unit": "px",
      "label": "Inline Stage Height",
      "default": 500
    },
    {
      "type": "range",
      "id": "margin_y",
      "min": 0,
      "max": 64,
      "step": 4,
      "unit": "px",
      "label": "Vertical Spacing",
      "default": 16
    }
  ],
  "presets": [
    {
      "name": "Trevea Spatial 3D & AR"
    }
  ]
}
{% endschema %}
`;
}

// Pure TypeScript CRC-32 & PKZIP (Store Method 0) builder — zero npm dependencies
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipArchive(
  files: { name: string; content: string | Buffer }[]
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const dataBuf = Buffer.isBuffer(f.content)
      ? f.content
      : Buffer.from(f.content, 'utf8');
    const crc = crc32(dataBuf);

    // Local file header (30 bytes + filename)
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0); // signature
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // compression = 0 (store)
    local.writeUInt16LE(0, 10); // mod time
    local.writeUInt16LE(0x21, 12); // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18); // compressed size
    local.writeUInt32LE(dataBuf.length, 22); // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra len
    nameBuf.copy(local, 30);

    localParts.push(local, dataBuf);

    // Central directory header (46 bytes + filename)
    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function buildWooCommercePluginZip(params: {
  storeId: string;
  storeName: string;
  webhookSecret: string;
  appOrigin: string;
}): Buffer {
  const { storeId, storeName, webhookSecret, appOrigin } = params;

  const phpCode = `<?php
/**
 * Plugin Name: Trevea Spatial 3D & AR Commerce (${storeName.replace(/\*/g, '')})
 * Description: Automatically embeds interactive 3D & AR product models from Trevea Studio on WooCommerce product pages and syncs catalog updates in real time.
 * Version: 2.0.0
 * Author: Trevea
 */

if (!defined('ABSPATH')) {
    exit;
}

define('TREVEA_STORE_ID', '${storeId.replace(/'/g, '')}');
define('TREVEA_WEBHOOK_SECRET', '${webhookSecret.replace(/'/g, '')}');
define('TREVEA_APP_ORIGIN', '${appOrigin.replace(/'/g, '')}');

/**
 * 1. Inject Trevea Smart Gallery / Viewer SDK on single WooCommerce Product pages
 */
add_action('woocommerce_before_single_product_summary', function () {
    if (!function_exists('is_product') || !is_product()) {
        return;
    }
    global $product;
    if (!$product) {
        return;
    }
    $prod_id = esc_attr($product->get_id());
    $sku     = esc_attr($product->get_sku());
    $slug    = esc_attr($product->get_slug());

    echo '<div id="trevea-wc-anchor" data-product-id="' . $prod_id . '" data-sku="' . $sku . '" data-handle="' . $slug . '"></div>';
    echo '<script src="' . esc_url(TREVEA_APP_ORIGIN . '/sdk/trevea.js?store=' . TREVEA_STORE_ID) . '" data-store="' . esc_attr(TREVEA_STORE_ID) . '" data-product-id="' . $prod_id . '" data-sku="' . $sku . '" data-handle="' . $slug . '" async></script>';
}, 25);

/**
 * 2. Real-Time Product Sync Webhook to Trevea Studio on Create / Update
 */
add_action('woocommerce_update_product', 'trevea_notify_product_sync', 20, 1);
add_action('woocommerce_new_product', 'trevea_notify_product_sync', 20, 1);

function trevea_notify_product_sync($product_id) {
    if (!function_exists('wc_get_product')) {
        return;
    }
    $product = wc_get_product($product_id);
    if (!$product || $product->get_status() !== 'publish') {
        return;
    }

    $images = array();
    $main_id = $product->get_image_id();
    if ($main_id) {
        $url = wp_get_attachment_image_url($main_id, 'full');
        if ($url) $images[] = array('src' => $url);
    }
    foreach ($product->get_gallery_image_ids() as $gid) {
        $gurl = wp_get_attachment_image_url($gid, 'full');
        if ($gurl) $images[] = array('src' => $gurl);
    }

    $payload = wp_json_encode(array(
        'id'        => $product->get_id(),
        'name'      => $product->get_name(),
        'slug'      => $product->get_slug(),
        'sku'       => $product->get_sku(),
        'price'     => $product->get_price(),
        'permalink' => get_permalink($product->get_id()),
        'images'    => $images,
    ));

    $sig = base64_encode(hash_hmac('sha256', $payload, TREVEA_WEBHOOK_SECRET, true));

    wp_remote_post(TREVEA_APP_ORIGIN . '/api/webhooks/store/' . TREVEA_STORE_ID, array(
        'timeout'  => 5,
        'blocking' => false,
        'headers'  => array(
            'Content-Type'            => 'application/json',
            'X-WC-Webhook-Signature'  => $sig,
        ),
        'body'     => $payload,
    ));
}
`;

  const readmeTxt = `=== Trevea Spatial 3D & AR Commerce ===
Pre-configured for Store: ${storeName} (${storeId})

== 1-Click Installation ==
1. In your WordPress Admin, open Plugins -> Add New Plugin -> Upload Plugin.
2. Select this ZIP file (trevea-spatial-commerce.zip) and click Install Now.
3. Click Activate Plugin.

That's it! Every WooCommerce product with a published 3D model in Trevea Studio will automatically display your interactive 3D & AR viewer inside the product gallery, and newly added products will sync automatically.
`;

  return createZipArchive([
    {
      name: 'trevea-spatial-commerce/trevea-spatial-commerce.php',
      content: phpCode,
    },
    {
      name: 'trevea-spatial-commerce/readme.txt',
      content: readmeTxt,
    },
  ]);
}
