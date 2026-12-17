/*  FarmEZ — Posting & Job Flow Service (Supabase Primary + Legacy Firebase Read Merge)
 *  Writes all high-volume user data (labor_requests, job_flows, job_matches,
 *  agency_listings, agency_ratings) directly to Supabase PostgreSQL so
 *  Firebase storage/quota limits never block job creation or delivery.
 *
 *  Reads safely merge any legacy Firebase records (ignoring Firebase errors)
 *  so historical jobs remain visible alongside new Supabase records.
 */

import {
  addDocument, setDocument, getDocument, updateDocument, deleteDocument,
  queryDocuments, subscribeCollection, dedupeRead, invalidateReadCache
} from "./firebase-db-service.js?v=20261217s";
import { isSupabaseOffline, makeId } from "./supabase-config.js?v=20261217s";
import {
  sbCreateLaborRequest, sbGetLaborRequest, sbUpdateLaborRequest,
  sbGetLaborRequestsByClient, sbGetAllLaborRequests, sbGetOpenLaborRequests,
  sbSubscribeLaborRequests,
  sbCreateAgencyListing, sbGetAgencyListing, sbUpdateAgencyListing,
  sbGetListingsByAgency, sbGetActiveListings,
  sbCreateJobMatch, sbReplaceJobMatches, sbGetMatchesForRequest,
  sbGetMatchesForClient, sbGetMatchesForAgency, sbGetAllJobMatches,
  sbSaveJobFlow, sbPatchWorkerAvailability, sbListJobFlows, sbSubscribeJobFlows,
  sbSaveAgencyRating, sbListAgencyRatings
} from "./supabase-data-service.js?v=20261217s";

function mergeById(primaryRows, legacyRows) {
  const map = new Map();
  (legacyRows || []).forEach((row) => {
    if (row && row.id) map.set(String(row.id), row);
  });
  (primaryRows || []).forEach((row) => {
    if (row && row.id) map.set(String(row.id), row);
  });
  return [...map.values()];
}

async function safeHybridRead(label, sbFn, fsFn) {
  if (isSupabaseOffline()) {
    return (await fsFn()) || [];
  }
  const [sbRes, fsRes] = await Promise.allSettled([
    Promise.resolve().then(sbFn),
    Promise.resolve().then(fsFn),
  ]);
  const sbOk = sbRes.status === "fulfilled";
  const fsOk = fsRes.status === "fulfilled";
  const sbRows = sbOk && Array.isArray(sbRes.value) ? sbRes.value : [];
  const fsRows = fsOk && Array.isArray(fsRes.value) ? fsRes.value : [];

  if (!sbOk && !isSupabaseOffline()) {
    console.warn(`[FarmEZ] Supabase ${label} read failed (using Firestore fallback):`, sbRes.reason?.message || sbRes.reason);
  }
  if (!fsOk) {
    console.warn(`[FarmEZ] Firestore ${label} read skipped:`, fsRes.reason?.message || fsRes.reason);
  }
  if (!sbOk && !fsOk) {
    throw sbRes.reason || fsRes.reason || new Error(`Could not load ${label}.`);
  }
  return mergeById(sbRows, fsRows);
}

async function safeHybridWrite(label, sbFn, fsFallbackFn) {
  if (!isSupabaseOffline()) {
    try {
      return await sbFn();
    } catch (err) {
      console.warn(`[FarmEZ] Supabase ${label} write failed — saving to Firestore instead:`, err?.message || err);
    }
  }
  return fsFallbackFn();
}

function partyLookups(field, id) {
  const filters = [];
  const text = id == null ? "" : String(id).trim();
  if (text) {
    filters.push([{ field, op: "==", value: text }]);
  }
  return filters;
}

function legacyFlowLookups(scope = {}) {
  if (scope.admin) return [null];
  if (scope.clientId) return partyLookups("clientId", scope.clientId);
  if (scope.agencyId) return partyLookups("agencyId", scope.agencyId);
  return [];
}

