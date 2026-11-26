# TurfHub Player Experience & Journey Flows

This document details the player-facing user flows implemented in `apps/web`.

---

## 1. Discovery & Search Flow

### 1.1 Home & Hero Search (`/`)
- **City & Sport Filter Bar**: Players select from active cities (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Chennai, Pune, Kolkata) and major sports (Football, Cricket, Badminton, Tennis, Basketball, Pickleball, Swimming).
- **Near Me Geolocation**:
  - Uses browser `navigator.geolocation.getCurrentPosition`.
  - **Privacy Rule**: Coordinated latitude and longitude are rounded to 2 decimal places (~1.1 km precision) before query calculation to preserve player privacy.
  - Stored in `sessionStorage` (`turfhub_coords`). The URL retains only `near=1` (zero exact GPS coordinates in query strings or web telemetry).
- **Curated Rails**:
  - Popular Near You
  - Top Rated Arenas
  - New Turf Openings

### 1.2 Venue Catalog & Search (`/venues`)
- **Query Debouncing**: 300ms debounce on search queries.
- **Client-Side Sorters**:
  - Nearest First (when geolocation is permitted)
  - Price: Low to High (based on `startingPricePaise`)
  - Price: High to Low
  - Highest Rated (`averageRating`)
- **Amenity Filters**: Floodlights, parking, changing rooms, clean washrooms, filtered drinking water, CCTV security, equipment rental, cafeteria.
- **Max Price Slider**: In ₹ (multiplied by 100 for paise comparison).

### 1.3 SEO City & Sport Landing Pages (`/turf/[city]` and `/turf/[city]/[sport]`)
- **Indexability Guard**: `MIN_INDEXABLE_VENUES = 3`. If a city or sport has fewer than 3 venues, the page dynamically injects `<meta name="robots" content="noindex, follow" />` to protect domain authority from thin content penalties.
- **JSON-LD Schema**:
  - `ItemList` schema with ranked venue listings.
  - `BreadcrumbList` schema connecting Home > City > Sport.

---

## 2. Venue Details & Availability Flow (`/venues/[slug]`)

### 2.1 Venue Showcase
- **Header**: Verified arena badge, opening hours, directions link via Google Maps, review score with quick jump to reviews section, Web Share API (`navigator.share`).
- **Media Lightbox**: Image gallery with keyboard navigation (Esc to close, Left/Right arrows to flip).
- **Grounds & Pitches**: Displays all pitches, sport surfaces (FIFA Pro Artificial Turf, Box Cricket Turf, etc.), and dimensions.
- **Plain-Language Cancellation Policy**: Tiers displayed clearly (e.g. 100% refund up to 24h before, 50% refund up to 12h before, no refund thereafter).
- **Sticky Mobile Booking Bar**: Renders venue name and lowest starting price with a 1-click scroll button to the booking calendar.

### 2.2 Availability Grid & Slot Selection (`AvailabilitySelector`)
- **14-Day Horizontal Date Strip**: Displays day name, day of month, month name with single-click selection.
- **Time Buckets**: Morning (05:00 - 12:00), Afternoon (12:00 - 16:00), Evening (16:00 - 20:00), Night (20:00 - 04:00).
- **Contiguity Enforcement**:
  - Maximum 6 slots can be reserved in a single booking.
  - Selected slots must form a contiguous time window without time gaps.
  - If a player clicks a non-contiguous slot, the selection automatically pivots to the newly clicked slot with an explanatory toast notification.
- **Live SSE / 15-Second Background Polling**:
  - Background polling keeps slot statuses current.
  - If another player claims a slot that is currently selected, it is automatically deselected with an alert.
- **300ms Debounced `/quote` API**:
  - Every change in selected slots triggers a debounced quote request.
  - The client displays the exact subtotal, discount, and `totalPaise` calculated by the backend.
- **Coupon Validation**:
  - Public endpoint `POST /v1/coupons/validate`.
  - Immediate feedback with applied discount.
- **Pending Booking Resume Banner**:
  - If the player already has a `PENDING_PAYMENT` booking, an alert banner with a direct resume link prevents accidental double reservations.
- **WhatsApp Direct Updates**:
  - Explicit consent checkbox (default unchecked) with explanatory note.

---

## 3. Booking Hold & Checkout Flow (`/checkout/[bookingId]`)

### 3.1 Idempotency & Holding
- **Client Idempotency Key**: Generated per booking intent and stored in `sessionStorage` (`idemp_book-{uid}-{groundId}-{slots}`). Reused on retry.
- **Expected Total Guard**: The client passes `expectedTotalPaise` to `POST /v1/bookings`. If pricing changed between slot selection and hold creation, the backend responds with `409 Conflict` (`PRICE_CHANGED`), and the client prompts the player to review the updated amount.
- **Server Clock Skew Compensation**:
  - Calculates offset between client system time and server `Date` header.
  - Hold timer (`CountdownTimer`) counts down accurately toward `holdExpiresAt - clockSkewMs`.

