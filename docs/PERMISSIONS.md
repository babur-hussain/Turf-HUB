# TurfHub Authorization, Roles & Permissions (`docs/PERMISSIONS.md`)

## 1. Platform Roles (`UserRole`)

| Role     | Scope                                              | Entry Guards                                                     | Capabilities                                                                                                                            |
| :------- | :------------------------------------------------- | :--------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `PLAYER` | Global user                                        | `FirebaseAuthGuard`                                              | Discover venues/live matches, book slots, claim participant links, view own/shared scorecards, export/delete own data.                  |
| `OWNER`  | Tenant workspace                                   | `FirebaseAuthGuard` + `RolesGuard` + `TenantContextInterceptor`  | Full control over own tenant's venues, grounds, pricing, bookings, payouts, matches, corrections, and staff memberships.                |
| `STAFF`  | Tenant workspace (optional `venueIds` restriction) | `FirebaseAuthGuard` + `RolesGuard` + `TenantPermissionGuard`     | Operational tasks permitted by their tenant role (`MANAGER` or `STAFF`) scoped to assigned venues when `venueIds` is set.               |
| `ADMIN`  | Cross-tenant platform                              | `FirebaseAuthGuard` + `RolesGuard(ADMIN)` + `AdminSecurityGuard` | KYC approvals, feature flags (`features.scoring`), moderation (`hide`/`unhide`), Maker-Checker finance & post-window match corrections. |

---

## 2. Tenant Permission Matrix (`TenantRole` x `TenantPermission`)

Defined in `packages/shared/src/permissions/index.ts` and enforced via `@RequireTenantPermission(...)` + `TenantPermissionGuard`:

| Permission                 | Key               | `OWNER` | `MANAGER` | `STAFF` | Notes                                                       |
| :------------------------- | :---------------- | :-----: | :-------: | :-----: | :---------------------------------------------------------- |
| View bookings              | `booking:view`    |   ✅    |    ✅     |   ✅    | Tenant-scoped booking reads & calendar                      |
| Check-in bookings          | `booking:checkin` |   ✅    |    ✅     |   ✅    | QR check-in verification                                    |
| Create walk-in             | `booking:walkin`  |   ✅    |    ✅     |   ✅    | Offline desk bookings                                       |
| Cancel bookings            | `booking:cancel`  |   ✅    |    ✅     |   ❌    | Restricted to owner/manager                                 |
| Manage pricing             | `pricing:manage`  |   ✅    |    ✅     |   ❌    | Rule & slot pricing updates                                 |
| Manage venues              | `venue:manage`    |   ✅    |    ❌     |   ❌    | Venue/ground CRUD & KYC                                     |
| View payouts               | `payout:view`     |   ✅    |    ❌     |   ❌    | Financial statements                                        |
| View matches               | `match:view`      |   ✅    |    ✅     |   ✅*   | *Venue-scoped if `membership.venueIds` is non-empty         |
| Create/edit match          | `match:create`    |   ✅    |    ✅     |   ✅*   | Teams locked once `LIVE`; *venue-scoped for `STAFF`         |
| Score / undo / claim lease | `match:score`     |   ✅    |    ✅     |   ✅*   | Events, pause/resume/end/abandon, guest roster, share links |
| Correct / force takeover   | `match:correct`   |   ✅    |    ✅     |   ❌    | Void + replace batch corrections & scorer lease takeover    |
| Cancel match               | `match:delete`    |   ✅    |    ✅     |   ❌    | Pre-start match cancellation                                |

---

## 3. Venue-Scoped Staff Enforcement

- `TenantMembership.venueIds?: Types.ObjectId[]` on the `User` schema (`apps/api/src/modules/users/schemas/user.schema.ts`) propagates through `UserCacheService` -> `FirebaseAuthGuard` -> `TenantContextInterceptor` into ALS `TenantContextData.assignedVenueIds`.
- Empty/unset `venueIds` grants access to all venues belonging to that tenant.
- Non-empty `venueIds` restricts `STAFF` users strictly to matches/venues in that allowlist (`403 VENUE_ACCESS_DENIED` otherwise).

---

## 4. Multi-Tenancy Isolation Rules

1. **Repository Enforcement**: All tenant-owned queries must go through subclasses of `TenantScopedRepository`, automatically injecting `tenantId` from ALS context and protected by Mongoose `tenantGuardPlugin`.
2. **Cross-Tenant Concealment**: Any cross-tenant lookup by owner/staff returns `404 Not Found`, and unauthorized public match visibility returns `404 Not Found` (preventing ID enumeration).
3. **Maker-Checker Dual Custody**: When `ADMIN_MAKER_CHECKER=true`, high-risk admin actions (including post-window `CORRECT_MATCH_RESULT`) require approval by a second independent `ADMIN` via `ApprovalRequestsService`.
