/**
 * FarmEZ Client Portal — DSS Scoring, Crew Matching & Recommended Agencies
 * Modular slice extracted from client/js/portal.js
 */

import { readAgencyRoster } from './07-assigned-workers.js?v=20261217s';
import { collectedRatings, profileRateLabel } from './05-analytics-ratings.js?v=20261217s';
import { agencyLockedOut, chosenAgencyId, dedupeJobs, escapeHtml, flowApi, formatDate, formatPeso, formatTime, getAgency, getAgencyCatalog, getClientInfo, getJobForRecommendations, rankAgencies, save, sortByCompatibility, state, storageKeys, toMatchPercent, yearsInServiceLabel } from './01-state-sync.js?v=20261217s';
import { experienceLabel, openScaleDetails, scaleOpenButton } from './03-requests-contracts.js?v=20261217s';
import { bindActionMenus, farmFillLine, primaryFlowForJob } from './04-messages-details.js?v=20261217s';

export function matchingConfig() {
  return window.FarmEZMatchingConfig || null;
}


export function activeMatchWeights() {
  const cfg = matchingConfig();
  return cfg?.getActiveWeights?.() || {
    skillMatch: 0.30,
    locationProximity: 0.20,
    workerCapacity: 0.15,
    rateMatch: 0.10,
    experience: 0.10,
    rating: 0.15, // 15% — agency ratings (explicit)
  };
}


// Prefer shared config; keep local aliases for existing call sites.
export const MATCH_WEIGHTS = activeMatchWeights();

export const MATCH_TOP_N = matchingConfig()?.TOP_N || 10;

export const MATCH_MIN = matchingConfig()?.MATCH_MIN || 50;

export const MATCH_STRONG = matchingConfig()?.MATCH_STRONG || 75;


export function jaccardSkills(jobSkills, agencyTypes) {
  const req = new Set((jobSkills || []).map((s) => String(s).toLowerCase().trim()).filter(Boolean));
  const ag = new Set((agencyTypes || []).map((s) => String(s).toLowerCase().trim()).filter(Boolean));
  if (!req.size || !ag.size) return 0;
  const intersection = [...req].filter((s) => ag.has(s)).length;
  return intersection / new Set([...req, ...ag]).size;
}


