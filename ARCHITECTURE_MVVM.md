# FarmEZ — MVVM Architecture Guide

FarmEZ uses a zero-build-step **Model–View–ViewModel (MVVM)** architecture in vanilla JavaScript on top of the hybrid **Firebase (Auth + DSS rules) + Supabase (PostgreSQL + Storage + Realtime)** backend.

## Architecture Diagram

```mermaid
flowchart LR
  subgraph View["View Layer (HTML + js/views/*)"]
    V1["Client_Verified_Dashboard.html\n+ client-job-posting.view.js"]
    V2["Agency_Verified_Dashboard.html\n+ agency-requests.view.js"]
    V3["admin.html\n+ admin-monitoring.view.js"]
  end

  subgraph VM["ViewModel Layer (js/viewmodels/*)"]
    VM1["ClientJobPostingViewModel\n(Observable state + commands)"]
    VM2["AgencyRequestsViewModel\n(Observable state + Realtime)"]
    VM3["AdminMonitoringViewModel\n(Observable state + KPIs)"]
  end

  subgraph Model["Model & Repository Layer (js/models/*)"]
    M1["JobPost Model & Repo"]
    M2["JobFlow Model & Repo"]
    M3["MatchResult Model & Repo"]
    M4["Notification Model & Repo"]
  end

  subgraph Backends["Hybrid Cloud Backends"]
    SB["Supabase PostgreSQL + Storage + Realtime\n(labor_requests, job_flows, job_matches,\nlistings, ratings, notifications, uploads)"]
    FB["Firebase Auth + Firestore DSS\n(Logins, Profiles, DSS Weights & Rules)"]
  end

  V1 <-->|"watches state / invokes commands"| VM1
  V2 <-->|"watches state / invokes commands"| VM2
  V3 <-->|"watches state / invokes commands"| VM3

  VM1 --> M1 & M2 & M3 & M4
  VM2 --> M1 & M2 & M3
  VM3 --> M1 & M2 & M3

  M1 & M2 & M4 --> SB
  M3 --> FB
  M3 --> SB
```

---

## Folder Structure

```text
client/js/
├── viewmodels/
│   ├── client-job-posting.vm.js       # Post job, run DSS matching, send request to agency
│   └── client-assigned-workers.vm.js  # Search, icon filters, Agency -> Job Title -> Farm Workers
└── views/
    ├── client-job-posting.view.js     # Binds Client dashboard busy/sync states & events
    └── client-assigned-workers.view.js# Renders Assigned Workers search, icon toolbar, agency drill-down

agency/js/
├── viewmodels/
│   ├── agency-requests.vm.js          # Incoming client requests, DSS matches, response persistence
│   └── agency-track-progress.vm.js    # Deployed jobs, worker names, & client daily attendance feed
└── views/
    ├── agency-requests.view.js        # Binds Agency dashboard incoming counts & sync status
    └── agency-track-progress.view.js  # Renders Agency Track Progress list & worker attendance screen

admin/js/
├── viewmodels/
│   └── admin-monitoring.vm.js         # All jobs, flows, matches, and live KPI counts
└── views/
    └── admin-monitoring.view.js       # Binds Admin monitoring counters & sync status

shared/js/
├── mvvm/
│   └── observable.js                  # ObservableViewModel base, createCommand, bindElement
└── models/                            # Domain entities, validation rules, & Repositories (NO DOM)
    ├── job-post.model.js              # JobPost validation (rate >= ₱450, dates, workers) + Supabase Repo
    ├── job-flow.model.js              # JobFlow lifecycle status counts + Supabase Realtime Repo
    ├── match-result.model.js          # Firebase DSS rules invocation + Supabase job_matches Repo
    └── notification.model.js          # Supabase Realtime notifications Repo
```

---

## Strict Layer Boundaries

1. **Models (`js/models/*`)**:
   - Own entity normalization (`fromRecord`), validation (`validate`), and persistence (`Repository`).
   - Must **never** access `document` or DOM elements.
2. **ViewModels (`js/viewmodels/*`)**:
   - Extend `ObservableViewModel` (`getState()`, `setState()`, `watch(key, cb)`, `subscribe(cb)`).
   - Expose UI state (`loadingJobs`, `postingJob`, `sendingRequest`, `syncStatus`, `error`, `jobs`, `flows`, `matches`, `counts`) and commands (`createJobPost`, `sendRequestToAgency`, `loadMatches`, `saveFlowUpdate`, `loadAll`).
   - Must **never** access `document` or DOM elements directly (making them 100% unit-testable in Node).
3. **Views (`js/views/*` + HTML pages)**:
   - Only read/update DOM elements and dispatch user intent to ViewModel commands.
   - Never call Supabase or Firebase SDKs directly.

---

## Running MVVM Tests

```powershell
node tests/mvvm-check.js
node tests/rules-lock-check.js
```
