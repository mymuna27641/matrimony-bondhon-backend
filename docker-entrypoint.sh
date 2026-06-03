#!/bin/sh
# ─── BondhonApp container entrypoint ──────────────────────────────────────────
# Applies any pending database migrations, then hands off (PID 1 via tini) to
# the Node server. `migrate deploy` is the production-safe command: it only
# applies already-generated migrations and never prompts or drops data.
set -e

echo "[entrypoint] Applying database migrations (prisma migrate deploy)…"
npx prisma migrate deploy

echo "[entrypoint] Migrations applied. Starting BondhonApp API…"
exec "$@"
