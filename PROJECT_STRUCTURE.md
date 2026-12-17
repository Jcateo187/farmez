# FarmEZ — Modular Role-Based Project Structure

FarmEZ is organized around a **single central processor** ([`shared/js/main.js`](shared/js/main.js)), dedicated folders for **`landing/`**, **`auth/`**, each user role (**`client/`**, **`agency/`**, **`admin/`**, **`super-admin/`**), and **`shared/`**, with long stylesheets and scripts broken into focused subfolders.

## Top-Level Architecture

```text
.
├── index.html                           # Public landing entry (uses landing/ + shared/js/main.js)
├── email-verified.html                  # Email verification callback
│
├── landing/                             # Public landing page assets
│   ├── css/landing.css
│   └── js/landing.js
│
├── auth/                                # Shared authentication, guards, OTP & pending portals
│   ├── css/
│   │   ├── auth-portal.css
│   │   └── pending-portal.css
│   └── js/
│       ├── session-guard.js
│       ├── account-status.js
│       ├── admin-auth.js
│       ├── pending-dashboard.boot.js
│       ├── pending-portal-init.js
│       ├── forgot-password.boot.js
│       ├── otp-config.js
│       ├── otp-verification.js
│       ├── registration-terms.js
│       └── application-support.js
│
├── client/                              # Everything ONLY for Farm Clients
│   ├── login.html, register.html, pending.html, dashboard.html, forgot-password.html
│   ├── css/
│   │   ├── dashboard.css                # Barrel (@import ./sections/*.css)
│   │   ├── sections/                    # 01-base-layout, 02-cards-tables-profile, 03-requests-analytics-help
│   │   ├── assigned-workers.css
│   │   └── register.css
│   └── js/
│       ├── login.js, register.js, dashboard.boot.js
│       ├── portal.js                    # Clean ES-module entry assembling ./modules/*
│       ├── modules/                     # 01-state-sync .. 07-assigned-workers
│       ├── viewmodels/
│       └── views/
│
├── agency/                              # Everything ONLY for Labor Agencies
│   ├── login.html, register.html, pending.html, dashboard.html, forgot-password.html
│   ├── css/
│   │   ├── dashboard.css                # Barrel (@import ./sections/*.css)
│   │   ├── sections/                    # 01-base-layout .. 04-modals-matching-help
│   │   ├── track-progress.css
│   │   └── register.css
│   └── js/
│       ├── login.js, register.js, dashboard.boot.js, workforce-seed.js
│       ├── portal.js                    # Clean ES-module entry assembling ./modules/*
│       ├── modules/                     # 01-state-sync .. 06-offers-track-progress
│       ├── viewmodels/
│       └── views/
│
├── admin/                               # Everything ONLY for Operations Admins
│   ├── login.html, dashboard.html
│   ├── css/
│   │   ├── dashboard.css                # Barrel (@import ./sections/*.css)
│   │   └── sections/                    # 01-shell-nav, 02-cards-tables-modals, 03-analytics-platform
│   └── js/
│       ├── login.js, dashboard.boot.js, analytics.js
│       ├── platform.js                  # Entry -> ./platform/ (01..03)
│       ├── platform/
│       ├── extended-views.js            # Entry -> ./extended/ (01..03)
│       ├── extended/
│       ├── viewmodels/
│       └── views/
│
├── super-admin/                         # Everything ONLY for Super Admins
│   ├── login.html, dashboard.html
│   ├── css/dashboard.css
│   └── js/
│       ├── login.js, dashboard.boot.js, portal.js
│
└── shared/                              # Cross-role foundation & main app processor
    ├── css/
    │   ├── tokens.css                   # Brand colors, WCAG-AA text, radii, shadows, spacing
    │   ├── components.css               # Shared buttons, cards, inputs, badges, empty states
    │   ├── dashboard-shell.css          # Responsive sidebar rail/drawer, topbar, cards, tables, toasts
    │   ├── dashboard-scale.css          # Entry -> ./dashboard-scale/ (01..05)
    │   ├── post-job-page.css            # Entry -> ./post-job-page/ (01..04)
    │   └── beta-mobile.css
    └── js/
        ├── main.js                      # ★ Central App Processor: route map, auto-router, script pipelines
        ├── ui/                          # dashboard-shell, empty-states, feature-lock
        ├── mvvm/                        # observable.js
        ├── models/                      # Domain models & repositories (NO DOM)
        ├── services/                    # Firebase & Supabase adapters
        └── core/
            ├── job-request-flow.js      # Entry -> ./job-flow/ (01..04)
            ├── job-flow/
            └── farmez-*.js
```

## How `shared/js/main.js` Works

Every page declares one `<script>` tag instead of 10–30 manual script imports:

```html
<script src="../shared/js/main.js?v=20261207app2" data-app-page="client-dashboard"></script>
```

`window.FarmEZApp` resolves root-relative paths (compatible with both domain roots and hosted subfolders), loads that page's ordered classic scripts and ES modules deterministically, initializes `FarmEZShell`, and emits `farmez:app-ready`.

## Running Locally (Firebase + Supabase Cloud Backends)

```powershell
npm start        # runs node server.js on http://localhost:8000
npm test         # runs mvvm-check.js and rules-lock-check.js
```
