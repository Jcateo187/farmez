/*  FarmEZ — Supabase PostgreSQL Data Service
 *  Stores and streams high-volume user-submitted data:
 *    - labor_requests       (client job postings)
 *    - job_flows            (client <-> agency workflow, offers, contracts, chat, settlement)
 *    - job_matches          (DSS matching results computed by Firebase DSS rules)
 *    - agency_listings      (agency crew/service listings)
 *    - agency_ratings       (client ratings of agencies)
 *    - notifications        (in-app alerts)
 *    - application_messages (verification chat messages)
 */

import {
  supabase,
  isSupabaseOffline,
  formatSupabaseError,
  makeId,
} from "./supabase-config.js?v=20261217s";
import { offloadFlowFilesToSupabase } from "./supabase-storage-service.js?v=20261217s";

const POLL_FALLBACK_MS = 10000;

function toNum(v, fallback = null) {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function escapePostgrestValue(v) {
  return String(v || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function computeDurationWeeks(data) {
  if (data.duration_weeks != null || data.durationWeeks != null) {
    return Math.max(1, Number(data.duration_weeks ?? data.durationWeeks) || 1);
  }
  const s = data.start_date || data.startDate;
  const e = data.end_date || data.endDate;
  if (!s || !e) return 1;
  const start = new Date(s);
  const end = new Date(e);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 1;
  const days = Math.floor((end - start) / 86400000) + 1;
  return Math.max(1, Math.ceil(days / 7));
}

/* ═══════════════════════════════════════════
   1. Labor Requests
   ═══════════════════════════════════════════ */

const LABOR_REQUEST_COLUMNS = new Set([
  "id", "client_id", "title", "work_type", "skills", "farm_category",
  "workers_needed", "workers_assigned", "deployment_status", "location",
  "farm_sites", "worker_distribution_mode", "latitude", "longitude",
  "start_date", "end_date", "start_time", "end_time", "duration_weeks",
  "hourly_rate", "experience_years", "notes", "status", "match_note",
  "selected_agency_id", "date_posted", "created_at", "updated_at",
]);

function rowToLaborRequest(row) {
  if (!row) return null;
  const extra = (row.extra && typeof row.extra === "object") ? row.extra : {};
  return {
    ...extra,
    id: row.id,
    client_id: row.client_id,
    title: row.title || "",
    work_type: row.work_type || "",
    skills: Array.isArray(row.skills) ? row.skills : [],
    farm_category: row.farm_category || "",
    workers_needed: toNum(row.workers_needed, 1),
    workers_assigned: toNum(row.workers_assigned, 0),
    deployment_status: row.deployment_status || "Not Yet Assigned",
    location: row.location || "",
    farm_sites: Array.isArray(row.farm_sites) ? row.farm_sites : [],
    worker_distribution_mode: row.worker_distribution_mode || "per_farm_quota",
    latitude: toNum(row.latitude, null),
    longitude: toNum(row.longitude, null),
    start_date: row.start_date || null,
    end_date: row.end_date || null,
    start_time: row.start_time || null,
    end_time: row.end_time || null,
    duration_weeks: toNum(row.duration_weeks, 1),
    hourly_rate: toNum(row.hourly_rate, null),
    experience_years: toNum(row.experience_years, 0),
    notes: row.notes || "",
    status: row.status || "Matching Agencies",
    match_note: row.match_note || null,
    selected_agency_id: row.selected_agency_id || null,
    date_posted: row.date_posted || row.created_at || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

async function sbCreateLaborRequest(data) {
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
  const id = String(data.id || makeId("lr"));
  const nowIso = new Date().toISOString();

  const row = {
    id,
    client_id: String(data.client_id || data.clientId || ""),
    title: String(data.title || "Untitled Labor Request").trim(),
    work_type: String(data.work_type || data.workType || ""),
    skills: Array.isArray(data.skills) ? data.skills : [],
    farm_category: String(data.farm_category || data.farmCategory || ""),
    workers_needed: Math.max(1, workersFromSites || Number(data.workers_needed || data.workersNeeded || 1)),
    workers_assigned: 0,
    deployment_status: "Not Yet Assigned",
    location: primary?.location || data.location || "",
    farm_sites: farmSites,
    worker_distribution_mode: data.workerDistributionMode || data.worker_distribution_mode || "per_farm_quota",
    latitude: primary?.latitude != null ? Number(primary.latitude) : toNum(data.latitude, null),
    longitude: primary?.longitude != null ? Number(primary.longitude) : toNum(data.longitude, null),
    start_date: data.start_date || data.startDate || null,
    end_date: data.end_date || data.endDate || null,
    start_time: data.start_time || data.startTime || null,
    end_time: data.end_time || data.endTime || null,
    duration_weeks: computeDurationWeeks(data),
    hourly_rate: toNum(data.hourly_rate ?? data.hourlyRate, null),
    experience_years: Math.max(0, Number(data.experience_years ?? data.experienceYears ?? 0) || 0),
    notes: String(data.notes || ""),
    status: "Matching Agencies",
    selected_agency_id: null,
    date_posted: nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { error } = await supabase.from("labor_requests").insert(row);
  if (error) {
    throw new Error(formatSupabaseError(error, "Could not save job post to Supabase."));
  }
  return id;
}

async function sbGetLaborRequest(id) {
  if (!id) return null;
  const { data, error } = await supabase
    .from("labor_requests")
    .select("*")
    .eq("id", String(id))
    .maybeSingle();
  if (error) throw new Error(formatSupabaseError(error, "Could not load job post."));
  return rowToLaborRequest(data);
}

async function sbUpdateLaborRequest(id, patch = {}) {
  if (!id) return;
  const updatePayload = {};
  const extraPatch = {};
  Object.entries(patch || {}).forEach(([key, value]) => {
    if (key === "id" || value === undefined) return;
    if (LABOR_REQUEST_COLUMNS.has(key)) {
      updatePayload[key] = value;
    } else {
      extraPatch[key] = value;
    }
  });
  if (Object.keys(extraPatch).length > 0) {
    const existing = await sbGetLaborRequest(id).catch(() => null);
    updatePayload.extra = { ...(existing?.extra || {}), ...extraPatch };
  }
  updatePayload.updated_at = new Date().toISOString();

  const { error } = await supabase
    .from("labor_requests")
    .update(updatePayload)
    .eq("id", String(id));
  if (error) {
    throw new Error(formatSupabaseError(error, "Could not update job post."));
  }
}

async function sbGetLaborRequestsByClient(clientId, limitCount = 500) {
  if (!clientId) return [];
  const { data, error } = await supabase
    .from("labor_requests")
    .select("*")
    .eq("client_id", String(clientId))
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load your job posts."));
  return (data || []).map(rowToLaborRequest);
}

async function sbGetAllLaborRequests(limitCount = 1000) {
  const { data, error } = await supabase
    .from("labor_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load job posts."));
  return (data || []).map(rowToLaborRequest);
}

async function sbGetOpenLaborRequests(limitCount = 500) {
  const { data, error } = await supabase
    .from("labor_requests")
    .select("*")
    .in("status", ["Matching Agencies", "Agencies Matched"])
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load open labor requests."));
  return (data || []).map(rowToLaborRequest);
}

function sbSubscribeLaborRequests(clientId, cb) {
  if (!clientId || typeof cb !== "function" || isSupabaseOffline()) return () => {};
  const cid = String(clientId);
  let closed = false;
  let debounce = null;
  let channel = null;

  const pull = () => {
    if (closed || isSupabaseOffline()) return;
    sbGetLaborRequestsByClient(cid)
      .then((rows) => { if (!closed) cb(rows); })
      .catch(() => {});
  };

  const schedulePull = () => {
    if (closed || isSupabaseOffline()) return;
    clearTimeout(debounce);
    debounce = setTimeout(pull, 250);
  };

  pull();
  if (!isSupabaseOffline()) {
    channel = supabase
      .channel(`farmez_lr_${cid}_${Math.random().toString(36).slice(2, 7)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "labor_requests", filter: `client_id=eq.${cid}` },
        schedulePull
      )
      .subscribe();
  }

  return () => {
    closed = true;
    clearTimeout(debounce);
    if (channel) supabase.removeChannel(channel);
  };
}

/* ═══════════════════════════════════════════
   2. Agency Listings
   ═══════════════════════════════════════════ */

function rowToAgencyListing(row) {
  if (!row) return null;
  return {
    id: row.id,
    agency_id: row.agency_id,
    title: row.title || "",
    description: row.description || "",
    service_types: Array.isArray(row.service_types) ? row.service_types : [],
    workers_available: toNum(row.workers_available, 0),
    hourly_rate_min: toNum(row.hourly_rate_min, null),
    hourly_rate_max: toNum(row.hourly_rate_max, null),
    service_area: row.service_area || "",
    latitude: toNum(row.latitude, null),
    longitude: toNum(row.longitude, null),
    status: row.status || "active",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

async function sbCreateAgencyListing(data) {
  const id = String(data.id || makeId("al"));
  const row = {
    id,
    agency_id: String(data.agency_id || ""),
    title: String(data.title || "Agency Listing").trim(),
    description: String(data.description || ""),
    service_types: Array.isArray(data.service_types) ? data.service_types : [],
    workers_available: Math.max(0, Number(data.workers_available || 0) || 0),
    hourly_rate_min: toNum(data.hourly_rate_min, null),
    hourly_rate_max: toNum(data.hourly_rate_max, null),
    service_area: String(data.service_area || ""),
    latitude: toNum(data.latitude, null),
    longitude: toNum(data.longitude, null),
    status: String(data.status || "active"),
  };
  const { error } = await supabase.from("agency_listings").insert(row);
  if (error) throw new Error(formatSupabaseError(error, "Could not save agency listing."));
  return id;
}

async function sbGetAgencyListing(id) {
  if (!id) return null;
  const { data, error } = await supabase
    .from("agency_listings")
    .select("*")
    .eq("id", String(id))
    .maybeSingle();
  if (error) throw new Error(formatSupabaseError(error, "Could not load agency listing."));
  return rowToAgencyListing(data);
}

async function sbUpdateAgencyListing(id, patch = {}) {
  if (!id) return;
  const { error } = await supabase
    .from("agency_listings")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", String(id));
  if (error) throw new Error(formatSupabaseError(error, "Could not update agency listing."));
}

async function sbGetListingsByAgency(agencyId) {
  if (!agencyId) return [];
  const { data, error } = await supabase
    .from("agency_listings")
    .select("*")
    .eq("agency_id", String(agencyId))
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(formatSupabaseError(error, "Could not load agency listings."));
  return (data || []).map(rowToAgencyListing);
}

async function sbGetActiveListings(limitCount = 500) {
  const { data, error } = await supabase
    .from("agency_listings")
    .select("*")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load active listings."));
  return (data || []).map(rowToAgencyListing);
}

/* ═══════════════════════════════════════════
   3. Job Matches (DSS Results)
   ═══════════════════════════════════════════ */

function rowToJobMatch(row) {
  if (!row) return null;
  const score = toNum(row.compatibility_score, 0);
  return {
    id: row.id,
    labor_request_id: row.labor_request_id,
    agency_id: row.agency_id,
    agency_name: row.agency_name || "",
    client_id: row.client_id || null,
    compatibility_score: score,
    score,
    match_rank: toNum(row.match_rank, 0),
    distance_km: toNum(row.distance_km, null),
    qualified_workers: toNum(row.qualified_workers, 0),
    soft_fallback: !!row.soft_fallback,
    breakdown: row.breakdown || {},
    created_at: row.created_at || null,
  };
}

async function sbCreateJobMatch(data) {
  const id = String(data.id || `${data.labor_request_id}_${data.agency_id}`.replace(/[^\w-]+/g, "_"));
  const row = {
    id,
    labor_request_id: String(data.labor_request_id),
    agency_id: String(data.agency_id),
    agency_name: data.agency_name || null,
    client_id: data.client_id ? String(data.client_id) : null,
    compatibility_score: toNum(data.compatibility_score ?? data.score, 0),
    match_rank: toNum(data.match_rank, 0),
    distance_km: toNum(data.distance_km, null),
    qualified_workers: toNum(data.qualified_workers, 0),
    soft_fallback: !!data.soft_fallback,
    breakdown: data.breakdown || {},
  };
  const { error } = await supabase
    .from("job_matches")
    .upsert(row, { onConflict: "labor_request_id,agency_id" });
  if (error) throw new Error(formatSupabaseError(error, "Could not save job match."));
  return id;
}

async function sbReplaceJobMatches(requestId, rows = [], clientId = null) {
  const reqId = String(requestId || "");
  if (!reqId) return;

  const { error: delErr } = await supabase
    .from("job_matches")
    .delete()
    .eq("labor_request_id", reqId);
  if (delErr) {
    throw new Error(formatSupabaseError(delErr, "Could not clear previous job matches."));
  }

  if (!Array.isArray(rows) || rows.length === 0) return;

  const insertRows = rows.map((row, idx) => ({
    id: `${reqId}_${String(row.agency_id || idx)}`.replace(/[^\w-]+/g, "_").slice(0, 200),
    labor_request_id: reqId,
    agency_id: String(row.agency_id),
    agency_name: row.agency_name || null,
    client_id: clientId ? String(clientId) : null,
    compatibility_score: toNum(row.score ?? row.compatibility_score, 0),
    match_rank: idx + 1,
    distance_km: toNum(row.distance_km, null),
    qualified_workers: toNum(row.qualified_workers, 0),
    soft_fallback: !!row.soft_fallback,
    breakdown: row.breakdown || {},
  }));

  const { error: insErr } = await supabase
    .from("job_matches")
    .upsert(insertRows, { onConflict: "labor_request_id,agency_id" });
  if (insErr) {
    throw new Error(formatSupabaseError(insErr, "Could not store job matches."));
  }
}

async function sbGetMatchesForRequest(requestId) {
  if (!requestId) return [];
  const { data, error } = await supabase
    .from("job_matches")
    .select("*")
    .eq("labor_request_id", String(requestId))
    .order("match_rank", { ascending: true });
  if (error) throw new Error(formatSupabaseError(error, "Could not load job matches."));
  return (data || []).map(rowToJobMatch);
}

async function sbGetMatchesForClient(clientId, limitCount = 500) {
  if (!clientId) return [];
  const { data, error } = await supabase
    .from("job_matches")
    .select("*")
    .eq("client_id", String(clientId))
    .order("match_rank", { ascending: true })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load client matches."));
  return (data || []).map(rowToJobMatch);
}

async function sbGetMatchesForAgency(agencyId, limitCount = 200) {
  if (!agencyId) return [];
  const { data, error } = await supabase
    .from("job_matches")
    .select("*")
    .eq("agency_id", String(agencyId))
    .order("compatibility_score", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load agency matches."));
  return (data || []).map(rowToJobMatch);
}

async function sbGetAllJobMatches(limitCount = 1000) {
  const { data, error } = await supabase
    .from("job_matches")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load all matches."));
  return (data || []).map(rowToJobMatch);
}

/* ═══════════════════════════════════════════
   4. Job Flows (Client <-> Agency Lifecycle)
   ═══════════════════════════════════════════ */

function rowToJobFlow(row) {
  if (!row) return null;
  const payload = (row.payload && typeof row.payload === "object") ? row.payload : {};
  return {
    ...payload,
    id: row.id,
    jobId: payload.jobId ?? row.job_id ?? "",
    clientId: payload.clientId ?? row.client_id ?? "",
    clientName: payload.clientName ?? row.client_name ?? "",
    agencyId: payload.agencyId ?? row.agency_id ?? "",
    agencyName: payload.agencyName ?? row.agency_name ?? "",
    jobTitle: payload.jobTitle ?? row.job_title ?? "",
    flowStatus: payload.flowStatus ?? row.flow_status ?? "",
    updated_at: row.updated_at || payload.updatedAt || null,
    created_at: row.created_at || payload.createdAt || null,
  };
}

async function sbSaveJobFlow(id, data) {
  const flowId = String(id || (data && data.id) || "");
  if (!flowId) throw new Error("Job record is missing an id.");

  const base = { ...(data || {}), id: flowId };
  if (base.clientId != null && base.clientId !== "") base.clientId = String(base.clientId);
  if (base.agencyId != null && base.agencyId !== "") base.agencyId = String(base.agencyId);

  // Move any base64 contract scans / payment receipts to Supabase Storage first
  const cleanPayload = await offloadFlowFilesToSupabase(base);
  const nowIso = new Date().toISOString();
  cleanPayload.updatedAt = cleanPayload.updatedAt || nowIso;

  const row = {
    id: flowId,
    job_id: cleanPayload.jobId != null ? String(cleanPayload.jobId) : null,
    client_id: cleanPayload.clientId ? String(cleanPayload.clientId) : null,
    client_name: cleanPayload.clientName ? String(cleanPayload.clientName) : null,
    agency_id: cleanPayload.agencyId ? String(cleanPayload.agencyId) : null,
    agency_name: cleanPayload.agencyName ? String(cleanPayload.agencyName) : null,
    job_title: cleanPayload.jobTitle || cleanPayload.title || null,
    flow_status: cleanPayload.flowStatus || null,
    payload: cleanPayload,
    updated_at: nowIso,
  };

  const { error } = await supabase
    .from("job_flows")
    .upsert(row, { onConflict: "id" });

  if (error) {
    throw new Error(formatSupabaseError(error, "Could not save job request to Supabase."));
  }
  return flowId;
}

async function sbPatchWorkerAvailability(flowId, workerKey, record) {
  const id = String(flowId || "");
  const key = String(workerKey || "").replace(/[./#$\[\]]/g, "_");
  if (!id || !key || !record) return;

  const { data: existing, error: fetchErr } = await supabase
    .from("job_flows")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(formatSupabaseError(fetchErr, "Could not load job flow to update worker availability."));
  }
  if (!existing) return;

  const payload = { ...(existing.payload || {}) };
  payload.workerAvailability = {
    ...(payload.workerAvailability || {}),
    [key]: {
      status: String(record.status || ""),
      reason: String(record.reason || ""),
      at: String(record.at || new Date().toISOString()),
      name: String(record.name || ""),
      workerId: String(record.workerId || workerKey),
    },
  };
  payload.updatedAt = new Date().toISOString();

  const { error: updErr } = await supabase
    .from("job_flows")
    .update({ payload, updated_at: payload.updatedAt })
    .eq("id", id);

  if (updErr) {
    throw new Error(formatSupabaseError(updErr, "Could not update worker availability."));
  }
}

async function sbListJobFlows(scope = {}, limitCount = 1000) {
  if (scope && scope.admin) {
    const { data, error } = await supabase
      .from("job_flows")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(limitCount);
    if (error) throw new Error(formatSupabaseError(error, "Could not load job flows."));
    return (data || []).map(rowToJobFlow);
  }

  // Run clean parameterized queries instead of .or() string filters so special characters
  // or PostgREST quote-parsing differences never cause HTTP 400 Bad Request errors.
  const queries = [];
  if (scope && (scope.clientId || scope.clientName)) {
    const cid = scope.clientId != null ? String(scope.clientId).trim() : "";
    const cname = scope.clientName != null ? String(scope.clientName).trim() : "";
    if (cid) {
      queries.push(
        supabase
          .from("job_flows")
          .select("*")
          .eq("client_id", cid)
          .order("updated_at", { ascending: false })
          .limit(limitCount)
      );
    }
    if (cname && cname.toLowerCase() !== "client") {
      queries.push(
        supabase
          .from("job_flows")
          .select("*")
          .ilike("client_name", cname)
          .order("updated_at", { ascending: false })
          .limit(limitCount)
      );
    }
  } else if (scope && (scope.agencyId || scope.agencyName)) {
    const aid = scope.agencyId != null ? String(scope.agencyId).trim() : "";
    const aname = scope.agencyName != null ? String(scope.agencyName).trim() : "";
    if (aid) {
      queries.push(
        supabase
          .from("job_flows")
          .select("*")
          .eq("agency_id", aid)
          .order("updated_at", { ascending: false })
          .limit(limitCount)
      );
    }
    if (aname && aname.toLowerCase() !== "agency") {
      queries.push(
        supabase
          .from("job_flows")
          .select("*")
          .ilike("agency_name", aname)
          .order("updated_at", { ascending: false })
          .limit(limitCount)
      );
    }
  }

  if (!queries.length) return [];

  const results = await Promise.all(queries);
  const byId = new Map();
  let firstError = null;
  let anySuccess = false;

  results.forEach(({ data, error }) => {
    if (error) {
      if (!firstError) firstError = error;
      return;
    }
    anySuccess = true;
    (data || []).forEach((row) => {
      if (row && row.id) byId.set(String(row.id), rowToJobFlow(row));
    });
  });

  if (!anySuccess && firstError) {
    throw new Error(formatSupabaseError(firstError, "Could not load shared jobs."));
  }

  return [...byId.values()].sort((a, b) =>
    String(b.updated_at || b.updatedAt || "").localeCompare(String(a.updated_at || a.updatedAt || ""))
  );
}

function rowMatchesScope(row, scope) {
  if (!row || !scope) return true;
  if (scope.admin) return true;
  const eq = (a, b) => a && b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  if (scope.clientId || scope.clientName) {
    return eq(row.client_id, scope.clientId) || eq(row.client_name, scope.clientName);
  }
  if (scope.agencyId || scope.agencyName) {
    return eq(row.agency_id, scope.agencyId) || eq(row.agency_name, scope.agencyName);
  }
  return false;
}

function sbSubscribeJobFlows(scope, callback) {
  if (typeof callback !== "function" || isSupabaseOffline()) return () => {};
  const hasScope = !!(
    scope && (scope.admin || scope.clientId || scope.clientName || scope.agencyId || scope.agencyName)
  );
  if (!hasScope) return () => {};

  let closed = false;
  let debounce = null;
  let channel = null;

  const pull = () => {
    if (closed || isSupabaseOffline()) return;
    sbListJobFlows(scope)
      .then((rows) => { if (!closed) callback(rows); })
      .catch(() => {});
  };

  const schedulePull = (eventPayload) => {
    if (closed || isSupabaseOffline()) return;
    const candidate = eventPayload && (eventPayload.new || eventPayload.old);
    if (candidate && Object.keys(candidate).length > 0 && !rowMatchesScope(candidate, scope)) {
      return;
    }
    clearTimeout(debounce);
    debounce = setTimeout(pull, 250);
  };

  pull();

  if (!isSupabaseOffline()) {
    channel = supabase
      .channel(`farmez_jf_${Math.random().toString(36).slice(2, 9)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "job_flows" },
        schedulePull
      )
      .subscribe();
  }

  // Lightweight fallback refresh when tab is visible in case Realtime WebSocket disconnects
  const pollTimer = setInterval(() => {
    if (closed || isSupabaseOffline()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    pull();
  }, POLL_FALLBACK_MS);

  return () => {
    closed = true;
    clearTimeout(debounce);
    clearInterval(pollTimer);
    if (channel) supabase.removeChannel(channel);
  };
}

/* ═══════════════════════════════════════════
   5. Agency Ratings
   ═══════════════════════════════════════════ */

function rowToAgencyRating(row) {
  if (!row) return null;
  return {
    id: row.id,
    clientId: row.client_id,
    agencyId: row.agency_id,
    jobId: row.job_id,
    client_id: row.client_id,
    agency_id: row.agency_id,
    job_id: row.job_id,
    clientName: row.client_name || "",
    score: toNum(row.score, 0),
    comment: row.comment || "",
    ratedAt: row.rated_at || row.created_at || "",
  };
}

async function sbSaveAgencyRating(data) {
  const clientId = String(data.clientId || data.client_id || "");
  const agencyId = String(data.agencyId || data.agency_id || "");
  const jobId = String(data.jobId || data.job_id || "");
  const id = `${clientId}_${jobId}_${agencyId}`.replace(/[^\w-]+/g, "_").slice(0, 200);

  const row = {
    id,
    client_id: clientId,
    agency_id: agencyId,
    job_id: jobId,
    client_name: String(data.clientName || data.client_name || ""),
    score: Number(data.score),
    comment: String(data.comment || ""),
    rated_at: data.ratedAt || new Date().toISOString(),
  };

  const { error } = await supabase
    .from("agency_ratings")
    .upsert(row, { onConflict: "id" });

  if (error) throw new Error(formatSupabaseError(error, "Could not save agency rating."));
  return id;
}

async function sbListAgencyRatings(limitCount = 1000) {
  const { data, error } = await supabase
    .from("agency_ratings")
    .select("*")
    .order("rated_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load agency ratings."));
  return (data || []).map(rowToAgencyRating);
}

/* ═══════════════════════════════════════════
   6. Notifications
   ═══════════════════════════════════════════ */

function rowToNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    recipientType: row.recipient_type || "",
    title: row.title || "Notification",
    message: row.message || "",
    category: row.category || "system",
    refId: row.ref_id || "",
    read: !!row.read,
    readAt: row.read_at || null,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

async function sbAddNotification(data) {
  if (!data || !data.userId) return null;
  const id = String(data.id || makeId("ntf"));
  const row = {
    id,
    user_id: String(data.userId),
    recipient_type: String(data.recipientType || ""),
    title: String(data.title || "Notification").slice(0, 180),
    message: String(data.message || "").slice(0, 1800),
    category: String(data.category || "system"),
    ref_id: String(data.refId || ""),
    read: false,
    created_at: data.createdAt || new Date().toISOString(),
  };
  const { error } = await supabase.from("notifications").insert(row);
  if (error) throw new Error(formatSupabaseError(error, "Could not save notification."));
  return id;
}

async function sbGetNotifications(userId, limitCount = 200) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", String(userId))
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw new Error(formatSupabaseError(error, "Could not load notifications."));
  return (data || []).map(rowToNotification);
}

function sbSubscribeNotifications(userId, callback) {
  if (!userId || typeof callback !== "function" || isSupabaseOffline()) return () => {};
  const uid = String(userId);
  let closed = false;
  let debounce = null;
  let channel = null;

  const pull = () => {
    if (closed || isSupabaseOffline()) return;
    sbGetNotifications(uid)
      .then((rows) => { if (!closed) callback(rows); })
      .catch(() => {});
  };

  const schedulePull = () => {
    if (closed || isSupabaseOffline()) return;
    clearTimeout(debounce);
    debounce = setTimeout(pull, 250);
  };

  pull();

  if (!isSupabaseOffline()) {
    channel = supabase
      .channel(`farmez_ntf_${uid}_${Math.random().toString(36).slice(2, 7)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` },
        schedulePull
      )
      .subscribe();
  }

  const pollTimer = setInterval(() => {
    if (closed || isSupabaseOffline()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    pull();
  }, POLL_FALLBACK_MS);

  return () => {
    closed = true;
    clearTimeout(debounce);
    clearInterval(pollTimer);
    if (channel) supabase.removeChannel(channel);
  };
}

/* ═══════════════════════════════════════════
   7. Application Messages (Verification Chat)
   ═══════════════════════════════════════════ */

function rowToApplicationMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    user_role: row.user_role || "",
    sender_role: row.sender_role || "",
    message: row.message || "",
    created_at: row.created_at || new Date().toISOString(),
  };
}

async function sbSendMessage({ userId, userRole, senderRole, message }) {
  const id = makeId("msg");
  const row = {
    id,
    user_id: String(userId || ""),
    user_role: String(userRole || ""),
    sender_role: String(senderRole || ""),
    message: String(message || "").slice(0, 4000),
  };
  const { error } = await supabase.from("application_messages").insert(row);
  if (error) throw new Error(formatSupabaseError(error, "Could not send message."));
  return id;
}

async function sbGetMessages(userId, userRole) {
  if (!userId) return [];
  let q = supabase
    .from("application_messages")
    .select("*")
    .eq("user_id", String(userId));
  if (userRole) q = q.eq("user_role", String(userRole));
  const { data, error } = await q.order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(formatSupabaseError(error, "Could not load messages."));
  return (data || []).map(rowToApplicationMessage);
}

function sbSubscribeMessages(userId, userRole, callback) {
  if (!userId || typeof callback !== "function" || isSupabaseOffline()) return () => {};
  const uid = String(userId);
  let closed = false;
  let debounce = null;
  let channel = null;

  const pull = () => {
    if (closed || isSupabaseOffline()) return;
    sbGetMessages(uid, userRole)
      .then((rows) => { if (!closed) callback(rows); })
      .catch(() => {});
  };

  const schedulePull = () => {
    if (closed || isSupabaseOffline()) return;
    clearTimeout(debounce);
    debounce = setTimeout(pull, 250);
  };

  pull();

  if (!isSupabaseOffline()) {
    channel = supabase
      .channel(`farmez_am_${uid}_${Math.random().toString(36).slice(2, 7)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "application_messages", filter: `user_id=eq.${uid}` },
        schedulePull
      )
      .subscribe();
  }

  const pollTimer = setInterval(() => {
    if (closed || isSupabaseOffline()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    pull();
  }, POLL_FALLBACK_MS);

  return () => {
    closed = true;
    clearTimeout(debounce);
    clearInterval(pollTimer);
    if (channel) supabase.removeChannel(channel);
  };
}

export {
  sbCreateLaborRequest,
  sbGetLaborRequest,
  sbUpdateLaborRequest,
  sbGetLaborRequestsByClient,
  sbGetAllLaborRequests,
  sbGetOpenLaborRequests,
  sbSubscribeLaborRequests,
  sbCreateAgencyListing,
  sbGetAgencyListing,
  sbUpdateAgencyListing,
  sbGetListingsByAgency,
  sbGetActiveListings,
  sbCreateJobMatch,
  sbReplaceJobMatches,
  sbGetMatchesForRequest,
  sbGetMatchesForClient,
  sbGetMatchesForAgency,
  sbGetAllJobMatches,
  sbSaveJobFlow,
  sbPatchWorkerAvailability,
  sbListJobFlows,
  sbSubscribeJobFlows,
  sbSaveAgencyRating,
  sbListAgencyRatings,
  sbAddNotification,
  sbGetNotifications,
  sbSubscribeNotifications,
  sbSendMessage,
  sbGetMessages,
  sbSubscribeMessages,
};
