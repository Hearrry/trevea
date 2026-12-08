#!/usr/bin/env sh
# Minimal start without PM2: website on $PORT (default 3000) + background worker.
cd "$(dirname "$0")"
export NODE_ENV=production
export HOSTNAME="${BIND_HOST:-0.0.0.0}"
export PORT="${PORT:-3000}"
node worker.js &
exec node server.js
