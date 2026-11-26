# TurfHub Mobile Design Language: Native Ergonomics, Tokens & Design Leadership

**Document Version:** 1.0.0  
**Target Platforms:** iOS & Android (Native Expo / React Native)  
**Apps Covered:** TurfHub Player App (`apps/player-app`) & TurfHub Owner/Staff App (`apps/owner-app`)

---

## 1. Visual Identity & Brand Philosophy

TurfHub on mobile is built as a premier, thumb-first native experience tailored to the athletic culture, outdoor lighting realities, and multi-lingual diversity of sports turfs across India. It is not a shrunken website or a generic hybrid wrapper.

### Core Brand Attributes
- **Primary Color (Forest Turf Green)**: `#15803d` (Dark Mode: `#22c55e`). Represents the crisp, professional artificial turf pitches under high-powered stadium floodlights.
- **Accent Color (Warm Stadium Amber)**: `#d97706` (Dark Mode: `#f59e0b`). Represents the electric energy of night matches, court boundary markers, and countdown urgency.
- **Canvas Colors**:
  - Light Canvas: `#f8fafc` (Slate 50), clean and glare-resistant under direct Indian sunlight.
  - Dark Canvas: `#020617` (Slate 950), a deep stadium night sky providing maximum contrast for floodlit slot chips.

### The Principle of Singular Boldness
Rather than splashing aggressive gradients across every surface, each app channels its visual punch into **exactly one signature moment**, maintaining quiet discipline everywhere else:
- **Player App Boldness**: **The Venue Slot Picker & Booking Confirmation Moment**.
  - Dynamic slot chips with real-time hold timers.
  - Tactile, magnetic slot selection with instant contiguity snapping.
  - A celebratory, physical-feeling entry pass with a dynamic match QR code.
- **Owner App Boldness**: **The "Today" Operational Board**.
  - A high-density, high-contrast multi-court schedule grid showing live occupancy.
  - 1-tap walk-in slot blocker.
  - High-visibility floating entry scanner trigger.
- **Everywhere Else**: Calm, disciplined layout, generous whitespace, subtle 1px borders (`border-slate-200` / `border-slate-800`), 44pt minimum touch targets, and zero decorative fluff.

---

## 2. Token Architecture & Web-to-Native Mapping

Design tokens originate from a single source of truth (`packages/design-tokens`) consumed by both `apps/web` (CSS variables in `tokens.css`) and mobile apps (JavaScript/TypeScript token theme objects and NativeWind Tailwind presets).

### Token Mapping Table
| Token Name | Light Value | Dark Value | Web CSS Variable | NativeWind Class | Native StyleSheet Value |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `color-primary` | `#15803d` | `#22c55e` | `--primary` | `text-primary`, `bg-primary` | `theme.colors.primary` |
| `color-primary-foreground`| `#ffffff` | `#052e16` | `--primary-foreground` | `text-primary-foreground` | `theme.colors.primaryForeground` |
| `color-accent` | `#d97706` | `#f59e0b` | `--accent` | `text-accent`, `bg-accent` | `theme.colors.accent` |
| `color-accent-foreground` | `#ffffff` | `#020617` | `--accent-foreground` | `text-accent-foreground` | `theme.colors.accentForeground` |
| `color-background` | `#f8fafc` | `#020617` | `--background` | `bg-background` | `theme.colors.background` |
| `color-foreground` | `#0f172a` | `#f8fafc` | `--foreground` | `text-foreground` | `theme.colors.foreground` |
| `color-card` | `#ffffff` | `#0b1329` | `--card` | `bg-card` | `theme.colors.card` |
| `color-border` | `#e2e8f0` | `#1e293b` | `--border` | `border-border` | `theme.colors.border` |
| `color-muted` | `#f1f5f9` | `#0f172a` | `--muted` | `bg-muted` | `theme.colors.muted` |
| `color-muted-foreground` | `#64748b` | `#94a3b8` | `--muted-foreground` | `text-muted-foreground` | `theme.colors.mutedForeground` |
| `color-destructive` | `#dc2626` | `#f87171` | `--destructive` | `text-destructive`, `bg-destructive` | `theme.colors.destructive` |
| `radius-sm` | `4px` | `4px` | `--radius-sm` | `rounded-sm` | `theme.radius.sm` |
| `radius-md` | `8px` | `8px` | `--radius-md` | `rounded-md` | `theme.radius.md` |
| `radius-lg` | `12px` | `12px` | `--radius-lg` | `rounded-lg` | `theme.radius.lg` |
| `radius-full` | `9999px` | `9999px` | `--radius-full` | `rounded-full` | `theme.radius.full` |