function haversineKm(lat1, lon1, lat2, lon2) {
  const a1 = Number(lat1); const o1 = Number(lon1);
  const a2 = Number(lat2); const o2 = Number(lon2);
  if (!Number.isFinite(a1) || !Number.isFinite(o1) || !Number.isFinite(a2) || !Number.isFinite(o2) || (!a1 && !o1) || (!a2 && !o2)) {
    return Infinity;
  }
  const R = 6371;
  const dLat = (a2 - a1) * Math.PI / 180;
  const dLon = (o2 - o1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(a1 * Math.PI / 180) * Math.cos(a2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}


export function locationFitScore(job, agency) {
  const dist = haversineKm(
    job?.latitude ?? job?.lat,
    job?.longitude ?? job?.lng,
    agency?.latitude ?? agency?.lat,
    agency?.longitude ?? agency?.lng
  );
  if (Number.isFinite(dist)) return Math.max(0, 1 - dist / 100);
  const jobLoc = String(job?.location || '').toLowerCase();
  const area = String(agency?.serviceArea || agency?.service_area || '').toLowerCase();
  if (!jobLoc || !area) return 0.5;
  const city = jobLoc.split(',')[0].trim();
  if (city && area.includes(city)) return 1;
  if (jobLoc.includes('negros') && area.includes('negros')) return 0.75;
  const tokens = jobLoc.split(/[\s,]+/).filter((t) => t.length > 3);
  if (tokens.some((t) => area.includes(t))) return 0.55;
  return 0.2;
}


export function rateFitScore(jobRate, agencyRate, agencyMinRate, agencyMaxRate) {
  const jr = Number(jobRate) || 0;
  if (!jr) return 0.5;
  const min = Number(agencyMinRate) || 0;
  const max = Number(agencyMaxRate) || 0;
  if (min > 0 || max > 0) {
    const low = min > 0 ? min : 0;
    const high = max > 0 ? max : Infinity;
    if (jr >= low && jr <= high) return 1;
    const diff = jr < low ? low - jr : jr - high;
    return Math.max(0, 1 - diff / Math.max(jr, 1));
  }
  const ar = Number(agencyRate) || 0;
  if (!ar) return 0.5;
  const diff = Math.abs(jr - ar);
  return Math.max(0, 1 - diff / Math.max(jr, 1));
}


export function crewRecords(agency) {
  const byId = new Map();
  const add = (worker) => {
    if (!worker) return;
    const id = String(worker.id || worker.worker_id || '');
    const skills = Array.isArray(worker.skills) ? worker.skills : [];
    const experience = Number(worker.experience ?? worker.years_experience ?? worker.yearsExperience);
    const status = worker.status || (worker.is_available === false ? 'Unavailable' : 'Available');
    const row = {
      id,
      fullName: worker.fullName || worker.name || '',
      skills,
      experience: Number.isFinite(experience) ? experience : 0,
      status,
      location: worker.location || [worker.city, worker.province].filter(Boolean).join(', '),
      dailyRate: Number(worker.dailyRate || worker.daily_rate || worker.rate) || 0,
      contact: worker.contact || worker.phone || '',
      phone: worker.phone || worker.contact || '',
    };
    const key = id || `anon-${byId.size}`;
    const prior = byId.get(key);
    byId.set(key, prior ? {
      ...prior,
      ...row,
      fullName: row.fullName || prior.fullName,
      location: row.location || prior.location,
      dailyRate: row.dailyRate || prior.dailyRate,
      skills: skills.length ? skills : prior.skills,
      contact: row.contact || prior.contact || '',
      phone: row.phone || prior.phone || row.contact || prior.contact || '',
    } : row);
  };
  (Array.isArray(agency?.crew) ? agency.crew : []).forEach(add);
  readAgencyRoster(agency?.id).forEach(add);
  return [...byId.values()];
}


export function jobSkillNames(job) {
  const named = (job?.skills || []).map((skill) => String(skill || '').trim()).filter(Boolean);
  if (named.length) return named;
  return job?.workType ? [String(job.workType)] : [];
}


export function workerFitsJob(worker, job) {
  const status = String(worker?.status || '').trim().toLowerCase();
  if (status && status !== 'available' && status !== 'active') return false;
  const needed = jobSkillNames(job);
  if (!needed.length) return true;
  if (window.FarmEZLaborTypes?.skillsOverlap) {
    const own = [].concat(worker?.skills || [], worker?.skill_tags || [], worker?.workTypes || [], worker?.jobTypes || []);
    return window.FarmEZLaborTypes.skillsOverlap(own, needed);
  }
  const have = new Set((worker.skills || []).map((skill) => String(skill).trim().toLowerCase()));
  return needed.some((skill) => have.has(String(skill).trim().toLowerCase()));
}


export function qualifiedCrew(job, agency) {
  return crewRecords(agency).filter((worker) => workerFitsJob(worker, job));
}


export function proposedTeam(job, agency) {
  const needed = Math.max(1, Number(job?.workersNeeded) || 1);
  return qualifiedCrew(job, agency)
    .slice()
    .sort((a, b) => b.experience - a.experience)
    .slice(0, needed);
}


export function crewCanFill(job, agency) {
  const crew = crewRecords(agency);
  if (!crew.length) return true;
  const needed = Math.max(1, Number(job?.workersNeeded) || 1);
  return qualifiedCrew(job, agency).length >= needed;
}


export function capacityFitScore(job, agency) {
  const needed = Math.max(1, Number(job?.workersNeeded) || 1);
  const crew = crewRecords(agency);
  const available = crew.length
    ? qualifiedCrew(job, agency).length
    : (agency?.availableWorkers == null ? 0 : Number(agency.availableWorkers));
  return Math.min(1, available / needed);
}


export function experienceFitScore(job, agency) {
  const team = proposedTeam(job, agency);
  if (!team.length) return 0;
  const wanted = Number(job?.experienceYears) || 0;
  if (wanted > 0) {
    const met = team.filter((worker) => (Number(worker.experience) || 0) >= wanted).length;
    return met / team.length;
  }
  const average = team.reduce((sum, worker) => sum + worker.experience, 0) / team.length;
  return Math.min(1, average / 10);
}


export function teamExperienceLabel(job, agency) {
  const team = proposedTeam(job, agency);
  if (!crewRecords(agency).length) return 'Worker years not shared yet';
  if (!team.length) return 'No available workers for this job';
  const average = Math.round((team.reduce((sum, worker) => sum + worker.experience, 0) / team.length) * 10) / 10;
  const needed = Math.max(1, Number(job?.workersNeeded) || 1);
  const have = qualifiedCrew(job, agency).length;
  const years = `${average} ${average === 1 ? 'year' : 'years'} on the crew`;
  if (have < needed) return `${years} · can send ${have} of ${needed}`;
  return years;
}


/** Real client ratings only. No ratings yet means 0. */
export function ratingFitScore(agency) {
  const list = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  if (!list.length) return 0;
  const avg = list.reduce((sum, item) => sum + Number(item.score || 0), 0) / list.length;
  return Math.max(0, Math.min(1, avg / 5));
}


export function crewDailyRate(job, agency) {
  const rates = qualifiedCrew(job, agency).map((worker) => Number(worker.dailyRate)).filter((rate) => rate > 0);
  if (!rates.length) return agency?.hourlyRate;
  return rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
}


export function matchGate(score) {
  const cfg = matchingConfig();
  if (cfg?.matchGate) return cfg.matchGate(toMatchPercent(score));
  const n = toMatchPercent(score);
  if (n >= MATCH_STRONG) return { ok: true, label: 'Strong match', soft: false };
  if (n >= MATCH_MIN) return { ok: true, label: 'Acceptable match', soft: false };
  return { ok: false, label: 'Below threshold', soft: true };
}


/** Rule-based worker closeness to the job (skills, experience, location, rate). */
export function scoreWorkerMatch(job, worker) {
  const weights = { skill: 0.45, experience: 0.25, location: 0.20, rate: 0.10 };
  const needed = jobSkillNames(job);
  let skill = 0;
  if (!needed.length) {
    skill = 0.5;
  } else if (window.FarmEZLaborTypes?.skillsOverlap) {
    const own = [].concat(worker?.skills || [], worker?.skill_tags || [], worker?.workTypes || []);
    skill = window.FarmEZLaborTypes.skillsOverlap(own, needed) ? 1 : 0;
  } else {
    const have = new Set((worker?.skills || []).map((s) => String(s).toLowerCase().trim()));
    const hits = needed.filter((s) => have.has(String(s).toLowerCase().trim())).length;
    skill = hits / needed.length;
  }
  const wantedYears = Number(job?.experienceYears) || 0;
  const haveYears = Number(worker?.experience) || 0;
  const experience = wantedYears > 0
    ? Math.min(1, haveYears / wantedYears)
    : Math.min(1, haveYears / 10);
  const jobLoc = String(job?.location || (job?.farmSites || [])[0]?.location || '').toLowerCase();
  const workerLoc = String(worker?.location || '').toLowerCase();
  let location = 0.5;
  if (jobLoc && workerLoc) {
    const city = jobLoc.split(',')[0].trim();
    if (city && workerLoc.includes(city)) location = 1;
    else if (jobLoc.split(/[\s,]+/).filter((t) => t.length > 3).some((t) => workerLoc.includes(t))) location = 0.6;
    else location = 0.25;
  }
  const jobRate = Number(job?.hourlyRate) || 0;
  const workerRate = Number(worker?.dailyRate) || 0;
  const rate = (!jobRate || !workerRate)
    ? 0.5
    : Math.max(0, 1 - Math.abs(jobRate - workerRate) / Math.max(jobRate, 1));
  const total = weights.skill * skill + weights.experience * experience
    + weights.location * location + weights.rate * rate;
  return {
    score: Math.round(total * 100),
    breakdown: { skill, experience, location, rate },
  };
}


/** Top N workers across the catalog closest to this job's requirements. */
export function topWorkersForJob(job, limit) {
  const cap = Math.max(1, Number(limit) || MATCH_TOP_N);
  const rows = [];
  getAgencyCatalog().forEach((agencyRaw) => {
    const agency = normalizeAgencyCard(agencyRaw);
    if (!agency) return;
    crewRecords(agency).forEach((worker) => {
      const status = String(worker?.status || '').trim().toLowerCase();
      if (status && status !== 'available' && status !== 'active') return;
      const scored = scoreWorkerMatch(job, worker);
      rows.push({
        ...worker,
        agencyId: agency.id,
        agencyName: agency.name,
        compatibility: scored.score,
        breakdown: scored.breakdown,
        fitsSkills: workerFitsJob(worker, job),
      });
    });
  });
  rows.sort((a, b) => {
    const fit = (b.fitsSkills ? 1 : 0) - (a.fitsSkills ? 1 : 0);
    if (fit) return fit;
    return (Number(b.compatibility) || 0) - (Number(a.compatibility) || 0);
  });
  return rows.slice(0, cap);
}


export function topWorkersHtml(job, workers) {
  const list = Array.isArray(workers) ? workers : [];
  if (!list.length) {
    return `<div class="no-match-panel" style="margin-top:10px;">
      <p><strong>No workers currently satisfy this request.</strong> No available crew matched the skills, experience, or location closely enough. You can still browse agencies below or widen the job requirements.</p>
    </div>`;
  }
  const rows = list.map((worker, index) => {
    const years = Number(worker.experience) || 0;
    const rate = Number(worker.dailyRate) > 0 ? `₱${Number(worker.dailyRate).toLocaleString('en-PH')}/day` : 'Rate not listed';
    const skills = (worker.skills || []).slice(0, 4).join(', ') || 'Skills not listed';
    const note = worker.fitsSkills ? 'Meets skills' : 'Closest available';
    return `<li style="margin:6px 0;">
      <strong>#${index + 1} ${escapeHtml(worker.fullName || 'Worker')}</strong>
      · ${escapeHtml(worker.agencyName || 'Agency')}
      · ${escapeHtml(skills)}
      · ${escapeHtml(worker.location || 'Location not listed')}
      · ${escapeHtml(rate)}
      · ${years} ${years === 1 ? 'year' : 'years'}
      · <em>${worker.compatibility}%</em>
      · ${escapeHtml(note)}
    </li>`;
  }).join('');
  return `<div class="top-workers-panel" style="margin-top:12px;">
    <p style="font-size:13px;color:#86efac;margin:0 0 6px;"><strong>Top ${list.length} workers closest to your requirements</strong> (rule-based)</p>
    <ol style="margin:0;padding-left:18px;font-size:13px;color:#dcefe5;">${rows}</ol>
  </div>`;
}


export function fittingWorkersHtml(job, agency) {
  const team = (job ? qualifiedCrew(job, agency) : crewRecords(agency)).slice(0, 4);
  if (!team.length) return '';
  return `<div class="agency-workers" style="margin-top:8px;">${team.map((worker) => {
    const years = Number(worker.experience) || 0;
    const rate = Number(worker.dailyRate) > 0 ? `₱${Number(worker.dailyRate).toLocaleString('en-PH')}/day` : 'Daily rate not listed';
    const place = worker.location || 'Location not listed';
    const skills = (worker.skills || []).slice(0, 4).join(', ') || 'Skills not listed';
    return `<p style="margin:4px 0;font-size:13px;"><strong>${escapeHtml(worker.fullName || 'Worker')}</strong> · ${escapeHtml(skills)} · ${escapeHtml(place)} · ${escapeHtml(rate)} · ${years} ${years === 1 ? 'year' : 'years'}</p>`;
  }).join('')}</div>`;
}


export function scoreAgencyMatch(job, agency) {
  const weights = activeMatchWeights();
  const skill = jaccardSkills(job?.skills || (job?.workType ? [job.workType] : []), agency?.jobTypes);
  const location = locationFitScore(job, agency);
  const capacity = capacityFitScore(job, agency);
  const rate = rateFitScore(
    job?.hourlyRate,
    crewDailyRate(job, agency),
    agency?.rateMin ?? agency?.rate_min ?? agency?.dailyRateMin,
    agency?.rateMax ?? agency?.rate_max ?? agency?.dailyRateMax
  );
  const experience = experienceFitScore(job, agency);
  const rating = ratingFitScore(agency); // 15% of total when using defaults
  const total =
    (weights.skillMatch || 0) * skill +
    (weights.locationProximity || 0) * location +
    (weights.workerCapacity || 0) * capacity +
    (weights.rateMatch || 0) * rate +
    (weights.experience || 0) * experience +
    (weights.rating || 0) * rating;
  return {
    score: Math.round(total * 100),
    breakdown: { skill, location, capacity, rate, experience, rating },
    weights,
  };
}


export function computeCompatibility(job, agency) {
  return scoreAgencyMatch(job, agency).score;
}


export function scoreBreakdownHtml(breakdown, weights) {
  if (!breakdown) return '';
  const active = weights || activeMatchWeights();
  const parts = [
    ['skill', 'Skills', active.skillMatch],
    ['location', 'Location', active.locationProximity],
    ['capacity', 'Worker capacity', active.workerCapacity],
    ['rate', 'Daily rate', active.rateMatch],
    ['experience', 'Worker experience', active.experience],
    ['rating', 'Agency ratings', active.rating],
  ];
  const rows = parts.map(([key, label, weight]) => {
    const fit = Math.round((Number(breakdown[key]) || 0) * 100);
    const weightPct = Math.round((Number(weight) || 0) * 100);
    return `<li><span>${label} <em style="font-weight:400;color:#6f9a7c;">(${weightPct}% of score)</em></span><strong>${fit}%</strong></li>`;
  }).join('');
  return `<div class="score-breakdown"><ul>${rows}</ul></div>`;
}


export function breakdownLine(breakdown, weights) {
  if (!breakdown) return '';
  const active = weights || activeMatchWeights();
  const parts = [
    ['skill', 'skills', active.skillMatch],
    ['location', 'location', active.locationProximity],
    ['capacity', 'capacity', active.workerCapacity],
    ['rate', 'rate', active.rateMatch],
    ['experience', 'experience', active.experience],
    ['rating', 'rating', active.rating],
  ];
  const bits = parts.map(([key, label, weight]) => {
    const fit = Math.round((Number(breakdown[key]) || 0) * 100);
    const weightPct = Math.round((Number(weight) || 0) * 100);
    return `${label} ${fit}% (w ${weightPct}%)`;
  });
  return `<p class="match-breakdown">${bits.join(' · ')}</p>`;
}


export function matchAgenciesForJob(job) {
  const scored = getAgencyCatalog().map((agency) => {
    const normalized = normalizeAgencyCard(agency);
    if (!normalized) return null;
    const result = scoreAgencyMatch(job, normalized);
    const gate = matchGate(result.score);
    return {
      ...normalized,
      compatibility: result.score,
      breakdown: result.breakdown,
      matchWeights: result.weights,
      matchOk: gate.ok,
      matchLabel: gate.label,
      qualifiedWorkers: qualifiedCrew(job, normalized).length,
    };
  }).filter(Boolean);

  const ranked = rankAgencies(job, scored);
  const qualifying = ranked.filter((row) => row.matchOk);
  const usedSoftFallback = qualifying.length === 0 && ranked.length > 0;
  const top = (qualifying.length ? qualifying : ranked).slice(0, MATCH_TOP_N).map((row) => ({
    ...row,
    softFallback: usedSoftFallback,
  }));
  const closestWorkers = topWorkersForJob(job, MATCH_TOP_N);

  state.matches[job.id] = top;
  state.matchMeta = state.matchMeta || {};
  state.matchMeta[job.id] = {
    softFallback: usedSoftFallback,
    totalRanked: ranked.length,
    qualifyingCount: qualifying.length,
    workerHits: closestWorkers.filter((w) => w.fitsSkills).length,
    topWorkers: closestWorkers,
  };
  save(storageKeys().matches, state.matches);
  return state.matches[job.id];
}


export function getTopMatchedAgencies() {
  const job = getJobForRecommendations();
  if (!job || !state.jobs.length) return [];
  if (state.matches[job.id]?.length) {
    return sortByCompatibility(
      state.matches[job.id].map((a) => normalizeAgencyCard(a)).filter(Boolean)
    ).slice(0, MATCH_TOP_N);
  }
  return matchAgenciesForJob(job).slice(0, MATCH_TOP_N);
}


export function getMatchedAgenciesList() {
  const all = new Map();
  Object.values(state.matches).flat().forEach((a) => {
    const normalized = normalizeAgencyCard(a);
    if (!normalized) return;
    const existing = all.get(normalized.id);
    if (!existing || (Number(normalized.compatibility) || 0) > (Number(existing.compatibility) || 0)) {
      all.set(normalized.id, normalized);
    }
  });
  state.jobs.filter((j) => j.agencyId).forEach((j) => {
    const ag = getAgency(j.agencyId);
    if (ag) {
      const scored = scoreAgencyMatch(j, ag);
      const normalized = normalizeAgencyCard({ ...ag, compatibility: scored.score, breakdown: scored.breakdown });
      if (normalized) all.set(normalized.id, normalized);
    }
  });
  if (!all.size) return [];
  return sortByCompatibility(Array.from(all.values()));
}


export function statusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('progress')) return 'status-progress';
  if (s.includes('sent') || s.includes('waiting')) return 'status-waiting';
  if (s.includes('completed')) return 'status-completed';
  if (s.includes('cancelled') || s.includes('ended')) return 'status-cancelled';
  if (s.includes('terminated')) return 'status-cancelled';
  if (s.includes('contract')) return 'status-contract';
  if (s.includes('matching') || s.includes('posted')) return 'status-matching';
  return 'status-default';
}


