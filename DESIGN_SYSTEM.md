# FarmEZ Design System & Brand Guidelines

> Single source of truth for FarmEZ's visual identity, interactive component language, and verbal tone.  
> **Live interactive reference:** open `http://localhost:8000/tools/design-system.html`

---

## 1. Visual Identity Foundations

### 1.1 Logo & Brand Mark

FarmEZ's emblem pairs a rising twin-leaf sprout with terraced field furrows inside a rounded square container—evoking agricultural growth and organized workforce dispatch.

| Asset | File | Use Case |
|---|---|---|
| **Primary Mark (Icon)** | [`images/brand/farmez-mark.svg`](images/brand/farmez-mark.svg) | Sidebars, collapsed 78 px rail, mobile headers, avatar fallbacks |
| **Horizontal Lockup (Light)** | [`images/brand/farmez-logo-light.svg`](images/brand/farmez-logo-light.svg) | Light headers, marketing sections, printable contract headers & receipts |
| **Horizontal Lockup (Dark)** | [`images/brand/farmez-logo-dark.svg`](images/brand/farmez-logo-dark.svg) | Dark forest sidebars, auth portals, hero overlays |
| **Favicon** | [`images/brand/farmez-favicon.svg`](images/brand/farmez-favicon.svg) | Browser tabs, bookmarks, PWA home screen icons |

**Clear-space & Minimum-Size Rules:**
- **Clear space:** Keep at least `0.5×` the icon mark's width empty on all four sides (e.g., `16px` around a `32px` mark).
- **Minimum digital size:** `24px × 24px` for the icon mark (`16px` favicon only); `96px` minimum width for the full horizontal lockup.
- **Do:** Use `farmez-logo-light.svg` on white/`#f6f8f6` surfaces and `farmez-logo-dark.svg` on `#0b2416`–`#164028` surfaces.
- **Don't:** Stretch aspect ratio, recolor the leaf to neon/arbitrary hues, apply drop shadows on the wordmark, or place the light wordmark over busy photography without a dark gradient scrim.

---

### 1.2 Color Palette & Accessibility (WCAG 2.1)

Defined once in [`shared/css/tokens.css`](shared/css/tokens.css):

| Group | Token | Hex | Contrast (Pair) | Role |
|---|---|---|---|---|
| **Brand** | `--fz-forest` | `#0a3620` | `13.7:1` on `#fff` (AAA) | Deep Canopy — primary logo ink, dark headers |
| **Brand** | `--fz-pine` | `#0f4b2b` | `10.1:1` on `#fff` (AAA) | Secondary display accents, active nav text |
| **Brand** | `--fz-leaf` | `#1b7b44` | `5.2:1` with `#fff` text (AA) | Harvest Leaf — primary buttons, links, active borders |
| **Brand** | `--fz-leaf-hover` | `#146335` | `7.1:1` with `#fff` text (AAA) | Primary button hover state |
| **Brand** | `--fz-lime` | `#c8e6b5` | `10.6:1` on `#0b2416` (AAA) | Dark sidebar highlights & brand `EZ` accent |
| **Earth Accent** | `--fz-earth` / `--fz-earth-ink` | `#c98512` / `#7a4f06` | `7.0:1` on `#fef6e4` (AAA) | Warm harvest accents, pending review & spotlight tags |
| **Neutral** | `--fz-bg` | `#f6f8f6` | — | Warm Mist page canvas |
| **Neutral** | `--fz-surface` | `#ffffff` | — | Cards, modals, inputs, sticky topbar |
| **Neutral** | `--fz-border` / `-strong` | `#e2ebe5` / `#c9d9cf` | — | Hairline card dividers / interactive input outlines |
| **Ink** | `--fz-ink` | `#0f2419` | `15.1:1` on `#fff` (AAA) | Primary headings, body copy, table data |
| **Ink** | `--fz-ink-secondary` | `#2f4b3c` | `9.4:1` on `#fff` (AAA) | Form labels, secondary copy, button text |
| **Ink** | `--fz-muted` | `#4e695a` | `5.8:1` on `#fff` (AA+) | Subtitles, metadata, timestamps |
| **Ink** | `--fz-muted-light` | `#5f786a` | `4.7:1` on `#fff` (AA) | Placeholders & captions (minimum readable ink) |
| **Success** | `--fz-success` / `-bg` | `#166a3a` / `#e8f6ec` | `6.1:1` (AA+) | Verified accounts, active crews, paid receipts |
| **Warning** | `--fz-warn` / `-bg` | `#8c5108` / `#fff7e6` | `5.9:1` (AA+) | Pending approval, awaiting confirmation, walk-in action |
| **Danger** | `--fz-danger` / `-bg` | `#b42d20` / `#fdeeee` | `5.8:1` (AA+) | Declined applications, validation errors, termination |
| **Info** | `--fz-info` / `-bg` | `#1b56bf` / `#ebf2ff` | `6.4:1` (AA+) | Deployed shifts, DSS insights, informational banners |

---

