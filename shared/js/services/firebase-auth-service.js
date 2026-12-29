/*  FarmEZ — Firebase Authentication Service
 *  Handles registration, login, logout, and session persistence.
 */

import { auth, db, storage } from "./firebase-config.js?v=20261217s";
import { uploadToSupabaseStorage } from "./supabase-storage-service.js?v=20261217s";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  applyActionCode,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  doc, setDoc, getDoc, updateDoc, deleteField, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import {
  ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js";

/* ID files go to Cloud Storage. Local data URLs are only a fallback if upload fails. */
const USE_CLOUD_STORAGE = true;
const LOCAL_FALLBACK_MAX_BYTES = 600 * 1024;

/* ─── helpers ─── */

const AUTH_TOKEN_KEY = "farmez_auth_token";
const AUTH_UID_KEY = "farmez_auth_uid";
const AUTH_TOKEN_EXP_KEY = "farmez_auth_token_exp";

function parseJwtExpMs(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return 0;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return payload && payload.exp ? Number(payload.exp) * 1000 : 0;
  } catch (e) {
    return 0;
  }
}

async function issueAuthToken(user, forceRefresh = false) {
  if (!user || typeof user.getIdToken !== "function") return null;
  try {
    const token = await user.getIdToken(forceRefresh);
    if (!token) return null;
    const expMs = parseJwtExpMs(token) || (Date.now() + 55 * 60 * 1000);
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_UID_KEY, String(user.uid || ""));
    localStorage.setItem(AUTH_TOKEN_EXP_KEY, String(expMs));
    return { token, uid: String(user.uid || ""), exp: expMs };
  } catch (e) {
    console.warn("Could not issue Firebase Auth ID token:", e && e.message ? e.message : e);
    return null;
  }
}

function clearAuthToken() {
  [AUTH_TOKEN_KEY, AUTH_UID_KEY, AUTH_TOKEN_EXP_KEY].forEach((k) => {
    try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
  });
}

function storedUidForRole(role) {
  try {
    if (role === "agency") {
      const a = JSON.parse(localStorage.getItem("farmez_agency") || localStorage.getItem("farmez_current_agency") || "null");
      return a && a.id ? String(a.id) : "";
    }
    if (role === "admin" || role === "super_admin") {
      const a = JSON.parse(localStorage.getItem("farmez_admin_session") || "null");
      return a && a.id ? String(a.id) : "";
    }
    const c = JSON.parse(localStorage.getItem("farmez_user") || "null");
    return c && c.id ? String(c.id) : "";
  } catch (e) {
    return "";
  }
}

async function verifyAuthToken(expectedRole) {
  try {
    if (typeof auth.authStateReady === "function") await auth.authStateReady();
  } catch (e) { /* ignore */ }
  const user = auth.currentUser;
  if (!user) {
    return { valid: false, reason: "no_firebase_user" };
  }
  const role = expectedRole || localStorage.getItem("farmez_role") || "";
  const expectedUid = role ? storedUidForRole(role) : "";
  if (expectedUid && expectedUid !== String(user.uid)) {
    return { valid: false, reason: "uid_mismatch" };
  }
  const issued = await issueAuthToken(user, false);
  if (!issued || !issued.token) {
    return { valid: false, reason: "token_failed" };
  }
  return {
    valid: true,
    uid: issued.uid,
    token: issued.token,
    exp: issued.exp,
    email: user.email || "",
    role,
  };
}

function stampSavedRole(role) {
  if (!window.FarmEZSession) return;
  const kind = role === "agency" ? "agency" : (role === "admin" || role === "super_admin" ? "admin" : "client");
  window.FarmEZSession.stamp(kind);
}

