/*  FarmEZ — Rule-based matching engine (not AI / not ML)
 *
 *  FarmEZ ranks agencies with a weighted, deterministic score computed at
 *  runtime from live Firestore data. There is no trained model and no LLM.
 *
 *  Rules and weights (must sum to 1.00). Each factor is 0–1, then scaled so
 *  the total match is 0–100%. Agency star ratings ARE a criterion:
 *    weight = 15% (DEFAULT_WEIGHTS.rating) — keep in sync with farmez-matching-config.js
 *    5 / 5 stars = 100% of the rating factor.
 *
 *    30%  Skill overlap — Jaccard similarity of request skills vs agency job types
 *    20%  Location proximity — Haversine distance, 0 km = 100%, 100 km = 0%
 *    15%  Worker capacity — available active workers vs workers_needed
 *    10%  Rate fit — client daily rate vs agency listing min/max
 *    10%  Worker experience — average years of the proposed crew, not agency years
 *    15%  Agency ratings — (average stars / 5) so 5 stars = 100%
 *
 *  Returns the top 10 closest agencies. Soft fallback still ranks below-threshold
 *  crews when none clear MATCH_MIN, so the UI can show a clear message + next steps.
 *  Selecting one agency locks the others.
 */

import { getVerifiedAgencies, getAllWorkers, getAllAgencies } from "./firebase-db-service.js?v=20261217s";
import {
  getLaborRequest, updateLaborRequest, getOpenLaborRequests,
  replaceJobMatches, getActiveListings
} from "./firebase-posting-service.js?v=20261217s";

/** Keep rating at 15% — explicit, configurable via the weights argument. */
const DEFAULT_WEIGHTS = {
  skillMatch: 0.30,         // 30%
  locationProximity: 0.20,  // 20%
  workerCapacity: 0.15,     // 15%
  rateMatch: 0.10,          // 10%
  experience: 0.10,         // 10%
  rating: 0.15,             // 15% agency ratings
};

const TOP_N = 10;
const MATCH_MIN = 0.50; // 50% as a 0–1 factor total threshold helper

function haversineKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return Infinity;
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function skillScore(requestSkills, agencyJobTypes) {
  if (!requestSkills || !agencyJobTypes) return 0;
  const reqSet = new Set((Array.isArray(requestSkills) ? requestSkills : [requestSkills])
    .map(s => String(s).toLowerCase().trim()).filter(Boolean));
  const agSet  = new Set((Array.isArray(agencyJobTypes) ? agencyJobTypes : [agencyJobTypes])
    .map(s => String(s).toLowerCase().trim()).filter(Boolean));
  if (reqSet.size === 0 || agSet.size === 0) return 0;
  const intersection = [...reqSet].filter(s => agSet.has(s)).length;
  const union        = new Set([...reqSet, ...agSet]).size;
  return intersection / union;
}

function textLocationScore(jobLocation, agencyArea) {
  const jobLoc = String(jobLocation || '').toLowerCase().trim();
  const area = String(agencyArea || '').toLowerCase().trim();
  if (!jobLoc || !area) return 0.5;
  const city = jobLoc.split(',')[0].trim();
  if (city && area.includes(city)) return 1;
  if (jobLoc.includes('negros') && area.includes('negros')) return 0.75;
  const tokens = jobLoc.split(/[\s,]+/).filter((t) => t.length > 3);
  if (tokens.some((t) => area.includes(t))) return 0.55;
  return 0.2;
}

function locationScore(lat1, lon1, lat2, lon2, jobLocation, agencyArea, maxKm = 100) {
  const dist = haversineKm(lat1, lon1, lat2, lon2);
  if (Number.isFinite(dist)) return Math.max(0, 1 - (dist / maxKm));
  return textLocationScore(jobLocation, agencyArea);
}

function capacityScore(availableWorkers, workersNeeded) {
  const needed = Number(workersNeeded) || 1;
  const available = Number(availableWorkers) || 0;
  if (needed <= 0) return 1;
  return Math.min(1, available / needed);
}

