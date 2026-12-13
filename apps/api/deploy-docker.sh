#!/usr/bin/env bash
# ==============================================================================
# TurfHub API - One-Click Production Docker Deployment Script
# Builds the latest API locally and deploys it in Docker on the EC2 server.
#
# Usage:
#   cd apps/api && ./deploy-docker.sh
#   OR from repository root: pnpm run deploy:api
# ==============================================================================

set -eo pipefail

# Text colors
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

# Resolve Paths
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Configuration
PEM_KEY="${TURF_PEM_KEY:-/tmp/Turf.pem}"
if [ ! -f "$PEM_KEY" ] && [ -f "$SCRIPT_DIR/Turf.pem" ]; then
  PEM_KEY="$SCRIPT_DIR/Turf.pem"
fi
EC2_HOST="${TURF_EC2_HOST:-3.27.90.242}"
EC2_USER="${TURF_EC2_USER:-ec2-user}"
REMOTE_APP_DIR="/home/$EC2_USER/docker-app"
HEALTH_URL="https://server.turfhub.lfvs.in/v1/health"

echo -e "${CYAN}${BOLD}================================================================${NC}"
echo -e "${CYAN}${BOLD}  🚀 TurfHub API - Automated Docker Deployment to EC2            ${NC}"
echo -e "${CYAN}${BOLD}================================================================${NC}"
echo -e "Target Server : ${BOLD}$EC2_USER@$EC2_HOST${NC}"
echo -e "Live URL      : ${BOLD}https://server.turfhub.lfvs.in/v1${NC}"
echo -e "Identity Key  : ${BOLD}$PEM_KEY${NC}"
echo ""

# 1. Check Identity Key (copy to a private temp key if chmod on the original is not permitted)
if [ ! -f "$PEM_KEY" ]; then
  echo -e "${RED}❌ Error: Identity key not found at $PEM_KEY${NC}"
  exit 1
fi

if [ ! -r "$PEM_KEY" ]; then
  echo -e "${RED}❌ Error: Cannot read identity key at $PEM_KEY (permission denied for user $(id -un)).${NC}"
  echo -e "${YELLOW}Fix ownership so only you can read it (OpenSSH requires 0400 owned by $(id -un)):${NC}"
  echo -e "  sudo chown $(id -un) \"$PEM_KEY\" && chmod 400 \"$PEM_KEY\""
  exit 1
fi

ORIG_PEM_KEY="$PEM_KEY"
TMP_PEM=""
TMP_ARCHIVE=""
cleanup() {
  if [ -n "$TMP_PEM" ] && [ -f "$TMP_PEM" ]; then
    rm -f "$TMP_PEM"
  fi
  if [ -n "$TMP_ARCHIVE" ] && [ -f "$TMP_ARCHIVE" ]; then
    rm -f "$TMP_ARCHIVE"
  fi
}
trap cleanup EXIT

if ! chmod 400 "$PEM_KEY" 2>/dev/null; then
  TMP_PEM="$(mktemp /tmp/turfhub-pem.XXXXXX)"
  cp "$PEM_KEY" "$TMP_PEM"
  chmod 400 "$TMP_PEM"
  PEM_KEY="$TMP_PEM"
fi

# 2. Local Build
echo -e "${YELLOW}📦 [1/5] Building latest TypeScript packages locally...${NC}"
cd "$PROJECT_ROOT"
if command -v pnpm >/dev/null 2>&1; then
  pnpm --filter @turfhub/shared build
  pnpm --filter @turfhub/scoring-engine build
fi

if [ -f "$PROJECT_ROOT/node_modules/.bin/nest" ]; then
  NEST_BIN="$PROJECT_ROOT/node_modules/.bin/nest"
elif [ -f "$SCRIPT_DIR/node_modules/.bin/nest" ]; then
  NEST_BIN="$SCRIPT_DIR/node_modules/.bin/nest"
else
  NEST_BIN="npx nest"
fi

cd "$SCRIPT_DIR"
"$NEST_BIN" build
echo -e "${GREEN}✓ NestJS API built successfully.${NC}"

# 3. Create Deployment Archive
echo -e "${YELLOW}📦 [2/5] Creating deployment bundle...${NC}"
cd "$PROJECT_ROOT"
TMP_ARCHIVE="/tmp/turfhub-docker-deploy-$(date +%s).tar.gz"

