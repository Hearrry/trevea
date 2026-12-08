import fs from 'node:fs';
import path from 'node:path';
import { processPendingTasks } from '../lib/worker';

// Load env files into process.env (Next does this automatically; plain node does not).
// Same precedence as Next.js: real env vars > .env.<mode>.local > .env.local > .env.<mode> > .env
function loadEnv() {
  const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  const files = [`.env.${mode}.local`, '.env.local', `.env.${mode}`, '.env'];
  for (const name of files) {
    const file = path.resolve(process.cwd(), name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const i = line.indexOf('=');
      if (i === -1) continue;
      const k = line.slice(0, i).trim();
      const v = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}
loadEnv();

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 10_000);

console.log(`[worker] started — polling the 3D generation service every ${INTERVAL_MS / 1000}s`);

async function tick() {
  try {
    const n = await processPendingTasks();
    if (n > 0) console.log(`[worker] processed ${n} task(s)`);
  } catch (e) {
    console.error('[worker] tick failed', e);
  }
}

tick();
setInterval(tick, INTERVAL_MS);
