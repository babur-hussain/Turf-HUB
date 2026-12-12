# ==============================================================================
# Production Dockerfile for TurfHub API
# ==============================================================================
FROM node:22-alpine AS runner

WORKDIR /app

RUN apk add --no-cache libc6-compat tini curl
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

# 1. Copy workspace manifests and patches
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY patches ./patches/

# 2. Copy shared workspace packages (pre-built)
COPY packages/shared/package.json ./packages/shared/
COPY packages/shared/dist ./packages/shared/dist/
COPY packages/scoring-engine/package.json ./packages/scoring-engine/
COPY packages/scoring-engine/dist ./packages/scoring-engine/dist/

# 3. Copy API package & compiled output (never bake .env or service account keys into image!)
COPY apps/api/package.json ./apps/api/
COPY apps/api/dist ./apps/api/dist/

# 4. Install production dependencies only
RUN pnpm install --prod --frozen-lockfile --filter @turfhub/api... && chown -R node:node /app

USER node
WORKDIR /app/apps/api
ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://127.0.0.1:4000/v1/health/live || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