export function getActionsForStatus(status) {
  const s = String(status || '');
  if (['Request Posted', 'Matched Agencies Found', 'Posted', 'Matching Agencies'].includes(s)) {
    return ['View Matches', 'Edit Request', 'Cancel Request'];
  }
  if (['Request Sent to Agency', 'Agency Selected', 'Sent to Agency', 'Waiting for Agency Response', 'Waiting for Agency Decision'].includes(s)) {
    return ['Message Agency', 'View Agency Profile', 'Cancel Request'];
  }
  if (s === 'Offer Pending Your Confirmation') {
    return ['Confirm Offer', 'Message Agency', 'View Agency Profile'];
  }
  if (s === 'Offer Confirmed' || s === 'Workers Confirmed') {
    return ['Message Agency', 'View Agency Profile'];
  }
  if (s === 'Agency Approved Request') {
    return ['Confirm Agency', 'Message Agency', 'End Arrangement'];
  }
  if (['Contract Pending Review', 'Contract Pending', 'Partially Signed', 'Signed scan on file'].includes(s)) {
    return ['Review Agreement', 'Upload Signed Scan', 'End Arrangement'];
  }
  if (s === 'Revision Requested') {
    return ['Message Agency', 'Upload Signed Scan', 'End Arrangement'];
  }
  if (s === 'Extension Pending') {
    return ['Confirm Extension', 'Decline Extension', 'Message Agency'];
  }
  if (['Job In Progress', 'In Progress', 'Workers Deployed / Deployment Scheduled', 'Workers Deployed', 'Assigned Workers', 'Agreement Confirmed'].includes(s)) {
    const extra = s.includes('In Progress') || s === 'In Progress'
      ? ['Request Update', 'Request Extension', 'End Arrangement', 'Message Agency']
      : ['View Assignment', 'Message Agency', 'Request Extension', 'End Arrangement'];
    if ((s.includes('Deployed') || s === 'Assigned Workers') && !s.includes('In Progress')) return extra;
    if (s === 'Agreement Confirmed') return ['Message Agency', 'Wait for Deployment Update', 'End Arrangement'];
    if (s.includes('In Progress')) return extra;
  }
  if (s === 'Ended by Client/Agency') {
    return ['View History'];
  }
  if (['Job Completed', 'Completed'].includes(s)) {
    return ['Confirm Completion', 'Rate Agency', 'View History'];
  }
  if (s === 'Agency Declined') {
    return ['View Matches', 'Select Another Agency'];
  }
  if (s === 'Rated / Archived') {
    return ['View History'];
  }
  return ['View Details', 'Message Agency'];
}