function saveSession(role, userData) {
  const safe = { ...userData };
  delete safe.password_hash;
  delete safe.password_marker;
  delete safe.created_at;
  // Never dump multi-MB base64 ID/permit/title scans into localStorage (causes Chrome 5 MB QuotaExceededError)
  ["id_document", "selfie_document", "title_document", "clearance_document"].forEach((k) => {
    if (typeof safe[k] === "string" && safe[k].startsWith("data:") && safe[k].length > 512) {
      safe[k] = "uploaded";
    }
  });
  const write = (k, v) => {
    try { localStorage.setItem(k, v); } catch (e) {
      try {
        localStorage.removeItem("farmez_agency_catalog_cache_v1");
        localStorage.removeItem("farmez_job_flow");
        localStorage.setItem(k, v);
      } catch (e2) { /* keep in memory */ }
    }
  };
  write("farmez_role", role);
  if (role === "agency") {
    write("farmez_agency_logged_in", "true");
    write("farmez_agency", JSON.stringify(safe));
    write("farmez_current_agency", JSON.stringify(safe));
    stampSavedRole(role);
    return;
  }
  if (role === "admin" || role === "super_admin") {
    write("farmez_admin_logged_in", "true");
    write("farmez_admin_session", JSON.stringify({
      id: safe.id,
      name: safe.name || safe.full_name || safe.email || "Admin",
      email: safe.email || "",
      role
    }));
    stampSavedRole(role);
    return;
  }
  write("farmez_logged_in", "true");
  write("farmez_user_role", role || "client");
  write("farmez_user", JSON.stringify(safe));
  stampSavedRole(role || "client");
}

function clearSession() {
  [
    "farmez_role",
    "farmez_user",
    "farmez_logged_in",
    "farmez_user_role",
    "farmez_agency",
    "farmez_agency_logged_in",
    "farmez_current_agency",
    "farmez_admin_session",
    "farmez_admin_logged_in",
    "farmez_client_session_expires",
    "farmez_agency_session_expires",
    "farmez_admin_session_expires",
    AUTH_TOKEN_KEY,
    AUTH_UID_KEY,
    AUTH_TOKEN_EXP_KEY
  ].forEach((key) => localStorage.removeItem(key));
}

function getSession() {
  const role = localStorage.getItem("farmez_role");
  const raw  = localStorage.getItem("farmez_user");
  return role && raw ? { role, user: JSON.parse(raw) } : null;
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label || "Operation"} timed out`)), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read uploaded file"));
    reader.readAsDataURL(file);
  });
}

/** Shrink images so Firestore docs stay under the 1MB limit and registration stays fast. */
async function compressImageFile(file, maxEdge = 960, quality = 0.72) {
  if (!file || !String(file.type || "").startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) return null;
    return readFileAsDataUrl(blob);
  } catch (e) {
    console.warn("Image compress skipped:", e.message || e);
    return null;
  }
}

async function storeDocumentLocally(file) {
  if (!file) return null;
  const meta = {
    name: file.name || "document",
    size: file.size || 0,
    type: file.type || "application/octet-stream",
    stored: "local"
  };

  const compressed = await compressImageFile(file);
  if (compressed && compressed.length <= LOCAL_FALLBACK_MAX_BYTES * 1.37) {
    return compressed;
  }

  if (file.size <= LOCAL_FALLBACK_MAX_BYTES && String(file.type || "").startsWith("image/")) {
    try {
      return await readFileAsDataUrl(file);
    } catch (e) {
      console.warn("Local file read failed:", e.message);
    }
  }

  // Lightweight marker — registration never blocks on cloud Storage
  return `localdoc://${encodeURIComponent(meta.name)}?size=${meta.size}&type=${encodeURIComponent(meta.type)}`;
}

