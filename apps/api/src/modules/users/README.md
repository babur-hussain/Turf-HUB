# Users Module

## Purpose & Scope

Manages customer (player) and facility staff profiles:

- Profile management (name, phone, email, avatar).
- Favorite turfs and preferences.
- Staff role assignment within a specific turf facility.

## Tenant Isolation

- Player users are global.
- Turf staff and managers are bound to specific `tenantId`s.