export function listField(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return listField(parsed);
    } catch (e) { /* plain text */ }
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [];
}


export function blankNumber(value) {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}


export function readJsonStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}


export function publishedLocalProfile(agency) {
  const id = String(agency?.id || agency?.agency_id || '');
  const name = String(agency?.name || agency?.agency_name || '').trim().toLowerCase();
  const usable = (profile) => {
    if (!profile || typeof profile !== 'object') return false;
    const description = String(profile.description || '').trim();
    const transactions = profile.providerTransactions;
    return !!description || (transactions !== '' && transactions != null && !Number.isNaN(Number(transactions)));
  };
  const direct = id ? readJsonStorage(`farmez_agency_${id}_profile`) : null;
  if (usable(direct)) return direct;
  if (!name) return null;
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !/^farmez_agency_.+_profile$/.test(key)) continue;
    const profile = readJsonStorage(key);
    if (!usable(profile)) continue;
    if (String(profile.agencyName || '').trim().toLowerCase() === name) return profile;
  }
  return null;
}


export function normalizeAgencyCard(agency) {
  if (!agency) return null;
  const name = agency.name || agency.agency_name || 'Agency';
  const published = publishedLocalProfile(agency);
  const areas = listField(agency.serviceAreas || agency.service_areas || published?.serviceAreas);
  const areaText = areas.join(', ') || String(agency.serviceArea || '').trim();
  const types = listField(agency.jobTypes || agency.job_types || agency.services || published?.services);
  const years = blankNumber(agency.yearsInService ?? agency.years_in_service ?? agency.yearsInBusiness ?? published?.yearsInService);
  const rateMin = blankNumber(agency.rateMin ?? agency.rate_min ?? agency.hourlyRate ?? published?.rateMin);
  const rateMax = blankNumber(agency.rateMax ?? agency.rate_max ?? published?.rateMax);
  const available = blankNumber(agency.availableWorkers ?? agency.available_workers);
  const clientRatings = Array.isArray(agency.clientRatings)
    ? agency.clientRatings
    : (Array.isArray(agency.client_ratings) ? agency.client_ratings : []);
  const listedAverage = clientRatings.length
    ? Math.round((clientRatings.reduce((sum, item) => sum + Number(item.score || 0), 0) / clientRatings.length) * 10) / 10
    : 0;
  const rating = listedAverage;
  const providerTransactions = blankNumber(agency.providerTransactions ?? agency.provider_transactions ?? published?.providerTransactions);
  const localDescription = String(published?.description || '').trim();
  const description = localDescription || String(agency.description || '').trim();
  return {
    id: String(agency.id || agency.agency_id || ''),
    name,
    description,
    yearsInBusiness: years,
    serviceArea: areaText,
    jobTypes: types,
    hourlyRate: rateMin,
    rateMin,
    rateMax,
    availableWorkers: available,
    crew: Array.isArray(agency.crew) ? agency.crew : [],
    providerTransactions,
    clientRatings,
    rating,
    ratingCount: clientRatings.length,
    feedback: '',
    verified: agency.verified !== false && agency.verified !== 0 && agency.is_verified !== false,
    compatibility: agency.compatibility ?? agency.score,
    breakdown: agency.breakdown,
  };
}


