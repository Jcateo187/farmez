# FarmEZ — Supabase Data & Storage Setup (Hybrid with Firebase Auth + DSS Rules)

## How data is split

| System | Responsibility |
|--------|----------------|
| **Firebase** | User logins & authentication (`Auth`), user/admin/worker profiles, security rules (`firestore.rules`, `storage.rules`), and **DSS matching rules/weights** (`js/farmez-matching-config.js`, `js/firebase-matching-engine.js`, `labor_services`). |
| **Supabase** | All high-volume user-submitted data & file uploads: `labor_requests`, `job_flows`, `job_matches`, `agency_listings`, `agency_ratings`, `notifications`, `application_messages`, and the `farmez-uploads` Storage bucket (IDs, clearances, notarized contracts, payment receipts up to 5 MB). |

This prevents Firebase storage/quota errors from blocking new job postings or silently dropping agency job deliveries, while keeping existing Firebase user logins and DSS rules intact.

---

## One-time setup via Supabase CLI (v3.5.0 — already initialized in this repo)

The Supabase CLI project ([`supabase/config.jsonc`](supabase/config.jsonc)) and migration ([`supabase/migrations/20261207000001_farmez_schema.sql`](supabase/migrations/20261207000001_farmez_schema.sql)) are already created.

Run these 3 commands from the project folder in PowerShell:

```powershell
cd "d:\Development\FarmEZ\farmez-main (1)\farmez-main"
npx supabase login
npx supabase link bgijrsebdhqdzjvcmwqc
npx supabase db push --remote
```

*(If `db push --remote` prompts for or needs the DB password, pass `-p "<YOUR_DB_PASSWORD>"`.)*

### Alternative: Supabase Dashboard SQL Editor

1. Open your Supabase project dashboard:
   `https://supabase.com/dashboard/project/bgijrsebdhqdzjvcmwqc`
2. Go to **SQL Editor → New query**.
3. Copy [`database/supabase_schema.sql`](database/supabase_schema.sql), paste into the SQL Editor, and click **Run**.

### Verify everything works

1. Start FarmEZ locally (`node server.js` or `npm start`) and open:
   `http://localhost:8000/tools/supabase-check.html`
2. Confirm all 7 tables + Firebase DSS rules show **PASS**, then click **Run Live Write + Storage Test** to verify job-post writes and Storage uploads end-to-end.

---

## Security reminders

1. **Client-side keys:** [`js/supabase-config.js`](js/supabase-config.js) uses **only** your public Project URL and Publishable Key (`sb_publishable_...`). Never place your PostgreSQL database password or `service_role` secret key in any `.js` or `.html` file.
2. **Rotate DB password if shared:** If your database password was shared in chat or logs, rotate it in **Supabase Dashboard → Project Settings → Database**.
3. **Optional production RLS lock-down (Firebase Third-Party Auth):**
   Once you are ready to enforce strict per-user PostgreSQL RLS using Firebase JWTs:
   - In **Supabase Dashboard → Authentication → Third-Party Auth**, add **Firebase Auth** with Project ID `farmez-c72cc`.
   - Run [`database/supabase_rls_firebase_auth.sql`](database/supabase_rls_firebase_auth.sql) in the SQL Editor.
   - Set `USE_FIREBASE_THIRD_PARTY_AUTH = true` in [`js/supabase-config.js`](js/supabase-config.js).
