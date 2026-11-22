# TurfHub Authentication & Access Control Architecture

## Overview
TurfHub implements a zero-trust, multi-tenant authentication and authorization architecture.
- **Client Identity**: Managed via Firebase Authentication (Phone OTP, Google, Apple).
- **Application Authority**: MongoDB `users` collection is the single source of truth for platform roles (`PLAYER`, `OWNER`, `STAFF`, `ADMIN`), tenant memberships, and account statuses (`ACTIVE`, `BLOCKED`).
- **Data Protection**: Strict tenant isolation is enforced at both the interceptor and repository levels via `TenantContext` (`AsyncLocalStorage`) and the `tenantGuard` Mongoose plugin.

---

## 1. Authentication & Session Initialization

Clients authenticate with the Firebase SDK on Web or Mobile and send the resulting Firebase ID Token in the `Authorization: Bearer <idToken>` header to `POST /v1/auth/session`.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web / Mobile Client
    participant FB as Firebase Auth
    participant API as TurfHub API (POST /auth/session)
    participant FAG as FirebaseAuthGuard
    participant Redis as Redis Cache (60s TTL)
    participant Mongo as MongoDB (users)
    participant Audit as AuditLogService

    Client->>FB: Authenticate (Phone OTP / Google / Apple)
    FB-->>Client: Returns Firebase ID Token
    Client->>API: POST /v1/auth/session (Authorization: Bearer <idToken>)
    API->>FAG: Intercepts request
    FAG->>FB: Verify ID token signature & claims
    FB-->>FAG: Returns verified claims (uid, phone, email)
    FAG->>API: Attaches req.firebaseUser
    API->>Mongo: Atomic Upsert (findByFirebaseUid or create)
    Note over API,Mongo: If new user: assigns PLAYER role & ACTIVE status
    Mongo-->>API: Returns User Document
    API->>Redis: Set user cache (key: user:fb:<uid>, TTL: 60s)
    opt If New User Registration
        API->>Audit: Record USER_REGISTERED audit log
    end
    API-->>Client: Returns 200 OK + User Profile (roles, memberships, phoneVerified)
```

---

## 2. Authenticated Request Lifecycle

Every protected route traverses a 3-layer authorization pipeline:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Turf Owner
    participant FAG as FirebaseAuthGuard
    participant Redis as Redis Cache
    participant RG as RolesGuard (@Roles)
    participant TI as TenantContextInterceptor (@RequireTenant)
    participant Ctr as Controller / Service
    participant Repo as TenantScopedRepository

    Client->>FAG: Request + Authorization: Bearer <token> + [X-Tenant-Id]
    alt Route is marked @Public()
        FAG-->>Ctr: Skip auth & proceed
    else Protected Route
        FAG->>Redis: Check user:fb:<uid>
        alt Cache Miss
            FAG->>Mongo: Lookup user by firebaseUid
            Mongo-->>FAG: User Document
            FAG->>Redis: Cache User (60s TTL)
        end
        alt User BLOCKED or Soft-Deleted
            FAG-->>Client: 403 Forbidden (USER_BLOCKED / USER_DEACTIVATED)
        end
        FAG->>RG: Attach req.user and proceed
        RG->>RG: Check required @Roles(PLAYER, OWNER, ADMIN...)
        alt Insufficient Roles
            RG-->>Client: 403 Forbidden (INSUFFICIENT_PERMISSIONS)
        end
        RG->>TI: Proceed to Tenant Interceptor
        alt @RequireTenant() Route
            TI->>TI: Inspect user.memberships
            alt 0 Memberships
                TI-->>Client: 403 Forbidden (NO_TENANT_MEMBERSHIP)
            else 1 Membership
                TI->>TI: Auto-select Tenant
            else Multiple Memberships
                TI->>TI: Validate X-Tenant-Id header against active memberships
                alt Header missing or unassigned tenant
                    TI-->>Client: 400 Bad Request / 403 Forbidden
                end
            end
            TI->>Ctr: runInTenantContext({ tenantId, userId, role })
        end
        Ctr->>Repo: Data Operation
        Note over Repo: Automatically injects { tenantId } into all queries
        Repo-->>Client: 200 OK Response
    end
```

---

## 3. Account Suspension & Immediate Invalidation Flow

When an administrator blocks a user via `POST /v1/admin/users/:id/block`:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin User
    participant API as TurfHub Admin API
    participant Mongo as MongoDB (users & audit_logs)
    participant FB as Firebase Admin
    participant Redis as Redis Cache
    actor Target as Blocked User

    Admin->>API: POST /v1/admin/users/:id/block (with reason)
    API->>Mongo: Update user status to BLOCKED
    API->>FB: revokeRefreshTokens(firebaseUid)
    API->>Redis: Invalidate user:fb:<uid> cache immediately
    API->>Mongo: Record USER_BLOCKED audit log
    API-->>Admin: 200 OK (User suspended)

    Note over Target,API: Immediate next request by blocked user
    Target->>API: Any API Request with existing token
    API->>Redis: Cache miss (invalidated)
    API->>Mongo: Fetch user -> status: BLOCKED
    API-->>Target: 403 Forbidden (USER_BLOCKED)
```

---

## 4. DPDP Account Deletion Flow (`DELETE /v1/me`)

Under India's Digital Personal Data Protection (DPDP) Act, users can request account deletion. TurfHub enforces business obligation checks:

```mermaid
flowchart TD
    Req["User Calls DELETE /v1/me"] --> CheckTenant{"Does user own an ACTIVE turf?"}
    CheckTenant -- Yes --> ErrTenant["409 Conflict: ACTIVE_TENANT_OWNER<br/>(Must transfer ownership or close venue first)"]
    CheckTenant -- No --> CheckBookings{"Does user have upcoming confirmed bookings?"}
    CheckBookings -- Yes --> ErrBookings["409 Conflict: UPCOMING_BOOKINGS_EXIST<br/>(Must cancel or complete bookings first)"]
    CheckBookings -- No --> SoftDelete["Soft Delete User:<br/>deletedAt = now<br/>status = BLOCKED<br/>fcmTokens = empty"]
    SoftDelete --> RevokeTokens["Revoke Firebase Refresh Tokens"]
    RevokeTokens --> InvalCache["Invalidate Redis Cache"]
    InvalCache --> Audit["Record USER_DELETION_REQUESTED Audit Log"]
    Audit --> AnonymizeJob["Schedule BullMQ Job for PII Anonymization<br/>(Retention Period: 30 days)"]
    AnonymizeJob --> Resp["200 OK: Scheduled for Deletion"]
```

---

## 5. Security & Isolation Invariants

1. **Client Role Non-Tampering**:
   - `roles`, `memberships`, `status`, and `deletedAt` are never settable by clients.
   - `PATCH /v1/me` strictly whitelists `name`, `avatarUrl`, `preferredSports`, and `preferredCity`. Any attempt to pass `roles` or `isAdmin` results in a `400 Bad Request (VALIDATION_FAILED)`.
2. **Multi-Tenant Header Non-Trust**:
   - `X-Tenant-Id` only acts as a selector between memberships the authenticated user already holds. Supplying a `tenantId` belonging to another venue returns `403 Forbidden (INVALID_TENANT_ACCESS)`.
3. **Auditability**:
   - All role modifications, suspensions, deletions, and mass logouts are permanently logged in the `audit_logs` collection with actor IP and User-Agent.
