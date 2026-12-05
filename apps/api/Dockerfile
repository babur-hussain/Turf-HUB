# ==============================================================================
# Production Dockerfile for TurfHub API
# ==============================================================================
FROM node:22-alpine AS runner

WORKDIR /app

RUN apk add --no-cache libc6-compat tini curl
RUN corepack enable && corepack prepare pnpm@latest --activate

# 1. Copy workspace manifests and patches
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY patches ./patches/

# 2. Copy shared workspace packages (pre-built)
COPY packages/shared/package.json ./packages/shared/
COPY packages/shared/dist ./packages/shared/dist/
COPY packages/scoring-engine/package.json ./packages/scoring-engine/
COPY packages/scoring-engine/dist ./packages/scoring-engine/dist/

# 3. Copy API package & assets
COPY apps/api/package.json ./apps/api/
COPY apps/api/dist ./apps/api/dist/
COPY apps/api/turfhub-28d92-firebase-adminsdk-fbsvc-6a3cb79c9d.json ./apps/api/
COPY apps/api/.env ./apps/api/

# 4. Install production dependencies only
RUN pnpm install --prod --filter @turfhub/api...

WORKDIR /app/apps/api
ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://127.0.0.1:4000/v1/health || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
