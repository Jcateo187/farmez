/*  FarmEZ — Firebase Firestore CRUD Service
 *  Generic + domain-specific CRUD for all collections.
 */

import { db } from "./firebase-config.js";
import {
  collection, doc, addDoc, setDoc, getDoc, getDocs, updateDoc, deleteDoc,
  query, where, orderBy, limit, onSnapshot, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

/* ═══════════════════════════════════════════
   Generic helpers (reusable for any collection)
   ═══════════════════════════════════════════ */

async function addDocument(col, data) {
  const ref = await addDoc(collection(db, col), {
    ...data,
    created_at: serverTimestamp()
  });
  return ref.id;
}

async function setDocument(col, id, data) {
  await setDoc(doc(db, col, id), { ...data, created_at: serverTimestamp() });
}

async function getDocument(col, id) {
  const snap = await getDoc(doc(db, col, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function updateDocument(col, id, data) {
  await updateDoc(doc(db, col, id), { ...data, updated_at: serverTimestamp() });
}

async function deleteDocument(col, id) {
  await deleteDoc(doc(db, col, id));
}

async function queryDocuments(col, conditions = [], sortBy = null, max = null) {
  const constraints = conditions.map(c => where(c.field, c.op, c.value));
  if (sortBy) constraints.push(orderBy(sortBy.field, sortBy.dir || "asc"));
  if (max)    constraints.push(limit(max));
  const q   = query(collection(db, col), ...constraints);
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function subscribeCollection(col, conditions, callback) {
  const constraints = conditions.map(c => where(c.field, c.op, c.value));
  const q = query(collection(db, col), ...constraints);
  return onSnapshot(q, snap => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  });
}

/* ═══════════════════════════════════════════
   Agencies
   ═══════════════════════════════════════════ */

const getAgency          = (id)   => getDocument("agencies", id);
const updateAgency       = (id, d) => updateDocument("agencies", id, d);
async function getVerifiedAgencies() {
  const rows = await queryDocuments("agencies");
  return (rows || []).filter((a) => {
    const verified = a.is_verified === true || a.is_verified === 1 || a.is_verified === "1";
    const status = String(a.status || "").toLowerCase();
    if (status && status !== "approved") return false;
    return verified;
  });
}
const getAgenciesWithLocation = () => queryDocuments("agencies", [
  { field: "is_verified", op: "==", value: true }
]);
const getAllAgencies       = ()    => queryDocuments("agencies");

/* ═══════════════════════════════════════════
   Clients
   ═══════════════════════════════════════════ */

const getClient     = (id)    => getDocument("clients", id);
const updateClient  = (id, d) => updateDocument("clients", id, d);
const getAllClients  = ()      => queryDocuments("clients");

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
    skills:         data.skills || [],
    is_available:   true,
    status:         "active"
  });
}

const getWorker           = (id)    => getDocument("workers", id);
const updateWorker        = (id, d) => updateDocument("workers", id, d);
async function getWorkersByAgency(aid) {
  const q = query(collection(db, "workers"), where("agency_id", "==", aid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data() || {};
    return {
      ...data,
      id: data.id || d.id,
      firestoreId: d.id,
    };
  });
}
const getAllWorkers        = ()      => queryDocuments("workers");

/* ═══════════════════════════════════════════
   Admins
   ═══════════════════════════════════════════ */

const getAdmin     = (id)    => getDocument("admins", id);
const getAllAdmins  = ()      => queryDocuments("admins");

async function addNotification(data) {
  if (!data || !data.userId) return null;
  return addDocument("notifications", {
    userId: String(data.userId),
    recipientType: data.recipientType || "",
    title: String(data.title || "Notification").slice(0, 180),
    message: String(data.message || "").slice(0, 1800),
    category: data.category || "system",
    refId: data.refId || "",
    read: false,
    createdAt: data.createdAt || new Date().toISOString()
  });
}

function subscribeNotifications(userId, callback) {
  return subscribeCollection("notifications", [
    { field: "userId", op: "==", value: String(userId) }
  ], callback);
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
