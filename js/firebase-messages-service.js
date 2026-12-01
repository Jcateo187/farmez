/*  FarmEZ — Firebase Application Messages Service
 *  Real-time messaging between admin and users during verification.
 */

import { db } from "./firebase-config.js";
import { addDocument, queryDocuments } from "./firebase-db-service.js";
import {
  collection, query, where, orderBy, onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

async function sendMessage({ userId, userRole, senderRole, message }) {
  return addDocument("application_messages", {
    user_id:     userId,
    user_role:   userRole,
    sender_role: senderRole,
    message
  });
}

async function getMessages(userId, userRole) {
  return queryDocuments("application_messages", [
    { field: "user_id",   op: "==", value: userId },
    { field: "user_role", op: "==", value: userRole }
  ], { field: "created_at", dir: "asc" });
}

function subscribeMessages(userId, userRole, callback) {
  const q = query(
    collection(db, "application_messages"),
    where("user_id",   "==", userId),
    where("user_role", "==", userRole),
    orderBy("created_at", "asc")
  );
  return onSnapshot(q, snap => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  });
}

export { sendMessage, getMessages, subscribeMessages };
