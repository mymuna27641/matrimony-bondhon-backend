# BondhonApp API — Production Deployment

Single-server deployment with Docker Compose: **app + PostgreSQL + Redis**.

---

## 1. Prerequisites

- A Linux server with **Docker Engine 24+** and the **Compose plugin** (`docker compose version`).
- DNS pointing at the server, and (recommended) a reverse proxy (nginx / Caddy / Traefik)
  terminating TLS in front of the API on port `5000`.
- Outbound access to: your Cloudflare R2 endpoint, your SMTP host, and (later) SSLCommerz.

---

## 2. One-time setup

```bash
# On the server, in the backend/ directory:
cp .env.production.example .env.production
nano .env.production          # fill in EVERY value (see checklist below)
```

### Secrets checklist (`.env.production`)

| Variable | Notes |
|---|---|
| `POSTGRES_PASSWORD` | Strong, unique. Must match the password inside `DATABASE_URL`. |
| `DATABASE_URL` | Host **must** be `postgres` (the service name), not `localhost`. |
| `REDIS_PASSWORD` | Strong, unique. The app and the redis service both read this. |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Two **different** random strings. Generate with `openssl rand -hex 32`. |
| `CORS_ORIGINS` | Comma-separated list of every frontend origin (web + admin). |
| `ENABLE_SWAGGER` | Keep `false` in production unless you want public API docs. |
| `AWS_*` / `S3_*` | Cloudflare R2 credentials, endpoint, and public URL. |
| `SMTP_*` | Email/OTP sender credentials. |
| `SSLCOMMERZ_*` | Set `SSLCOMMERZ_SANDBOX=false` for live payments. |

> ⚠️ **Rotate the secrets that were previously in plaintext** in the dev `.env`
> (the R2 access key and the Gmail app-password) before going live — assume they
> are compromised.

---

## 3. Build & start

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

What happens on startup:

1. `postgres` and `redis` start and must pass their **healthchecks**.
2. Only then does `app` start. Its entrypoint runs **`prisma migrate deploy`**
   (applies all committed migrations — safe, never drops data), then launches the API.
3. The API listens on container port `5000`, published to host `5000`.

Check status:

```bash
docker compose -f docker-compose.prod.yml ps
curl -f http://localhost:5000/health      # → {"status":"ok",...}
```

---

## 4. Seeding (optional, first deploy only)

If you need the initial seed data (plans, super-admin, locations, etc.):

```bash
docker compose -f docker-compose.prod.yml exec app node prisma/seed.js
```

---

## 5. Day-2 operations

**Logs** (app logs to stdout as JSON, captured by Docker):
```bash
docker compose -f docker-compose.prod.yml logs -f app
```

**Redeploy a new version** (re-pull code, rebuild, migrations re-run automatically):
```bash
git pull
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

**Restart / stop:**
```bash
docker compose -f docker-compose.prod.yml restart app
docker compose -f docker-compose.prod.yml down          # stop (keeps volumes/data)
```

**Run a migration manually** (normally automatic on deploy):
```bash
docker compose -f docker-compose.prod.yml exec app npx prisma migrate deploy
```

---

## 6. Database backups

Postgres data lives in the `postgres_data` named volume. Back it up regularly:

```bash
# Dump (run via cron):
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > backup-$(date +%F).sql.gz

# Restore:
gunzip -c backup-YYYY-MM-DD.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

---

## 7. Security notes

- **Postgres and Redis are not exposed to the host** — they're only reachable on
  the internal `bondhon` Compose network. Don't add public port mappings for them.
- Put TLS in front of the API (reverse proxy). The app sets `trust proxy` in
  production so rate-limiting and client-IP logging work behind the proxy.
- Swagger (`/api-docs`) is disabled in production unless `ENABLE_SWAGGER=true`.
- Keep `.env.production` readable only by root: `chmod 600 .env.production`.

---

## 8. Architecture

```
                 ┌──────────── reverse proxy (TLS) ────────────┐
   Internet ───► │            :443 → app:5000                  │
                 └─────────────────────┬───────────────────────┘
                                       │  (host port 5000)
        ┌──────────────────────────────┴──────────────────────────────┐
        │  Docker network: bondhon (internal)                          │
        │                                                              │
        │   app (Node 20)  ──►  postgres:5432   ──►  redis:6379        │
        │   • Express API       • bondhon_db        • OTP / sessions   │
        │   • Socket.IO         • named volume      • BullMQ queues    │
        │   • BullMQ worker       postgres_data     • named volume     │
        │   • migrate deploy                          redis_data       │
        └──────────────────────────────────────────────────────────────┘
```
