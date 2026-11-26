# TurfHub Web Frontend Architecture

## Executive Summary
`apps/web` is the primary web application for the TurfHub platform, delivering experiences for three primary user personas:
1. **Sports Players**: Ground discovery, interactive slot availability grid, instant booking with Razorpay UPI/cards, entry passes, and match reviews.
2. **Turf Owners & Managers**: Turf onboarding, slot grid calendar, pricing rules, promo coupons, customer directory, split payout statements, and staff access.
3. **Super Administrators**: Platform-wide monitoring, KYC approvals, venue moderation, reconciliation tools, and audit logs.

---

## Technical Stack
| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, RSC) | 14.2.18 | Hybrid server-rendered public pages & client app areas |
| **Language** | TypeScript Strict | 5.6.x | Strict type safety across all components and API schemas |
| **Styling** | Tailwind CSS | 3.4.x | Tokenized CSS variables, responsive design, dark mode |
| **Component Primitives** | Radix UI (shadcn inspired) | Latest | Accessible, unstyled primitives with keyboard navigation |
| **Data Fetching & Caching** | TanStack Query | 5.59.x | Stale-while-revalidate, query key factories, optimistic UI |
| **Form Management** | react-hook-form + zod | Latest | Validated forms reusing Zod schemas from `@turfhub/shared` |
| **Authentication** | Firebase Web SDK (Modular) | 10.14.x | Phone SMS OTP, Google OAuth, in-memory token refresh |
| **Internationalization** | next-intl | 3.22.x | English (`en`) and Hindi (`hi`) with 100% key parity |
| **Date & Timezone** | date-fns & date-fns-tz | Latest | Venue-aware timezone formatting (`Asia/Kolkata` default) |
| **Unit Testing** | Vitest + React Testing Library | 2.1.x | Fast component and logic tests, mathematical WCAG AA contrast check |
| **E2E & Accessibility** | Playwright + axe-core | Latest | Browser automation and automated WCAG 2.1 AA audits |
| **Application Monitoring** | Sentry Next.js SDK | 8.34.x | Production error boundaries and tracing |

---