tar --no-xattrs -czf "$TMP_ARCHIVE" \
  package.json \
  pnpm-workspace.yaml \
  pnpm-lock.yaml \
  patches \
  packages/shared/package.json \
  packages/shared/dist \
  packages/scoring-engine/package.json \
  packages/scoring-engine/dist \
  apps/api/package.json \
  apps/api/dist \
  apps/api/Dockerfile \
  apps/api/docker-compose.yml \
  apps/api/turfhub-28d92-firebase-adminsdk-fbsvc-6a3cb79c9d.json \
  apps/api/.env

ARCHIVE_SIZE=$(ls -lh "$TMP_ARCHIVE" | awk '{print $5}')
echo -e "${GREEN}✓ Archive created ($ARCHIVE_SIZE): $TMP_ARCHIVE${NC}"

# 4. Transfer to EC2
echo -e "${YELLOW}📤 [3/5] Uploading deployment bundle to EC2 ($EC2_HOST)...${NC}"
scp -o StrictHostKeyChecking=no -o BatchMode=yes -i "$PEM_KEY" "$TMP_ARCHIVE" "$EC2_USER@$EC2_HOST:/home/$EC2_USER/turfhub-docker-bundle.tar.gz"
rm -f "$TMP_ARCHIVE"
echo -e "${GREEN}✓ Upload completed successfully.${NC}"

# 5. Remote Docker Build & Container Restart
echo -e "${YELLOW}🐳 [4/5] Building & running Docker container on EC2...${NC}"
ssh -o StrictHostKeyChecking=no -i "$PEM_KEY" "$EC2_USER@$EC2_HOST" 'bash -s' << 'REMOTE_EOF'
set -e

# Stop any conflicting PM2 instances
if command -v pm2 >/dev/null 2>&1; then
  pm2 delete turfhub-api 2>/dev/null || true
  pm2 save 2>/dev/null || true
fi

# Extract into deployment directory
mkdir -p /home/ec2-user/docker-app
tar -xzf /home/ec2-user/turfhub-docker-bundle.tar.gz -C /home/ec2-user/docker-app
rm -f /home/ec2-user/turfhub-docker-bundle.tar.gz

# Run Docker Compose
cd /home/ec2-user/docker-app/apps/api
docker compose down 2>/dev/null || true
docker compose up -d --build --remove-orphans

# Clean up dangling images
docker image prune -f >/dev/null 2>&1 || true

echo "Docker container started successfully."
REMOTE_EOF

echo -e "${GREEN}✓ Docker container deployed on EC2.${NC}"

# 6. Verify Healthcheck
echo -e "${YELLOW}🩺 [5/5] Verifying live HTTPS deployment ($HEALTH_URL)...${NC}"
ATTEMPTS=0
MAX_ATTEMPTS=25
HEALTH_OK=false

while [ $ATTEMPTS -lt $MAX_ATTEMPTS ]; do
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$HEALTH_URL" || true)
  if [ "$HTTP_STATUS" = "200" ]; then
    HEALTH_OK=true
    break
  fi
  ATTEMPTS=$((ATTEMPTS + 1))
  sleep 2
done

if [ "$HEALTH_OK" = true ]; then
  HEALTH_RESP=$(curl -s "$HEALTH_URL")
  echo -e "${GREEN}${BOLD}================================================================${NC}"
  echo -e "${GREEN}${BOLD}  ✅ DEPLOYMENT SUCCESSFUL! API IS LIVE ON HTTPS               ${NC}"
  echo -e "${GREEN}${BOLD}================================================================${NC}"
  echo -e "Health Status : ${GREEN}$HEALTH_RESP${NC}"
  echo -e "Live URL      : ${CYAN}https://server.turfhub.lfvs.in/v1${NC}"
  echo -e "Docs          : ${CYAN}https://server.turfhub.lfvs.in/docs${NC}"
else
  echo -e "${RED}⚠️ Warning: Health check did not return HTTP 200 within 30 seconds.${NC}"
  echo -e "Check remote logs with: ssh -i \"$ORIG_PEM_KEY\" $EC2_USER@$EC2_HOST 'docker logs turfhub-api --tail 50'"
fi