async function loadLegacyFlows(scope = {}) {
  const lookups = legacyFlowLookups(scope);
  if (!lookups.length) return [];
  const rowLimit = scope && scope.limit ? Number(scope.limit) : 40;
  if (lookups.length === 1 && lookups[0] == null) {
    return queryDocuments("job_flows", [], null, rowLimit);
  }
  const results = await Promise.allSettled(
    lookups.map((filters) => queryDocuments("job_flows", filters, null, rowLimit))
  );
  const map = new Map();
  let anyOk = false;
  let firstErr = null;
  results.forEach((res) => {
    if (res.status === "fulfilled") {
      anyOk = true;
      (res.value || []).forEach((r) => { if (r && r.id) map.set(String(r.id), r); });
    } else if (!firstErr) {
      firstErr = res.reason;
    }
  });
  if (!anyOk && firstErr) throw firstErr;
  return [...map.values()];
}

/* ═══════════════════════════════════════════
   Labor Requests (Supabase Primary + Firestore Fallback)
   ═══════════════════════════════════════════ */

async function createLaborRequest(data) {
  invalidateReadCache("labor_requests:");
  return safeHybridWrite(
    "createLaborRequest",
    () => sbCreateLaborRequest(data),
    async () => {
      const id = String(data.id || makeId("lr"));
      await setDocument("labor_requests", id, {
        ...data,
        id,
        client_id: String(data.client_id || data.clientId || ""),
        status: data.status || "Matching Agencies",
        date_posted: new Date().toISOString(),
      });
      return id;
    }
  );
}

async function getLaborRequest(id) {
  if (!id) return null;
  if (!isSupabaseOffline()) {
    try {
      const fromSb = await sbGetLaborRequest(id);
      if (fromSb) return fromSb;
    } catch (err) {
      if (!isSupabaseOffline()) console.warn("[FarmEZ] Supabase getLaborRequest fallback:", err?.message || err);
    }
  }
  return getDocument("labor_requests", id).catch(() => null);
}

async function updateLaborRequest(id, patch) {
  if (!id) return;
  invalidateReadCache("labor_requests:");
  return safeHybridWrite(
    "updateLaborRequest",
    () => sbUpdateLaborRequest(id, patch),
    () => updateDocument("labor_requests", String(id), patch || {})
  );
}

async function getLaborRequestsByClient(clientId, maxCount = 30) {
  return dedupeRead(`labor_requests:client:${clientId}:${maxCount || 'all'}`, () => safeHybridRead(
    "labor_requests",
    () => sbGetLaborRequestsByClient(clientId),
    () => queryDocuments("labor_requests", [{ field: "client_id", op: "==", value: clientId }], null, maxCount)
  ));
}

async function getAllLaborRequests() {
  return safeHybridRead(
    "labor_requests",
    () => sbGetAllLaborRequests(),
    () => queryDocuments("labor_requests")
  );
}

async function getOpenLaborRequests() {
  return safeHybridRead(
    "open_labor_requests",
    () => sbGetOpenLaborRequests(),
    () => queryDocuments("labor_requests", [{ field: "status", op: "in", value: ["Matching Agencies", "Agencies Matched"] }])
  );
}

function subscribeLaborRequests(clientId, cb) {
  let legacyCache = [];
  let latestSb = [];
  let closed = false;

  const stopFs = subscribeCollection(
    "labor_requests",
    [{ field: "client_id", op: "==", value: clientId }],
    (rows) => {
      if (closed) return;
      legacyCache = rows || [];
      cb(mergeById(latestSb, legacyCache));
    }
  );

  const stopSb = sbSubscribeLaborRequests(clientId, (rows) => {
    if (closed) return;
    latestSb = rows || [];
    cb(mergeById(latestSb, legacyCache));
  });

  return () => {
    closed = true;
    if (typeof stopFs === "function") stopFs();
    if (typeof stopSb === "function") stopSb();
  };
}

/* ═══════════════════════════════════════════
   Agency Listings (Supabase Primary + Firestore Fallback)
   ═══════════════════════════════════════════ */

async function createAgencyListing(data) {
  return safeHybridWrite(
    "createAgencyListing",
    () => sbCreateAgencyListing(data),
    () => addDocument("agency_listings", data || {})
  );
}

