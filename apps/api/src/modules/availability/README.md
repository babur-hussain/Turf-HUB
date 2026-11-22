# Availability Module

## Purpose & Scope

Calculates and coordinates real-time court availability:

- Dynamic slot grid generation based on court operating hours.
- Conflict detection and concurrent slot locking (using Redis locks + MongoDB atomic transactions).
- Temporary slot hold during checkout (10-minute hold window).
