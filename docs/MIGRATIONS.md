# TurfHub Database Migrations & Index Lifecycle Guide

This document describes the versioned migration framework, index synchronization strategy, zero-downtime expand/contract patterns, and deployment procedures for TurfHub's MongoDB data layer.

---

## 1. Core Principles

1. **Explicit Migrations Over Auto-Indexing**:
   - In development: `autoIndex: true` enables rapid schema iteration.
   - In production: `autoIndex: false` is strictly enforced in Mongoose options. All schema indexes and migrations are executed by `pnpm db:migrate` as an isolated deploy job BEFORE new application code takes live player traffic.
2. **Versioned Migration Tracking**:
   - Executed migrations are tracked in the `migrations` collection:
     ```typescript
     {
       name: string,         // e.g. "001_initial_schema_indexes"
       appliedAt: Date,      // Execution timestamp
       durationMs: number,   // Wall-clock execution time
       status: "APPLIED" | "FAILED",
       error?: string
     }
     ```
3. **Multi-Tenancy Preservation**:
   - Every tenant-scoped collection (`venues`, `grounds`, `slots`, `bookings`, `payments`, `ledger_entries`, `invoices`, `notifications`) MUST maintain `{ tenantId: 1 }` prefix in compound indexes.

---

## 2. Zero-Downtime Expand/Contract Migration Pattern

To ensure zero player downtime during rolling updates (where old and new application instances temporarily run concurrently), schema modifications follow the **Expand/Contract** pattern across three deployment phases:

```mermaid
flowchart LR
    A["Phase 1: Expand<br/>Add new fields & indexes.<br/>Code writes both old & new."] --> B["Phase 2: Migrate<br/>Backfill historical documents.<br/>Switch readers to new field."]
    B --> C["Phase 3: Contract<br/>Drop old field and deprecated indexes.<br/>Code writes only new field."]
```

### Phase 1: Expand (Non-Breaking Addition)
- Add new nullable fields or new collections.
- Create new compound indexes in background (`background: true`).
- Deploy application code that writes to BOTH old and new fields, while reading from the old field.

### Phase 2: Migrate & Backfill
- Run a migration script (`up()`) to backfill historical documents in batches (e.g. 1,000 docs per chunk).
- Deploy application update that reads from the new field.

### Phase 3: Contract (Cleanup)
- Once 100% of traffic and workers use the new field, deploy code that removes writes to the old field.
- Run a migration to drop the old index and remove deprecated fields using `$unset`.

---

## 3. Migration Commands & Execution

### Running Migrations
```bash
# Run all pending migrations and sync Mongoose schema indexes
pnpm db:migrate
```

### Adding a New Migration
Create a new TypeScript file under `apps/api/src/database/migrations/` prefixed with a 3-digit sequence number:
```typescript
import { Db } from 'mongodb';

export default {
  name: '002_add_cancellation_refund_index',

  async up(db: Db): Promise<void> {
    await db.collection('bookings').createIndex(
      { tenantId: 1, 'cancellation.status': 1 },
      { background: true, name: 'tenant_cancellation_status_idx' },
    );
  },

  async down(db: Db): Promise<void> {
    await db.collection('bookings').dropIndex('tenant_cancellation_status_idx').catch(() => {});
  },
};
```

---

## 4. Pipeline Integration (CI/CD Deployment Job)

In `.github/workflows/deploy-staging.yml` and `deploy-production.yml`, database migrations run as a distinct pre-deployment task:
1. GitHub Actions authenticates via AWS OIDC.
2. A one-off ECS task or SSM command executes `pnpm db:migrate` against MongoDB Atlas.
3. If migrations succeed, the Auto Scaling Group initiates a rolling update (`InstanceRefresh`).
4. If migrations fail, the deployment is immediately halted before any container instance is updated.
