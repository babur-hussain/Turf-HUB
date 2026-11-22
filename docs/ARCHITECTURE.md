# TurfHub System Architecture

TurfHub is a high-performance, multi-tenant sports turf booking and facility management platform designed specifically for the Indian sports recreation ecosystem.

---

## 1. High-Level Architecture Overview

TurfHub operates on a decoupled client-server architecture organized within a modern monorepo:

```mermaid
flowchart TD
    subgraph Clients
        P[Player Web: Next.js]
        O[Owner Dashboard: Next.js /owner]
        A[Admin Dashboard: Next.js /admin]
        M[Mobile App: Expo iOS/Android]
    end

    subgraph Edge & Ingress
        NGINX[Nginx Reverse Proxy / SSL]
    end

    subgraph Backend Services
        API[NestJS API Server: apps/api]
    end

    subgraph Data & Messaging
        MONGO[(MongoDB 7.0 Replica Set)]
        REDIS[(Redis 7 BullMQ & Cache)]
        FIREBASE[Firebase Auth & FCM]
        RAZORPAY[Razorpay Route Payments]
        S3[AWS S3 File Storage]
    end

    Clients -->|HTTPS REST| NGINX
    NGINX -->|Reverse Proxy /v1| API
    API -->|Read/Write Multi-Tenant| MONGO
    API -->|Queue & Rate-Limit| REDIS
    API -->|Token Verification & Push| FIREBASE
    API -->|Split Transfers & Webhooks| RAZORPAY
    API -->|Presigned URLs| S3
```

---

## 2. Multi-Tenancy Architecture

### 2.1 Logical Isolation via `tenantId`

- TurfHub adopts a **pooled database with partitioned collections** strategy.
- Every tenant-owned document (venues, courts, slots, bookings, staff, pricing rules) contains a mandatory `tenantId` field.
- **Tenant Context Resolution**:
  - The `tenantId` is **never** accepted from untrusted request bodies or query parameters.
  - In authenticated requests, the user's JWT contains their verified user ID and linked `tenantId`.
  - The `TenantGuard` and `TenantInterceptor` inject this verified `tenantId` into request-scoped execution contexts.
- **Tenant-Scoped Repository**:
  - All database queries for tenant data pass through a `TenantScopedRepository<T>`.
  - This repository automatically injects `{ tenantId: context.tenantId }` into all Mongoose filters (`find`, `findOne`, `updateOne`, `deleteMany`, etc.), guaranteeing zero risk of cross-tenant data leakage.

---

## 3. Financial & Payment Engine

### 3.1 Integer Paise Standard

- To prevent IEEE 754 floating-point inaccuracies, **all amounts across the platform are stored and computed in integer paise** (1 Rupee = 100 Paise).
- Database schemas store monetary fields as integers (`amountPaise`, `platformFeePaise`, `settlementPaise`).
- Conversion helper functions (`rupeesToPaise`, `paiseToRupees`) ensure safe, lossless transformations at IO boundaries.

### 3.2 Commission & Razorpay Route Split

- The platform takes a configurable commission stored in basis points (`commissionBps`, default `250` for 2.5%).
- **Settlement Formula**:
  $$\text{Platform Fee (Paise)} = \text{round}\left( \frac{\text{Total Booking Amount (Paise)} \times \text{commissionBps}}{10000} \right)$$
  $$\text{Turf Owner Settlement (Paise)} = \text{Total Booking Amount (Paise)} - \text{Platform Fee (Paise)}$$
- Turf owners connect their Razorpay linked account during onboarding.
- Using **Razorpay Route**, the platform captures the customer payment and automatically initiates a split transfer:
  - TurfHub platform receives the 2.5% fee.
  - Turf owner receives 97.5% net settlement directly into their bank account.

### 3.3 Idempotency & Webhook Verification

- Booking initiation endpoints mandate an `Idempotency-Key` header.
- Booking and payment confirmations are **never** trusted from client redirects or callbacks.
- State changes to `CONFIRMED` or `REFUNDED` occur exclusively in response to cryptographically verified, idempotent Razorpay webhook signatures (`X-Razorpay-Signature`).

---

## 4. Slot Availability & Concurrency Control

Turf slot booking is subject to high concurrency during peak demand hours.

- Court availability is modeled with discrete time slots (e.g., 60-minute windows).
- Booking transitions use **MongoDB Multi-Document ACID Transactions**:
  1. Acquire session.
  2. Read slot availability with lock or check atomic status.
  3. Create pending booking with TTL (e.g., 10 minutes to pay).
  4. Commit transaction atomically.
- If payment succeeds, slot status transitions to `BOOKED`.
- If payment expires or is cancelled, BullMQ delayed job releases the slot back to `AVAILABLE`.

---

## 5. Technology Stack Decisions

| Layer                | Technology                    | Rationale                                                                                                                                                                                   |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monorepo**         | pnpm + Turborepo              | Fast, space-efficient workspace linking, shared dependency resolution, incremental build caching.                                                                                           |
| **Backend API**      | NestJS 10 + TypeScript strict | Robust modular architecture, built-in dependency injection, native OpenAPI/Swagger support.                                                                                                 |
| **Primary Database** | MongoDB 7.0 Replica Set       | Document flexibility for nested turf facilities, geospatial indexing for venue discovery, ACID transaction support.                                                                         |
| **Cache & Queues**   | Redis 7 + BullMQ              | Low-latency rate limiting, real-time lock management, asynchronous worker queues for notifications and payouts.                                                                             |
| **Auth & Push**      | Firebase Admin & Client SDKs  | Seamless phone OTP and Google/Apple login for Indian consumer base, Firebase Cloud Messaging (FCM) for push notifications. MongoDB remains single source of truth for all application data. |
| **Web Frontend**     | Next.js 14+ (App Router)      | High SEO performance for public turf listings, route groups for `(player)`, `(owner)`, and `(admin)`, Tailwind CSS + shadcn/ui.                                                             |
| **Mobile App**       | Expo (React Native)           | Single cross-platform codebase for iOS and Android, New Architecture support, file-based routing with Expo Router.                                                                          |
| **Infrastructure**   | Docker + Nginx on AWS EC2     | Production-ready containerization, reverse proxying, SSL termination, and horizontal scalability.                                                                                           |