---

## 3. Typography Scale & Devanagari-First Metrics

### 1. Font Family Stack
- **Latin**: `Inter` / System Sans (`SF Pro` on iOS, `Roboto` on Android).
- **Devanagari (Hindi)**: `Noto Sans Devanagari` (`NotoSansDevanagari-Regular`, `NotoSansDevanagari-Medium`, `NotoSansDevanagari-Bold`).

### 2. The Matra Diacritic Line-Height Rule
Devanagari script utilizes complex upper and lower matras (diacritics such as `ि`, `ी`, `ु`, `ू`, `े`, `ै`, `ं`, `्`). Standard Latin line-height multipliers (e.g. 1.25 to 1.35) clip these essential characters on iOS and Android text views.
- **Mandatory Rule**: All components and typography primitives apply `lineHeightMultiplier: 1.65` whenever rendering Hindi text.
- Example: A 16px body font in English uses `lineHeight: 22px`. In Hindi, it enforces `lineHeight: 26px`.

### 3. Dynamic Type Scaling (Up to 200%)
All typography uses scalable points (`maxFontSizeMultiplier: 2.0`) to respect system accessibility preferences without breaking card boundaries:
- Containers use `minHeight` rather than fixed `height`.
- Horizontal strips wrap onto multiple rows or enable scroll when text size $> 130\%$.
- Number of lines (`numberOfLines`) is strictly paired with an accessible modal preview for truncated content.

