# TurfHub Agent Instructions

The rules specified below are mandatory guidelines for development on TurfHub:

1. **All money is integer paise; never floating point.**
2. **Every tenant-owned collection has `tenantId`; `tenantId` always comes from the authenticated user's context, never from request input.**
3. **All tenant-owned queries must go through a tenant-scoped repository; never query tenant data with raw model calls in controllers or services.**
4. **All payment state changes come from verified, idempotent webhooks, never from client callbacks.**
5. **Booking and payment endpoints accept an idempotency key (`Idempotency-Key`).**
6. **Use DTOs with validation for every endpoint; never trust client input.**
7. **Use MongoDB transactions for multi-document money/booking changes (`withTransaction`).**
8. **Write tests for business logic.**
9. **No secrets in code; use env vars.**
10. **Commission is stored per tenant in basis points (default 250 = 2.5%).**
