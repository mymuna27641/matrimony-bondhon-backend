# ══════════════════════════════════════════════════════════════════════════════
#  BondhonApp API — production image
# ══════════════════════════════════════════════════════════════════════════════

# ─── Stage 1: install production dependencies + generate Prisma client ────────
FROM node:20-alpine AS deps
WORKDIR /app

# Prisma on alpine (musl) needs OpenSSL present to load its query engine.
RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma

# Install ONLY production deps, then generate the Prisma client against them.
# `postinstall` may try to run prisma generate; we run it explicitly afterwards
# to be sure it targets the musl binary declared in schema.prisma.
RUN npm ci --omit=dev --ignore-scripts \
  && npx prisma generate

# ─── Stage 2: minimal runtime image ──────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

# openssl: required by the Prisma query engine at runtime.
# tini: lightweight init so SIGTERM/SIGINT reach Node (clean graceful shutdown).
# wget is part of busybox already; used by no one here but harmless.
RUN apk add --no-cache openssl tini

# Bring in the already-installed node_modules (incl. generated Prisma client).
COPY --from=deps /app/node_modules ./node_modules

# Application source.
COPY package*.json ./
COPY prisma ./prisma
COPY src ./src
COPY server.js ./server.js
COPY docker-entrypoint.sh ./docker-entrypoint.sh

# Make the entrypoint executable and ensure the non-root user owns the app dir
# (so the rotating log writer under /app/logs can create files).
RUN chmod +x ./docker-entrypoint.sh \
  && mkdir -p logs \
  && chown -R node:node /app

USER node

EXPOSE 5000

# Container-level health probe (Compose also defines one; this covers plain
# `docker run`). Hits the app's /health endpoint.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:5000/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

# tini as PID 1 → forwards signals → docker-entrypoint runs migrations → node.
ENTRYPOINT ["/sbin/tini", "--", "./docker-entrypoint.sh"]
CMD ["node", "server.js"]
