/*  FarmEZ — Firebase Configuration & Initialization
 *  Loaded via CDN modules in every HTML page.
 *  All other firebase-*.js files import from here.
 */

import { initializeApp }   from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth }          from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore }     from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { getStorage }       from "https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js";

const firebaseConfig = {
  apiKey:            "AIzaSyC8inUbse5nMJGXCSpWvEO70L4Goy2cFK4",
  authDomain:        "farmez-c72cc.firebaseapp.com",
  projectId:         "farmez-c72cc",
  storageBucket:     "farmez-c72cc.firebasestorage.app",
  messagingSenderId: "204329380702",
  appId:             "1:204329380702:web:ee417a221199d3beec7dcf",
  measurementId:     "G-PFS1TKW26L"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

let storage = null;
try { storage = getStorage(app); } catch(e) { console.warn("Storage init skipped:", e.message); }

console.log("🔥 Firebase initialized", { auth: !!auth, db: !!db, storage: !!storage });

export { app, auth, db, storage };