export function mergeCatalogAgency(raw) {
  const id = String(raw?.id || raw?.agencyId || raw?.agency_id || '');
  const catalog = id ? (getAgency(id) || {}) : {};
  const rawName = raw?.name && raw.name !== 'Matched Agency' ? raw.name : '';
  return {
    ...catalog,
    ...(raw || {}),
    id: id || catalog.id,
    name: rawName || catalog.name || catalog.agency_name || raw?.name || 'Agency',
  };
}


export function personInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}


export function shortPlace(value) {
  const text = String(value || '').split(',')[0].trim();
  if (!text) return '';
  return text.length > 28 ? `${text.slice(0, 28)}…` : text;
}


export function yearPhrase(value) {
  const count = Number(value) || 0;
  return `${count} ${count === 1 ? 'year' : 'years'}`;
}


export function pesoDay(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `₱${amount.toLocaleString('en-PH')}/day`;
}


export function crewRateRange(workers, agency) {
  const rates = (workers || []).map((worker) => Number(worker.dailyRate)).filter((rate) => rate > 0);
  if (!rates.length) return profileRateLabel(agency);
  const low = Math.min(...rates);
  const high = Math.max(...rates);
  if (low === high) return pesoDay(low);
  return `₱${low.toLocaleString('en-PH')}–₱${high.toLocaleString('en-PH')}/day`;
}


