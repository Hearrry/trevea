export type ProductStatus =
  | 'imported'
  | 'queued'
  | 'processing'
  | 'ready'
  | 'failed';

export type StorePlatform =
  | 'shopify'
  | 'woocommerce'
  | 'squarespace'
  | 'bigcommerce'
  | 'xml_feed'
  | 'csv_import'
  | 'custom';

export interface StoreCredentials {
  shopifyAccessToken?: string;
  shopifyStorefrontToken?: string;
  wcConsumerKey?: string;
  wcConsumerSecret?: string;
  bigcommerceStoreHash?: string;
  bigcommerceAccessToken?: string;
  customAuthHeader?: string;
}

export type StoreEmbedPlacementMode =
  | 'gallery_tab'
  | 'above_cart'
  | 'inline'
  | 'floating';

export interface StoreEmbedConfig {
  enabled?: boolean;
  mode?: StoreEmbedPlacementMode;
  position?: 'bottom-right' | 'bottom-left';
  buttonLabel?: string;
  accentColor?: string;
  autoOpen3d?: boolean;
  enableArQr?: boolean;
  trackCartConversions?: boolean;
  customSelector?: string;
  inlineHeight?: string;
  shopifyScriptTagId?: string | null;
  shopifyThemeAssetKey?: string | null;
  shopifyThemeId?: string | null;
  shopifyThemeName?: string | null;
  verifiedLive?: boolean;
  lastVerifiedAt?: string | null;
}

export const DEFAULT_STORE_EMBED_CONFIG: Required<
  Omit<
    StoreEmbedConfig,
    | 'shopifyScriptTagId'
    | 'shopifyThemeAssetKey'
    | 'shopifyThemeId'
    | 'shopifyThemeName'
    | 'lastVerifiedAt'
  >
> = {
  enabled: true,
  mode: 'gallery_tab',
  position: 'bottom-right',
  buttonLabel: 'Inspect in 3D & AR',
  accentColor: '#E04F33',
  autoOpen3d: false,
  enableArQr: true,
  trackCartConversions: true,
  customSelector: '',
  inlineHeight: '480px',
  verifiedLive: false,
};

export interface StoreSyncConfig {
  maxItems?: number;
  preferCleanStudioImages?: boolean;
  collectionPath?: string | null;
  detectedStrategy?: string | null;
}

export interface ViewerConfig {
  bgColor?: string; // e.g. '#FAF9F6', '#ffffff', '#0C0C0D', 'transparent'
  autoRotate?: boolean;
  shadowIntensity?: number; // 0..2
  exposure?: number; // 0.5..1.8
  enableAr?: boolean;
  environmentPreset?: 'neutral' | 'legacy' | 'warm';
  /** Show the "Full screen" button that opens the immersive 3D view. */
  enableFullscreen?: boolean;
  /** Backdrop used by the immersive full-screen view. */
  fullscreenBackdrop?: ImmersiveBackdrop;
}

export type ImmersiveBackdrop = 'blur' | 'dark' | 'studio';

export const DEFAULT_VIEWER_CONFIG: Required<ViewerConfig> = {
  bgColor: '#FAF9F6',
  autoRotate: true,
  shadowIntensity: 1,
  exposure: 1,
  enableAr: true,
  environmentPreset: 'neutral',
  enableFullscreen: true,
  fullscreenBackdrop: 'blur',
};

export type StudioTheme = 'alabaster' | 'limestone' | 'obsidian';
export type CatalogLayoutMode = 'grid' | 'table';
export type SmoothScrollMode = 'silky' | 'crisp' | 'off';
export type CompressionPreset = 'ultra' | 'balanced' | 'high' | 'lossless' | 'off';

export interface StudioSettings {
  theme?: StudioTheme;
  catalogLayout?: CatalogLayoutMode;
  itemsPerPage?: 12 | 24 | 48;
  smoothScroll?: SmoothScrollMode;
  sidebarCollapsed?: boolean;
  autoPublishOnReady?: boolean;
  autoQueueNewSyncs?: boolean;
  compressionPreset?: CompressionPreset;
  defaultOptions?: GenerationOptions;
  defaultViewerConfig?: ViewerConfig;
}

export const DEFAULT_STUDIO_SETTINGS: Required<
  StudioSettings
> = {
  theme: 'alabaster',
  catalogLayout: 'grid',
  itemsPerPage: 24,
  smoothScroll: 'silky',
  sidebarCollapsed: false,
  autoPublishOnReady: true,
  autoQueueNewSyncs: false,
  compressionPreset: 'balanced',
  defaultOptions: {
    model: 'studio-ultra',
    texture: true,
    pbr: true,
    texture_quality: 'standard',
    geometry_quality: 'standard',
    face_limit: 45000,
    orientation: 'default',
    enable_image_autofix: false,
  },
  defaultViewerConfig: DEFAULT_VIEWER_CONFIG,
};