### 1.3 Typography

- **Display & Headings:** `Plus Jakarta Sans` (`600`, `700`, `800`) — geometric warmth and strong character for page headers, hero copy, and modal titles.
- **UI, Body & Dense Tables:** `Inter` (`400`, `500`, `600`, `700`) — high legibility at `12px–14px` in dense schedules, tables, and mobile screens.
- **Numeric Discipline:** All KPIs, daily rates (`₱450`), worker counts, and timestamps use `font-variant-numeric: tabular-nums` (`.fz-num`).

| Role | Token | Size | Weight | Line Height | Tracking |
|---|---|---|---|---|---|
| Hero Display | `--fz-text-display` | `clamp(2.15rem, 4.4vw, 3.5rem)` | `800` | `1.12` | `-0.03em` |
| Page Title (`h1`) | `--fz-text-xl` | `24px` (`1.5rem`) | `800` | `1.2` | `-0.025em` |
| Section Heading (`h2`) | `--fz-text-lg` | `20px` (`1.25rem`) | `700` | `1.25` | `-0.02em` |
| Card Title (`h3`) | `--fz-text-md` | `17px` (`1.0625rem`) | `700` | `1.3` | `-0.015em` |
| Body Copy | `--fz-text-base` | `15px` (`0.9375rem`) | `400` | `1.55` | `0` |
| UI / Table / Controls | `--fz-text-sm` | `13.5px` (`0.84375rem`) | `400–600` | `1.45` | `0` |
| Captions / Badges / Labels | `--fz-text-xs` | `12px` (`0.75rem`) | `600–700` | `1.35` | `0.01em` |
| Table Headers / Kickers | `--fz-text-2xs` | `11px` (`0.6875rem`) | `700` | `1.2` | `0.06em` (uppercase) |

---

### 1.4 Imagery, Illustration & Brand Patterns

- **Photography Direction:** Real, sunlit Philippine agricultural fieldwork (sugarcane, rice, hauling, livestock care). Avoid generic stock silhouettes. Always apply a directional forest gradient scrim (`rgba(15, 75, 43, 0.78) → 0`) when placing text over photos, and keep hero images compressed under `400 KB`.
- **Subtle Brand Pattern:** [`images/brand/field-contour.svg`](images/brand/field-contour.svg) (`--fz-field-pattern`) provides low-opacity (`14%`) terraced-field contours for dark forest sidebars, auth backdrops, and governance hero banners—adding depth without competing with data.
- **Spot Illustrations:** [`shared/js/ui/empty-states.js`](shared/js/ui/empty-states.js) provides 7 inline SVG spot illustrations (`jobs`, `workers`, `contracts`, `messages`, `search`, `notifications`, `analytics`) using unified `2px` rounded-cap strokes in Forest, Leaf, and Harvest Gold.

---

## 2. Interactive & Component Language

### 2.1 Iconography & Metaphor Consistency

- **Library & Grid:** Font Awesome `6.4.0` standardized across all pages on a 4-step grid (`--fz-icon-sm: 14px`, `--fz-icon-md: 16px`, `--fz-icon-lg: 20px`, `--fz-icon-xl: 24px`). Pair icons inside rounded-square icon wells (`.fz-icon-box`, `38px`, `10px` radius).
- **Consistent Metaphors Across All Portals:**
  - Dashboard / Overview: `fa-chart-line` / `fa-gauge-high`
  - Job Postings / Requests: `fa-tasks` / `fa-clipboard-list`
  - Workers / Crew: `fa-users` / `fa-hard-hat`
  - Attendance / Track Progress: `fa-user-check`
  - Contracts & Agreements: `fa-file-contract` / `fa-file-signature`
  - Messages: `fa-comments`
  - Analytics: `fa-chart-bar`
  - Verification / Security: `fa-shield-alt` / `fa-user-shield`

### 2.2 UI Components & 6-State Rules

Implemented in [`shared/css/components.css`](shared/css/components.css):

| Component | Default | Hover | Active / Pressed | Focus-Visible | Disabled | Loading |
|---|---|---|---|---|---|---|
| **Primary Button** (`.fz-btn-primary`) | `#1b7b44`, white ink | `#146335` + soft shadow | `scale(0.985)` + `0.5px` down | `3px` green halo | `opacity: 0.52`, no shadow | Inline CSS spinner (`.is-loading`), pointer-locked |
| **Secondary Button** (`.fz-btn-secondary`) | `#fff`, `#c9d9cf` border | `#f3faf5` fill, `#1b7b44` border | `scale(0.985)` | `3px` green halo | `opacity: 0.52` | Inline spinner |
| **Danger Button** (`.fz-btn-danger`) | `#c93729`, white ink | `#b42d20` | `scale(0.985)` | `3px` red halo | `opacity: 0.52` | Inline spinner |
| **Inputs / Selects** (`.fz-input`) | `10px` radius, `#c9d9cf` | `#9cb8a7` border | — | `#1b7b44` border + green halo | `#eff4f0` muted fill | Validation classes: `.is-invalid` (red border + halo) / `.is-valid` |
| **Cards** (`.fz-card`) | `#fff`, `1px #e2ebe5`, `16px` radius | Interactive cards lift `-2px` + `--fz-shadow-sm` | — | — | — | `.fz-skeleton` shimmer |
| **Badges** (`.fz-badge`) | Pill `999px`, `12px` bold + 7px `.fz-status-dot` | Static status readout | — | — | — | Semantic classes: `.is-success`, `.is-warn`, `.is-danger`, `.is-info`, `.is-earth`, `.is-neutral` |