export function ratingSummary(agency) {
  const list = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  if (!list.length) return { label: 'No ratings yet', years: yearsInServiceLabel(agency?.yearsInBusiness) };
  const average = Math.round((list.reduce((sum, item) => sum + Number(item.score || 0), 0) / list.length) * 10) / 10;
  return {
    label: `${average.toFixed(1)} (${list.length} rating${list.length === 1 ? '' : 's'})`,
    years: yearsInServiceLabel(agency?.yearsInBusiness),
  };
}


export function shownCrew(job, agency) {
  const qualified = job ? qualifiedCrew(job, agency) : [];
  const source = qualified.length ? qualified : crewRecords(agency);
  return source.slice().sort((a, b) => (Number(b.experience) || 0) - (Number(a.experience) || 0)).slice(0, 4);
}


export function sharedSkillNames(workers) {
  const lists = (workers || []).map((worker) => (worker.skills || []).map((skill) => String(skill || '').trim()).filter(Boolean));
  if (!lists.length || !lists[0].length) return [];
  let shared = lists[0];
  lists.slice(1).forEach((list) => {
    const have = new Set(list.map((skill) => skill.toLowerCase()));
    shared = shared.filter((skill) => have.has(skill.toLowerCase()));
  });
  const names = shared.length ? shared : [...new Set(lists.flat())];
  return names.slice(0, 4);
}


export function fitBar(label, value) {
  const fit = Math.max(0, Math.min(100, Math.round((Number(value) || 0) * 100)));
  return `<div class="crew-fit-meter"><div class="crew-fit-meter-label"><span>${label}</span><strong>${fit}%</strong></div><div class="crew-fit-meter-track"><span style="width:${fit}%"></span></div></div>`;
}


export function scaleFitWord(percent) {
  if (percent >= 80) return 'Strong';
  if (percent >= 50) return 'Partial';
  if (percent > 0) return 'Low';
  return 'None yet';
}


export function weightMeta(weight) {
  return `Counts for ${Math.round(Number(weight) * 100)}% of the overall match`;
}


export function listedCrewSkills(agency) {
  const names = [];
  const add = (name) => {
    const text = String(name || '').trim();
    if (!text || names.some((item) => item.toLowerCase() === text.toLowerCase())) return;
    names.push(text);
  };
  (agency?.jobTypes || []).forEach(add);
  crewRecords(agency).forEach((worker) => (worker.skills || []).forEach(add));
  return names;
}


export function matchScaleCards(job, agency, breakdown) {
  const weights = activeMatchWeights();
  const skillPct = Math.round((Number(breakdown?.skill) || 0) * 100);
  const asked = job ? jobSkillNames(job) : [];
  const listed = listedCrewSkills(agency);
  const matched = asked.filter((skill) => {
    if (window.FarmEZLaborTypes?.skillsOverlap) return window.FarmEZLaborTypes.skillsOverlap(listed, [skill]);
    return listed.some((item) => item.toLowerCase() === String(skill).toLowerCase());
  });
  const locationPct = Math.round((Number(breakdown?.location) || 0) * 100);
  const jobPlace = String(job?.location || '').trim();
  const area = String(agency?.serviceArea || '').trim();
  const needed = Math.max(1, Number(job?.workersNeeded) || 1);
  const crew = crewRecords(agency);
  const qualified = job ? qualifiedCrew(job, agency).length : crew.length;
  const posted = Number(job?.hourlyRate) || 0;
  const crewRate = Number(crewDailyRate(job, agency)) || 0;
  const wantedYears = Number(job?.experienceYears) || 0;
  const ratings = ratingSummary(agency);
  const ratingWeightPct = Math.round((Number(weights.rating) || 0) * 100);
  const pct = (key) => Math.max(0, Math.min(100, Math.round((Number(breakdown?.[key]) || 0) * 100)));
  return [
    {
      name: 'Skills',
      label: scaleFitWord(skillPct),
      value: `${pct('skill')}%`,
      meta: weightMeta(weights.skillMatch),
      note: asked.length
        ? `You asked for ${asked.join(', ')}. ${listed.length ? `This agency lists ${listed.slice(0, 8).join(', ')}.` : 'This agency has not listed skills yet.'} ${matched.length} of ${asked.length} requested skills line up.`
        : 'This job has no skills listed, so the skills scale stays at zero.',
    },
    {
      name: 'Location',
      label: !jobPlace || !area ? 'Not enough info' : scaleFitWord(locationPct),
      value: `${pct('location')}%`,
      meta: weightMeta(weights.locationProximity),
      note: jobPlace && area
        ? `The job is in ${jobPlace}. This agency serves ${area}.`
        : 'One side has not listed a place, so this scale stays in the middle.',
    },
    {
      name: 'Worker capacity',
      label: scaleFitWord(pct('capacity')),
      value: `${pct('capacity')}%`,
      meta: weightMeta(weights.workerCapacity),
      note: crew.length
        ? `You asked for ${needed} worker${needed === 1 ? '' : 's'}. ${qualified} available worker${qualified === 1 ? '' : 's'} can do this job.`
        : `You asked for ${needed} worker${needed === 1 ? '' : 's'}. ${agency?.availableWorkers == null ? 'This agency has not shared how many workers are free.' : `This agency lists ${agency.availableWorkers} available workers.`}`,
    },
    {
      name: 'Daily rate',
      label: !posted || !crewRate ? 'Not enough info' : scaleFitWord(pct('rate')),
      value: `${pct('rate')}%`,
      meta: weightMeta(weights.rateMatch),
      note: posted && crewRate
        ? `You posted ${formatPeso(posted)}. This crew averages ${formatPeso(Math.round(crewRate))}.`
        : 'A daily rate is missing on the job or the crew, so this scale stays in the middle.',
    },
    {
      name: 'Experience',
      label: scaleFitWord(pct('experience')),
      value: `${pct('experience')}%`,
      meta: weightMeta(weights.experience),
      note: `${wantedYears ? `You asked for ${experienceLabel(wantedYears)}. ` : 'No minimum years were set. '}${teamExperienceLabel(job, agency)}.`,
    },
    {
      name: 'Agency ratings',
      label: scaleFitWord(pct('rating')),
      value: `${pct('rating')}%`,
      meta: weightMeta(weights.rating),
      note: ratings.label === 'No ratings yet'
        ? `Agency ratings are ${ratingWeightPct}% of the match score. No client has rated this agency yet, so this factor is 0.`
        : `Agency ratings are ${ratingWeightPct}% of the match score. Clients rated this agency ${ratings.label}.`,
    },
  ];
}


