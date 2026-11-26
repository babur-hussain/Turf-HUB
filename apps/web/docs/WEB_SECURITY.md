# TurfHub Web Security Architecture

## Overview
`apps/web` implements defense-in-depth protections aligning with **OWASP Top 10 for Web Applications** and Indian regulatory mandates including the **Digital Personal Data Protection (DPDP) Act, 2023**.

## 1. Content Security Policy (CSP) & Cryptographic Nonces
Every request passing through `src/middleware.ts` generates a cryptographically random nonce (`crypto.randomUUID()`) injected into the CSP header and passed down through the request pipeline.

### Directives:
- **`default-src 'self'`**: Restricts all resource fetching to same-origin by default.
- **`script-src 'self' 'nonce-{NONCE}' https://checkout.razorpay.com https://apis.google.com https://www.google.com https://www.gstatic.com`**:
  - Eliminates inline script execution vulnerabilities (XSS).
  - Explicitly whitelists the Razorpay Checkout standard library and Google Firebase authentication.
- **`frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://*.firebaseapp.com https://www.google.com`**:
  - Restricts iframes to Razorpay 3D Secure OTP authentication and Google OAuth popups.
- **`frame-ancestors 'none'`**:
  - Prevents clickjacking attacks by forbidding embedding TurfHub inside foreign iframes.
- **`connect-src 'self' ${API_URL} https://*.razorpay.com https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com`**:
  - Restricts fetch/XHR and WebSocket endpoints strictly to trusted API and auth origins.
- **`object-src 'none'`**:
  - Disables plugins (Flash, Java, Silverlight).

## 2. Token Security & Storage Guidelines
- **Strict Rule 2**: No authentication tokens or sensitive customer PII are ever stored in `localStorage` or custom client cookies.
- Firebase Auth SDK maintains short-lived tokens in memory, refreshing them via secure Google OAuth infrastructure.
- Automated ESLint rules (`.eslintrc.json`) actively block code containing `localStorage.setItem` for auth credentials.

## 3. Open Redirect Protection
- Handled centrally via `src/lib/auth/safe-redirect.ts`:
  - Enforces that redirect query parameters (`?next=`) must begin with a single `/`.
  - Rejects protocol-relative URLs (`//evil.com`), backslashes (`/\evil.com`), and pseudo-protocols (`javascript:`, `data:`).
  - Verified by 7 test scenarios in `src/test/safe-redirect.spec.ts`.

## 4. DPDP Act (2023) Compliance
- Consent Banner (`ConsentBanner.tsx`) gives users clear choice regarding non-essential tracking cookies.
- Analytics tracker (`analytics.ts`) checks for explicit user opt-in (`turfhub_dpdp_consent=granted`) before firing any telemetry.
- No personal player phone numbers or banking credentials are logged in analytics events.
