/**
 * Shared staff (admin / super_admin) Firebase login helper.
 */
import { auth, db } from "./firebase-config.js?v=20261217s";
import { issueAuthToken } from "./firebase-auth-service.js?v=20261217s";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

export async function staffLogin(email, password, requiredRole) {
  const emailNorm = String(email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, emailNorm, password);
  const uid = cred.user.uid;
  const snap = await getDoc(doc(db, "admins", uid));

  if (!snap.exists()) {
    const err = new Error(
      "This email exists in Firebase Auth, but there is no matching document in Firestore collection 'admins'. Create admins/{uid} in Firebase Console first."
    );
    err.code = "farmez/no-admin-doc";
    throw err;
  }

  const data = snap.data();
  if (requiredRole && data.role !== requiredRole) {
    const err = new Error(
      `This account is "${data.role}", not "${requiredRole}". Use the correct login page (${
        data.role === "super_admin" ? "super-admin/login.html" : "admin/login.html"
      }).`
    );
    err.code = "farmez/wrong-role";
    throw err;
  }

  await issueAuthToken(cred.user);
  return {
    success: true,
    role: data.role,
    user: { id: uid, ...data }
  };
}

export function friendlyAuthError(err) {
  const code = err && err.code;
  if (code === "auth/user-not-found") return "No account found with this email. Create the staff account in Firebase Console first.";
  if (code === "auth/wrong-password") return "Incorrect password.";
  if (code === "auth/invalid-credential") return "Invalid email or password. If this is a new setup, create the staff account in Firebase Console.";
  if (code === "auth/too-many-requests") return "Too many attempts. Try again later.";
  if (code === "auth/network-request-failed") return "Network error. Check your internet connection and that you opened this page via http://localhost (not file://).";
  if (code === "auth/operation-not-allowed") return "Email/Password login is not enabled in Firebase Console → Authentication.";
  if (code === "farmez/no-admin-doc" || code === "farmez/wrong-role") return err.message;
  if (String(err.message || "").toLowerCase().includes("permission")) {
    return "Firestore permission denied. Publish updated firestore.rules or use test mode.";
  }
  return err.message || "Login failed.";
}
