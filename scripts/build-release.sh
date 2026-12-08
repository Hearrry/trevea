#!/usr/bin/env sh
# Builds a self-contained production bundle in .next/standalone
# (Next.js server + static assets + bundled background worker + PM2/start files).
set -e
cd "$(dirname "$0")/.."
npx next build --webpack
cp -r .next/static .next/standalone/.next/static
[ -d public ] && cp -r public .next/standalone/public || true
npx esbuild scripts/worker.ts --bundle --platform=node --target=node18 --format=cjs \
  --outfile=.next/standalone/worker.js --alias:@=. --log-level=warning
cp deploy/ecosystem.config.cjs deploy/start.sh .next/standalone/
echo ""
echo "✓ Release ready in .next/standalone"
echo "  Add your .env.production (see .env.production.example), zip the folder and upload it."
