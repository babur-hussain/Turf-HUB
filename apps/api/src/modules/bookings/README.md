# Bookings Module

## Purpose & Scope

Coordinates the player booking lifecycle:

- Accepts booking intents with mandatory `Idempotency-Key` headers.
- Enforces multi-document MongoDB ACID transactions when transitioning slot states to `PENDING`, `CONFIRMED`, `CANCELLED`.
- Handles cancellations, reschedule requests, and player booking history.
