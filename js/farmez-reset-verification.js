/**
 * FarmEZ password-reset verification.
 *
 * Proves the person owns the account before any password is changed, using a
 * one-time code delivered by email or SMS. Configure delivery in
 * js/farmez-otp-config.js.
 *
 * Codes live in the Firestore collection `password_reset_codes`. Only a hash of
 * the code is stored, each code is single-use, expires, and burns after too
 * many wrong attempts.
 *
 * Demo-grade by design: this runs entirely in the browser to match the rest of
 * the FarmEZ auth flow. A production build would issue and verify codes in a
 * Cloud Function so the client never touches the code document.
 */
import { auth, db } from "./firebase-config.js";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, query, where, getDocs, addDoc, doc, getDoc, updateDoc,
  serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const CODES_COLLECTION = "password_reset_codes";
const COOLDOWN_KEY = "farmez_reset_cooldown";

function cfg() {
  return window.FarmEZOtpConfig || {
    enabled: true,
    smsMode: "demo",
    codeLength: 6,
    expiryMinutes: 10,
    resendCooldownSeconds: 60,
    maxAttempts: 5,
    defaultCountryCode: "+63"
  };
}

/* ─── formatting helpers ─── */

export function isEmail(value) {
  return /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(String(value || "").trim());
}

/** Turns 09171234567 / 639171234567 / +63 917 123 4567 into +639171234567. */
export function normalizePhone(raw, countryCode) {
  const cc = countryCode || cfg().defaultCountryCode || "+63";
  let digits = String(raw || "").replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) return digits;

  const ccDigits = cc.replace("+", "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  else if (digits.startsWith(ccDigits)) digits = digits.slice(ccDigits.length);
  return `${cc}${digits}`;
}

/** Last 4 digits only, so we never echo a full number back to the page. */
export function maskPhone(phone) {
  const p = String(phone || "");
  if (p.length <= 4) return p;
  return `${"•".repeat(Math.max(3, p.length - 4))}${p.slice(-4)}`;
}

export function maskEmail(email) {
  const [name, domain] = String(email || "").split("@");
  if (!domain) return email;
  const head = name.slice(0, 2);
  return `${head}${"•".repeat(Math.max(2, name.length - 2))}@${domain}`;
}

/* ─── code generation ─── */

function randomCode(length) {
  const max = 10 ** length;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % max).padStart(length, "0");
}

