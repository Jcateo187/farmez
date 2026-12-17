/*  FarmEZ — Firebase Firestore CRUD Service
 *  Generic + domain-specific CRUD for all collections.
 */

import { auth, db } from "./firebase-config.js?v=20261217s";
import { isSupabaseOffline } from "./supabase-config.js?v=20261217s";
import { sbAddNotification, sbSubscribeNotifications } from "./supabase-data-service.js?v=20261217s";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, addDoc, setDoc, getDoc, getDocs, updateDoc, deleteDoc,
  query, where, orderBy, limit, onSnapshot, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

/* Wait until Firebase Auth has finished restoring its IndexedDB session
 * so initial Firestore queries never fire prematurely with request.auth == null. */
let _authReadyPromise = null;
function waitForAuthReady(timeoutMs = 1200) {
  if (auth && auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!_authReadyPromise) {
    const ready = (auth && typeof auth.authStateReady === "function")
      ? auth.authStateReady().then(() => auth.currentUser || null).catch(() => null)
      : new Promise((resolve) => {
          if (!auth) { resolve(null); return; }
          const unsub = onAuthStateChanged(auth, (u) => {
            try { unsub(); } catch (e) { /* ignore */ }
            resolve(u || null);
          }, () => resolve(null));
        });
    const timer = new Promise((resolve) => setTimeout(() => resolve((auth && auth.currentUser) || null), timeoutMs));
    _authReadyPromise = Promise.race([ready, timer]);
  }
  return _authReadyPromise;
}

/* Short-lived read deduplicator so early page-boot prefetch promises are
 * seamlessly reused by dashboard controllers with zero duplicate Firestore reads. */
const _readCache = new Map();
function dedupeRead(key, fn, ttlMs = 30000) {
  const now = Date.now();
  const hit = _readCache.get(key);
  if (hit && hit.expiresAt > now) return hit.promise;
  const promise = Promise.resolve().then(fn).catch((err) => {
    const cur = _readCache.get(key);
    if (cur && cur.promise === promise) _readCache.delete(key);
    throw err;
  });
  _readCache.set(key, { promise, expiresAt: now + ttlMs });
  return promise;
}
function invalidateReadCache(prefix) {
  if (!prefix) { _readCache.clear(); return; }
  for (const key of _readCache.keys()) {
    if (key.startsWith(prefix)) _readCache.delete(key);
  }
}

/* Firestore Quota / Offline Circuit Breaker — prevents infinite 14s+ stalls when
 * Firebase Spark daily quota (429 RESOURCE_EXHAUSTED) is reached. */
const FS_QUOTA_COOLDOWN_MS = 45000;
const FS_QUOTA_KEY = "farmez_fs_quota_until";
let _fsQuotaUntil = 0;
let _fsQuotaLogged = false;

function readSavedFsQuotaUntil() {
  const now = Date.now();
  let best = _fsQuotaUntil;
  try {
    const s = Number(sessionStorage.getItem(FS_QUOTA_KEY) || 0);
    if (s > best && s - now <= FS_QUOTA_COOLDOWN_MS) best = s;
  } catch (e) { /* ignore */ }
  _fsQuotaUntil = best;
  return best;
}
readSavedFsQuotaUntil();

function emitQuotaBannerOnce(reason) {
  if (_fsQuotaLogged) return;
  _fsQuotaLogged = true;
  console.warn("🔥 Firestore quota/timeout circuit tripped — pausing cloud reads briefly:", reason);
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("farmez:cloud-quota", {
        detail: { service: "firebase", code: "resource-exhausted", message: String(reason || "Quota exceeded") },
      }));
    }
  } catch (e) { /* ignore */ }
}

function isFirestoreQuotaExceeded() {
  const active = Date.now() < _fsQuotaUntil || Date.now() < readSavedFsQuotaUntil();
  if (active && !_fsQuotaLogged) {
    emitQuotaBannerOnce("Firebase Spark daily read quota (429 RESOURCE_EXHAUSTED) cooldown active.");
  }
  return active;
}

function markFirestoreQuotaExceeded(reason) {
  _fsQuotaUntil = Date.now() + FS_QUOTA_COOLDOWN_MS;
  try { sessionStorage.setItem(FS_QUOTA_KEY, String(_fsQuotaUntil)); } catch (e) { /* ignore */ }
  emitQuotaBannerOnce(reason);
}

function resetFirestoreCircuit() {
  _fsQuotaUntil = 0;
  _fsQuotaLogged = false;
  try { sessionStorage.removeItem(FS_QUOTA_KEY); } catch (e) { /* ignore */ }
  try { localStorage.removeItem(FS_QUOTA_KEY); } catch (e) { /* ignore */ }
}