export function openMatchScaleDetails(agencyId, jobId) {
  const job = state.jobs.find((item) => item.id === (jobId || state.viewingMatchJobId || state.activeJobId)) || null;
  const raw = (job && (state.matches[job.id] || []).find((item) => String(item.id) === String(agencyId))) || getAgency(agencyId);
  const agency = normalizeAgencyCard(mergeCatalogAgency(raw || { id: agencyId }));
  if (!agency) return;
  const scored = job ? scoreAgencyMatch(job, agency) : null;
  const breakdown = scored?.breakdown || agency.breakdown || {};
  const score = toMatchPercent(scored?.score ?? agency.compatibility ?? agency.score ?? 0);
  openScaleDetails(
    'Match scales',
    agency.name || 'Agency',
    `${score}% overall. Each scale below is one part of that match.`,
    matchScaleCards(job, agency, breakdown)
  );
}


export function matchScaleButton(agencyId, jobId, score) {
  const jobAttr = jobId ? ` data-job-id="${escapeHtml(jobId)}"` : '';
  return scaleOpenButton(
    'view-match-scales',
    `data-agency-id="${escapeHtml(agencyId)}"${jobAttr}`,
    'Match scales',
    'Skills, location, capacity, rate, experience, ratings',
    `${score}%`
  );
}


export function crewFitCardHtml(raw, job, opts) {
  const options = opts || {};
  const merged = mergeCatalogAgency(raw);
  const agency = normalizeAgencyCard(merged);
  if (!agency) return '';
  const scored = job ? scoreAgencyMatch(job, agency) : null;
  const score = toMatchPercent(scored?.score ?? agency.compatibility ?? agency.score ?? raw?.score ?? 0);
  const breakdown = scored?.breakdown || agency.breakdown || raw?.breakdown || {};
  const locked = agencyLockedOut(job, agency.id);
  const chosen = chosenAgencyId(job) && String(chosenAgencyId(job)) === String(agency.id);
  const blocked = locked;
  const jobId = options.jobId || job?.id || '';
  const place = shortPlace(agency.serviceArea) || 'Service area not added yet';
  const years = yearsInServiceLabel(agency.yearsInBusiness);
  const crew = shownCrew(job, agency);
  const skills = sharedSkillNames(crew);
  const chips = (skills.length ? skills : (agency.jobTypes || [])).slice(0, 3);
  const rating = ratingSummary(agency);
  const jobAttr = jobId ? ` data-job-id="${escapeHtml(jobId)}"` : '';
  const workersHtml = crew.length
    ? `<ul class="crew-fit-workers">${crew.map((worker) => {
      const where = shortPlace(worker.location) || place;
      const rate = pesoDay(worker.dailyRate) || 'Rate not listed';
      return `<li>
        <span class="crew-fit-avatar">${escapeHtml(personInitials(worker.fullName))}</span>
        <span class="crew-fit-worker-copy"><strong>${escapeHtml(worker.fullName || 'Worker')}</strong><small>${escapeHtml(where)} · ${escapeHtml(yearPhrase(worker.experience))}</small></span>
        <span class="crew-fit-pay">${escapeHtml(rate)}</span>
      </li>`;
    }).join('')}</ul>`
    : '<p class="crew-fit-each">Worker names appear when this agency shares its crew.</p>';
  const eachLine = skills.length ? `<p class="crew-fit-each">Each worker: ${escapeHtml(skills.join(' · '))}</p>` : '';
  return `<article class="crew-fit-card${chosen ? ' is-chosen' : ''}${locked ? ' is-locked' : ''}">
    <header class="crew-fit-top">
      <div>
        <h3>${escapeHtml(agency.name)}${chosen ? '<span class="crew-fit-picked">Selected</span>' : ''}</h3>
        <p class="crew-fit-place"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escapeHtml(place)} · ${escapeHtml(years)}</p>
      </div>
      <div class="crew-fit-score" style="--score:${score}" aria-label="${score}% match">
        <div class="crew-fit-score-inner"><strong>${score}%</strong><span>match</span></div>
      </div>
    </header>
    ${matchScaleButton(agency.id, jobId, score)}
    ${chips.length ? `<div class="crew-fit-chips">${chips.map((chip) => `<span>${escapeHtml(chip)}</span>`).join('')}</div>` : ''}
    ${workersHtml}
    ${eachLine}
    <footer class="crew-fit-meta">
      <div><span>Crew rate</span><strong>${escapeHtml(crewRateRange(crew, agency))}</strong></div>
      <div class="crew-fit-rating"><span><i aria-hidden="true">★</i> ${escapeHtml(rating.label)}</span><small>${escapeHtml(rating.years)}</small></div>
    </footer>
    <div class="crew-fit-actions">
      <button type="button" class="crew-fit-primary" data-action="view-comparison" data-agency-id="${escapeHtml(agency.id)}"${jobAttr}>View details</button>
      <button type="button" class="crew-fit-ghost" data-action="view-profile" data-agency-id="${escapeHtml(agency.id)}">Profile</button>
      <button type="button" class="crew-fit-ghost" data-action="chat-now" data-agency-id="${escapeHtml(agency.id)}"${jobAttr}>Chat</button>
      ${options.showSend !== false && jobId ? `<button type="button" class="crew-fit-ghost" data-action="send-request" data-agency-id="${escapeHtml(agency.id)}"${jobAttr} ${blocked ? 'disabled' : ''}>${chosen ? 'Selected' : locked ? 'Closed' : 'Select'}</button>` : ''}
    </div>
  </article>`;
}