/** Upload an ID, clearance, contract, or proof. Uses Supabase Storage first so Firebase Storage limits never block uploads. */
async function uploadFile(file, folder) {
  if (!file) return null;
  const uid = (auth.currentUser && auth.currentUser.uid) || "";

  const type = String(file.type || "");
  if (type && !/^image\//.test(type) && type !== "application/pdf") {
    throw new Error("Upload a photo or PDF. Other file types are not accepted.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("That file is larger than 5 MB. Choose a smaller photo or PDF.");
  }

  // Primary: Supabase Storage (5 MB limit, avoids Firebase Storage quota & Firestore 1 MB doc bloat)
  try {
    return await withTimeout(uploadToSupabaseStorage(file, folder || "documents", uid), 20000, "Supabase upload");
  } catch (sbErr) {
    console.warn("Supabase Storage upload failed — falling back:", sbErr.message || sbErr);
  }

  if (!USE_CLOUD_STORAGE || !storage || !uid) {
    return storeDocumentLocally(file);
  }

  try {
    const safeName = String(file.name || "document").replace(/[^\w.\-]+/g, "_");
    const path = `${folder}/${uid}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, path);
    await withTimeout(uploadBytes(storageRef, file, { contentType: type || "application/octet-stream" }), 20000, "Storage upload");
    return await withTimeout(getDownloadURL(storageRef), 10000, "Storage download URL");
  } catch (e) {
    console.warn("Storage upload failed — using local document fallback:", e.message || e);
    return storeDocumentLocally(file);
  }
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function friendlyAuthError(err) {
  const code = String((err && err.code) || "");
  if (code === "auth/email-already-in-use") {
    return "This email is already registered. Log in, or use a different email.";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/weak-password") {
    return "Password must be at least 6 characters.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error. Check your connection and try again.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Email registration is not enabled for this Firebase project.";
  }
  if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return "This email is already registered. Use that account's password, or choose a different email.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many email attempts. Wait a few minutes, then try again.";
  }
  const msg = String((err && err.message) || err || "Registration failed");
  return msg.replace(/^Firebase:\s*Error\s*\(([^)]+)\)\.?$/i, "Registration failed ($1).");
}

async function ensureAuthUser(emailNorm, password) {
  const current = auth.currentUser;
  if (current && normalizeEmail(current.email) === emailNorm) return current;
  // A previous address stays signed in until we sign it out. Otherwise the
  // verification message can be sent for that first address instead of the
  // one on the form (Gmail, Yahoo, Outlook, or any other inbox).
  if (current) {
    try { await signOut(auth); } catch (e) { /* the next sign-in replaces it */ }
  }
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailNorm, password);
    return cred.user;
  } catch (err) {
    if (err && err.code === "auth/email-already-in-use") {
      const cred = await signInWithEmailAndPassword(auth, emailNorm, password);
      return cred.user;
    }
    throw err;
  }
}

function verificationContinueUrl() {
  const path = window.location.pathname.replace(/(?:(?:client|agency|admin|super-admin|tools)\/)?[^/]*$/i, "email-verified.html");
  return `${window.location.origin}${path}`;
}

function waitForAuthUser(timeoutMs = 5000) {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (user) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { unsub(); } catch (e) { /* ignore */ }
      resolve(user || null);
    };
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) finish(user);
    });
    const timer = setTimeout(() => finish(auth.currentUser), timeoutMs);
  });
}

async function sendRegistrationVerification({ email, password, displayName, code }) {
  const emailNorm = normalizeEmail(email);
  const passwordValue = String(password || "");
  const otp = String(code || "").replace(/\D/g, "");
  if (!emailNorm || !/^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(emailNorm)) {
    throw new Error("Please enter a valid email address.");
  }
  if (passwordValue.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  try {
    const user = await ensureAuthUser(emailNorm, passwordValue);
    const name = String(displayName || "").trim().slice(0, 40);
    // The code is stored as the account name so the FarmEZ email greeting
    // contains it. Registration replaces that name with the person's real name.
    if (otp) {
      await updateProfile(user, { displayName: otp });
    } else if (name) {
      try { await updateProfile(user, { displayName: name }); } catch (e) { /* name is optional */ }
    }
    await user.reload();
    if (user.emailVerified) {
      if (name) {
        try { await updateProfile(user, { displayName: name }); } catch (e) { /* ignore */ }
      }
      return { ok: true, alreadyVerified: true, emailLink: true };
    }

    const settings = { url: verificationContinueUrl(), handleCodeInApp: false };
    try {
      await sendEmailVerification(user, settings);
    } catch (err) {
      if (err && (err.code === "auth/unauthorized-continue-uri" || err.code === "auth/invalid-continue-uri")) {
        await sendEmailVerification(user);
      } else {
        throw err;
      }
    }
    return { ok: true, emailLink: true };
  } catch (err) {
    throw new Error(friendlyAuthError(err));
  }
}

async function refreshVerifiedUser(user) {
  await user.reload();
  try { await user.getIdToken(true); } catch (e) { /* token refresh is optional */ }
  await user.reload();
  return !!user.emailVerified;
}

function assertSameEmail(user, expectedEmail) {
  const expected = normalizeEmail(expectedEmail);
  const actual = normalizeEmail(user && user.email);
  if (expected && actual && expected !== actual) {
    throw new Error("This code belongs to a different email. Press Resend email so a new code is sent to " + expected + ".");
  }
}

async function confirmRegistrationEmail(expectedEmail) {
  const user = await waitForAuthUser();
  if (!user) {
    throw new Error("Send the verification email first, and keep this registration page open.");
  }
  assertSameEmail(user, expectedEmail);
  const verified = await refreshVerifiedUser(user);
  if (!verified) {
    throw new Error("That email is not verified yet. Enter the 6-digit code from the message, or click the link, then try again.");
  }
  return { ok: true, email: user.email || "" };
}

async function applyRegistrationActionCode(actionCode, expectedEmail) {
  const code = String(actionCode || "").trim();
  if (!code) throw new Error("Paste the verification code from the email.");
  try {
    await applyActionCode(auth, code);
  } catch (err) {
    const kind = err && err.code;
    if (kind === "auth/invalid-action-code" || kind === "auth/expired-action-code") {
      const user = await waitForAuthUser(1500);
      if (user && await refreshVerifiedUser(user)) {
        assertSameEmail(user, expectedEmail);
        return { ok: true, email: user.email || "" };
      }
    }
    throw new Error(kind === "auth/expired-action-code"
      ? "That code has expired. Press Resend email and use the new message."
      : "That code was not accepted. Copy the 6-digit code from the email, or click the link in the message.");
  }
  const user = auth.currentUser;
  if (user) {
    await refreshVerifiedUser(user);
    assertSameEmail(user, expectedEmail);
  }
  return { ok: true, email: (user && user.email) || "" };
}

/* ─── Register Agency ─── */

async function registerAgency({ agencyName, contactNumber, email, password, serviceAreas, jobTypes, idDocument, clearanceDocument, latitude, longitude }) {
  try {
  const emailNorm = normalizeEmail(email);
  const user = await ensureAuthUser(emailNorm, password);
  const uid  = user.uid;
  if (agencyName) {
    try { await updateProfile(user, { displayName: String(agencyName) }); } catch (e) {}
  }

  // Resolve docs with timeout/fallback so Auth users are never left without a Firestore profile
  const [idDocUrl, clearanceDocUrl] = await Promise.all([
    uploadFile(idDocument, "agencies/id_docs"),
    uploadFile(clearanceDocument, "agencies/clearance_docs")
  ]);

  const data = {
    uid,
    agency_name:         agencyName,
    contact_number:      contactNumber,
    email:               emailNorm,
    service_areas:       Array.isArray(serviceAreas) ? serviceAreas : (serviceAreas || []),
    job_types:           jobTypes      || [],
    id_document:         idDocUrl,
    clearance_document:  clearanceDocUrl,
    latitude:            latitude  || null,
    longitude:           longitude || null,
    is_verified:         false,
    status:              "pending",
    decline_count:       0,
    rejection_reason:    null,
    role:                "agency",
    created_at:          serverTimestamp()
  };

  await setDoc(doc(db, "agencies", uid), data);
  await issueAuthToken(user);
  saveSession("agency", {
    id: uid,
    ...data,
    name: agencyName,
    agencyName,
    agency_name: agencyName,
    is_verified: 0,
    status: "pending"
  });
  return { success: true, uid, ...data };
  } catch (err) {
    throw new Error(friendlyAuthError(err));
  }
}

/* ─── Register Client ─── */

async function registerClient({ fullName, contact, email, password, residentialAddress, farmLocation, idDocument, selfieDocument, titleDocument, latitude, longitude }) {
  try {
  const emailNorm = normalizeEmail(email);
  const user = await ensureAuthUser(emailNorm, password);
  const uid  = user.uid;
  if (fullName) {
    try { await updateProfile(user, { displayName: String(fullName) }); } catch (e) {}
  }

  const [idDocUrl, selfieUrl, titleUrl] = await Promise.all([
    uploadFile(idDocument, "clients/id_docs"),
    selfieDocument ? uploadFile(selfieDocument, "clients/selfie_docs") : Promise.resolve(""),
    titleDocument ? uploadFile(titleDocument, "clients/title_docs") : Promise.resolve("")
  ]);

  // Residential address is contact info only — never treated as verified farm location.
  // farm_location stays empty until the client sets a farm site later (e.g. job posting).
  const address = String(residentialAddress || "").trim();

  const data = {
    uid,
    full_name:             fullName,
    contact,
    email:                 emailNorm,
    residential_address:   address,
    farm_location:         farmLocation || "",
    id_document:           idDocUrl,
    selfie_document:       selfieUrl || "",
    title_document:        titleUrl || "",
    agency_id:             null,
    latitude:              latitude  || null,
    longitude:             longitude || null,
    is_verified:           false,
    status:                "pending",
    decline_count:         0,
    rejection_reason:      null,
    rejection_notes:       null,
    role:                  "client",
    created_at:            serverTimestamp()
  };

  await setDoc(doc(db, "clients", uid), data);
  await issueAuthToken(user);
  saveSession("client", {
    id: uid,
    ...data,
    name: fullName,
    fullName,
    is_verified: 0,
    status: "pending"
  });
  return { success: true, uid, ...data };
} catch (err) {
  throw new Error(friendlyAuthError(err));
}
}

/* ─── Login (multi-role) ─── */

async function stripStoredPasswords(col, id, data) {
  if (!data || (data.password_hash == null && data.password_marker == null)) return;
  try {
    await updateDoc(doc(db, col, id), {
      password_hash: deleteField(),
      password_marker: deleteField(),
      password_updated_at: deleteField()
    });
  } catch (e) {
    console.warn("Could not remove stored password fields:", e.message || e);
  }
}

async function login(email, password, preferredRole) {
  const emailNorm = normalizeEmail(email);
  const roleMap = {
    agency: "agencies",
    client: "clients",
    worker: "workers",
    admin: "admins",
    agencies: "agencies",
    clients: "clients",
    workers: "workers",
    admins: "admins",
  };

  const preferredCol = preferredRole ? (roleMap[preferredRole] || preferredRole) : null;
  const allCols = ["clients", "agencies", "workers", "admins"];
  const rolesToCheck = preferredCol
    ? [preferredCol, ...allCols.filter((c) => c !== preferredCol)]
    : allCols;

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, emailNorm, password);
  } catch (authErr) {
    const code = authErr && authErr.code;
    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-email") {
      throw new Error("Invalid email or password.");
    }
    if (code === "auth/too-many-requests") {
      throw new Error("Too many attempts. Wait a few minutes, then try again.");
    }
    if (code === "auth/network-request-failed") {
      throw new Error("Network error. Check your connection and try again.");
    }
    throw authErr;
  }
  const uid = cred.user.uid;

  for (const col of rolesToCheck) {
    const snap = await getDoc(doc(db, col, uid));
    if (!snap.exists()) continue;
    const data = snap.data();
    const role = data.role || (col === "agencies" ? "agency" : col.replace(/s$/, ""));
    await stripStoredPasswords(col, uid, data);
    await issueAuthToken(cred.user);
    const userRecord = { id: uid, ...data, role };
    saveSession(role, userRecord);
    return { success: true, role, user: userRecord };
  }

  throw new Error(
    "Account profile is incomplete (registration was interrupted). Please register again with a new email, or contact support."
  );
}

/* ─── Admin Login ─── */

async function adminLogin(email, password, role) {
  const emailNorm = String(email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, emailNorm, password);
  const uid  = cred.user.uid;
  const snap = await getDoc(doc(db, "admins", uid));

  if (!snap.exists()) throw new Error("Admin account not found. Ask a super admin to create your account.");
  const data = snap.data();
  if (role && data.role !== role) throw new Error(`Not authorized as ${role}. This account is "${data.role}".`);

  await issueAuthToken(cred.user);
  saveSession(data.role, { id: uid, ...data });
  return { success: true, role: data.role, user: { id: uid, ...data } };
}

/* ─── Logout ─── */

async function logout() {
  clearSession();
  clearAuthToken();
  try { await signOut(auth); } catch (e) { /* ignore */ }
}

/* ─── Auth State Observer ─── */

function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

function localSessionActive() {
  const role = localStorage.getItem("farmez_role");
  const session = window.FarmEZSession;
  if (session && role) {
    if (role === "agency") return session.isActive("agency");
    if (role === "admin" || role === "super_admin") return session.isActive("admin");
    if (role === "client") return session.isActive("client");
  }
  return localStorage.getItem("farmez_logged_in") === "true"
    || localStorage.getItem("farmez_agency_logged_in") === "true"
    || localStorage.getItem("farmez_admin_logged_in") === "true"
    || Boolean(localStorage.getItem("farmez_user") || localStorage.getItem("farmez_agency") || localStorage.getItem("farmez_admin_session"));
}

function loggedOutOnPurpose() {
  try { return sessionStorage.getItem("farmez_block_back") === "1"; } catch (e) { return false; }
}

/* Verify live Firebase Auth JWT token on every page load.
 * Fixes stale localStorage cache (e.g. Chrome auto-entering dashboard with auth.currentUser == null). */
async function resumeAuthSession() {
  try {
    if (typeof auth.authStateReady === "function") await auth.authStateReady();
    const user = auth.currentUser;
    const hasLocal = localSessionActive();

    if (hasLocal) {
      const role = localStorage.getItem("farmez_role") || "";
      const expectedUid = storedUidForRole(role);
      if (!user) {
        // Stale localStorage session with NO live Firebase Auth token (causes Firestore permission-denied / stuck skeletons!)
        clearSession();
        clearAuthToken();
        try {
          sessionStorage.setItem("farmez_token_invalid_reason", "missing_firebase_auth");
          window.dispatchEvent(new CustomEvent("farmez:auth-token-invalid", {
            detail: { reason: "missing_firebase_auth", role }
          }));
        } catch (e) { /* ignore */ }
        return null;
      }
      if (expectedUid && expectedUid !== String(user.uid)) {
        // Stored localStorage account does not match the live Firebase Auth token UID
        clearSession();
        clearAuthToken();
        try {
          sessionStorage.setItem("farmez_token_invalid_reason", "uid_mismatch");
          window.dispatchEvent(new CustomEvent("farmez:auth-token-invalid", {
            detail: { reason: "uid_mismatch", role }
          }));
        } catch (e) { /* ignore */ }
        return null;
      }
      // Valid Firebase Auth user matches local session — issue/refresh JWT token cleanly
      try { sessionStorage.removeItem("farmez_token_invalid_reason"); } catch (e) { /* ignore */ }
      await issueAuthToken(user, false);
      return { role, uid: user.uid, tokenVerified: true };
    }

    if (loggedOutOnPurpose() || !user) {
      clearAuthToken();
      return null;
    }

    // Real Firebase Auth session exists in IndexedDB but localStorage metadata was cleared — restore + issue token
    await issueAuthToken(user, false);
    const lookups = [
      ["clients", "client"],
      ["agencies", "agency"],
      ["admins", "admin"]
    ];
    for (let i = 0; i < lookups.length; i += 1) {
      const col = lookups[i][0];
      const fallback = lookups[i][1];
      const snap = await getDoc(doc(db, col, user.uid));
      if (!snap.exists()) continue;
      const data = snap.data() || {};
      const role = data.role || fallback;
      const record = Object.assign({}, data, {
        id: user.uid,
        email: data.email || user.email || ""
      });
      delete record.password_hash;
      delete record.password_marker;
      if (role === "agency" && typeof window.persistAgencySession === "function") {
        window.persistAgencySession(record, record.email);
      } else if (role === "admin" || role === "super_admin") {
        saveSession(role, record);
      } else if (typeof window.persistClientSession === "function") {
        window.persistClientSession(record, record.email);
      } else {
        saveSession(role === "agency" ? "agency" : "client", record);
      }
      return { role: role, user: record, tokenVerified: true };
    }
  } catch (e) {
    console.warn("Could not restore the FarmEZ session", e && e.message ? e.message : e);
  }
  return null;
}

export {
  registerAgency,
  registerClient,
  sendRegistrationVerification,
  confirmRegistrationEmail,
  applyRegistrationActionCode,
  login,
  adminLogin,
  logout,
  onAuthChange,
  resumeAuthSession,
  issueAuthToken,
  verifyAuthToken,
  clearAuthToken,
  getSession,
  clearSession,
  saveSession,
  uploadFile
};