async function getAgencyListing(id) {
  if (!isSupabaseOffline()) {
    try {
      const fromSb = await sbGetAgencyListing(id);
      if (fromSb) return fromSb;
    } catch (err) {
      if (!isSupabaseOffline()) console.warn("[FarmEZ] Supabase getAgencyListing fallback:", err?.message || err);
    }
  }
  return getDocument("agency_listings", id).catch(() => null);
}

async function updateAgencyListing(id, patch) {
  return safeHybridWrite(
    "updateAgencyListing",
    () => sbUpdateAgencyListing(id, patch),
    () => updateDocument("agency_listings", String(id), patch || {})
  );
}

async function getListingsByAgency(agencyId) {
  return safeHybridRead(
    "agency_listings",
    () => sbGetListingsByAgency(agencyId),
    () => queryDocuments("agency_listings", [{ field: "agency_id", op: "==", value: agencyId }])
  );
}

async function getActiveListings() {
  return safeHybridRead(
    "active_listings",
    () => sbGetActiveListings(),
    () => queryDocuments("agency_listings", [{ field: "status", op: "==", value: "active" }])
  );
}

/* ═══════════════════════════════════════════
   Job Matches (DSS Engine -> Stored in Supabase + Firestore Fallback)
   ═══════════════════════════════════════════ */

async function createJobMatch(data) {
  return safeHybridWrite(
    "createJobMatch",
    () => sbCreateJobMatch(data),
    async () => {
      const id = String(data.id || `${data.labor_request_id}_${data.agency_id}`.replace(/[^\w-]+/g, "_"));
      await setDocument("job_matches", id, { ...data, id });
      return id;
    }
  );
}

async function replaceJobMatches(requestId, rows, clientId = null) {
  return safeHybridWrite(
    "replaceJobMatches",
    () => sbReplaceJobMatches(requestId, rows, clientId),
    async () => {
      const existing = await queryDocuments("job_matches", [{ field: "labor_request_id", op: "==", value: String(requestId) }]).catch(() => []);
      await Promise.all(existing.map((docRow) => deleteDocument("job_matches", docRow.id).catch(() => {})));
      await Promise.all((rows || []).map((row, idx) => {
        const id = `${requestId}_${String(row.agency_id || idx)}`.replace(/[^\w-]+/g, "_").slice(0, 200);
        return setDocument("job_matches", id, {
          id,
          labor_request_id: String(requestId),
          agency_id: String(row.agency_id),
          agency_name: row.agency_name || null,
          client_id: clientId ? String(clientId) : null,
          compatibility_score: Number(row.score ?? row.compatibility_score ?? 0) || 0,
          match_rank: idx + 1,
          distance_km: row.distance_km ?? null,
          qualified_workers: Number(row.qualified_workers || 0) || 0,
          soft_fallback: !!row.soft_fallback,
          breakdown: row.breakdown || {},
        });
      }));
    }
  );
}

async function getMatchesForRequest(requestId, maxCount = 20) {
  return safeHybridRead(
    "job_matches",
    () => sbGetMatchesForRequest(requestId),
    () => queryDocuments("job_matches", [{ field: "labor_request_id", op: "==", value: requestId }], null, maxCount)
  );
}

async function getMatchesForClient(clientId, maxCount = 40) {
  if (!clientId) return [];
  return dedupeRead(`job_matches:client:${clientId}:${maxCount}`, () => safeHybridRead(
    "client_matches",
    () => sbGetMatchesForClient(clientId),
    () => queryDocuments("job_matches", [{ field: "client_id", op: "==", value: String(clientId) }], null, maxCount)
  ));
}

async function getMatchesForAgency(agencyId, maxCount = 40) {
  return safeHybridRead(
    "agency_matches",
    () => sbGetMatchesForAgency(agencyId),
    () => queryDocuments("job_matches", [{ field: "agency_id", op: "==", value: agencyId }], null, maxCount)
  );
}

async function getAllJobMatches(maxCount = 60) {
  return safeHybridRead(
    "all_job_matches",
    () => sbGetAllJobMatches(),
    () => queryDocuments("job_matches", [], null, maxCount)
  );
}

