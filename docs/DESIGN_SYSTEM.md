# TurfHub Design System

## Overview
TurfHub uses a customized, high-contrast, accessibility-first design system built on **Next.js (App Router)**, **Tailwind CSS**, and **Radix UI** primitives.

## Brand Identity
- **Primary Color**: Forest Green (`#15803d` / `hsl(142.1 70.6% 29.8%)`) representing lush green turf playing fields.
- **Accent Color**: Warm Amber (`#d97706` / `hsl(37.7 92.1% 44.1%)`) representing high-energy sports and court lighting.
- **Font Stack**:
  - Latin: Inter / System Sans
  - Devanagari (Hindi): Noto Sans Devanagari
  - Line-height rule: `[lang="hi"] { line-height: 1.65; }` prevents upper/lower matra diacritic clipping.

## Core Tokens & Accessibility
- **WCAG 2.1 AA Compliance**:
  - Text contrast $\ge 4.5:1$ against backgrounds (validated mathematically in automated test suite `contrast.spec.ts`).
  - Large text and interactive control borders $\ge 3:1$.
- **Touch Targets**:
  - Minimum touch target dimension of **44x44 CSS pixels** on all interactive buttons, inputs, tabs, and toggles (`min-h-[44px]`).
- **Reduced Motion**:
  - Respects `@media (prefers-reduced-motion: reduce)` by disabling or clamping CSS transition and animation durations.
- **Focus Indicators**:
  - Visible double focus ring: `ring-2 ring-ring ring-offset-2 ring-offset-background` on keyboard navigation.

## Component Inventory

### 1. Primitives (`src/components/ui/`)
- `Button`: Primary, secondary, outline, ghost, destructive, link variants with spinner loading states.
- `Input`, `Textarea`: Accessible form inputs with touch targets and error ring styling.
- `Select`, `Checkbox`, `Switch`, `RadioGroup`: Accessible keyboard-navigable form controls powered by Radix UI.
- `Dialog`, `Sheet`: Accessible modal dialogs and bottom-sheet drawers (for mobile slot selection).
- `Popover`, `Tooltip`, `DropdownMenu`: Floating popovers and dropdowns with flip/collision detection.
- `Tabs`, `Accordion`: Expandable accordion panels with animated disclosure.
- `Card`: Section card primitives (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`).
- `Badge`: Status and tag indicators with contrast-verified color tokens.
- `Table`, `DataTable`: Data tables powered by `@tanstack/react-table` with mobile-card responsive fallback.
- `Calendar`, `DatePicker`: Date selection powered by `react-day-picker`.
- `Skeleton`, `Spinner`: Accessible loading indicators.
- `Breadcrumbs`, `Stepper`, `Pagination`: Multi-step navigation.

### 2. Common Domain Components (`src/components/common/`)
- `MoneyText`: Renders integer paise into formatted INR (`₹1,200` or `₹1,200.50`) with Indian numbering system (lakhs/crores). **Never uses floating point arithmetic.**
- `DateTimeText`: Formats dates in venue timezone (`Asia/Kolkata` default) and displays a timezone badge if the user's browser is in another timezone.
- `CountdownTimer`: Server-clock skew compensated countdown timer (`serverClockSkewMs`) for slot hold timers. Displays urgent warning state when under 2 minutes.
- `StatusBadge`: Unified status mapping across Bookings, Payments, Payouts, and KYC statuses.
- `PhoneInput`: India phone input with fixed `+91` selector and 10-digit mobile formatting.
- `OtpInput`: 6-digit OTP input with keyboard auto-advance, paste, and auto-submit callback.
- `RatingStars`: 5-star display with half-star rendering and interactive input support.
- `SportIcon`: Vector icons for Football, Cricket, Badminton, Tennis, Basketball, Pickleball, Swimming, etc.
- `PageHeader`, `SectionCard`, `EmptyState`, `ErrorState`, `StatCard`, `FilterBar`, `ConfirmDialog`, `CopyButton`, `ImageWithFallback`.

## Dev Gallery
Component showcase available locally in development mode at:
`http://localhost:3000/dev/ui`
*(Returns 404 in production environment)*
