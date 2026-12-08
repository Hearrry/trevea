import { createAdminClient } from './supabase/admin';

const BUCKET = 'models';
let ensured = false;

async function ensureBucket() {
  if (ensured) return;
  const admin = createAdminClient();
  const { data: buckets } = await admin.storage.listBuckets();
  if (!buckets?.find((b) => b.name === BUCKET)) {
    await admin.storage.createBucket(BUCKET, { public: true });
  }
  ensured = true;
}

/**
 * Upload a buffer to the public "models" bucket and return its public URL.
 * Public URLs let the <model-viewer> embed fetch the GLB directly.
 */
export async function saveFile(
  path: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  await ensureBucket();
  const admin = createAdminClient();
  const { error } = await admin.storage.from(BUCKET).upload(path, buffer, {
    contentType,
    upsert: true,
    cacheControl: '31536000',
  });
  if (error) throw error;
  const { data } = admin.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
