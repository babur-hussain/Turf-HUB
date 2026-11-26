# TurfHub Mobile Performance Architecture & Benchmarks

This document defines performance budgets, measurement methodology, rendering architectures, and optimization strategies for **TurfHub Player** and **TurfHub Partner** across Android and iOS devices.

---

## 1. Key Performance Targets & Budgets

| Metric | Target (Mid-Tier Android) | Target (iOS) | Measurement Tool |
| :--- | :--- | :--- | :--- |
| **Cold Startup (TTI)** | `< 1.5s` | `< 1.2s` | Android `adb shell am start-W`, iOS Instruments |
| **Warm Startup** | `< 800ms` | `< 500ms` | Activity resume timer |
| **Scroll Frame Rate** | `60 fps` steady (0 dropped frames) | `60 / 120 fps` (ProMotion) | React Native Performance Monitor / Flipper |
| **Tab Transition Latency**| `< 100ms` | `< 80ms` | InteractionManager / Reanimated trace |
| **Download Size (AAB)** | `< 25MB` | `< 30MB` | Google Play Console / EAS Build summary |
| **Installed Size** | `< 45MB` | `< 55MB` | Device storage inspector |
| **Max Memory Usage** | `< 180MB RAM` | `< 150MB RAM` | Xcode Memory Graph / Android Studio Profiler |

---

## 2. Startup Time Optimization

### Cold Start Optimization
1. **Hermes JS Engine**: Bytecode precompilation enabled by default in Expo SDK 51. No runtime JavaScript compilation or V8 startup overhead.
2. **Minimal Root Provider Overhead**:
   - `MobileQueryProvider` instantiates TanStack Query with in-memory defaults and bootstraps offline cache asynchronously without blocking initial render.
   - SecureStore tokens are read concurrently via `Promise.allSettled` in `AuthProvider`.
3. **Lazy Route Hydration**:
   - Expo Router file-based route shells are loaded on-demand as tabs are accessed.
   - Non-critical SDKs (Sentry, Analytics, Push Channels) initialize in a post-render `useEffect` without blocking first layout.

### Warm Start Optimization
- Background app suspension keeps the React root view in memory.
- `useAppLock` resumes within `< 50ms` upon foregrounding, querying biometric hardware only after 5 minutes of inactivity.

---

## 3. 60 FPS Scrolling & List Virtualization

### List Rendering Strategy
1. **Windowing & Recycler Views**:
   - High-volume feeds (search results, 100+ match bookings, daily slot timeline) utilize `@shopify/flash-list` or virtualized lists with `estimatedItemSize`.
   - Never render unbound vertical lists inside standard `ScrollView`.
2. **Deterministic Item Keys**:
   - Never use array indices as React keys. All cards require stable database IDs (`venue.id`, `slot.id`, `booking.code`).
3. **Memoized Render Items**:
   - All list row components (`VenueCard`, `SlotItem`, `BookingCard`) are memoized using `React.memo` with custom shallow comparators.

---

## 4. Devanagari & Font Rendering Performance

1. **System Font Stacks First**:
   - Relies on system-native Devanagari glyph engines (San Francisco / Noto Sans Devanagari), eliminating multi-megabyte web font network downloads.
2. **Clipping Prevention**:
   - Devanagari line-height multiplier (`1.65` vs `1.4` Latin) is computed synchronously in `@turfhub/design-tokens` typography map.
   - No runtime re-measurement or layout thrashing occurs during language switching.

---

## 5. Network & Cache Performance

1. **Stale-While-Revalidate**:
   - Public read data (`venues`, `sports`, `cities`, `meta`) uses 5-minute stale time and 24-hour persistent disk cache.
   - App opens instantly display cached venues while background refetch updates prices.
2. **Integer Paise Integrity**:
   - All network responses transfer amounts as integer paise (`140000`).
   - Formatting into `₹1,400` is performed in zero-allocation string operations without floating-point math overhead.
3. **Server-Sent Events (SSE)**:
   - Long-lived HTTP stream for slot lock/release events avoids battery-draining short polling.
   - Automatically pauses on app background and resumes with exponential backoff on foreground.

---

## 6. Bundle Size Optimization

1. **Tree-Shaking Icons**:
   - Icons imported individually from `lucide-react-native` to ensure unused SVGs are stripped during Rollup / Metro bundling.
2. **Vector Graphics (SVG)**:
   - Sport icons, empty states, and badges rendered via `react-native-svg` paths rather than bulky PNG/JPEG bitmap assets.
3. **No Redundant Dependencies**:
   - `packages/mobile-core` shares single dependencies with root pnpm workspace.
   - Zero duplicated React Native runtime instances across monorepo packages.
