# TurfHub Web Deployment & Operations Guide

## Overview
`apps/web` is packaged as an optimized Next.js standalone container deployed on AWS ECS Fargate behind an Application Load Balancer (ALB) and Amazon CloudFront CDN.

---

## 1. Container Packaging (Docker Standalone)

Next.js is configured with `output: 'standalone'` in `next.config.mjs`.
The standalone build packages only the production dependencies needed for execution into `.next/standalone`, producing an ultra-lightweight image (~180MB).

### Build Command:
```bash
docker build -t turfhub-web:latest -f apps/web/Dockerfile .
```

### Container Characteristics:
- **Base OS**: Alpine Linux (`node:20-alpine`)
- **Execution User**: Non-root `nextjs` (UID 1001, GID 1001)
- **Port**: Exposed on `PORT=3000`
- **Healthcheck**: Built-in container healthcheck querying `http://localhost:3000/api/health`

---

## 2. CloudFront CDN & Caching Behaviors

Amazon CloudFront sits in front of the Application Load Balancer to optimize latency and offload static assets:

| Path Pattern | Origin | Cache Policy | TTL (Min / Def / Max) | Headers Forwarded |
| :--- | :--- | :--- | :--- | :--- |
| `/_next/static/*` | S3 / ALB | CachingOptimized | 1 Day / 30 Days / 365 Days | None (Immutable content hashes) |
| `/images/*`, `/logo.png` | S3 / ALB | CachingOptimized | 1 Day / 7 Days / 30 Days | None |
| `/api/*` | ALB (API / Next.js) | CachingDisabled | 0 / 0 / 0 | `Authorization`, `X-Tenant-Id`, `Idempotency-Key` |
| `/me/*`, `/owner/*`, `/admin/*` | ALB (Web) | CachingDisabled | 0 / 0 / 0 | All headers & cookies (`NEXT_LOCALE`) |
| `/`, `/venues*`, `/about`, etc. | ALB (Web) | Managed-CachingOptimized | 0 / 5 Mins / 1 Hour | `Accept-Language`, `Host`, `x-nonce` |

---

## 3. Environment Variables Reference

### Client-Side Variables (`NEXT_PUBLIC_*` - Baked into client bundle)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | `https://turfhub.in` | Canonical public URL of the web application |
| `NEXT_PUBLIC_API_URL` | Yes | `http://localhost:4000` | Public backend API URL |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Yes | - | Firebase Web API Key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Yes | `turfhub.firebaseapp.com` | Firebase Auth domain for OAuth callbacks |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Yes | `turfhub` | Google Cloud project ID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`| Yes | `turfhub.appspot.com` | Firebase storage bucket |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Yes | - | Firebase Web Application ID |
| `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` | No | `http://localhost:9099` | Local auth emulator URL (dev only) |
| `NEXT_PUBLIC_ENABLE_APPLE_SIGNIN` | No | `false` | Feature flag to display Apple Sign-in |
| `NEXT_PUBLIC_ADMIN_HOST` | No | `admin.turfhub.in` | Hostname restriction for `/admin/*` console (returns 404 on public hosts) |

### Server-Side Variables (Runtime container environment)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | Yes | `production` | Node environment |
| `PORT` | Yes | `3000` | Port server listens on |
| `INTERNAL_API_URL` | No | `http://api:4000` | Direct VPC endpoint for RSC to bypass public load balancer |
| `SENTRY_DSN` | No | - | Sentry project DSN for client/server error telemetry |

---

## 4. Local Production Simulation (Docker Compose)

To test the entire production-like cluster locally:
```bash
docker compose -f docker-compose.prod-like.yml up -d --build
```
This runs:
- `turfhub-web` on port 3000
- `turfhub-api` on port 4000
- `turfhub-worker` (BullMQ workers)
- `mongo` replica set on port 27017
- `redis` on port 6379
- `nginx` reverse proxy on port 80

---

## 5. Admin Console Host Isolation & Routing

The Admin Operations Console (`/admin/*`) is host-isolated to prevent exposing internal operations controls on the public marketplace domain:
1. **Next.js Middleware Gate**: `apps/web/src/middleware.ts` intercepts all requests starting with `/admin`. If `NEXT_PUBLIC_ADMIN_HOST` is configured, it verifies the `Host` / `X-Forwarded-Host` header. Requests arriving from non-admin hostnames (e.g. `turfhub.in`) are terminated immediately with a `404 Not Found`.
2. **ALB Host-Based Routing**: In AWS, the Application Load Balancer routes `admin.turfhub.in` directly to the web target group while maintaining separate DNS records and WAF ACL rules.
3. **Session Timeout & Inactivity**: Administrative sessions enforce a 30-minute idle inactivity timeout with an ephemeral 60s warning dialog before forced logout.
