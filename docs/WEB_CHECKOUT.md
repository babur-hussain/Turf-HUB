# Razorpay Standard Web Checkout Integration Guide

This document records the exact configuration, options, CSP directives, and mobile UX patterns for the Razorpay Web Checkout implementation in TurfHub (`apps/web`).

---

## 1. Checkout Options Matrix

TurfHub uses the official Razorpay Standard Web Checkout via `checkout.js`. The options passed to `new Razorpay(options)` include:

| Option | Type | TurfHub Value / Origin | Purpose |
| :--- | :--- | :--- | :--- |
| `key` | `string` | `process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public publishable key (`rzp_test_*` or `rzp_live_*`). |
| `amount` | `integer` | `booking.totalPaise` | Exact integer paise amount. Currency is INR only. |
| `currency` | `string` | `'INR'` | Indian Rupee only. |
| `name` | `string` | `'TurfHub'` | Display brand title in checkout header. |
| `description` | `string` | `'Slot Booking #TH-XXXXXX'` | Booking reference. |
| `order_id` | `string` | `booking.gatewayOrderId` | Pre-created Razorpay Order ID (`order_...`). |
| `prefill.name` | `string` | `user.displayName` | Prefilled customer name. |
| `prefill.contact` | `string` | `user.phoneNumber` | Prefilled phone number (E.164 without leading `+`). |
| `prefill.email` | `string` | `user.email` | Prefilled email address. |
| `theme.color` | `string` | `'#059669'` | Brand emerald green matching design system. |
| `modal.ondismiss` | `function` | Dismissal callback | Handles player closing the modal without payment. |
| `redirect` | `boolean` | `true` in in-app browsers | Forces browser redirect mode instead of popup modal. |
| `callback_url` | `string` | `/api/payments/razorpay/callback?bookingId=...` | Return URL when in redirect mode. |

---

## 2. In-App Browser & Mobile UPI App-Switching

### The Problem
When players open TurfHub inside in-app webviews (Instagram, Facebook, WhatsApp, Twitter, etc.), launching a payment that app-switches to a UPI app (Google Pay, PhonePe, Paytm, CRED) causes the underlying in-app webview process to lose JavaScript execution context or reload upon switching back. This causes dropped modal events and orphaned payments.

### The Solution: User-Agent Detection & Redirect Mode
Before launching checkout, `apps/web` checks the User-Agent:
```ts
const isInAppBrowser =
  typeof navigator !== 'undefined' &&
  /FBAN|FBAV|Instagram|WhatsApp|Line|Twitter|Snapchat|MicroMessenger/i.test(navigator.userAgent);
```

- **In Standard Browsers (Chrome, Safari, Firefox, Edge)**:
  - `options.redirect = false`
  - Uses popup modal with JavaScript `options.handler` callback.
  - On success: Calls `POST /v1/bookings/:id/sync-payment` with `razorpay_payment_id`, `razorpay_order_id`, and `razorpay_signature`.
- **In In-App Browsers**:
  - `options.redirect = true`
  - `options.callback_url = ${NEXT_PUBLIC_APP_URL}/api/payments/razorpay/callback?bookingId=${bookingId}`
  - Razorpay redirects the entire webview back to the callback route with POST parameters upon completion.

---

## 3. Content Security Policy (CSP) Directives

Razorpay checkout requires specific frame, script, and connect permissions. The CSP configuration in `apps/web/src/middleware.ts` includes:

```http
script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com https://*.firebaseapp.com;
frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com;
connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://*.firebaseio.com https://identitytoolkit.googleapis.com;
img-src 'self' data: blob: https://*.razorpay.com https://images.unsplash.com;
```

### Explanations:
- `https://checkout.razorpay.com`: Hosts `checkout.js` and checkout modal iframe.
- `https://api.razorpay.com`: Handles checkout order queries and OTP communications.
- `https://lumberjack.razorpay.com`: Razorpay telemetry and telemetry diagnostics.

---

## 4. Failure & Dismissal Handling

### 4.1 Modal Dismissal (`modal.ondismiss`)
- When the player taps the backdrop or the close button:
  - State reverts from `PAYING` to `READY`.
  - Slot hold remains active and the countdown timer continues ticking.
  - An informational toast explains: *"Checkout dismissed. Your slot hold is still active."*

### 4.2 Payment Failure (`payment.failed` event)
- Triggered on card decline, UPI timeout, or bank server rejection.
- Listener registered on instance:
  ```ts
  rzp.on('payment.failed', (response: { error: { description?: string } }) => {
    onPaymentFailed(response.error);
  });
  ```
- Displays specific error description from Razorpay and transitions checkout state to `FAILED`.
- A *"Try Again"* button allows retrying with an alternative UPI ID or card while the hold remains valid.

### 4.3 Webhook as Single Source of Truth
While the frontend executes a synchronous signature verification via `sync-payment`, **all financial ledger state transitions and booking confirmations strictly wait for the verified, idempotent Razorpay webhook (`payment.captured` / `order.paid`)**. If the client disconnects or closes the tab during payment, the backend webhook worker confirms the booking independently.
