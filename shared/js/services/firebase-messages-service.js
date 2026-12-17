/*  FarmEZ — Application Messages Service (Supabase Primary + Legacy Firebase Read Merge)
 *  Real-time messaging between admin and users during verification.
 */

import { addDocument, queryDocuments } from "./firebase-db-service.js?v=20261217s";
import { isSupabaseOffline } from "./supabase-config.js?v=20261217s";
import {
  sbSendMessage, sbGetMessages, sbSubscribeMessages
} from "./supabase-data-service.js?v=20261217s";

function mergeMessages(sbRows, legacyRows) {
  const map = new Map();
  (legacyRows || []).forEach((row) => { if (row && row.id) map.set(String(row.id), row); });
  (sbRows || []).forEach((row) => { if (row && row.id) map.set(String(row.id), row); });
  return [...map.values()].sort((a, b) => {
    const ta = a.created_at?.seconds ? a.created_at.seconds * 1000 : Date.parse(a.created_at || 0) || 0;
    const tb = b.created_at?.seconds ? b.created_at.seconds * 1000 : Date.parse(b.created_at || 0) || 0;
    return ta - tb;
  });
}

async function sendMessage({ userId, userRole, senderRole, message }) {
  if (!isSupabaseOffline()) {
    try {
      return await sbSendMessage({ userId, userRole, senderRole, message });
    } catch (err) {
      console.warn("[FarmEZ] Supabase sendMessage fallback to Firestore:", err?.message || err);
    }
  }
  return addDocument("application_messages", {
    user_id: String(userId || ""),
    user_role: String(userRole || ""),
    sender_role: String(senderRole || ""),
    message: String(message || "").slice(0, 4000),
  });
}

async function getMessages(userId, userRole) {
  const fsQuery = () => queryDocuments("application_messages", [
    { field: "user_id",   op: "==", value: userId },
    { field: "user_role", op: "==", value: userRole }
  ], { field: "created_at", dir: "asc" });
  if (isSupabaseOffline()) {
    return (await fsQuery().catch(() => [])) || [];
  }
  const [sbRes, fsRes] = await Promise.allSettled([
    sbGetMessages(userId, userRole),
    fsQuery(),
  ]);
  const sbRows = sbRes.status === "fulfilled" ? (sbRes.value || []) : [];
  const legacyRows = fsRes.status === "fulfilled" ? (fsRes.value || []) : [];
  if (sbRes.status === "rejected" && !isSupabaseOffline()) {
    console.warn("[FarmEZ] Supabase application_messages read fallback:", sbRes.reason?.message || sbRes.reason);
  }
  if (sbRes.status === "rejected" && fsRes.status === "rejected") {
    throw sbRes.reason || fsRes.reason;
  }
  return mergeMessages(sbRows, legacyRows);
}

function subscribeMessages(userId, userRole, callback) {
  let legacyCache = [];
  let latestSb = [];
  let closed = false;

  queryDocuments("application_messages", [
    { field: "user_id",   op: "==", value: userId },
    { field: "user_role", op: "==", value: userRole }
  ], { field: "created_at", dir: "asc" })
    .then((rows) => {
      if (closed) return;
      legacyCache = rows || [];
      if (latestSb.length || legacyCache.length) callback(mergeMessages(latestSb, legacyCache));
    })
    .catch(() => {});

  const stopSb = sbSubscribeMessages(userId, userRole, (rows) => {
    if (closed) return;
    latestSb = rows || [];
    callback(mergeMessages(latestSb, legacyCache));
  });

  return () => {
    closed = true;
    if (typeof stopSb === "function") stopSb();
  };
}

export { sendMessage, getMessages, subscribeMessages };
