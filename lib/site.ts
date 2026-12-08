/**
 * Single source of truth for the public brand + domain.
 * Production: set NEXT_PUBLIC_APP_URL=https://threvea.com (and APP_URL for server code).
 */
export const SITE_NAME = 'Trevea';
export const SITE_DOMAIN = 'threvea.com';
export const SITE_TAGLINE = 'Spatial Commerce Studio for Modern Brands';
export const SITE_DESCRIPTION =
  'Trevea turns flat product photos into interactive 3D & AR experiences — synced from your store and embedded on every product page automatically.';
export const SUPPORT_EMAIL = 'support@trevea.com';

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || `https://${SITE_DOMAIN}`)
  .trim()
  .replace(/\/+$/, '');

/**
 * Origin used in copy-paste storefront snippets (SDK tag, iframes, plugins).
 * Uses the configured public URL in production so snippets always point at
 * https://threvea.com, and falls back to the current browser origin in local dev.
 */
export function getPublicOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined') return window.location.origin;
  return SITE_URL;
}