function workerFitsRequest(worker, request) {
  const status = String(worker?.status || '').trim().toLowerCase();
  if (worker?.is_available === false || worker?.is_available === 0) return false;
  if (status && status !== 'available' && status !== 'active') return false;
  const needed = [].concat(request?.skills || [], request?.work_type || request?.workType || []);
  const own = [].concat(worker?.skills || [], worker?.skill_tags || [], worker?.workTypes || [], worker?.jobTypes || []);
  const overlap = globalThis.FarmEZLaborTypes?.skillsOverlap;
  if (overlap) return overlap(own, needed);
  const needKeys = (Array.isArray(needed) ? needed : [needed])
    .map((skill) => String(skill || '').trim().toLowerCase())
    .filter(Boolean);
  if (!needKeys.length) return true;
  const have = new Set((Array.isArray(own) ? own : [own]).map((skill) => String(skill).trim().toLowerCase()));
  return needKeys.some((skill) => have.has(skill));
}

function qualifiedWorkers(workers, request) {
  return (workers || []).filter((worker) => workerFitsRequest(worker, request));
}

function experienceScore(workers, request) {
  const needed = Math.max(1, Number(request?.workers_needed || request?.workersNeeded) || 1);
  const qualified = qualifiedWorkers(workers, request);
  if (!qualified.length) return 0;
  const team = qualified
    .slice()
    .sort((a, b) => (Number(b.experience ?? b.years_experience) || 0) - (Number(a.experience ?? a.years_experience) || 0))
    .slice(0, needed);
  const wanted = Number(request?.experience_years ?? request?.experienceYears) || 0;
  if (wanted > 0) {
    const met = team.filter((w) => (Number(w.experience ?? w.years_experience) || 0) >= wanted).length;
    return met / team.length;
  }
  const average = team.reduce((sum, worker) => sum + (Number(worker.experience ?? worker.years_experience) || 0), 0) / team.length;
  return Math.min(1, average / 10);
}

function rateScore(requestRate, agencyMinRate, agencyMaxRate) {
  if (!requestRate) return 0.5;
  if (!agencyMinRate && !agencyMaxRate) return 0.5;
  const min = agencyMinRate || 0;
  const max = agencyMaxRate || Infinity;
  if (requestRate >= min && requestRate <= max) return 1;
  const diff = requestRate < min ? min - requestRate : requestRate - max;
  return Math.max(0, 1 - (diff / requestRate));
}

/** Real client ratings only. No ratings yet means 0. */
function ratingScore(agency) {
  const list = Array.isArray(agency?.client_ratings)
    ? agency.client_ratings
    : (Array.isArray(agency?.clientRatings) ? agency.clientRatings : []);
  if (!list.length) return 0;
  const avg = list.reduce((sum, item) => sum + Number(item.score || 0), 0) / list.length;
  return Math.max(0, Math.min(1, avg / 5));
}

function computeScore(request, agency, agencyWorkerCount, agencyListings, weights = DEFAULT_WEIGHTS, workers = []) {
  const sScore = skillScore(request.skills, agency.job_types || agency.jobTypes);
  const lScore = locationScore(
    request.latitude,
    request.longitude,
    agency.latitude,
    agency.longitude,
    request.location || request.city,
    agency.service_area || agency.serviceArea || agency.location
  );
  const roster = (workers && workers.length) ? workers : (Array.isArray(agency?.crew) ? agency.crew : []);
  const qualified = roster.length ? qualifiedWorkers(roster, request).length : agencyWorkerCount;
  const cScore = capacityScore(qualified, request.workers_needed || request.workersNeeded);
  let rScore = 0.5;
  const rateMin = agency.rate_min ?? agency.rateMin;
  const rateMax = agency.rate_max ?? agency.rateMax;
  if (agencyListings.length > 0) {
    const best = agencyListings.reduce((b, l) =>
      rateScore(request.hourly_rate, l.hourly_rate_min, l.hourly_rate_max) >
      rateScore(request.hourly_rate, b.hourly_rate_min, b.hourly_rate_max) ? l : b
    );
    rScore = rateScore(request.hourly_rate, best.hourly_rate_min, best.hourly_rate_max);
  } else if (rateMin || rateMax) {
    rScore = rateScore(request.hourly_rate, rateMin, rateMax);
  }
  const eScore = experienceScore(roster, request);
  const ratScore = ratingScore(agency);

  const total =
    (weights.skillMatch || 0) * sScore +
    (weights.locationProximity || 0) * lScore +
    (weights.workerCapacity || 0) * cScore +
    (weights.rateMatch || 0) * rScore +
    (weights.experience || 0) * eScore +
    (weights.rating || 0) * ratScore;

  return {
    total: Math.round(total * 100) / 100,
    breakdown: {
      skill: sScore,
      location: lScore,
      capacity: cScore,
      rate: rScore,
      experience: eScore,
      rating: ratScore,
    }
  };
}

