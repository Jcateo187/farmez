/*  FarmEZ — Supabase Configuration & Client Initialization
 *  Architecture:
 *    • Firebase handles Auth, user profiles, and DSS matching rules/catalog.
 *    • Supabase handles high-volume user data (job posts, job flows, matches,
 *      listings, ratings, notifications, messages) and Storage uploads.
 *
 *  Security note:
 *    Only the public Project URL and Publishable Key live in client-side JS.
 *    NEVER put the PostgreSQL database password or secret service_role key here.
 */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { auth } from "./firebase-config.js?v=20261217s";

const SUPABASE_URL = "https://bgijrsebdhqdzjvcmwqc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_30eap5yv4lDKRUs8twNYPQ_J4zC-0ga";
const SUPABASE_BUCKET = "farmez-uploads";

/*  Set to true ONLY after:
 *    1. Enabling Firebase Third-Party Auth in Supabase Dashboard
 *       (Authentication -> Third-Party Auth -> Add Firebase -> Project ID: farmez-c72cc)
 *    2. Running database/supabase_rls_firebase_auth.sql in Supabase SQL Editor
 */
const USE_FIREBASE_THIRD_PARTY_AUTH = false;

const SUPABASE_FETCH_TIMEOUT_MS = 900;
const SUPABASE_OFFLINE_COOLDOWN_MS = 900000;
const SUPABASE_OFFLINE_KEY = "farmez_sb_offline_until";
const _activeControllers = new Set();
let _sbOfflineUntil = 0;
let _sbOfflineLogged = false;

function readSavedOfflineUntil() {
  const now = Date.now();
  let best = _sbOfflineUntil;
  try {
    const s = Number(sessionStorage.getItem(SUPABASE_OFFLINE_KEY) || 0);
    if (s > best && s - now <= SUPABASE_OFFLINE_COOLDOWN_MS) best = s;
  } catch (e) { /* ignore */ }
  try {
    const l = Number(localStorage.getItem(SUPABASE_OFFLINE_KEY) || 0);
    if (l > best && l - now <= SUPABASE_OFFLINE_COOLDOWN_MS) best = l;
  } catch (e) { /* ignore */ }
  _sbOfflineUntil = best;
  return best;
}

readSavedOfflineUntil();

function isSupabaseOffline() {
  if (Date.now() < _sbOfflineUntil) return true;
  return Date.now() < readSavedOfflineUntil();
}

function markSupabaseOffline(reason) {
  _sbOfflineUntil = Date.now() + SUPABASE_OFFLINE_COOLDOWN_MS;
  try { sessionStorage.setItem(SUPABASE_OFFLINE_KEY, String(_sbOfflineUntil)); } catch (e) { /* ignore */ }
  try { localStorage.setItem(SUPABASE_OFFLINE_KEY, String(_sbOfflineUntil)); } catch (e) { /* ignore */ }
  // Immediately abort any other in-flight Supabase requests so dashboards don't wait on a dead host.
  _activeControllers.forEach((ctrl) => {
    try { ctrl.abort(); } catch (e) { /* ignore */ }
  });
  _activeControllers.clear();
  if (!_sbOfflineLogged) {
    _sbOfflineLogged = true;
    console.warn(
      "⚡ Supabase host is currently unreachable (project paused or offline) — automatically falling back to Firebase Firestore.",
      reason || SUPABASE_URL
    );
  }
}

function resetSupabaseCircuit() {
  _sbOfflineUntil = 0;
  _sbOfflineLogged = false;
  try { sessionStorage.removeItem(SUPABASE_OFFLINE_KEY); } catch (e) { /* ignore */ }
  try { localStorage.removeItem(SUPABASE_OFFLINE_KEY); } catch (e) { /* ignore */ }
}

async function farmezSupabaseFetch(input, init = {}) {
  if (isSupabaseOffline()) {
    throw new Error("Supabase temporarily offline — using Firebase Firestore fallback.");
  }
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  if (controller) _activeControllers.add(controller);
  const externalSignal = init && init.signal;
  if (controller && externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  const timer = controller
    ? setTimeout(() => controller.abort(), SUPABASE_FETCH_TIMEOUT_MS)
    : null;
  try {
    const res = await fetch(input, controller ? { ...init, signal: controller.signal } : init);
    return res;
  } catch (err) {
    // DNS failure (ERR_NAME_NOT_RESOLVED), offline, or timeout: trip the circuit breaker immediately
    // so PostgREST retry loops never stall dashboard loading for 30+ seconds.
    markSupabaseOffline(err && err.message ? err.message : "network error");
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (controller) _activeControllers.delete(controller);
  }
}

const clientOptions = {
  global: {
    fetch: farmezSupabaseFetch,
  },
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
  realtime: {
    params: {
      eventsPerSecond: 5,
    },
  },
};

if (USE_FIREBASE_THIRD_PARTY_AUTH) {
  clientOptions.accessToken = async () => {
    try {
      const user = auth && auth.currentUser;
      if (!user) return null;
      return await user.getIdToken();
    } catch (e) {
      return null;
    }
  };
}

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, clientOptions);

function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && supabase);
}

function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || err.details || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("does not exist"))
  );
}

function formatSupabaseError(err, fallback = "Database request failed.") {
  if (!err) return fallback;
  if (isMissingTableError(err)) {
    return "Supabase tables are not initialized yet. Run database/supabase_schema.sql in Supabase Dashboard -> SQL Editor, then refresh.";
  }
  const code = String(err.code || "");
  const msg = String(err.message || err.error_description || "").trim();
  if (code === "42501" || msg.toLowerCase().includes("row-level security")) {
    return "Supabase blocked this action due to Row Level Security policies. Re-run database/supabase_schema.sql in Supabase SQL Editor.";
  }
  if (msg.toLowerCase().includes("bucket not found")) {
    return "Supabase Storage bucket 'farmez-uploads' was not found. Run database/supabase_schema.sql in Supabase SQL Editor.";
  }
  if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("network") || msg.toLowerCase().includes("offline") || msg.toLowerCase().includes("abort")) {
    return "Could not reach Supabase (project may be paused). Using Firebase Firestore fallback.";
  }
  return msg || fallback;
}

function makeId(prefix = "rec") {
  const rand = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
    : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

console.log("⚡ Supabase initialized for FarmEZ data & storage", {
  url: SUPABASE_URL,
  bucket: SUPABASE_BUCKET,
  firebaseJwtMode: USE_FIREBASE_THIRD_PARTY_AUTH,
});

export {
  supabase,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_BUCKET,
  USE_FIREBASE_THIRD_PARTY_AUTH,
  isSupabaseConfigured,
  isSupabaseOffline,
  markSupabaseOffline,
  resetSupabaseCircuit,
  isMissingTableError,
  formatSupabaseError,
  makeId,
};
