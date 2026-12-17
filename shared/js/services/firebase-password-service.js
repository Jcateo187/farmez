/**
 * FarmEZ password reset.
 *
 * Passwords live in Firebase Auth only. The reset email carries a verification
 * code. Firestore must not store a password, a hash used as a login fallback,
 * or a reversible password marker.
 */
import { auth } from "./firebase-config.js?v=20261217s";
import {
  confirmPasswordReset,
  sendPasswordResetEmail,
  verifyPasswordResetCode
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isResetEmail(email) {
  return /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(normalizeEmail(email));
}

/** Pulls the verification code out of a pasted code or the email link. */
export function extractResetCode(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  const fromLink = value.match(/[?&]oobCode=([^&#\s]+)/i);
  if (fromLink) {
    try { return decodeURIComponent(fromLink[1]); }
    catch (e) { return fromLink[1]; }
  }
  return value.replace(/\s+/g, "");
}

export async function sendResetPasswordEmail(email) {
  const trimmed = normalizeEmail(email);
  if (!isResetEmail(trimmed)) {
    throw new Error("Enter the email address on your FarmEZ account.");
  }
  const settings = {
    url: window.location.href.split("#")[0],
    handleCodeInApp: false
  };
  try {
    try {
      await sendPasswordResetEmail(auth, trimmed, settings);
    } catch (err) {
      const code = err && err.code;
      if (code === "auth/unauthorized-continue-uri" || code === "auth/invalid-continue-uri") {
        await sendPasswordResetEmail(auth, trimmed);
      } else {
        throw err;
      }
    }
  } catch (err) {
    if (err && err.code === "auth/user-not-found") {
      return { ok: true };
    }
    throw err;
  }
  return { ok: true };
}

/**
 * Checks the verification code from the reset email.
 * @returns {Promise<{ oobCode: string, email: string }>}
 */
export async function verifyResetPasswordCode(rawCode) {
  const oobCode = extractResetCode(rawCode);
  if (!oobCode) {
    throw new Error("Enter the verification code from the email.");
  }
  const email = await verifyPasswordResetCode(auth, oobCode);
  return { oobCode, email: normalizeEmail(email) };
}

export async function completePasswordReset({ oobCode, newPassword }) {
  const code = extractResetCode(oobCode);
  const password = String(newPassword || "");
  if (!code) throw new Error("Enter the verification code from the email.");
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");
  await confirmPasswordReset(auth, code, password);
  return { ok: true };
}

export async function resetPasswordVerified({ ticket, newPassword } = {}) {
  return completePasswordReset({ oobCode: ticket, newPassword });
}

/** @deprecated Anyone who knew an email could call this. It no longer changes a password. */
export async function resetPasswordDirect() {
  throw new Error("Use Forgot Password. FarmEZ will email you a verification code.");
}

export function friendlyResetError(err) {
  if (!err) return "Could not reset the password.";
  const code = err.code || "";
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please try again later.";
  if (code === "auth/network-request-failed") {
    return "Network error. Check your connection and try again.";
  }
  if (code === "auth/invalid-action-code") {
    return "That verification code is invalid or was already used. Request a new one.";
  }
  if (code === "auth/expired-action-code") {
    return "That verification code has expired. Request a new one.";
  }
  if (code === "auth/weak-password") return "Password must be at least 6 characters.";
  if (code === "auth/unauthorized-continue-uri" || code === "auth/invalid-continue-uri") {
    return "This page is not an authorized reset address. Open FarmEZ from localhost and try again.";
  }
  return err.message || "Could not reset the password.";
}