async function hashCode(requestId, code) {
  const data = new TextEncoder().encode(`${requestId}::${code}::farmez-otp`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ─── resend cooldown (client-side) ─── */

function cooldownRemaining(key) {
  try {
    const map = JSON.parse(sessionStorage.getItem(COOLDOWN_KEY) || "{}");
    const until = map[key] || 0;
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  } catch (e) {
    return 0;
  }
}

function startCooldown(key) {
  try {
    const map = JSON.parse(sessionStorage.getItem(COOLDOWN_KEY) || "{}");
    map[key] = Date.now() + (cfg().resendCooldownSeconds || 60) * 1000;
    sessionStorage.setItem(COOLDOWN_KEY, JSON.stringify(map));
  } catch (e) { /* ignore */ }
}

/* ─── account lookup ─── */

/**
 * Finds a client or agency by email address or registered contact number.
 * @param {{ identifier: string, role: 'client'|'agency' }} options
 */
export async function findAccount({ identifier, role }) {
  if (role !== "client" && role !== "agency") {
    throw new Error("Invalid account type.");
  }
  const col = role === "agency" ? "agencies" : "clients";
  const value = String(identifier || "").trim();
  if (!value) return null;

  if (isEmail(value)) {
    const snap = await getDocs(
      query(collection(db, col), where("email", "==", value.toLowerCase()))
    );
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, col, role, data: d.data() };
  }

  // Phone lookup: registration stores whatever the user typed, so compare
  // normalized forms rather than relying on an exact match.
  const target = normalizePhone(value);
  const snap = await getDocs(collection(db, col));
  const match = snap.docs.find(
    (d) => normalizePhone(d.data().contact_number) === target
  );
  if (!match) return null;
  return { id: match.id, col, role, data: match.data() };
}

/* ─── delivery: email ─── */

function loadEmailJs() {
  return new Promise((resolve, reject) => {
    if (typeof window.emailjs !== "undefined") return resolve(window.emailjs);
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/emailjs-com/3.2.0/email.min.js";
    script.onload = () => resolve(window.emailjs);
    script.onerror = () => reject(new Error("EmailJS library failed to load"));
    document.head.appendChild(script);
  });
}

function emailJsReady(config) {
  return !!config
    && !config.demoMode
    && config.publicKey && config.publicKey !== "YOUR_EMAILJS_PUBLIC_KEY"
    && config.serviceId && config.serviceId !== "YOUR_EMAILJS_SERVICE_ID"
    && config.templateId && config.templateId !== "YOUR_EMAILJS_TEMPLATE_ID";
}

async function sendEmailCode({ email, name, code, role }) {
  const config = window.FarmEZEmailConfig;
  const minutes = cfg().expiryMinutes || 10;
  const payload = {
    to_email: email,
    to_name: name || "FarmEZ User",
    subject: "FarmEZ Password Reset Code",
    message:
      `Your FarmEZ password reset code is ${code}.\n\n` +
      `It expires in ${minutes} minutes. If you did not request a password ` +
      `reset, you can ignore this message and your password will stay the same.`,
    account_type: role,
    status_label: "Password Reset",
    from_name: (config && config.fromName) || "FarmEZ"
  };

  if (!emailJsReady(config)) {
    console.info("[FarmEZ Reset Demo] Email code for", email, "=", code);
    return { delivered: false, simulated: true };
  }

  const emailjs = await loadEmailJs();
  emailjs.init(config.publicKey);
  await emailjs.send(config.serviceId, config.templateId, payload);
  return { delivered: true, simulated: false };
}

/* ─── delivery: SMS ─── */

let recaptcha = null;

async function ensureRecaptcha(containerId) {
  if (recaptcha) return recaptcha;
  recaptcha = new RecaptchaVerifier(auth, containerId, { size: "invisible" });
  await recaptcha.render();
  return recaptcha;
}

/** Firebase phone auth generates, sends and later verifies its own code. */
async function sendFirebaseSms({ phone, recaptchaContainerId }) {
  if (!recaptchaContainerId) {
    throw new Error("Missing reCAPTCHA container for phone verification.");
  }
  const verifier = await ensureRecaptcha(recaptchaContainerId);
  const confirmation = await signInWithPhoneNumber(auth, phone, verifier);
  return { confirmation, delivered: true, simulated: false };
}

async function sendSemaphoreSms({ phone, code }) {
  const minutes = cfg().expiryMinutes || 10;
  const res = await fetch(cfg().semaphoreEndpoint || "api/send_sms_code.php", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      number: phone,
      message: `Your FarmEZ password reset code is ${code}. It expires in ${minutes} minutes.`
    })
  });
  const out = await res.json().catch(() => ({}));

  // No API key yet: behave like demo mode so the flow stays usable.
  if (out.not_configured) {
    console.info("[FarmEZ Reset Demo] SMS gateway not configured. Code for", phone, "=", code);
    return { delivered: false, simulated: true };
  }

  if (!res.ok || out.success === false) {
    throw new Error(out.message || "SMS gateway rejected the request.");
  }
  return { delivered: true, simulated: false };
}

/* ─── public API ─── */

/**
 * Issues a reset code and delivers it over the chosen channel.
 *
 * @param {{ identifier: string, role: 'client'|'agency',
 *           channel: 'email'|'sms', recaptchaContainerId?: string }} options
 * @returns {Promise<object>} request handle to pass into verifyResetCode
 */
export async function requestResetCode({ identifier, role, channel, recaptchaContainerId }) {
  const config = cfg();
  if (channel !== "email" && channel !== "sms") {
    throw new Error("Choose email or SMS to receive your code.");
  }

  const account = await findAccount({ identifier, role });
  if (!account) {
    throw new Error(
      role === "agency"
        ? "No agency account matches that email or mobile number."
        : "No farm owner account matches that email or mobile number."
    );
  }

  const email = String(account.data.email || "").trim().toLowerCase();
  const phone = normalizePhone(account.data.contact_number);

  if (channel === "email" && !email) {
    throw new Error("This account has no email address on file. Try SMS instead.");
  }
  if (channel === "sms" && !phone) {
    throw new Error("This account has no mobile number on file. Try email instead.");
  }

  const cooldownKey = `${account.id}:${channel}`;
  const wait = cooldownRemaining(cooldownKey);
  if (wait > 0) {
    throw new Error(`Please wait ${wait} more second${wait === 1 ? "" : "s"} before requesting another code.`);
  }

  const useFirebasePhone = channel === "sms" && config.smsMode === "firebase";
  const code = useFirebasePhone ? null : randomCode(config.codeLength || 6);
  const expiresAt = Timestamp.fromMillis(
    Date.now() + (config.expiryMinutes || 10) * 60 * 1000
  );

  const ref = await addDoc(collection(db, CODES_COLLECTION), {
    account_col: account.col,
    account_id: account.id,
    role,
    email,
    channel,
    provider: useFirebasePhone ? "firebase_phone" : config.smsMode === "semaphore" && channel === "sms" ? "semaphore" : "farmez",
    destination_masked: channel === "email" ? maskEmail(email) : maskPhone(phone),
    code_hash: null,
    attempts: 0,
    verified: false,
    consumed: false,
    expires_at: expiresAt,
    created_at: serverTimestamp()
  });

  if (code) {
    await updateDoc(ref, { code_hash: await hashCode(ref.id, code) });
  }

  let delivery;
  try {
    if (channel === "email") {
      delivery = await sendEmailCode({
        email,
        name: account.data.full_name || account.data.agency_name || account.data.name,
        code,
        role
      });
    } else if (useFirebasePhone) {
      delivery = await sendFirebaseSms({ phone, recaptchaContainerId });
    } else if (config.smsMode === "semaphore") {
      delivery = await sendSemaphoreSms({ phone, code });
    } else {
      console.info("[FarmEZ Reset Demo] SMS code for", phone, "=", code);
      delivery = { delivered: false, simulated: true };
    }
  } catch (err) {
    await updateDoc(ref, { consumed: true, delivery_error: String(err.message || err) });
    throw err;
  }

  startCooldown(cooldownKey);

  return {
    requestId: ref.id,
    channel,
    role,
    accountId: account.id,
    accountCol: account.col,
    email,
    destinationMasked: channel === "email" ? maskEmail(email) : maskPhone(phone),
    expiresAt: expiresAt.toMillis(),
    simulated: !!delivery.simulated,
    /** Only populated in demo mode, so the page can show the code on screen. */
    demoCode: delivery.simulated ? code : null,
    /** Firebase phone-auth handle; not serializable, keep in memory only. */
    confirmation: delivery.confirmation || null
  };
}

