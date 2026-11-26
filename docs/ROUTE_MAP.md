# TurfHub Route & Shell Inventory

## Route Matrix

| Route | Route Group | Rendering | Auth Gate | SEO Indexing | Owner Prompt | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/` | `(public)` | SSR | Public | Index (`priority 1.0`) | Prompt 13 | Home landing & city turf discovery |
| `/venues` | `(public)` | SSR | Public | Index (`priority 0.9`) | Prompt 13 | Search & ground filter catalog |
| `/venues/[slug]` | `(public)` | SSR | Public | Index (`priority 0.8`) | Prompt 13 | Ground details, court list & slot booking grid |
| `/turf/[city]` | `(public)` | SSR | Public | Conditional Index (`min 3 venues`) | Prompt 13 | City landing page with ItemList JSON-LD |
| `/turf/[city]/[sport]` | `(public)` | SSR | Public | Conditional Index (`min 3 venues`) | Prompt 13 | City sport landing page with BreadcrumbList JSON-LD |
| `/checkout/[bookingId]` | `(public)` | Client | Public / Player | Noindex | Prompt 13 | Slot hold checkout & Razorpay payment flow |
| `/for-owners` | `(public)` | SSR | Public | Index (`priority 0.7`) | Prompt 13/14 | Pitch for turf venue owners with 2.5% fee disclosure |
| `/about` | `(public)` | Static | Public | Index (`priority 0.5`) | Prompt 13 | About TurfHub company & vision |
| `/contact` | `(public)` | Static | Public | Index (`priority 0.5`) | Prompt 13 | Contact info & Grievance Officer |
| `/terms` | `(public)` | Static | Public | Index (`priority 0.5`) | Prompt 13 | Terms of Service agreement |
| `/privacy` | `(public)` | Static | Public | Index (`priority 0.5`) | Prompt 13 | Privacy policy (DPDP Act, 2023) |
| `/refund-policy`| `(public)` | Static | Public | Index (`priority 0.5`) | Prompt 13 | Cancellation & refund policy |
| `/help` | `(public)` | Static | Public | Index (`priority 0.6`) | Prompt 13 | FAQs & support guide |
| `/login` | `(auth)` | Client | Public | Noindex | Prompt 12 | Phone OTP & Google sign-in screen |
| `/me` | `me` | Client | RequireAuth | Noindex | Prompt 13 | Player root redirect |
| `/me/bookings` | `me` | Client | RequireAuth | Noindex | Prompt 13 | Player booking passes & history |
| `/me/bookings/[id]` | `me` | Client | RequireAuth | Noindex | Prompt 13 | Individual entry QR pass & cancellation |
| `/me/reviews` | `me` | Client | RequireAuth | Noindex | Prompt 13 | Player review history |
| `/me/notifications` | `me` | Client | RequireAuth | Noindex | Prompt 13 | In-app notification inbox |
| `/me/settings` | `me` | Client | RequireAuth | Noindex | Prompt 13 | Player profile & communication preferences |
| `/owner` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Owner dashboard metrics & quick actions |
| `/owner/onboarding` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Business entity KYC & Razorpay Route linkage |
| `/owner/venues` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Venue & ground court configurations |
| `/owner/venues/[id]` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Venue edit & court photo management |
| `/owner/calendar` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Real-time multi-court slot grid & walk-in bookings |
| `/owner/bookings` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Bookings list & filter table |
| `/owner/bookings/[id]`| `owner` | Client | RequireAuth | Noindex | Prompt 14 | Booking inspection & check-in QR scanner |
| `/owner/pricing` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Hourly pricing, weekend & peak night surcharges |
| `/owner/coupons` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Promotional discount coupon creation |
| `/owner/customers` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Customer directory & match frequency |
| `/owner/reviews` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Customer reviews & owner replies |
| `/owner/reports` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Revenue & occupancy analytics charts |
| `/owner/payouts` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Route transfers, holds & ledger statements |
| `/owner/staff` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Staff invitations & role management |
| `/owner/settings` | `owner` | Client | RequireAuth | Noindex | Prompt 14 | Tenant settings & bank account info |
| `/admin` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Super-admin dashboard KPIs |
| `/admin/approvals` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Dual-custody Maker-Checker queue & high-risk authorization |
| `/admin/finance` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Finance dashboard & daily automated bank reconciliation ledger |
| `/admin/tenants` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Tenant moderation & KYC approval queue |
| `/admin/tenants/[id]` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Tenant KYC verification dossier & ephemeral document viewer |
| `/admin/venues` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Venue listings moderation |
| `/admin/bookings` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Global bookings inspection |
| `/admin/bookings/[id]`| `admin` | Client | RequireRole | Noindex | Prompt 15 | Booking case file & double-entry ledger inspector |
| `/admin/payments` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Razorpay payments & reconciliation tools |
| `/admin/transfers` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Split transfers & manual hold releases |
| `/admin/reviews` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Reviews moderation & dispute resolution |
| `/admin/users` | `admin` | Client | RequireRole | Noindex | Prompt 15 | User & administrator directory with RBAC assignment |
| `/admin/coupons` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Marketplace promotional coupons & discount caps |
| `/admin/notifications`| `admin` | Client | RequireRole | Noindex | Prompt 15 | WhatsApp & FCM delivery monitor |
| `/admin/health` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Infrastructure health & Prometheus metrics |
| `/admin/audit` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Immutable security audit trail |
| `/admin/settings` | `admin` | Client | RequireRole | Noindex | Prompt 15 | Global commission & feature flags |
| `/maintenance` | `system` | Static | Public | Noindex | Platform | Scheduled maintenance page |
| `/dev/ui` | `dev` | Client | Public (Dev) | Noindex | Prompt 12 | Living Design System Gallery |
