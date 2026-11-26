# TurfHub Mobile Release Runbook & EAS Build Guide

This document details the build profiles, credential management, OTA update policy, and submission procedures for TurfHub's mobile applications: **TurfHub Player** (`apps/player-app`) and **TurfHub Partner** (`apps/owner-app`).

---

## 1. Monorepo & EAS Overview

Both mobile applications are built using Expo SDK 51 with Expo Router v3, sharing:
- `@turfhub/design-tokens`: Single source of truth for mobile and web themes.
- `@turfhub/mobile-core`: UI primitives, auth, secure storage, zero-PII telemetry, and TanStack Query offline cache.

### Pinned Tooling
- **Node.js**: `20.18.0`
- **pnpm**: `9.12.0`
- **EAS CLI**: `>= 12.0.0`
- **Expo SDK**: `~51.0.38`

---

## 2. Security & Credentials Policy

> [!CAUTION]
> NEVER commit real keystores, provisioning profiles, service accounts, or `google-services.json` / `GoogleService-Info.plist` to version control.

### EAS Secret Injection
All secrets and production credentials must be set through EAS CLI or the Expo Dashboard:
```bash
# Set backend URLs per environment
eas secret:create --scope project --name EXPO_PUBLIC_API_URL --value "https://api.turfhub.in" --type string

# Set Sentry DSN
eas secret:create --scope project --name EXPO_PUBLIC_SENTRY_DSN --value "https://xxx@sentry.io/xxx" --type string

# Android Firebase configuration file (upload local file to EAS file secret)
eas secret:create --scope project --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json

# iOS Firebase configuration file
eas secret:create --scope project --name GOOGLE_SERVICE_INFO_PLIST --type file --value ./GoogleService-Info.plist
```

---

## 3. EAS Build Profiles

Defined in `apps/player-app/eas.json` and `apps/owner-app/eas.json`:

| Profile | Channel | Build Type | Target Distribution | Backend API |
| :--- | :--- | :--- | :--- | :--- |
| `development` | `development` | APK / iOS Sim | Internal Devs | Local (`10.0.2.2:3000`) |
| `preview` | `preview` | APK / TestFlight | Internal QA / Staging | Staging (`api.staging.turfhub.in`) |
| `production` | `production` | AAB / App Store | Google Play / App Store | Production (`api.turfhub.in`) |

### Commands to Run Builds (Executed by Project Owner)
```bash
# Player App Preview Build
cd apps/player-app
eas build --profile preview --platform all

# Owner App Production Build
cd apps/owner-app
eas build --profile production --platform all
```

---

## 4. OTA Update Policy (EAS Update)

TurfHub uses Expo Application Services (EAS) Update for critical JS-layer hotfixes and UI enhancements without requiring full store review.

### Runtime Version Policy
- Configured using `"policy": "sdkVersion"` (or `"fingerprint"`).
- JS-only updates apply cleanly within the same native runtime version.
- When native modules change (e.g., adding a native SDK), a full native store build must be cut.

### Channels
- `preview`: Automatically linked to preview builds.
- `production`: Linked to production store builds.

### Publishing an Over-The-Air Update
```bash
# Publish JS hotfix to production channel
eas update --branch production --message "Fix slot card badge alignment on small screens"
```

### Emergency OTA Rollback Runbook
If an OTA update introduces a regression:
1. Re-publish the known good commit or previous release branch:
   ```bash
   git checkout tags/v1.0.0
   eas update --branch production --message "EMERGENCY ROLLBACK to v1.0.0"
   ```
2. Or republish the previous update via EAS CLI:
   ```bash
   eas update:republish --group <good-update-group-id>
   ```
3. If the native layer is affected, trigger server-side **UpdateGate** enforcement:
   - Update `minSupportedVersion` in backend config (`GET /meta/config`).
   - The app will display a non-dismissible modal directing the user to Google Play / App Store.

---

## 5. Store Submission Checklist

### Android (Google Play Console)
- [ ] Upload `.aab` from `eas build --profile production --platform android`.
- [ ] Verify `minSdkVersion` is 24 and `targetSdkVersion` is 34+.
- [ ] Complete Data Safety form:
  - Phone number collected for account login & ticket delivery.
  - Zero financial data stored on device.
  - No location tracking in background.
- [ ] Submit app for Closed Testing track before Open Testing / Production.

### iOS (Apple App Store Connect)
- [ ] Build submitted directly via `eas submit --platform ios`.
- [ ] Verify App Privacy nutrition label matches Zero-PII telemetry policy.
- [ ] Confirm camera usage justification in Info.plist (`NSCameraUsageDescription`).
- [ ] Release through TestFlight internal group before submitting for App Review.
