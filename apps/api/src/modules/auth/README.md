# Auth Module

## Purpose & Scope

Handles authentication, identity verification, and role authorization for TurfHub users:

- Firebase ID token verification (Phone OTP, Google, Apple sign-in).
- Issues session tokens or syncs Firebase identity with MongoDB user records.
- Role-based Access Control (RBAC): `SUPER_ADMIN`, `TENANT_OWNER`, `TENANT_STAFF`, `PLAYER`.

## Key Dependencies

- `FirebaseAdminService`
- `@turfhub/shared`