export interface StudioProfile {
  email: string | null;
  studio_name: string | null;
  queue_paused: boolean;
  concurrency_limit: number;
  settings: StudioSettings;
}

export interface Store {
  id: string;
  user_id: string;
  name: string;
  platform: StorePlatform;
  store_url: string;
  has_credentials?: boolean;
  has_shopify_admin?: boolean;
  webhook_secret?: string | null;
  auto_generate: boolean;
  auto_generate_limit: number;
  default_options: GenerationOptions | null;
  embed_config?: StoreEmbedConfig | null;
  sync_config?: StoreSyncConfig | null;
  last_synced_at: string | null;
  product_count: number;
  created_at: string;
  updated_at: string;
  stats?: {
    total: number;
    imported: number;
    queued: number;
    processing: number;
    ready: number;
    failed: number;
  };
}

export interface Product {
  id: string;
  user_id: string;
  store_id: string | null;
  name: string | null;
  original_image: string | null;
  images: string[] | null;
  task_id: string | null;
  status: ProductStatus;
  progress: number | null;
  published: boolean | null;
  viewer_config: ViewerConfig | null;
  embed_views: number | null;
  ar_clicks: number | null;
  cart_adds?: number | null;
  model_url: string | null;
  preview_url: string | null;
  model_size_bytes?: number | null;
  original_size_bytes?: number | null;
  options: GenerationOptions | null;
  credits_used: number | null;
  external_id: string | null;
  external_handle: string | null;
  sku: string | null;
  product_url: string | null;
  price: string | null;
  source_platform: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface GenerationOptions {
  /** White-label quality tier: studio-ultra | studio-classic | studio-lowpoly | studio-express */
  model?: string;
  texture?: boolean;
  pbr?: boolean;
  texture_quality?: 'standard' | 'detailed' | 'extreme';
  geometry_quality?: 'standard' | 'detailed';
  face_limit?: number | null;
  orientation?: 'default' | 'align_image';
  enable_image_autofix?: boolean;
}

export const DEFAULT_OPTIONS: GenerationOptions = {
  model: 'studio-ultra',
  texture: true,
  pbr: true,
  texture_quality: 'standard',
  geometry_quality: 'standard',
  face_limit: 45000,
  orientation: 'default',
  enable_image_autofix: false,
};

export const MODEL_CHOICES: { value: string; label: string }[] = [
  { value: 'studio-ultra', label: 'Studio Ultra — best quality' },
  { value: 'studio-classic', label: 'Studio Classic — balanced' },
  { value: 'studio-lowpoly', label: 'Studio Low-Poly — light, clean mesh' },
  { value: 'studio-express', label: 'Studio Express — fastest' },
];

export const COMPRESSION_PRESETS: {
  value: CompressionPreset;
  label: string;
  targetNote: string;
  description: string;
}[] = [
  {
    value: 'ultra',
    label: 'Ultra Compact (~4–6 MB)',
    targetNote: '~85% smaller',
    description: '140k max triangles + 16-bit quantized geometry. Fastest mobile storefront loading.',
  },
  {
    value: 'balanced',
    label: 'Balanced Web (~6–9 MB · Recommended)',
    targetNote: '~80% smaller',
    description: '250k max triangles + 16-bit KHR_mesh_quantization. Indistinguishable visual detail.',
  },
  {
    value: 'high',
    label: 'High Detail (~10–13 MB)',
    targetNote: '~70% smaller',
    description: '450k max triangles + 16-bit quantized attributes for macro zoom close-ups.',
  },
  {
    value: 'lossless',
    label: 'Lossless Topology (~25–30 MB)',
    targetNote: '~30% smaller',
    description: 'Keeps 100% of original triangles while quantizing vertex attributes from 32-bit to 16-bit.',
  },
  {
    value: 'off',
    label: 'Uncompressed Raw (~40+ MB)',
    targetNote: '0% saved',
    description: 'Stores the full-size original 3D file without optimization.',
  },
];

export function formatModelBytes(bytes?: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Maps legacy stored model ids to the white-label quality tiers shown in the UI. */
const LEGACY_MODEL_TIERS: Record<string, string> = {
  'v3.1-20260211': 'studio-ultra',
  'v3.0-20250812': 'studio-classic',
  'P2-20260801': 'studio-lowpoly',
  'Turbo-v1.0-20250506': 'studio-express',
};

export function normalizeModelTier(value?: string | null): string {
  if (!value) return 'studio-ultra';
  if (MODEL_CHOICES.some((m) => m.value === value)) return value;
  return LEGACY_MODEL_TIERS[value] ?? 'studio-ultra';
}
