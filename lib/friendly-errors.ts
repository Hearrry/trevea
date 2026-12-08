/**
 * Friendly, white-labelled error language shared by the server (worker / API routes)
 * and the browser.
 *
 * Raw technical errors from the 3D generation provider, storage, or network are NEVER
 * stored in the database or shown to users. They are logged server-side only and are
 * translated here into plain-English messages that explain what happened and what
 * (if anything) the user should do. The messages never mention vendors, API keys,
 * credits/balances, or internal infrastructure.
 */

export type FailureKind =
  | 'service' //   platform-side problem (capacity, account, network) — not the user's fault
  | 'photo_download' // couldn't download the product photo from the store
  | 'photo' //     photo unusable for 3D (format, size, no clear object…)
  | 'content' //   photo rejected by content guidelines
  | 'generation' // generation ran but didn't succeed
  | 'unknown';

/** Stored on a QUEUED product while the 3D studio is temporarily unavailable. */
export const SERVICE_WAIT_NOTICE =
  'Our 3D studio is a little busy right now. Your product is safe in line and will start automatically — nothing for you to do.';

/** Stored on a PROCESSING product while status checks are temporarily failing. */
export const SERVICE_DELAY_NOTICE =
  'This one is taking a little longer than usual. It will finish automatically — you can safely leave this page.';

export const FRIENDLY_MESSAGES: Record<FailureKind, string> = {
  service:
    "We couldn't finish this 3D model because our studio was briefly unavailable. Your photo is fine — just press Retry.",
  photo_download:
    "We couldn't load this product photo from your store. Replace the photo (or upload one from your computer) and try again.",
  photo:
    "We couldn't build a 3D model from this photo. Replace it with a clear photo of just the product on a plain background, then retry.",
  content:
    "This photo can't be used under our content guidelines. Please replace it with a different, product-only photo.",
  generation:
    "The 3D model didn't come out right from this photo. A cleaner photo usually fixes it — one product, plain background, fully in frame.",
  unknown:
    'Something went wrong while building this 3D model. Please retry — if it happens again, try replacing the photo.',
};

const TITLES: Record<FailureKind, string> = {
  service: "Couldn't finish — not your photo",
  photo_download: "Photo couldn't be loaded",
  photo: "Photo couldn't be used",
  content: 'Photo not allowed',
  generation: "3D model didn't come out right",
  unknown: 'Something went wrong',
};

const PHOTO_DOWNLOAD_RE =
  /store image|source image|no source image|product has no|download failed.*(image|source)|could not fetch (the )?(product )?image|blocked private|not a public url/i;
const CONTENT_RE =
  /banned|content polic|policy violation|nsfw|moderat|inappropriate|code 2008/i;
const PHOTO_RE =
  /unsupported (file|image|format)|file type|image (is )?(too small|too large|invalid|corrupt|empty)|could not (decode|read|parse) (the )?image|input (file|image)|no (clear )?object|cannot detect|code (2003|2004|2005|2006|2007)|not an image|image required/i;
const SERVICE_RE =
  /api[_ -]?key|unauthori[sz]ed|forbidden|authenticat|auth(entication)? failed|invalid (api )?(key|token)|is not set|insufficient|balance|credit|quota|billing|payment|rate.?limit|too many requests|code (1000|1001|1002|2000|2010)|\b(401|402|403|429|500|502|503|504)\b|server error|service unavailable|temporarily|timed? ?out|timeout|etimedout|econnreset|econnrefused|enotfound|eai_again|socket hang up|fetch failed|network|get failed/i;
const GENERATION_RE =
  /generation ended|ended with status|status "?(failed|expired|cancelled|unknown)|task failed|generation failed/i;

/** Classify any message (raw technical or one of our friendly messages). */
export function classifyFailure(raw?: string | null): FailureKind {
  const msg = (raw || '').trim();
  if (!msg) return 'unknown';

  for (const k of Object.keys(FRIENDLY_MESSAGES) as FailureKind[]) {
    if (FRIENDLY_MESSAGES[k] === msg) return k;
  }
  if (msg === SERVICE_WAIT_NOTICE || msg === SERVICE_DELAY_NOTICE) return 'service';

  if (PHOTO_DOWNLOAD_RE.test(msg)) return 'photo_download';
  if (CONTENT_RE.test(msg)) return 'content';
  if (PHOTO_RE.test(msg)) return 'photo';
  if (SERVICE_RE.test(msg)) return 'service';
  if (GENERATION_RE.test(msg)) return 'generation';
  return 'unknown';
}

/** True when a failure is on our side (capacity, account, connectivity). */
export function isServiceIssue(raw?: string | null): boolean {
  return classifyFailure(raw) === 'service';
}

/** True when the platform account is out of generation capacity (longer back-off). */
export function isCapacityExhausted(raw?: string | null): boolean {
  return /insufficient|balance|credit|quota|billing|payment|code 2010|\b402\b/i.test(
    raw || ''
  );
}

/** Server-side: convert any raw error into the safe, friendly message to store. */
export function toFriendlyError(raw?: string | null): string {
  return FRIENDLY_MESSAGES[classifyFailure(raw)];
}

export interface ProductIssue {
  kind: FailureKind;
  tone: 'info' | 'error';
  title: string;
  message: string;
  suggestReplacePhoto: boolean;
}

/** Client-side: describe a product's current problem (or temporary notice), if any. */
export function describeProductIssue(p: {
  status: string;
  error_message?: string | null;
}): ProductIssue | null {
  const msg = (p.error_message || '').trim();

  if (p.status === 'queued' && msg) {
    return {
      kind: 'service',
      tone: 'info',
      title: 'Waiting for the 3D studio',
      message: SERVICE_WAIT_NOTICE,
      suggestReplacePhoto: false,
    };
  }
  if (p.status === 'processing' && msg) {
    return {
      kind: 'service',
      tone: 'info',
      title: 'Taking a little longer',
      message: SERVICE_DELAY_NOTICE,
      suggestReplacePhoto: false,
    };
  }
  if (p.status !== 'failed') return null;

  const kind = classifyFailure(msg);
  return {
    kind,
    tone: 'error',
    title: TITLES[kind],
    message: FRIENDLY_MESSAGES[kind],
    suggestReplacePhoto: kind !== 'service',
  };
}

/** Client-side: true when a queued/processing item is waiting on the platform. */
export function isWaitingOnService(p: {
  status: string;
  error_message?: string | null;
}): boolean {
  return (
    (p.status === 'queued' || p.status === 'processing') &&
    Boolean((p.error_message || '').trim())
  );
}