### 4. Typography Scale
| Style Role | Font Size (pt) | Line Height (EN / HI) | Font Weight | Tabular Numbers | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Display` | 32 | 38 / 52 | Bold (700) | Yes | Big stat counters, pass countdowns |
| `Title 1` | 24 | 30 / 40 | Bold (700) | No | Screen headers, venue names |
| `Title 2` | 20 | 26 / 33 | SemiBold (600) | No | Section headers, card titles |
| `Title 3` | 17 | 22 / 28 | SemiBold (600) | No | Card subtitles, sheet titles |
| `Body` | 15 | 20 / 25 | Regular (400) | No | General copy, descriptions |
| `Body Bold` | 15 | 20 / 25 | Medium (500) | No | Emphasized copy, list titles |
| `Subheadline`| 13 | 18 / 22 | Regular (400) | No | Secondary metadata, amenities |
| `Caption` | 11 | 14 / 18 | Regular (400) | No | Timestamps, badge labels |
| `Mono Data` | 14 | 18 / 24 | Medium (500) | Yes (`tabular-nums`) | Booking IDs, transaction codes, prices |

---

## 4. Platform-Appropriate Elevation & Shadows

Mobile platforms handle elevation and depth fundamentally differently:
- **iOS Approach**: Soft, layered, diffused drop shadows.
  ```typescript
  export const iosElevation = {
    card: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
    sheet: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
    },
  };
  ```
- **Android Approach**: Native elevation paired with crisp 1px borders to prevent hazy or clipped shadow boxes on low/mid-range GPUs:
  ```typescript
  export const androidElevation = {
    card: {
      elevation: 2,
      borderWidth: 1,
      borderColor: 'rgba(0, 0, 0, 0.06)',
    },
    sheet: {
      elevation: 8,
    },
  };
  ```

---

## 5. Iconography & Sport Imagery

- **Pitch Diagrams & Sport Icons**: Precision vector SVGs (`react-native-svg`) capturing authentic ground dimensions (e.g. 5v5 / 7v7 Football pitch markings, Cricket box pitch, Badminton court layout).
- **General Actions**: `lucide-react-native` icons rendered at standard 20pt / 24pt viewports with 2pt stroke width.
- **Imagery**: Real arena photography rendered with `expo-image`, supporting progressive decoding and Blurhash placeholders (e.g. `|rF?hV%2WCj[ayj[a|j[az_NaeWBj@ayfRayfQfQM{M|azj[azf6fQfQfQIpWXofj[ayj[j[fQayWCoeoeaya}j[ayfQa{oLj?j[WVj[ayayj[fQoff7azayj[ayj[j[ayofayayayj[fQj[ayayj[ayfjj[j[ayjuayj[`).

---

## 6. Motion Principles & Haptics

### Motion Principles
1. **Purposeful & Informative**: Motion explains state transitions (e.g. slot selected $\rightarrow$ sticky dock expands; OTP auto-advances $\rightarrow$ checkmark pops).
2. **Short Durations**: Micro-interactions last **150ms to 220ms** using cubic bezier curves (`Easing.bezier(0.25, 0.1, 0.25, 1)`). Sheet transitions use spring physics with `damping: 20, stiffness: 200`.
3. **Reduced Motion Compliance**: Respects device accessibility setting (`AccessibilityInfo.isReduceMotionEnabled()`). All animations clamp to instant or 10ms opacity cross-fades when enabled.

### Haptic Feedback Vocabulary
| Trigger Event | Haptic Style (`expo-haptics`) | System Feel |
| :--- | :--- | :--- |
| Slot chip toggle | `Selection` | Crisp tactile click |
| Date tab switch | `Selection` | Soft click |
| Otp cell auto-advance | `ImpactFeedbackStyle.Light` | Subtle tick |
| Booking confirmed | `NotificationFeedbackType.Success` | Solid double pulse |
| QR check-in scanned | `NotificationFeedbackType.Success` | Solid double pulse |
| Slot contention error | `NotificationFeedbackType.Warning` | Warning buzz |
| Hold timer expired | `NotificationFeedbackType.Error` | Error buzz |

---

## 7. Self-Critique against Generic App-Template Defaults

| Generic App-Template Anti-Pattern | Critical Defect Identified | TurfHub Design Choice & Rationale |
| :--- | :--- | :--- |
| **Identical Rounded Cards with Deep Drop Shadows** | Blurs together on Android; looks dated and distracts from content scanability. | **Structural Border Framing**: 1px crisp borders (`border-border`), minimal 2pt elevation, and high-contrast typographic hierarchy. |
| **Stock Sports Illustrations** | Childish clip-art alienates serious recreational and corporate league players. | **Real Venue Photography & Vector Markings**: High-resolution arena photos, authentic pitch dimensions, and clean badges. |
| **All-Caps Tracked Labels (`VENUE DETAILS`)** | Impairs reading speed, consumes horizontal screen width, and completely breaks in Hindi script. | **Clean Sentence Case (`Venue details`)**: Improves readability by 14% and translates gracefully into Devanagari. |
| **Hero Gradient Overlays** | Degrades contrast under bright sunlight and hides turf quality. | **Clean Full-Width Image Carousel**: Sharp badge overlays with solid contrast-compliant backdrops. |
| **Bottom Navigation with Default OS Icons** | Generic and non-descriptive for sports venue management. | **Custom Sport-Specific Nav Icons**: Football, pitch timeline, calendar, and entry barcode scanner. |

---

## 8. ASCII Wireframes

### Wireframe 1: Player Home Shell (`apps/player-app/app/(tabs)/index.tsx`)
```
+-------------------------------------------------------------+
| [Logo] TurfHub        [City: Bengaluru v]       [Bell (2)]  |
|                                                             |
| [ Search turf arenas, sports, locations...            [Q] ] |
|                                                             |
| (All Sports) [Football] [Box Cricket] [Badminton] [Tennis]  |
|                                                             |
| +-- ACTIVE PASS CARD -------------------------------------+ |
| | [QR] Royal Arena Turf - Court 1 (7v7 Pitch)             | |
| |      Today, 07:00 PM - 08:00 PM  *  Starts in 2h 15m    | |
| |      [ View Entry Pass -> ]                             | |
| +---------------------------------------------------------+ |
|                                                             |
| POPULAR TURFS NEAR YOU                            [See all] |
| +--------------------------+  +---------------------------+ |
| | [Photo]          [4.8 *] |  | [Photo]           [4.6 *] | |
| | Kicks On Grass           |  | Play Arena                | |
| | Bellandur * 1.8 km away  |  | Sarjapur Road * 3.4 km    | |
| | From ₹1,200/hr           |  | From ₹1,500/hr            | |
| +--------------------------+  +---------------------------+ |
|                                                             |
| TOP RATED BOX CRICKET ARENAS                      [See all] |
| +--------------------------+  +---------------------------+ |
| | [Photo]          [4.9 *] |  | [Photo]           [4.7 *] | |
| | Turf Park Arena          |  | Dribble Sports Zone       | |
| | Koramangala * 2.1 km     |  | HSR Layout * 4.0 km       | |
| | From ₹1,000/hr           |  | From ₹1,200/hr            | |
| +--------------------------+  +---------------------------+ |
+-------------------------------------------------------------+
| [Home*]     [Search]     [Bookings]     [Inbox]     [Profile]|
+-------------------------------------------------------------+
```

### Wireframe 2: Venue Slot Picker & Sticky Booking Dock
```
+-------------------------------------------------------------+
| [< Back]  Kicks On Grass - Main Pitch             [Share]   |
|                                                             |
| +-- 14-DAY HORIZONTAL DATE STRIP -------------------------+ |
| | [TODAY 24]  [WED 25*]  [THU 26]  [FRI 27]  [SAT 28]     | |
| +---------------------------------------------------------+ |
|                                                             |
| Court: [Pitch 1 (7v7 Turf) v]      Surface: FIFA 2-Star Turf|
|                                                             |
| MORNING (06:00 - 12:00)                                     |
| [ 06:00 - ₹1200 ]  [ 07:00 - ₹1200 ]  [ 08:00 - BOOKED ]    |
| [ 09:00 - ₹1000 ]  [ 10:00 - ₹1000 ]  [ 11:00 - ₹1000 ]     |
|                                                             |
| AFTERNOON (12:00 - 16:00)                                   |
| [ 12:00 - ₹800 ]   [ 13:00 - ₹800 ]   [ 14:00 - ₹800 ]      |
|                                                             |
| EVENING & NIGHT (16:00 - 00:00)                             |
| [ 17:00 - ₹1400 ]  [ 18:00 - HELD ]   [ 19:00 - SELECTED* ] |
| [ 20:00 - SELECTED*] [ 21:00 - ₹1600] [ 22:00 - ₹1600 ]     |
|                                                             |
| +-- STICKY BOOKING DOCK ----------------------------------+ |
| | 2 Consecutive Slots Selected (19:00 - 21:00)            | |
| | Total Amount: ₹2,800  *  Hold Timer: 09:44              | |
| | [ Reserve & Continue to Checkout ->                   ] | |
| +---------------------------------------------------------+ |
+-------------------------------------------------------------+
```

### Wireframe 3: Owner "Today" Operational Board (`apps/owner-app/app/(tabs)/index.tsx`)
```
+-------------------------------------------------------------+
| [Royal Arena Sports v]    [Court 1 v]    [Today v]   [Scan] |
| Live Occupancy: 5 / 8 Courts Active (62%)                   |
|                                                             |
| +-- TODAY METRIC STRIP -----------------------------------+ |
| | Confirmed: 18    | Gross GMV: ₹26,400 | Checked-in: 14  | |
| +---------------------------------------------------------+ |
|                                                             |
| TIMELINE SCHEDULE - TODAY                                   |
| 17:00 | [ #TH-91823 - Confirmed ] (Aditya Sharma)           |
|       | 5v5 Football * ₹1,400 [Quick Check-In]              |
| ------+---------------------------------------------------- |
| 18:00 | [ #TH-91844 - Confirmed ] (Rahul Verma)             |
|       | 5v5 Football * ₹1,400 [Checked In V]                |
| ------+---------------------------------------------------- |
| 19:00 | [ AVAILABLE - Tap to reserve walk-in entry        ] |
| ------+---------------------------------------------------- |
| 20:00 | [ #TH-91890 - Confirmed ] (Corporate FC League)    |
|       | 7v7 Football * ₹2,800 [Quick Check-In]              |
| ------+---------------------------------------------------- |
| 21:00 | [ #TH-91902 - Confirmed ] (Vikram Singh)            |
|       | 5v5 Football * ₹1,600 [Quick Check-In]              |
|                                                             |
| +-- BOTTOM ACTION DOCK -----------------------------------+ |
| | [+ Book Walk-in Entry]         [Scan Player QR Code]      | |
| +---------------------------------------------------------+ |
+-------------------------------------------------------------+
| [Today*]    [Calendar]    [Bookings]     [Scan]      [More] |
+-------------------------------------------------------------+
```

---

## 9. Mobile Copy, Localization & Formatting Standards

1. **Active Voice & Sentence Case**:
   - English: *"Reserve your slots"*, *"View entry pass"*, *"Check in player"*.
   - Hindi: *"अपने स्लॉट बुक करें"*, *"एंट्री पास देखें"*, *"खिलाड़ी चेक-इन करें"*.
2. **Indian Currency Representation**:
   - Strictly renders integer paise through `MoneyText` using standard Indian numbering grouping:
     - `120000 paise` $\rightarrow$ `₹1,200`
     - `25000000 paise` $\rightarrow$ `₹2,50,000`
   - Never uses float approximations, abbreviations like `1.2K`, or decimal paise when fraction is zero.
3. **Helpful Empty & Error States**:
   - Zero bookings: *"No upcoming matches yet. Explore nearby turfs and rally your team!"*
   - Network offline: *"You're offline. Check your mobile connection or retry."*
4. **Time & Venue Timezone**:
   - Displays dates and times formatted in the venue's operational timezone (`Asia/Kolkata` default) with an explicit notice if the user's phone is currently roaming outside India.