/**
 * Checks the code the user typed. On success the request is marked verified and
 * can be handed to resetPasswordVerified() once.
 *
 * @param {{ request: object, code: string }} options
 */
export async function verifyResetCode({ request, code }) {
  const config = cfg();
  const entered = String(code || "").replace(/\D/g, "");
  if (!request || !request.requestId) {
    throw new Error("Request a new code first.");
  }
  if (!entered) {
    throw new Error("Enter the code you received.");
  }

  const ref = doc(db, CODES_COLLECTION, request.requestId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("This code is no longer valid. Request a new one.");

  const data = snap.data();
  if (data.consumed) throw new Error("This code was already used. Request a new one.");
  if (data.expires_at && data.expires_at.toMillis() < Date.now()) {
    await updateDoc(ref, { consumed: true });
    throw new Error("This code has expired. Request a new one.");
  }

  const maxAttempts = config.maxAttempts || 5;
  if ((data.attempts || 0) >= maxAttempts) {
    await updateDoc(ref, { consumed: true });
    throw new Error("Too many incorrect attempts. Request a new code.");
  }

  // Firebase phone auth verifies its own code; we only record the outcome.
  if (data.provider === "firebase_phone") {
    if (!request.confirmation) {
      throw new Error("Phone verification expired. Request a new code.");
    }
    try {
      await request.confirmation.confirm(entered);
    } catch (err) {
      await updateDoc(ref, { attempts: (data.attempts || 0) + 1 });
      throw err;
    }
    // The OTP was only an identity check, so don't leave a session behind.
    try { await signOut(auth); } catch (e) { /* ignore */ }
  } else {
    const expected = await hashCode(request.requestId, entered);
    if (expected !== data.code_hash) {
      const attempts = (data.attempts || 0) + 1;
      await updateDoc(ref, { attempts });
      const left = maxAttempts - attempts;
      throw new Error(
        left > 0
          ? `That code is incorrect. ${left} attempt${left === 1 ? "" : "s"} left.`
          : "That code is incorrect. Request a new code."
      );
    }
  }

  await updateDoc(ref, { verified: true, verified_at: serverTimestamp() });

  return {
    ticket: request.requestId,
    role: data.role,
    email: data.email,
    accountId: data.account_id,
    accountCol: data.account_col
  };
}

export function friendlyVerifyError(err) {
  if (!err) return "Could not verify that code.";
  const code = err.code || "";
  if (code === "auth/invalid-verification-code") return "That code is incorrect. Please check and try again.";
  if (code === "auth/code-expired") return "That code has expired. Request a new one.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please try again later.";
  if (code === "auth/invalid-phone-number") return "That mobile number is not in a valid format.";
  if (code === "auth/billing-not-enabled" || code === "auth/operation-not-allowed") {
    return "SMS verification is not enabled on this Firebase project. Use email, or enable Phone sign-in on the Blaze plan.";
  }
  if (code === "auth/captcha-check-failed") {
    return "reCAPTCHA check failed. Open this page through http://localhost and try again.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error. Open this page via http://localhost and check your connection.";
  }
  if (code === "permission-denied") {
    return "Firestore blocked the request. Publish the updated firestore.rules first.";
  }
  return err.message || "Could not verify that code.";
}

export { cooldownRemaining };