## Directory Architecture
```
apps/web/src/
├── app/                        # Next.js App Router root
│   ├── (auth)/login/           # Sign-in screen (Phone OTP, Google)
│   ├── (public)/               # Server-rendered public marketing and ground discovery
│   │   ├── page.tsx            # Home page (/)
│   │   ├── venues/             # Ground discovery & search (/venues)
│   │   │   └── [slug]/         # Ground detail & slot grid (/venues/[slug])
│   │   ├── for-owners/         # Turf owner landing page (/for-owners)
│   │   ├── about/              # About Us (/about)
│   │   ├── contact/            # Support & Grievance Officer (/contact)
│   │   ├── terms/              # Terms of Service (/terms)
│   │   ├── privacy/            # Privacy Policy (DPDP Act) (/privacy)
│   │   ├── refund-policy/      # Cancellation & Refund Policy (/refund-policy)
│   │   └── help/               # FAQs & Help Center (/help)
│   ├── me/                     # Player Dashboard (/me/* - noindex, RequireAuth)
│   │   ├── bookings/           # Booking history & active passes
│   │   ├── reviews/            # Submitted reviews
│   │   ├── notifications/      # Notifications inbox
│   │   └── settings/           # Profile & phone settings
│   ├── owner/                  # Owner Dashboard (/owner/* - noindex, RequireAuth)
│   │   ├── onboarding/         # KYC & Razorpay Route linkage
│   │   ├── venues/             # Venue & ground courts management
│   │   ├── calendar/           # Interactive slot grid & walk-in bookings
│   │   ├── bookings/           # Bookings management
│   │   ├── pricing/            # Hourly pricing & peak hour rules
│   │   ├── coupons/            # Promotional discount codes
│   │   ├── customers/          # Customer retention directory
│   │   ├── reviews/            # Review responses & ratings
│   │   ├── reports/            # Occupancy & revenue analytics
│   │   ├── payouts/            # Split transfers, holds & ledger statements
│   │   ├── staff/              # Staff invitations & role-based permissions
│   │   └── settings/           # Business profile & banking details
│   ├── admin/                  # Super-Admin Console (/admin/* - noindex, RequireRole)
│   │   ├── tenants/            # Tenant onboarding & KYC approvals
│   │   ├── venues/             # Venue approvals & moderation
│   │   ├── bookings/           # Global bookings inspection
│   │   ├── payments/           # Razorpay payments & reconciliation
│   │   ├── transfers/          # Route transfers & hold releases
│   │   ├── reviews/            # Reviews moderation
│   │   ├── notifications/      # Notification delivery tracking
│   │   ├── health/             # System health & queue metrics
│   │   ├── audit/              # Immutable audit trail
│   │   └── settings/           # Platform fee & commission configuration
│   ├── dev/ui/                 # Dev-only design system gallery (404 in production)
│   ├── api/                    # API routes
│   │   ├── health/             # Liveness/readiness container healthcheck
│   │   └── og/                 # Dynamic Open Graph image generation
│   ├── layout.tsx              # Root HTML layout with providers and skip-to-content
│   ├── error.tsx               # Client error boundary
│   ├── global-error.tsx        # Root critical error boundary
│   ├── loading.tsx             # Global loading spinner
│   ├── not-found.tsx           # Accessible 404 page
│   ├── robots.ts               # Robots.txt generator
│   └── sitemap.ts              # Sitemap.xml generator
├── components/
│   ├── ui/                     # Accessible primitives (Button, Input, Dialog, etc.)
│   ├── common/                 # Composite components (MoneyText, DateTimeText, CountdownTimer)
│   ├── auth/                   # LoginForm, LoginDialog
│   ├── layout/                 # PublicHeader, PublicFooter, UserNav, ThemeToggle
│   └── providers/              # AppProviders (React Query, Auth, Themes, Sonner)
├── config/                     # Route definitions, brand tokens
├── lib/
│   ├── api/                    # Browser and server API client instances
│   ├── auth/                   # AuthContext, RequireAuth, safe-redirect
│   ├── format.ts               # formatPaise (integer paise), formatDateTime, timezone checks
│   ├── firebase.ts             # Firebase modular client initialization & emulator wiring
│   ├── seo.ts                  # generateSeoMetadata helper
│   ├── analytics.ts            # DPDP-compliant analytics wrapper
│   └── utils.ts                # cn (clsx + twMerge)
├── messages/                   # Translation catalogs (en.json, hi.json)
└── styles/                     # CSS variable tokens and base typography
```

---

## Core Invariants & Mandatory Rules

### Rule 1: Zero Floating-Point Money Arithmetic
All money values are treated as integer paise ($1\text{ INR} = 100\text{ paise}$).
The frontend **never** performs floating-point division or fee arithmetic.
- The component `<MoneyText amountPaise={120000} />` formats integer paise to `₹1,200` using `Intl.NumberFormat('en-IN')`.
- All prices, platform fees, taxes, and discounts displayed are verbatim values returned by the backend API.

### Rule 2: Token Storage Security
No auth tokens, refresh tokens, or bearer tokens are stored in `localStorage` or custom client cookies.
- Firebase Auth SDK maintains short-lived tokens in memory.
- Token refresh happens automatically via Firebase `getIdToken()`.
- On HTTP 401 responses, the API client attempts a single forced refresh (`getIdToken(true)`) and retries the request before redirecting to login.

### Rule 3: Server Clock Skew Compensation
In booking slot hold windows (10 minutes), client device clocks may be out of sync by several minutes.
- The API client inspects the HTTP `Date` response header from every response and computes:
  $$\text{serverClockSkewMs} = \text{serverDate.getTime()} - \text{Date.now()}$$
- `<CountdownTimer />` adds `serverClockSkewMs` to `Date.now()` so timer expiration is perfectly aligned with MongoDB TTL expiration.

---

## State Management Architecture
- **Server Data**: TanStack Query manages caching, background revalidation, query invalidation, and pagination.
- **Client Session**: `AuthContext` provides global authentication status, current tenant selection, and user profile.
- **URL State**: Next.js App Router query params (`useSearchParams`) drive search filters, pagination (`?page=2`), and date selection (`?date=2026-11-25`).