export function renderAgencyCard(agency, options) {
  const opts = options || {};
  const job = opts.job || (opts.jobId ? state.jobs.find((item) => item.id === opts.jobId) : null);
  return crewFitCardHtml(agency, job, opts);
}


export function renderRecommendedAgencies() {
  const el = document.getElementById('recommendedAgenciesGrid');
  const section = document.getElementById('recommendedAgenciesSection');
  const hasJob = state.jobs.length > 0;
  if (section) section.hidden = !hasJob;
  if (!el || !hasJob) {
    if (el) el.innerHTML = '';
    return;
  }
  const job = getJobForRecommendations();
  const top = getTopMatchedAgencies();
  el.innerHTML = top.map((a) => crewFitCardHtml(a, job, { jobId: job?.id })).join('');
}


export function renderActiveJobsTable() {
  const tbody = document.getElementById('activeJobsTableBody');
  if (!tbody) return;
  const jobs = dedupeJobs(state.jobs).slice(0, 8);
  if (state.initialLoading && !jobs.length) {
    tbody.innerHTML = window.FarmEZSkeleton?.tableRowsHtml(8, 4) || '';
    return;
  }
  if (!jobs.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No job requests yet. Post a job to find verified agencies.</td></tr>';
    return;
  }
  const rowHtmls = jobs.map((j) => {
    const flow = primaryFlowForJob(j);
    const ongoing = /in progress|deployed|assigned workers|active|extension/i.test(String(j.status || ''))
      || ['job_in_progress', 'workers_deployed', 'extension_pending'].includes(String(flow?.flowStatus || ''));
    const fill = ongoing && flow ? farmFillLine(flow, j) : '';
    const deployCell = fill
      ? `${escapeHtml(j.deploymentStatus || `${j.workersAssigned || 0}/${j.workersNeeded} workers`)}<br><span class="farm-fill-line">${escapeHtml(fill)}</span>`
      : escapeHtml(j.deploymentStatus || `${j.workersAssigned || 0}/${j.workersNeeded} workers`);
    return `
    <tr class="confirm-row" role="button" tabindex="0" data-action="open-job" data-job-id="${escapeHtml(j.id)}" aria-label="Review ${escapeHtml(j.title)}">
      <td><strong>${escapeHtml(j.title)}</strong></td>
      <td>${escapeHtml(j.farmCategory)}</td>
      <td>${escapeHtml((j.skills || []).slice(0, 2).join(', ') || j.workType)}</td>
      <td>${escapeHtml(j.agencyName || '—')}</td>
      <td>${deployCell}</td>
      <td><span class="status-badge ${statusClass(j.status)}">${escapeHtml(j.status)}</span></td>
      <td>${formatTime(j.datePosted) || formatDate(j.datePosted)}</td>
      <td class="action-cell">
        <button type="button" class="action-menu-btn" data-job-id="${j.id}" aria-label="Actions"><i class="fas fa-ellipsis-v"></i></button>
      </td>
    </tr>`;
  });
  if (window.FarmEZLoadQueue?.renderRowsOneByOne && !tbody.dataset.fzRowsRendered) {
    tbody.dataset.fzRowsRendered = '1';
    window.FarmEZLoadQueue.renderRowsOneByOne(tbody, rowHtmls, {
      cols: 8,
      stepMs: 42,
      onComplete: () => bindActionMenus(),
    });
  } else {
    tbody.innerHTML = rowHtmls.join('');
    bindActionMenus();
  }
}


export function flowsForJob(job) {
  const Flow = flowApi();
  if (!Flow || !job) return [];
  const client = getClientInfo();
  return Flow.getFlowsForClient(client.id, client.name).filter((f) => f.jobId === job.id);
}


export function approvedAgenciesLine(job) {
  const Flow = flowApi();
  const approved = flowsForJob(job).filter((f) => f.offer || [
    Flow?.FLOW.OFFER_CONFIRMED,
    Flow?.FLOW.WORKERS_CONFIRMED,
    Flow?.FLOW.AGENCY_APPROVED,
    Flow?.FLOW.WORKERS_DEPLOYED,
    Flow?.FLOW.JOB_IN_PROGRESS,
  ].includes(f.flowStatus));
  if (!approved.length) return '';
  const names = approved.map((f) => `${f.agencyName} (${Flow ? Flow.getClientLabel(f.flowStatus) : 'Approved'})`).join(', ');
  return `<p style="font-size:12px;color:#86efac;margin-top:6px;"><strong>Approved for this job:</strong> ${escapeHtml(names)}</p>`;
}
