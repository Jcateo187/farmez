/*  FarmEZ — Firebase Admin Service
 *  All admin operations: list users, verify, reject, manage workers.
 */

import { db } from "./firebase-config.js";
import {
  getDocument, updateDocument,   queryDocuments, subscribeCollection, getAllAgencies, getAllClients,
  getAllWorkers, getWorkersByAgency, getAllAdmins, createAdmin
} from "./firebase-db-service.js";
import { uploadFile } from "./firebase-auth-service.js";
import {
  doc, updateDoc, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const FARMEZ_MAX_DECLINE_ATTEMPTS = 3;

function formatStamp(date) {
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function serializeStamp(v) {
  if (!v) return "";
  if (typeof v === "string") {
    const parsed = new Date(v);
    return Number.isNaN(parsed.getTime()) ? v : formatStamp(parsed);
  }
  try {
    if (typeof v.toDate === "function") return formatStamp(v.toDate());
    if (v.seconds) return formatStamp(new Date(v.seconds * 1000));
  } catch (e) { /* ignore */ }
  return "";
}

/* ─── Get all users for admin table ─── */

function normalizeStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "verified" || s === "approved") return "approved";
  if (s === "rejected") return "needs_resubmission";
  return status || "pending";
}

function normalizeUsers(list, role) {
  return (list || []).map((u) => ({
    ...u,
    type: role,
    role,
    name: u.agency_name || u.full_name || u.name || u.email || "Unknown",
    phone: u.contact_number || u.contact || u.phone || "",
    status: normalizeStatus(u.status),
    is_verified: u.is_verified === true || u.is_verified === 1 || normalizeStatus(u.status) === "approved",
    created_at: serializeStamp(u.created_at)
  }));
}

async function adminGetUsers() {
  const [agencies, clients] = await Promise.all([getAllAgencies(), getAllClients()]);
  return [
    ...normalizeUsers(agencies, "agency"),
    ...normalizeUsers(clients, "client")
  ];
}

function subscribeAdminUsers(callback) {
  let agencies = [];
  let clients = [];
  const emit = () => callback([
    ...normalizeUsers(agencies, "agency"),
    ...normalizeUsers(clients, "client")
  ]);
  const stopAgencies = subscribeCollection("agencies", [], (rows) => {
    agencies = rows || [];
    emit();
  });
  const stopClients = subscribeCollection("clients", [], (rows) => {
    clients = rows || [];
    emit();
  });
  return () => {
    if (typeof stopAgencies === "function") stopAgencies();
    if (typeof stopClients === "function") stopClients();
  };
}

/* ─── Get single user detail ─── */

async function adminGetUserDetail(id, type) {
  const col  = type === "agency" ? "agencies" : "clients";
  const user = await getDocument(col, id);
  if (!user) throw new Error("User not found");

  if (user.status === "rejected") user.status = "needs_resubmission";
  user.created_at = serializeStamp(user.created_at);

  let workers = [];
  if (type === "agency") {
    workers = await getWorkersByAgency(id);
  }

  return { user, workers };
}

/* ─── Verify / approve a user ─── */

async function adminVerifyUser(id, type) {
  const col = type === "agency" ? "agencies" : "clients";
  await updateDocument(col, id, {
    is_verified:      true,
    status:           "approved",
    rejection_reason: null,
    rejection_notes:  null,
    decline_count:    0
  });
  return { success: true };
}

/* ─── Reject a user with reason ─── */

async function adminRejectUser(id, type, reason, notes) {
  const col  = type === "agency" ? "agencies" : "clients";
  const user = await getDocument(col, id);
  if (!user) throw new Error("User not found");

  const newCount = (user.decline_count || 0) + 1;
  const newStatus = newCount >= FARMEZ_MAX_DECLINE_ATTEMPTS
    ? "application_failed"
    : "needs_resubmission";

  const notesText = String(notes || "").trim();
  const reasonText = String(reason || "").trim() || "No reason provided";
  // Keep the predefined reason in rejection_reason; optional free-text in rejection_notes.
  // Also append notes to rejection_reason for older UI that only reads one field.
  const storedReason = notesText ? `${reasonText} — ${notesText}` : reasonText;

  await updateDocument(col, id, {
    status:           newStatus,
    rejection_reason: storedReason,
    rejection_notes:  notesText || null,
    decline_count:    newCount,
    is_verified:      false
  });

  return { success: true, newStatus, decline_count: newCount };
}

/* ─── Get workers (with optional agency filter) ─── */

async function adminGetWorkers(agencyId) {
  return agencyId ? getWorkersByAgency(agencyId) : getAllWorkers();
}

/* ─── Update a worker ─── */

async function adminUpdateWorker(workerId, data) {
  await updateDocument("workers", workerId, data);
  return { success: true };
}

/* ─── Resubmit documents ─── */

async function resubmitDocuments(userId, role, files) {
  const col = role === "agency" ? "agencies" : "clients";
  const updates = {};

  if (files.idDocument) {
    updates.id_document = await uploadFile(files.idDocument, `${col}/id_docs`);
  }
  if (files.clearanceDocument) {
    updates.clearance_document = await uploadFile(files.clearanceDocument, `${col}/clearance_docs`);
  }

  updates.status           = "pending";
  updates.rejection_reason = null;
  updates.rejection_notes  = null;

  await updateDocument(col, userId, updates);
  return { success: true };
}

/* ─── Check user status ─── */

async function checkStatus(userId, role) {
  const col  = role === "agency" ? "agencies" : "clients";
  const user = await getDocument(col, userId);
  if (!user) throw new Error("User not found");

  return {
    is_verified:      user.is_verified,
    status:           user.status === "rejected" ? "needs_resubmission" : user.status,
    rejection_reason: user.rejection_reason || null,
    decline_count:    user.decline_count    || 0
  };
}

/* ─── Super admin: create admin ─── */

async function superAdminCreateAdmin(uid, data) {
  await createAdmin(uid, data);
  return { success: true };
}

/* ─── Super admin: list all admins ─── */

async function superAdminListAdmins() {
  return getAllAdmins();
}

/* ─── Super admin: list all users ─── */

async function superAdminListUsers() {
  const [agencies, clients, workers] = await Promise.all([
    getAllAgencies(), getAllClients(), getAllWorkers()
  ]);
  return { agencies, clients, workers };
}

export {
  FARMEZ_MAX_DECLINE_ATTEMPTS,
  adminGetUsers,
  subscribeAdminUsers,
  adminGetUserDetail,
  adminVerifyUser,
  adminRejectUser,
  adminGetWorkers,
  adminUpdateWorker,
  resubmitDocuments,
  checkStatus,
  superAdminCreateAdmin,
  superAdminListAdmins,
  superAdminListUsers
};