### 2.3 Motion & Micro-interactions

| Motion Role | Duration | Easing | Usage |
|---|---|---|---|
| **Fast tactile** | `--fz-dur-fast` (`120ms`) | `--fz-ease` | Button color/press, input border, chip hover |
| **Standard UI** | `--fz-dur-base` (`200ms`) | `--fz-ease` | Card lift, dropdown reveal, toast entrance/exit |
| **Structural** | `--fz-dur-slow` (`280ms`) | `--fz-ease` | Desktop sidebar collapse (`264px ↔ 78px`), mobile drawer slide |
| **Ambient** | `1400ms` loop | `ease-in-out` | Skeleton shimmer (`.fz-skeleton`), button spinner (`650ms`) |

All motion automatically degrades gracefully under `@media (prefers-reduced-motion: reduce)`.

### 2.4 Layout & Spatial Rhythm

- **Spacing Scale:** Strictly 4px multiples (`--fz-space-1: 4px` to `--fz-space-12: 48px`).
  - Inside cards: `16px–20px` padding; `12px` gap between icon + label; `20px` gap between grid cards.
  - Between major sections: `20px–24px` (`--fz-space-5` / `--fz-space-6`).
- **Breakpoints:**
  - `> 1024px`: Persistent `264px` sidebar (collapsible to `78px` icon rail), `1440px` max content container.
  - `<= 1024px`: Full-width main workspace + off-canvas slide-over drawer with blurred backdrop.
  - `<= 640px`: Single-column grids, `14px` horizontal gutters, compact avatar-only header user chip.

---

## 3. Verbal & Experiential Tone

### 3.1 Brand Voice & Microcopy

FarmEZ speaks like a **reliable operations coordinator**: clear, grounded, respectful, and direct—never robotic, overly corporate, or cluttered with jargon.

| Context | Avoid (Cluttered / Robotic) | Prefer (FarmEZ Voice) |
|---|---|---|
| **Primary CTA** | `Submit Form` / `Proceed` | `Post Job`, `Confirm Offer`, `Upload Signed Scan`, `Deploy Workers` |
| **Page Subtitle** | *"Post a job, review the matched agencies, compare cost, then select one agency. That agency confirms or declines..."* | *"Manage posted jobs, compare matched agencies, and confirm offers."* (put multi-step details in a collapsible *How it works* disclosure) |
| **Empty State** | `No records found.` | **Title:** *"No job postings yet"* · **Body:** *"Post your first farm labor request to get ranked agency matches based on skills, location, and daily rate."* · **CTA:** `Post a job` |
| **Validation Error** | `Invalid input (ERR_RATE)` | *"Daily rate must be at least ₱450 per worker."* |
| **Success Toast** | Blocking full-screen popup for minor actions | Non-blocking `FarmEZUI.toast('Job request sent to GreenHarvest Agency.', 'success')` |
| **High-Stakes Action** | Ambiguous `"Are you sure?"` | Specific modal: *"Decline this application? The applicant will see your reason and can re-submit updated documents."* |

### 3.2 Information Hierarchy & Screen Flow

Every dashboard screen follows a strict 3-level visual priority:
1. **Top Context & Primary Action:** One clear page title (`h1`) + 1-line subtitle on the left, **one** primary green CTA (`Post Job`, `Add Worker Profile`, `Upload Signed Scan`) on the right.
2. **At-a-Glance Status Strip:** Compact 4-card KPI strip with tabular numerals (`tabular-nums`) and crisp semantic badges.
3. **Actionable Work Area:** Action queues and scannable tables first; secondary filters tucked inside collapsible drawers (`Filters` button with active count badge); deep historical charts kept inside **Analytics** so overview screens stay focused.

### 3.3 Engineering Alignment

- **Tokens:** [`shared/css/tokens.css`](shared/css/tokens.css)
- **Components:** [`shared/css/components.css`](shared/css/components.css)
- **Shell & Responsive Drawer:** [`shared/css/dashboard-shell.css`](shared/css/dashboard-shell.css) + [`shared/js/ui/dashboard-shell.js`](shared/js/ui/dashboard-shell.js)
- **Empty-State Illustrations:** [`shared/js/ui/empty-states.js`](shared/js/ui/empty-states.js)
- **Central App Loader:** [`shared/js/main.js`](shared/js/main.js)
- **Interactive Showcase:** [`tools/design-system.html`](tools/design-system.html)