/* ═══════════════════════════════════════════
   Job Flows (Client <-> Agency Lifecycle — Supabase Primary + Firestore Fallback)
   ═══════════════════════════════════════════ */

async function saveJobFlow(id, data) {
  return safeHybridWrite(
    "saveJobFlow",
    () => sbSaveJobFlow(id, data),
    async () => {
      const flowId = String(id || (data && data.id) || "");
      if (!flowId) throw new Error("Job record is missing an id.");
      await setDocument("job_flows", flowId, {
        ...(data || {}),
        id: flowId,
        updatedAt: new Date().toISOString(),
      });
      return flowId;
    }
  );
}

async function patchWorkerAvailability(flowId, workerKey, record) {
  return safeHybridWrite(
    "patchWorkerAvailability",
    () => sbPatchWorkerAvailability(flowId, workerKey, record),
    async () => {
      const existing = await getDocument("job_flows", String(flowId));
      if (!existing) return;
      const key = String(workerKey || "").replace(/[./#$\[\]]/g, "_");
      const next = {
        ...(existing.workerAvailability || {}),
        [key]: {
          status: String(record.status || ""),
          reason: String(record.reason || ""),
          at: String(record.at || new Date().toISOString()),
          name: String(record.name || ""),
          workerId: String(record.workerId || workerKey),
        },
      };
      await updateDocument("job_flows", String(flowId), {
        workerAvailability: next,
        updatedAt: new Date().toISOString(),
      });
    }
  );
}

async function listJobFlows(scope = {}) {
  return safeHybridRead(
    "job_flows",
    () => sbListJobFlows(scope),
    () => loadLegacyFlows(scope)
  );
}

function subscribeJobFlows(scope, callback) {
  let legacyCache = [];
  let latestSb = [];
  let closed = false;
  const fsUnsubs = [];

  const emit = () => {
    if (!closed) callback(mergeById(latestSb, legacyCache));
  };

  const lookups = legacyFlowLookups(scope || {});
  if (lookups.length === 1 && lookups[0] == null) {
    fsUnsubs.push(subscribeCollection("job_flows", [], (rows) => {
      legacyCache = rows || [];
      emit();
    }));
  } else if (lookups.length) {
    fsUnsubs.push(subscribeCollection("job_flows", lookups[0], (rows) => {
      legacyCache = rows || [];
      emit();
    }));
  }

  const stopSb = sbSubscribeJobFlows(scope || {}, (rows) => {
    if (closed) return;
    latestSb = rows || [];
    emit();
  });

  return () => {
    closed = true;
    fsUnsubs.forEach((fn) => { if (typeof fn === "function") fn(); });
    if (typeof stopSb === "function") stopSb();
  };
}

/* ═══════════════════════════════════════════
   Agency Ratings (Supabase Primary + Firestore Fallback)
   ═══════════════════════════════════════════ */

async function saveAgencyRating(data) {
  return safeHybridWrite(
    "saveAgencyRating",
    () => sbSaveAgencyRating(data),
    async () => {
      const clientId = String(data.clientId || data.client_id || "");
      const agencyId = String(data.agencyId || data.agency_id || "");
      const jobId = String(data.jobId || data.job_id || "");
      const id = `${clientId}_${jobId}_${agencyId}`.replace(/[^\w-]+/g, "_").slice(0, 200);
      await setDocument("agency_ratings", id, { ...data, id });
      return id;
    }
  );
}

async function listAgencyRatings(maxCount = 40) {
  return safeHybridRead(
    "agency_ratings",
    () => sbListAgencyRatings(),
    () => queryDocuments("agency_ratings", [], null, maxCount)
  );
}

export {
  createLaborRequest, getLaborRequest, updateLaborRequest,
  getLaborRequestsByClient, getAllLaborRequests, getOpenLaborRequests, subscribeLaborRequests,
  createAgencyListing, getAgencyListing, updateAgencyListing,
  getListingsByAgency, getActiveListings,
  createJobMatch, replaceJobMatches, getMatchesForRequest, getMatchesForClient, getMatchesForAgency, getAllJobMatches,
  saveJobFlow, patchWorkerAvailability, listJobFlows, subscribeJobFlows,
  saveAgencyRating, listAgencyRatings
};
