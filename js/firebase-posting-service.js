/*  FarmEZ — Firebase Posting Service
 *  Labor requests, agency listings, and job matching.
 */

import { db } from "./firebase-config.js";
import {
  addDocument, getDocument, updateDocument, queryDocuments, subscribeCollection
} from "./firebase-db-service.js";
import {
  collection, doc, getDocs, query, where, orderBy, onSnapshot, setDoc,
  serverTimestamp, runTransaction, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

/* ═══════════════════════════════════════════
   Labor Requests
   ═══════════════════════════════════════════ */

async function createLaborRequest(data) {
  const farmSites = Array.isArray(data.farmSites || data.farm_sites)
    ? (data.farmSites || data.farm_sites).map((site, index) => ({
        id: site.id || `farm-${index + 1}`,
        name: String(site.name || `Farm ${index + 1}`).trim(),
        location: String(site.location || site.address || "").trim(),
        workersNeeded: Math.max(0, Number(site.workersNeeded ?? site.workers_needed ?? 0) || 0),
        latitude: site.latitude != null ? Number(site.latitude) : (site.lat != null ? Number(site.lat) : null),
        longitude: site.longitude != null ? Number(site.longitude) : (site.lng != null ? Number(site.lng) : null),
      }))
    : [];
  const workersFromSites = farmSites.reduce((sum, site) => sum + (Number(site.workersNeeded) || 0), 0);
  const primary = farmSites[0] || null;
  // Accept both snake_case and camelCase from portals
  return addDocument("labor_requests", {
    client_id:          data.client_id || data.clientId,
    title:              data.title,
    work_type:          data.work_type || data.workType || "",
    skills:             data.skills || [],
    farm_category:      data.farm_category || data.farmCategory || "",
    workers_needed:     workersFromSites || Number(data.workers_needed || data.workersNeeded || 1),
    workers_assigned:   0,
    deployment_status:  "Not Yet Assigned",
    location:           primary?.location || data.location || "",
    farm_sites:         farmSites,
    worker_distribution_mode: data.workerDistributionMode || data.worker_distribution_mode || "per_farm_quota",
    latitude:           primary?.latitude != null ? Number(primary.latitude)
                        : (data.latitude != null ? Number(data.latitude) : null),
    longitude:          primary?.longitude != null ? Number(primary.longitude)
                        : (data.longitude != null ? Number(data.longitude) : null),
    start_date:         data.start_date || data.startDate || null,
    end_date:           data.end_date || data.endDate || null,
    start_time:         data.start_time || data.startTime || null,
    end_time:           data.end_time || data.endTime || null,
    // Keep duration_weeks for older agency UI; derive from start/end when possible.
    duration_weeks:     (() => {
      if (data.duration_weeks != null || data.durationWeeks != null) {
        return Number(data.duration_weeks || data.durationWeeks || 1);
      }
      const s = data.start_date || data.startDate;
      const e = data.end_date || data.endDate;
      if (!s || !e) return 1;
      const start = new Date(s);
      const end = new Date(e);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 1;
      const days = Math.floor((end - start) / 86400000) + 1;
      return Math.max(1, Math.ceil(days / 7));
    })(),
    hourly_rate:        data.hourly_rate != null ? Number(data.hourly_rate)
                        : (data.hourlyRate != null ? Number(data.hourlyRate) : null),
    experience_years:   Number(data.experience_years ?? data.experienceYears ?? 0) || 0,
    notes:              data.notes || "",
    status:             "Matching Agencies",
    selected_agency_id: null,
    date_posted:        serverTimestamp()
  });
}

const getLaborRequest       = (id) => getDocument("labor_requests", id);
const updateLaborRequest    = (id, d) => updateDocument("labor_requests", id, d);
const getLaborRequestsByClient = (clientId) => queryDocuments("labor_requests", [
  { field: "client_id", op: "==", value: clientId }
]);
/** Admin analytics: all labor requests (one collection read). */
const getAllLaborRequests = () => queryDocuments("labor_requests");

function subscribeLaborRequests(clientId, cb) {
  return subscribeCollection("labor_requests", [
    { field: "client_id", op: "==", value: clientId }
  ], cb);
}

/* ═══════════════════════════════════════════
   Agency Listings
   ═══════════════════════════════════════════ */

async function createAgencyListing(data) {
  return addDocument("agency_listings", {
    agency_id:         data.agency_id,
    title:             data.title,
    description:       data.description       || "",
    service_types:     data.service_types      || [],
    workers_available: data.workers_available  || 0,
    hourly_rate_min:   data.hourly_rate_min    || null,
    hourly_rate_max:   data.hourly_rate_max    || null,
    service_area:      data.service_area       || "",
    latitude:          data.latitude           || null,
    longitude:         data.longitude          || null,
    status:            "active"
  });
}

const getAgencyListing     = (id) => getDocument("agency_listings", id);
const updateAgencyListing  = (id, d) => updateDocument("agency_listings", id, d);
const getListingsByAgency  = (agencyId) => queryDocuments("agency_listings", [
  { field: "agency_id", op: "==", value: agencyId }
]);
const getActiveListings    = () => queryDocuments("agency_listings", [
  { field: "status", op: "==", value: "active" }
]);

/* ═══════════════════════════════════════════
   Job Matches  (created by the matching algorithm)
   ═══════════════════════════════════════════ */

async function createJobMatch(data) {
  return addDocument("job_matches", {
    labor_request_id:    data.labor_request_id,
    agency_id:           data.agency_id,
    client_id:           data.client_id || null,
    compatibility_score: data.compatibility_score || 0,
    match_rank:          data.match_rank          || 0
  });
}

const getMatchesForRequest = (requestId) => queryDocuments("job_matches", [
  { field: "labor_request_id", op: "==", value: requestId }
]);

const getMatchesForAgency = (agencyId) => queryDocuments("job_matches", [
  { field: "agency_id", op: "==", value: agencyId }
]);
/** Admin analytics: all job_matches (one collection read). */
const getAllJobMatches = () => queryDocuments("job_matches");

function partyLookups(field, id, name) {
  const filters = [];
  const text = id == null ? "" : String(id).trim();
  if (text) {
    filters.push([{ field, op: "==", value: text }]);
    if (/^\d+$/.test(text)) filters.push([{ field, op: "==", value: Number(text) }]);
  }
  const label = name == null ? "" : String(name).trim();
  if (label) filters.push([{ field: field === "clientId" ? "clientName" : "agencyName", op: "==", value: label }]);
  return filters;
}

function flowLookups(scope = {}) {
  if (scope.admin) return [null];
  if (scope.clientId || scope.clientName) return partyLookups("clientId", scope.clientId, scope.clientName);
  if (scope.agencyId || scope.agencyName) return partyLookups("agencyId", scope.agencyId, scope.agencyName);
  return [];
}

function mergeFlowDocs(groups) {
  const map = new Map();
  (groups || []).forEach((rows) => {
    (rows || []).forEach((row) => {
      if (row && row.id) map.set(String(row.id), row);
    });
  });
  return [...map.values()];
}

async function patchWorkerAvailability(flowId, workerKey, record) {
  const id = String(flowId || "");
  const key = String(workerKey || "").replace(/[./#$\[\]]/g, "_");
  if (!id || !key || !record) return;
  await updateDocument("job_flows", id, {
    [`workerAvailability.${key}`]: {
      status: String(record.status || ""),
      reason: String(record.reason || ""),
      at: String(record.at || new Date().toISOString()),
      name: String(record.name || ""),
      workerId: String(record.workerId || workerKey),
    },
  });
}

async function saveJobFlow(id, data) {
  const flowId = String(id || data.id || "");
  if (!flowId) throw new Error("Job record is missing an id.");
  const payload = { ...data, id: flowId };
  if (payload.clientId != null && payload.clientId !== "") payload.clientId = String(payload.clientId);
  if (payload.agencyId != null && payload.agencyId !== "") payload.agencyId = String(payload.agencyId);
  await setDoc(doc(db, "job_flows", flowId), {
    ...payload,
    updated_at: serverTimestamp()
  }, { merge: true });
  return flowId;
}

async function listJobFlows(scope = {}) {
  const lookups = flowLookups(scope);
  if (!lookups.length) return [];
  if (lookups.length === 1 && lookups[0] == null) return queryDocuments("job_flows");
  const groups = await Promise.all(lookups.map((filters) => queryDocuments("job_flows", filters).catch(() => [])));
  return mergeFlowDocs(groups);
}

function subscribeJobFlows(scope, callback) {
  const lookups = flowLookups(scope || {});
  if (!lookups.length) return () => {};
  if (lookups.length === 1 && lookups[0] == null) {
    const q = query(collection(db, "job_flows"));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.warn("Job updates could not be loaded.", err);
    });
  }
  const buckets = lookups.map(() => []);
  const emit = () => callback(mergeFlowDocs(buckets));
  const unsubs = lookups.map((filters, index) => {
    const q = query(collection(db, "job_flows"), where(filters[0].field, filters[0].op, filters[0].value));
    return onSnapshot(q, (snap) => {
      buckets[index] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    }, (err) => {
      console.warn("Job updates could not be loaded.", err);
    });
  });
  return () => unsubs.forEach((stop) => stop && stop());
}

async function saveAgencyRating(data) {
  const clientId = String(data.clientId || "");
  const agencyId = String(data.agencyId || "");
  const jobId = String(data.jobId || "");
  const id = `${clientId}_${jobId}_${agencyId}`.replace(/[^\w-]+/g, "_").slice(0, 700);
  await setDoc(doc(db, "agency_ratings", id), {
    clientId,
    agencyId,
    jobId,
    clientName: data.clientName || "",
    score: Number(data.score),
    comment: data.comment || "",
    ratedAt: data.ratedAt || new Date().toISOString()
  }, { merge: true });
  return id;
}

const listAgencyRatings = () => queryDocuments("agency_ratings");

export {
  createLaborRequest, getLaborRequest, updateLaborRequest,
  getLaborRequestsByClient, getAllLaborRequests, subscribeLaborRequests,
  createAgencyListing, getAgencyListing, updateAgencyListing,
  getListingsByAgency, getActiveListings,
  createJobMatch, getMatchesForRequest, getMatchesForAgency, getAllJobMatches,
  saveJobFlow, patchWorkerAvailability, listJobFlows, subscribeJobFlows,
  saveAgencyRating, listAgencyRatings
};