async function loadVerifiedAgencies() {
  try {
    const verified = await getVerifiedAgencies();
    if (verified && verified.length) return verified;
  } catch (e) { /* fall through */ }
  const all = await getAllAgencies();
  return (all || []).filter((a) => {
    const flag = a.is_verified === true || a.is_verified === 1 || a.is_verified === "1";
    const status = String(a.status || "").toLowerCase();
    return flag && (!status || status === "approved");
  });
}

function groupByAgencyId(rows, field = "agency_id") {
  const map = new Map();
  (rows || []).forEach((row) => {
    const id = String(row[field] ?? "");
    if (!id) return;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
  });
  return map;
}

async function matchRequestToAgencies(requestId, weights = DEFAULT_WEIGHTS, topN = TOP_N) {
  const request  = await getLaborRequest(requestId);
  if (!request) throw new Error("Labor request not found");

  const [agencies, listings, workers] = await Promise.all([
    loadVerifiedAgencies(),
    getActiveListings().catch(() => []),
    getAllWorkers().catch(() => []),
  ]);

  const listingsByAgency = groupByAgencyId(listings);
  const workersByAgency = groupByAgencyId(workers);
  const results = [];
  let anyQualifiedWorker = false;

  for (const agency of agencies) {
    const agencyWorkers = workersByAgency.get(String(agency.id)) || [];
    const roster = agencyWorkers.length ? agencyWorkers : (Array.isArray(agency.crew) ? agency.crew : []);
    const available = roster.length
      ? roster.filter((worker) => workerFitsRequest(worker, request)).length
      : 0;
    if (available > 0) anyQualifiedWorker = true;
    const agencyListings = listingsByAgency.get(String(agency.id)) || [];
    const score = computeScore(request, agency, available, agencyListings, weights, roster);
    const dist = haversineKm(request.latitude, request.longitude, agency.latitude, agency.longitude);
    results.push({
      agency_id:   agency.id,
      agency_name: agency.agency_name || agency.name,
      score:       score.total,
      distance_km: dist === Infinity ? null : Math.round(dist * 10) / 10,
      breakdown:   score.breakdown,
      qualified_workers: available,
    });
  }

  results.sort((a, b) => b.score - a.score);
  const qualifying = results.filter((row) => Number(row.score) >= MATCH_MIN);
  const usedSoftFallback = qualifying.length === 0 && results.length > 0;
  const top = (qualifying.length ? qualifying : results).slice(0, topN);
  top.forEach((row) => {
    row.soft_fallback = usedSoftFallback;
    row.no_qualified_workers = !anyQualifiedWorker;
  });

  await replaceJobMatches(requestId, top, request.client_id || null);

  if (top.length > 0 && !usedSoftFallback) {
    await updateLaborRequest(requestId, { status: "Agencies Matched" });
  } else if (top.length > 0 && usedSoftFallback) {
    await updateLaborRequest(requestId, {
      status: "Matching Agencies",
      match_note: anyQualifiedWorker
        ? "No agency cleared the 50% match floor. Showing the closest crews as a fallback."
        : "No workers currently satisfy this request. Showing the closest agencies as a fallback.",
    });
  } else {
    await updateLaborRequest(requestId, {
      status: "Matching Agencies",
      match_note: "No verified agencies or workers could be ranked for this request yet.",
    });
  }

  return top;
}

async function rematchAllOpenRequests(weights = DEFAULT_WEIGHTS) {
  const openRequests = await getOpenLaborRequests();

  const results = [];
  for (const req of openRequests) {
    const matches = await matchRequestToAgencies(req.id, weights);
    results.push({ request_id: req.id, title: req.title, matches });
  }
  return results;
}

export {
  DEFAULT_WEIGHTS,
  TOP_N,
  MATCH_MIN,
  haversineKm,
  skillScore,
  locationScore,
  ratingScore,
  computeScore,
  matchRequestToAgencies,
  rematchAllOpenRequests
};