### 3.2 State Machine
The checkout screen manages the following explicit states:
```mermaid
stateDiagram-v2
    [*] --> READY: Slot Held (10m)
    READY --> PAYING: Launch Gateway
    PAYING --> VERIFYING: Modal Dismissed / App Switch / Sync
    VERIFYING --> CONFIRMED: Verified via Webhook / Sync
    PAYING --> FAILED: Payment Failed / Rejected
    READY --> EXPIRED: 00:00 Timer Reached
    VERIFYING --> NEEDS_REVIEW: Webhook Delayed (>2m)
    VERIFYING --> FAILED: Late Payment Refunded
```

### 3.3 Gateway Integration
- **MOCK Gateway Dev Panel**: Visible when `RAZORPAY_MODE=mock`. Allows simulating Instant Success, Payment Failure, 00:00 Expiry, Late Payment Refund, and Payment Mismatch.
- **Razorpay Standard Checkout**:
  - Lazy-loads `https://checkout.razorpay.com/v1/checkout.js`.
  - **In-App Browser Mode**: Automatically detected via User-Agent (`FBAN`, `FBAV`, `Instagram`, `WhatsApp`, etc.). Uses `options.redirect = true` with `options.callback_url` to survive app switching to UPI apps (Google Pay, PhonePe, Paytm).
  - **Standard Browser Mode**: Uses modal popup with `options.handler` and `options.modal.ondismiss`.
  - Submits signature verification to `POST /v1/bookings/:id/sync-payment`.

---

## 4. Confirmation Pass & Post-Booking

### 4.1 Digital Pass (`BookingPass`)
- **Signed QR Code**: Rendered client-side onto an HTML5 `<canvas>` using `qrcode`.
- **Brightness Mode Toggle**: Temporarily maximizes contrast for easy gate scanning under outdoor daylight conditions.
- **One-Click Booking Code Copy**: Copies `#TH-XXXXXX` to clipboard.
- **Apple / Google Calendar (`.ics`)**:
  - Generated client-side using `data:text/calendar;charset=utf8`.
  - Emits timestamps in UTC format with Asia/Kolkata timezone mapping.
  - Full support for UTF-8 Devanagari text in summary and description.
- **Print / PDF Receipt**:
  - Clean `@media print` stylesheet removing headers, navbars, and buttons, formatting an official GST-compliant tax receipt.

---

## 5. Booking Management & Cancellation (`/me/bookings`)

### 5.1 Categorization
- **Upcoming**: Future confirmed bookings and pending reservations.
- **Completed**: Past played matches eligible for reviews.
- **Cancelled**: Cancelled and expired holds with refund status.

### 5.2 Two-Step Cancellation Dialog (`CancelBookingDialog`)
1. **Preview Step**: Fetches `GET /v1/bookings/:id/refund-preview` displaying exact cancellation fee and `refundPaise`.
2. **Confirm Step**: Calls `POST /v1/bookings/:id/cancel` passing `expectedRefundPaise`.
- **Race Condition Guard**: If the player crosses into a lower refund tier between opening the dialog and confirming, the server rejects with `409 REFUND_CHANGED`. The modal refreshes the preview and asks for re-confirmation.

---

## 6. Player Reviews (`/me/reviews` & `ReviewModal`)
- **Eligibility**: Verified players who completed a match.
- **Star Rating**: 1 to 5 stars with reactive emoji labels.
- **Photo Uploads**:
  - Max 5 photos.
  - Uploaded directly to S3/Cloud Storage via `POST /v1/storage/presigned-upload`.
  - Zero raw image payloads sent through API gateway.
- **24-Hour Edit Window**: Players can edit or update their review within 24 hours of submission.
- **Owner Replies**: Displays responses from venue owners indented below the review.

---

## 7. Profile, Preferences & DPDP Compliance (`/me/settings`)

### 7.1 Profile & Sports
- Name, preferred city, favorite sport chips.

### 7.2 Communication Preferences Matrix
- Multi-channel notification controls: In-App, Push, WhatsApp, SMS, Email.
- **Safety Invariant**: At least one channel must remain enabled for booking status updates. Players cannot accidentally disable all communication channels.
- WhatsApp marketing and match day reminder toggles.

### 7.3 DPDP Act 2023 Compliance
- **Right to Portability (`POST /v1/users/me/export-data`)**: Downloads a comprehensive JSON file (`turfhub-data-export.json`) containing profile, booking history, reviews, and preferences.
- **Right to Erasure (`DELETE /v1/users/me/delete-account`)**:
  - Refuses deletion with clear explanations if the user has active upcoming bookings or uncollected funds.
  - Schedules account for permanent anonymization upon verification.
- **Device Security (`POST /v1/users/me/revoke-sessions`)**: Revokes all active refresh tokens across web and mobile sessions.
