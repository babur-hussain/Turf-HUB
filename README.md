# TurfHub 🏟️

> Multi-tenant sports turf booking and facility management platform for India.

---

## Overview

TurfHub enables sports turf owners across India to register their venues, configure courts and pricing, manage bookings, and automate payouts. Players can seamlessly discover turfs, view real-time slot availability, and book slots with instant online payments via web and mobile apps.

---

## Monorepo Structure

```
turfhub/
├── apps/
│   ├── api/            # NestJS REST API with OpenAPI/Swagger (/docs), Mongoose, Redis, BullMQ
│   ├── web/            # Next.js App Router (Player portal, /owner dashboard, /admin console)
│   └── mobile/         # Expo React Native App (iOS & Android with New Architecture)
├── packages/
│   ├── shared/         # Domain constants, types, Zod schemas, integer paise Money helpers & unit tests
│   └── config/         # Shared TypeScript, ESLint, and Prettier configurations
├── docs/               # System architecture and design documentation
└── docker/             # Local database and infrastructure scripts
```

---

## Prerequisites

- **Node.js**: `v20.x` or later
- **pnpm**: `v9.x` (`npm install -g pnpm`)
- **Docker & Docker Compose** (for local MongoDB replica set & Redis)

---

## Quickstart

### 1. Clone & Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

Copy `.env.example` in each application:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
cp apps/mobile/.env.example apps/mobile/.env
```

### 3. Start Local Databases (MongoDB Replica Set & Redis)

```bash
pnpm db:up
```

- MongoDB Replica Set running at `mongodb://localhost:27017/?replicaSet=rs0`
- Redis running at `redis://localhost:6379`
- Mongo Express Web UI running at `http://localhost:8081`

To stop databases:

```bash
pnpm db:down
```

### 4. Run Development Servers

```bash
pnpm dev
```

- **API**: [http://localhost:4000](http://localhost:4000) (Swagger Docs: [http://localhost:4000/docs](http://localhost:4000/docs), Health: [http://localhost:4000/v1/health](http://localhost:4000/v1/health))
- **Web App**: [http://localhost:3000](http://localhost:3000)
- **Mobile App**: Expo development server at port 8081

---

## Available Commands

| Command             | Description                                                     |
| ------------------- | --------------------------------------------------------------- |
| `pnpm dev`          | Starts all apps in parallel using Turborepo                     |
| `pnpm build`        | Compiles all packages and applications                          |
| `pnpm test`         | Runs unit tests (including Money calculations)                  |
| `pnpm lint`         | Runs ESLint across all apps and packages                        |
| `pnpm typecheck`    | Validates strict TypeScript types across workspaces             |
| `pnpm format`       | Formats all code with Prettier                                  |
| `pnpm format:check` | Verifies formatting                                             |
| `pnpm db:up`        | Boots MongoDB (replica set), Redis, and Mongo Express in Docker |
| `pnpm db:down`      | Stops and removes container services                            |
| `pnpm db:logs`      | Streams container logs                                          |

---

## Architectural Rules

1. **All money is stored as integer paise** (never floating point).
2. **Every tenant-owned document has `tenantId`** derived from authenticated JWT context.
3. **All tenant queries must use a tenant-scoped repository**; never use raw model calls across tenant collections.
4. **Payment state transitions occur solely via verified, idempotent webhooks**.
5. **Booking and payment endpoints mandate `Idempotency-Key` headers**.
6. **Strict DTO validation on all endpoints**.
7. **MongoDB Multi-Document Transactions (`withTransaction`) for financial & slot mutations**.
8. **Platform commission is stored in basis points per tenant** (`commissionBps`, default `250` for 2.5%).
