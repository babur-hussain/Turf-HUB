# TurfHub Architecture & Engineering Rules

These rules are strictly enforced for all AI agents and engineers working on TurfHub:

1. **Integer Paise Only**: All money must be stored and processed as integer paise (never floating point rupees) to prevent IEEE 754 precision corruption.
2. **Tenant Context Security**: Every tenant-owned document must include `tenantId`. The `tenantId` must always be derived from the authenticated user's JWT context, never trusted from client request bodies, headers, or query parameters.
3. **Tenant-Scoped Repository**: All tenant-owned queries must go through a tenant-scoped repository abstraction; never query tenant data with raw Mongoose model calls directly in controllers or services.
4. **Idempotent Webhooks for Payments**: All payment state transitions must originate exclusively from verified, idempotent payment gateway webhooks (e.g., Razorpay Route), never from client-side callbacks or client redirection handlers.
5. **Idempotency Keys**: All booking creation and payment initiation endpoints must mandate and validate an `Idempotency-Key` header to prevent double booking or charging.
6. **Strict DTO Validation**: Use DTOs with validation (`class-validator` / Zod) for every API endpoint; never trust client input.
7. **MongoDB Transactions for Financial Mutations**: Multi-document operations affecting money, slot availability, and booking records must always run inside a MongoDB transaction session via `withTransaction`.
8. **Test Coverage**: Write comprehensive unit and integration tests for all business logic, fee calculations, and scheduling constraints.
9. **Zero Secrets in Code**: No secrets or credentials in codebase; inject everything via Zod-validated environment variables.
10. **Tenant Commission Model**: Platform commission is stored per tenant in basis points (`commissionBps`, default `250` for 2.5%).
