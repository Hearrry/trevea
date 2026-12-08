import type { GenerationOptions } from './types';
import { http1Fetch } from './supabase/http1-fetch';

const TRIPO_BASE = 'https://openapi.tripo3d.ai/v3';

/**
 * SERVER-ONLY 3D generation provider adapter.
 * Users never see provider names, keys or raw errors: the worker converts every
 * error thrown here into a friendly message via `lib/friendly-errors.ts`.
 */

/** Neutral, white-label quality tiers stored in the DB -> provider model ids. */
const MODEL_TIER_MAP: Record<string, string> = {
  'studio-ultra': 'v3.1-20260211',
  'studio-classic': 'v3.0-20250812',
  'studio-lowpoly': 'P2-20260801',
  'studio-express': 'Turbo-v1.0-20250506',
};

export function resolveProviderModel(tier?: string | null): string {
  if (!tier) return MODEL_TIER_MAP['studio-ultra'];
  return MODEL_TIER_MAP[tier] ?? tier;
}

function authHeaders() {
  const key = process.env.TRIPO_API_KEY;
  if (!key) throw new Error('Generation service key is not set');
  return {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

export interface TripoTaskOutput {
  model_url?: string;
  base_model_url?: string;
  pbr_model_url?: string;
  rendered_image_url?: string;
}

export type TripoStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'banned'
  | 'expired'
  | 'unknown';

export interface TripoTask {
  task_id: string;
  type?: string;
  status: TripoStatus;
  progress?: number;
  output?: TripoTaskOutput;
  error?: { message?: string };
}

export async function createImageToModelTask(
  input: string,
  options: GenerationOptions
): Promise<string> {
  const res = await http1Fetch(`${TRIPO_BASE}/generation/image-to-model`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      input,
      model: resolveProviderModel(options.model),
      texture: options.texture ?? true,
      pbr: options.pbr ?? true,
      texture_quality: options.texture_quality ?? 'standard',
      ...(options.face_limit ? { face_limit: options.face_limit } : {}),
      orientation: options.orientation ?? 'default',
      enable_image_autofix: options.enable_image_autofix ?? false,
    }),
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON response */
  }

  if (!res.ok) {
    const detail = json?.message
      ? `${json.message} (code ${json.code ?? res.status})`
      : text;
    throw new Error(`Generation service error: ${detail}`);
  }
  if (!json || json.code !== 0) {
    const detail = json?.message
      ? `${json.message} (code ${json.code})`
      : text;
    throw new Error(`Generation service error: ${detail}`);
  }
  return json.data.task_id as string;
}

export async function getTask(taskId: string): Promise<TripoTask> {
  const res = await http1Fetch(`${TRIPO_BASE}/tasks/${taskId}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Task status get failed (${res.status})`);
  }
  const json = await res.json();
  return json.data as TripoTask;
}

export async function downloadBuffer(url: string): Promise<Buffer> {
  const res = await http1Fetch(url);
  if (!res.ok) {
    throw new Error(`Download failed (${res.status}) for ${url}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}