function withQueryTimeout(promise, ms = 6500, label = "Firestore query") {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out (cloud quota exceeded or slow connection).`);
      err.code = "resource-exhausted";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).catch((err) => {
    const code = String(err?.code || "").toLowerCase();
    const msg = String(err?.message || "").toLowerCase();
    if (code.includes("permission-denied") || code.includes("unauthenticated") || msg.includes("insufficient permissions")) {
      if (!(auth && auth.currentUser)) {
        try {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("farmez:auth-token-invalid", {
              detail: { reason: "firestore_unauthenticated", code }
            }));
          }
        } catch (e) { /* ignore */ }
      }
    } else if (code.includes("resource-exhausted") || code.includes("deadline-exceeded") || msg.includes("quota") || msg.includes("timed out")) {
      markFirestoreQuotaExceeded(err?.message || code);
    }
    throw err;
  }).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/* ═══════════════════════════════════════════
   Generic helpers (reusable for any collection)
   ═══════════════════════════════════════════ */

async function addDocument(col, data) {
  invalidateReadCache(col + ":");
  await waitForAuthReady();
  const ref = await addDoc(collection(db, col), {
    ...data,
    created_at: serverTimestamp()
  });
  return ref.id;
}

async function setDocument(col, id, data) {
  invalidateReadCache(col + ":");
  await waitForAuthReady();
  await setDoc(doc(db, col, id), { ...data, created_at: serverTimestamp() });
}

async function getDocument(col, id) {
  if (isFirestoreQuotaExceeded()) {
    const err = new Error("Firebase quota reached — using cached data.");
    err.code = "resource-exhausted";
    throw err;
  }
  await waitForAuthReady();
  const snap = await withQueryTimeout(getDoc(doc(db, col, id)), 6500, `Firestore ${col}/${id}`);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function updateDocument(col, id, data) {
  invalidateReadCache(col + ":");
  await waitForAuthReady();
  await updateDoc(doc(db, col, id), { ...data, updated_at: serverTimestamp() });
}

async function deleteDocument(col, id) {
  invalidateReadCache(col + ":");
  await waitForAuthReady();
  await deleteDoc(doc(db, col, id));
}

async function queryDocuments(col, conditions = [], sortBy = null, max = null) {
  if (isFirestoreQuotaExceeded()) {
    const err = new Error("Firebase quota reached — using cached data.");
    err.code = "resource-exhausted";
    throw err;
  }
  await waitForAuthReady();
  const constraints = conditions.map(c => where(c.field, c.op, c.value));
  if (sortBy) constraints.push(orderBy(sortBy.field, sortBy.dir || "asc"));
  if (max)    constraints.push(limit(max));
  const q   = query(collection(db, col), ...constraints);
  const snap = await withQueryTimeout(getDocs(q), 6500, `Firestore ${col}`);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function subscribeCollection(col, conditions, callback, onError) {
  let closed = false;
  let unsubSnap = null;
  let unsubAuth = null;

  const attach = () => {
    if (closed || isFirestoreQuotaExceeded()) return;
    if (typeof unsubSnap === "function") {
      try { unsubSnap(); } catch (e) { /* ignore */ }
      unsubSnap = null;
    }
    const constraints = (conditions || []).map(c => where(c.field, c.op, c.value));
    const q = query(collection(db, col), ...constraints);
    unsubSnap = onSnapshot(
      q,
      (snap) => {
        if (!closed) callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        console.warn(`[FarmEZ] Firestore live listener (${col}) error:`, err && err.message ? err.message : err);
        if (auth && !auth.currentUser && !unsubAuth) {
          unsubAuth = onAuthStateChanged(auth, (nextUser) => {
            if (closed || !nextUser) return;
            if (typeof unsubAuth === "function") {
              try { unsubAuth(); } catch (e) { /* ignore */ }
              unsubAuth = null;
            }
            attach();
          });
        }
        if (typeof onError === "function") onError(err);
      }
    );
  };

  waitForAuthReady().then(() => {
    if (!closed) attach();
  });

  return () => {
    closed = true;
    if (typeof unsubSnap === "function") {
      try { unsubSnap(); } catch (e) { /* ignore */ }
    }
    if (typeof unsubAuth === "function") {
      try { unsubAuth(); } catch (e) { /* ignore */ }
    }
  };
}

/* ═══════════════════════════════════════════
   Agencies
   ═══════════════════════════════════════════ */

const getAgency          = (id)   => dedupeRead(`agencies:doc:${id}`, () => getDocument("agencies", id));
const updateAgency       = (id, d) => updateDocument("agencies", id, d);
async function getVerifiedAgencies(maxCount = 35) {
  return dedupeRead(`agencies:verified:${maxCount}`, async () => {
    await waitForAuthReady();
    // Always filter by is_verified == true first so firestore.rules allows non-admin clients & agencies to read.
    let rows = [];
    try {
      rows = await queryDocuments("agencies", [{ field: "is_verified", op: "==", value: true }], null, maxCount);
    } catch (err) {
      console.warn("[FarmEZ] getVerifiedAgencies(is_verified==true) failed:", err && err.message ? err.message : err);
      try {
        rows = await queryDocuments("agencies", [], null, maxCount);
      } catch (fallbackErr) {
        throw err;
      }
    }
    return (rows || []).filter((a) => {
      const verified = a.is_verified === true || a.is_verified === 1 || a.is_verified === "1";
      const status = String(a.status || "").toLowerCase();
      if (status && status !== "approved" && status !== "verified") return false;
      return verified;
    });
  });
}
const getAgenciesWithLocation = () => queryDocuments("agencies", [
  { field: "is_verified", op: "==", value: true }
]);
const getAllAgencies       = (maxCount = null) => dedupeRead(`agencies:all:${maxCount || 'all'}`, () => queryDocuments("agencies", [], null, maxCount));

/* ═══════════════════════════════════════════
   Clients
   ═══════════════════════════════════════════ */

const getClient     = (id)    => dedupeRead(`clients:doc:${id}`, () => getDocument("clients", id));
const updateClient  = (id, d) => updateDocument("clients", id, d);
const getAllClients  = (maxCount = null) => dedupeRead(`clients:all:${maxCount || 'all'}`, () => queryDocuments("clients", [], null, maxCount));

/* ═══════════════════════════════════════════
   Workers
   ═══════════════════════════════════════════ */

async function addWorker(data) {
  return addDocument("workers", {
    agency_id:      data.agency_id || null,
    first_name:     data.first_name,
    last_name:      data.last_name,
    middle_initial: data.middle_initial || "",
    username:       data.username,
    email:          data.email,
    phone:          data.phone || "",
    age:            data.age || null,
    gender:         data.gender || "",
    skills:         data.skills || [],
    is_available:   true,
    status:         "active"
  });
}

const getWorker           = (id)    => getDocument("workers", id);
const updateWorker        = (id, d) => updateDocument("workers", id, d);
async function getWorkersByAgency(aid, maxCount = null) {
  return dedupeRead(`workers:agency:${aid}:${maxCount || 'all'}`, async () => {
    if (isFirestoreQuotaExceeded()) {
      const err = new Error("Firebase quota reached — using cached data.");
      err.code = "resource-exhausted";
      throw err;
    }
    await waitForAuthReady();
    const constraints = [where("agency_id", "==", aid)];
    if (maxCount) constraints.push(limit(maxCount));
    const q = query(collection(db, "workers"), ...constraints);
    const snap = await withQueryTimeout(getDocs(q), 6500, "Firestore workers");
    return snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        ...data,
        id: data.id || d.id,
        firestoreId: d.id,
      };
    });
  });
}
const getAllWorkers        = ()      => dedupeRead("workers:all", () => queryDocuments("workers"));

/* ═══════════════════════════════════════════
   Admins
   ═══════════════════════════════════════════ */

const getAdmin     = (id)    => getDocument("admins", id);
const getAllAdmins  = ()      => dedupeRead("admins:all", () => queryDocuments("admins"));

async function addNotification(data) {
  if (!data || !data.userId) return null;
  if (!isSupabaseOffline()) {
    try {
      return await sbAddNotification(data);
    } catch (err) {
      console.warn("[FarmEZ] Supabase addNotification fallback to Firestore:", err?.message || err);
    }
  }
  return addDocument("notifications", {
    userId: String(data.userId),
    recipientType: String(data.recipientType || ""),
    title: String(data.title || "Notification").slice(0, 180),
    message: String(data.message || "").slice(0, 1800),
    category: String(data.category || "system"),
    refId: String(data.refId || ""),
    read: false,
  });
}

function subscribeNotifications(userId, callback) {
  let legacyCache = [];
  let latestSb = [];
  let closed = false;

  const mergeNotes = (primary, legacy) => {
    const map = new Map();
    (legacy || []).forEach((row) => { if (row && row.id) map.set(String(row.id), row); });
    (primary || []).forEach((row) => { if (row && row.id) map.set(String(row.id), row); });
    return [...map.values()];
  };

  queryDocuments("notifications", [{ field: "userId", op: "==", value: String(userId) }])
    .then((rows) => {
      if (closed) return;
      legacyCache = rows || [];
      if (latestSb.length || legacyCache.length) callback(mergeNotes(latestSb, legacyCache));
    })
    .catch(() => {});

  const stopSb = sbSubscribeNotifications(String(userId), (rows) => {
    if (closed) return;
    latestSb = rows || [];
    callback(mergeNotes(latestSb, legacyCache));
  });

  return () => {
    closed = true;
    if (typeof stopSb === "function") stopSb();
  };
}

async function createAdmin(uid, data) {
  await setDoc(doc(db, "admins", uid), {
    email:      data.email,
    name:       data.name || "",
    role:       data.role || "admin",
    created_at: serverTimestamp()
  });
}

export {
  /* auth & cache helpers */
  waitForAuthReady,
  dedupeRead,
  invalidateReadCache,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  resetFirestoreCircuit,
  /* generic */
  addDocument, setDocument, getDocument, updateDocument, deleteDocument,
  queryDocuments, subscribeCollection,
  /* agencies */
  getAgency, updateAgency, getVerifiedAgencies, getAgenciesWithLocation, getAllAgencies,
  /* clients */
  getClient, updateClient, getAllClients,
  /* workers */
  addWorker, getWorker, updateWorker, getWorkersByAgency, getAllWorkers,
  /* admins */
  getAdmin, getAllAdmins, createAdmin,
  addNotification, subscribeNotifications,
  /* re-export for convenience */
  serverTimestamp, increment
};
