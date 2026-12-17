/**
 * FarmEZ Client Portal — Storage, Shared State, Formatting & Database Sync
 * Modular slice extracted from client/js/portal.js
 */

import { crewCanFill, getMatchedAgenciesList, matchAgenciesForJob, normalizeAgencyCard, scoreAgencyMatch } from './02-matching.js?v=20261217s';

export const LEGACY_CLIENT_STORAGE_KEYS = [
  'farmez_client_jobs',
  'farmez_client_chats',
  'farmez_client_contracts',
  'farmez_client_activity',
  'farmez_client_matches',
  'farmez_viewing_match_job_id',
];


export function storageKeys() {
  const clientId = getClientId() || 'session';
  return {
    jobs: `farmez_client_${clientId}_jobs`,
    chats: `farmez_client_${clientId}_chats`,
    contracts: `farmez_client_${clientId}_contracts`,
    activity: `farmez_client_${clientId}_activity`,
    matches: `farmez_client_${clientId}_matches`,
    viewingJob: `farmez_client_${clientId}_viewing_match_job`,
    initFlag: `farmez_client_${clientId}_portal_v2`,
  };
}


export const SKILL_TAGS = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SKILL_TAGS) || [
  'Planting', 'Harvesting', 'Cropping', 'Livestock Handling', 'Land Preparation',
  'Weeding', 'Fertilizing', 'Irrigation Support', 'Seedling Preparation', 'Crop Maintenance',
  'Post-Harvest Handling', 'Loading and Hauling', 'Pesticide or Spraying Assistance',
  'Animal Feeding', 'Cleaning Livestock Areas', 'Sugarcane Harvesting', 'Rice Planting', 'Corn Planting',
  'Cattle Care', 'Goat / Sheep Care', 'Poultry Care', 'Swine Care', 'Dairy Assistance',
  'Herd Health Monitoring', 'Milking Assistance', 'Pasture Maintenance', 'Livestock Transport',
  'Barn / Pen Maintenance',
];


export let state = {
  jobs: [],
  chats: {},
  contracts: [],
  activity: [],
  matches: {},
  activeChatAgencyId: null,
  activeJobId: null,
  activeChatFlowId: null,
  viewingMatchJobId: null,
  chatFromMatchedFlow: false,
  matchShowAll: false,
  otherAgencyQuery: '',
  matchedSelectionJobId: null,
  selectedAgencyIds: [],
  matchedShowMore: false,
  matchedSearchQuery: '',
  matchedPage: 1,
  selectedSkills: [],
  filterMatched: { location: '', service: '', rate: '', rating: '', verification: '' },
  jobPostingFilter: { search: '', status: '', from: '', to: '' },
  requestPane: 'postings',
  postingStatusTab: 'all',
  useDatabase: false,
  initialLoading: true,
  flowsLoading: true,
};


export const chartInstances = {
  jobsByService: null,
  requestsOverTime: null,
  dashboardTrend: null,
};


export const CLOSED_STATUSES = ['Completed', 'Cancelled', 'Declined', 'Draft', 'Terminated by Admin', 'Ended by Client/Agency', 'Ended by Parties'];


export function flowApi() {
  return window.JobRequestFlow;
}


export function notifyApi() {
  return window.FarmEZNotifications;
}


export function resolveAgencyRecipientId(agency) {
  const reg = window.FarmEZMockRegistry;
  if (!agency) return null;
  return agency.id || reg?.getAgencyByName(agency.name)?.id || null;
}


export function resolveClientRecipientId() {
  return notifyApi()?.resolveClientRecipient()?.id || null;
}


export function getClientInfo() {
  try {
    const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
    return { id: u.id || null, name: u.name || u.fullName || u.full_name || 'Client', email: u.email || '' };
  } catch (e) {
    return { id: null, name: 'Client', email: '' };
  }
}


export function formatPeso(rate) {
  const Flow = flowApi();
  if (Flow?.formatDailyPeso) return Flow.formatDailyPeso(rate);
  const n = Number(rate);
  if (Number.isNaN(n)) return '—';
  return `₱${n.toLocaleString('en-PH')}/day`;
}


export function clampDailyRate(rate) {
  const Flow = flowApi();
  if (Flow?.clampDailyRate) return Flow.clampDailyRate(rate);
  const n = Number(rate);
  if (!Number.isFinite(n) || n < 450) return 450;
  return n;
}


/** Inclusive calendar days between YYYY-MM-DD start and end. */
export function inclusiveDayCount(startDate, endDate) {
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 1;
  return Math.floor((e - s) / 86400000) + 1;
}


/** Approximate weeks from a date range (for legacy duration_weeks consumers). */
export function deriveDurationWeeks(startDate, endDate) {
  return Math.max(1, Math.ceil(inclusiveDayCount(startDate, endDate) / 7));
}


export function syncJobsFromFlow() {
  const Flow = flowApi();
  if (!Flow) return;
  const client = getClientInfo();
  const flows = Flow.getFlowsForClient(client.id, client.name);
  flows.forEach((flow) => {
    if (!flow.jobId) return;
    let job = state.jobs.find((j) => j.id === flow.jobId);
    if (!job) {
      job = {
        id: flow.jobId,
        title: flow.jobTitle || 'Job posting',
        workType: flow.workType || '',
        farmCategory: flow.farmCategory || '',
        skills: flow.skills || [],
        workersNeeded: flow.workersNeeded || 0,
        workersAssigned: 0,
        deploymentStatus: '',
        location: flow.location || '',
        farmSites: Array.isArray(flow.farmSites) ? flow.farmSites : [],
        workerDistributionMode: flow.workerDistributionMode || 'per_farm_quota',
        startDate: flow.startDate || '',
        endDate: flow.endDate || '',
        startTime: flow.startTime || '',
        endTime: flow.endTime || '',
        hourlyRate: flow.hourlyRate || 450,
        notes: '',
        status: Flow.getClientLabel(flow.flowStatus),
        agencyId: flow.agencyId,
        agencyName: flow.agencyName || '',
        datePosted: flow.createdAt || flow.updatedAt || new Date().toISOString(),
      };
      state.jobs.push(job);
    }
    Flow.syncClientJob(job, flow);
    const chatKey = Flow.chatKey(flow.jobId, flow.agencyId);
    state.chats[chatKey] = (flow.messages || []).map((m) => ({ ...m, id: m.id || 'msg_' + Math.random().toString(36).slice(2, 7) }));
    if (flow.contract) {
      const idx = state.contracts.findIndex((c) => c.jobId === flow.jobId && c.agencyId === flow.agencyId);
      const row = {
        id: flow.contract.id,
        jobId: flow.jobId,
        jobTitle: flow.jobTitle,
        agencyId: flow.agencyId,
        agencyName: flow.agencyName,
        fileName: flow.contract.fileName,
        contractType: flow.contract.contractType,
        notes: flow.contract.notes,
        status: flow.flowStatus === Flow.FLOW.TERMINATED
          ? 'Ended'
          : (flow.flowStatus === Flow.FLOW.REVISION_REQUESTED || flow.contract.status === 'Revision Requested'
            ? 'Revision Requested'
            : (flow.contract.status || 'Signed scan on file')),
        uploadedDate: flow.contract.uploadedDate,
        uploadedBy: flow.contract.uploadedBy || 'agency',
        flowId: flow.id,
        eSign: flow.contract.eSign || {},
      };
      if (idx >= 0) state.contracts[idx] = row;
      else state.contracts.push(row);
    }
  });
  state.jobs = dedupeJobs(state.jobs);
  const liveJobs = new Set((state.jobs || []).map((job) => String(job.id)));
  state.contracts = (state.contracts || []).filter((contract) => liveJobs.has(String(contract.jobId)));
  ensureMatchesForJobs();
  persistAll();
}


export let agencyCatalog = [];


export function getClientId() {
  try {
    const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
    if (u.id == null || u.id === '') return null;
    // Firebase Auth UIDs are strings; do not parseInt (that yields NaN).
    return String(u.id);
  } catch (e) {
    return null;
  }
}


export function firestoreDateToIso(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value.toDate === 'function') {
    try { return value.toDate().toISOString(); } catch (e) { /* ignore */ }
  }
  if (typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }
  return null;
}


export function normalizeFarmSites(raw) {
  const list = raw?.farmSites || raw?.farm_sites || raw?.locations || [];
  if (Array.isArray(list) && list.length) {
    return list.map((site, index) => ({
      id: site.id || `farm-${index + 1}`,
      name: String(site.name || site.farmName || site.label || `Farm ${index + 1}`).trim() || `Farm ${index + 1}`,
      location: String(site.location || site.address || '').trim(),
      workersNeeded: Math.max(0, Number(site.workersNeeded ?? site.workers_needed ?? 0) || 0),
      latitude: site.latitude != null ? Number(site.latitude) : (site.lat != null ? Number(site.lat) : null),
      longitude: site.longitude != null ? Number(site.longitude) : (site.lng != null ? Number(site.lng) : null),
    }));
  }
  const location = String(raw?.location || '').trim();
  const workersNeeded = Number(raw?.workersNeeded ?? raw?.workers_needed ?? 0) || 0;
  if (!location && !workersNeeded) return [];
  return [{
    id: 'farm-1',
    name: 'Primary farm',
    location: location || 'Negros Occidental',
    workersNeeded: Math.max(1, workersNeeded || 1),
    latitude: raw?.latitude != null ? Number(raw.latitude) : (raw?.lat != null ? Number(raw.lat) : null),
    longitude: raw?.longitude != null ? Number(raw.longitude) : (raw?.lng != null ? Number(raw.lng) : null),
  }];
}


export function farmSitesSummary(sites) {
  const list = Array.isArray(sites) ? sites : [];
  if (!list.length) return '';
  return list.map((site) => {
    const workers = Number(site.workersNeeded) || 0;
    return `${site.name || 'Farm'}: ${site.location || '—'} (${workers} worker${workers === 1 ? '' : 's'})`;
  }).join(' · ');
}


export function normalizeLaborRequest(raw) {
  if (!raw) return null;
  const skills = raw.skills || raw.skill_tags || [];
  const farmSites = normalizeFarmSites(raw);
  const workersFromSites = farmSites.reduce((sum, site) => sum + (Number(site.workersNeeded) || 0), 0);
  const primary = farmSites[0] || null;
  return {
    id: raw.id,
    title: raw.title || 'Untitled request',
    workType: raw.workType || raw.work_type || (skills[0] || ''),
    skills: Array.isArray(skills) ? skills : [],
    farmCategory: raw.farmCategory || raw.farm_category || 'General Agriculture',
    workersNeeded: workersFromSites || Number(raw.workersNeeded ?? raw.workers_needed ?? 1) || 1,
    workersAssigned: Number(raw.workersAssigned ?? raw.workers_assigned ?? 0) || 0,
    deploymentStatus: raw.deploymentStatus || raw.deployment_status || 'Not Yet Assigned',
    location: primary?.location || raw.location || '',
    farmSites,
    workerDistributionMode: raw.workerDistributionMode || raw.worker_distribution_mode || 'per_farm_quota',
    startDate: raw.startDate || raw.start_date || '',
    endDate: raw.endDate || raw.end_date || '',
    startTime: raw.startTime || raw.start_time || '',
    endTime: raw.endTime || raw.end_time || '',
    durationWeeks: (() => {
      const start = raw.startDate || raw.start_date || '';
      const end = raw.endDate || raw.end_date || '';
      if (start && end) return deriveDurationWeeks(start, end);
      return Number(raw.durationWeeks ?? raw.duration_weeks ?? 1) || 1;
    })(),
    hourlyRate: Number(raw.hourlyRate ?? raw.hourly_rate ?? 0) || 0,
    experienceYears: Number(raw.experienceYears ?? raw.experience_years ?? 0) || 0,
    notes: raw.notes || '',
    status: raw.status || 'Matching Agencies',
    agencyId: raw.agencyId || raw.selected_agency_id || null,
    agencyName: raw.agencyName || raw.agency_name || '—',
    datePosted: firestoreDateToIso(raw.datePosted || raw.date_posted || raw.created_at) || new Date().toISOString(),
    lat: primary?.latitude != null ? primary.latitude : (raw.lat != null ? raw.lat : (raw.latitude != null ? Number(raw.latitude) : null)),
    lng: primary?.longitude != null ? primary.longitude : (raw.lng != null ? raw.lng : (raw.longitude != null ? Number(raw.longitude) : null)),
    latitude: primary?.latitude != null ? primary.latitude : (raw.latitude != null ? Number(raw.latitude) : (raw.lat != null ? Number(raw.lat) : null)),
    longitude: primary?.longitude != null ? primary.longitude : (raw.longitude != null ? Number(raw.longitude) : (raw.lng != null ? Number(raw.lng) : null)),
    profile: raw.profile || null,
  };
}


export function isJobActiveOngoing(job) {
  return !CLOSED_STATUSES.includes(job?.status);
}


export function computeJobKpis(jobs) {
  const list = jobs || [];
  const total = list.length;
  const active = list.filter(isJobActiveOngoing).length;
  const completed = list.filter((j) => j.status === 'Completed').length;
  const workersHired = list.reduce((sum, j) => sum + (Number(j.workersAssigned) || 0), 0);
  return { total, active, completed, workersHired };
}


export function buildRequestsOverTimeSeries(jobs, monthsBack) {
  const months = monthsBack || 6;
  const labels = [];
  const counts = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(d.toLocaleString('default', { month: 'short' }));
    const y = d.getFullYear();
    const m = d.getMonth();
    counts.push((jobs || []).filter((j) => {
      const posted = new Date(j.datePosted || 0);
      return !Number.isNaN(posted.getTime()) && posted.getFullYear() === y && posted.getMonth() === m;
    }).length);
  }
  return { labels, counts };
}


export function dashboardTrendSelection() {
  const preset = document.getElementById('dashTrendPreset')?.value || '6m';
  const fromInput = document.getElementById('dashTrendFrom')?.value || '';
  const toInput = document.getElementById('dashTrendTo')?.value || '';
  const Range = window.FarmEZAnalyticsRange;
  if (preset === '6m' || !Range) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return { preset: '6m', from: start.getTime(), to: end.getTime(), label: 'Job requests posted in the last 6 months' };
  }
  const range = Range.resolveRange(preset, fromInput, toInput);
  let label = 'Job requests posted in the selected range';
  if (preset === 'all') label = 'Job requests posted, all time';
  else if (preset === 'custom') label = `Job requests posted ${range.fromYmd} to ${range.toYmd}`;
  else {
    const text = document.getElementById('dashTrendPreset')?.selectedOptions?.[0]?.text || 'Selected range';
    label = `Job requests posted · ${text}`;
  }
  return { preset, from: range.from, to: range.to, label };
}


export function buildSeriesBetween(jobs, fromMs, toMs, bucket) {
  const labels = [];
  const counts = [];
  const start = new Date(fromMs);
  const end = new Date(toMs);
  if (bucket === 'day') {
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    let guard = 0;
    while (cursor <= last && guard < 62) {
      labels.push(cursor.toLocaleString('default', { month: 'short', day: 'numeric' }));
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const d = cursor.getDate();
      counts.push((jobs || []).filter((j) => {
        const posted = new Date(j.datePosted || 0);
        return !Number.isNaN(posted.getTime()) && posted.getFullYear() === y && posted.getMonth() === m && posted.getDate() === d;
      }).length);
      cursor.setDate(cursor.getDate() + 1);
      guard += 1;
    }
    return { labels, counts };
  }
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  let guard = 0;
  while (cursor <= last && guard < 60) {
    const sameYear = cursor.getFullYear() === new Date().getFullYear();
    labels.push(cursor.toLocaleString('default', { month: 'short', year: sameYear ? undefined : '2-digit' }));
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    counts.push((jobs || []).filter((j) => {
      const posted = new Date(j.datePosted || 0);
      return !Number.isNaN(posted.getTime()) && posted.getFullYear() === y && posted.getMonth() === m;
    }).length);
    cursor.setMonth(cursor.getMonth() + 1);
    guard += 1;
  }
  return { labels, counts };
}


export function buildJobsByServiceSeries(jobs) {
  const skillCount = {};
  (jobs || []).forEach((j) => {
    const tags = (j.skills && j.skills.length) ? j.skills : (j.workType ? [j.workType] : ['Other']);
    tags.forEach((s) => { skillCount[s] = (skillCount[s] || 0) + 1; });
  });
  const entries = Object.entries(skillCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return {
    labels: entries.map(([k]) => k),
    counts: entries.map(([, v]) => v),
  };
}


export function destroyChart(key) {
  if (chartInstances[key]) {
    try { chartInstances[key].destroy(); } catch (e) { /* ignore */ }
    chartInstances[key] = null;
  }
}


export function renderOrUpdateChart(key, canvasId, config) {
  if (typeof Chart === 'undefined') return null;
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  destroyChart(key);
  // Also dispose any Chart.js instance already bound to this canvas (e.g. boot placeholder).
  if (typeof Chart.getChart === 'function') {
    const existing = Chart.getChart(canvas);
    if (existing) {
      try { existing.destroy(); } catch (e) { /* ignore */ }
    }
  }
  chartInstances[key] = new Chart(canvas.getContext('2d'), config);
  return chartInstances[key];
}


export function getAgencyCatalog() {
  return agencyCatalog;
}


export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}


function pruneClientCacheBloat() {
  try {
    // 1. Self-heal any previously bloated base64 scans inside farmez_user
    const rawUser = localStorage.getItem('farmez_user');
    if (rawUser && rawUser.length > 4096) {
      const u = JSON.parse(rawUser);
      ['id_document', 'selfie_document', 'title_document', 'clearance_document'].forEach((k) => {
        if (typeof u[k] === 'string' && u[k].startsWith('data:') && u[k].length > 512) u[k] = 'uploaded';
      });
      localStorage.setItem('farmez_user', JSON.stringify(u));
    }
    // 2. Evict oversized disposable caches if storage is tight
    ['farmez_agency_catalog_cache_v1', 'farmez_job_flow'].forEach((k) => {
      const v = localStorage.getItem(k);
      if (v && v.length > 450000) localStorage.removeItem(k);
    });
  } catch (e) { /* ignore */ }
}

export function save(key, data) {
  try {
    const serialized = JSON.stringify(data);
    // Avoid blowing Chrome's 5 MB quota with giant match/chat blobs
    if (serialized.length > 900000 && /_(matches|chats|contracts)$/.test(String(key || ''))) {
      return false;
    }
    localStorage.setItem(key, serialized);
    return true;
  } catch (e) {
    pruneClientCacheBloat();
    try {
      const keys = storageKeys();
      if (key !== keys.matches) localStorage.removeItem(keys.matches);
      if (key !== keys.chats) localStorage.removeItem(keys.chats);
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (e2) {
      // Never throw QuotaExceededError out of save() — UI rendering must continue from memory!
      console.warn('[FarmEZ Client] localStorage quota full for', key, '— keeping data in memory.');
      return false;
    }
  }
}


export function uid() {
  return 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}


export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}


export function yearsInServiceLabel(value) {
  if (value == null || value === '') return 'Years not added yet';
  const count = Number(value);
  if (!Number.isFinite(count)) return 'Years not added yet';
  return `${count} ${count === 1 ? 'year' : 'years'} in service`;
}


export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}


export function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}


export function chatStamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === new Date().toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}


export function nameInitials(name) {
  const letter = String(name || '').trim().charAt(0);
  return (letter || '?').toUpperCase();
}


export function previewText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'No messages yet';
  return clean.length > 42 ? clean.slice(0, 42) + '…' : clean;
}


export function formatClock(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const d = new Date();
  d.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}


export function formatDateRange(record) {
  const start = formatDate(record?.startDate);
  const end = formatDate(record?.endDate);
  if (start === '—' && (!record?.endDate || end === '—')) return start;
  if (!record?.endDate || start === end) return start;
  return `${start} – ${end}`;
}


export function formatSchedule(record) {
  return formatDateRange(record);
}


export function scheduleLines(record) {
  return {
    dates: formatDateRange(record),
    clockIn: formatClock(record?.startTime) || '—',
    clockOut: formatClock(record?.endTime) || '—',
  };
}


export function scheduleCardHtml(record) {
  const shift = scheduleLines(record);
  return `<p style="font-size:12px;color:#5a7f6a;margin:4px 0;">${escapeHtml(shift.dates)}</p>
    <p style="font-size:12px;color:#5a7f6a;margin:4px 0;">Clock in ${escapeHtml(shift.clockIn)} · Clock out ${escapeHtml(shift.clockOut)}</p>`;
}


/** Backend scores may be 0–1 (normalized) or already 0–100. */
export function toMatchPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n <= 1 ? Math.round(n * 100) : Math.round(n);
}


export function dedupeJobs(jobs) {
  const byId = new Map();
  (jobs || []).forEach((job) => {
    if (!job?.id || byId.has(job.id)) return;
    byId.set(job.id, job);
  });
  const unique = [...byId.values()].sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0));
  const seen = new Map();
  const kept = [];
  unique.forEach((job) => {
    const print = [
      String(job.title || '').trim().toLowerCase(),
      job.startDate || '',
      job.endDate || '',
    ].join('::');
    if (seen.has(print)) return;
    seen.set(print, true);
    kept.push(job);
  });
  return kept;
}


export function chosenAgencyId(job) {
  if (!job) return null;
  const Flow = flowApi();
  if (Flow) {
    const client = getClientInfo();
    const sent = Flow.getFlowsForClient(client.id, client.name)
      .filter((flow) => flow.jobId === job.id && flow.flowStatus !== Flow.FLOW.REJECTED);
    if (sent.length) return String(sent[0].agencyId);
  }
  return job.agencyId ? String(job.agencyId) : null;
}


export function agencyLockedOut(job, agencyId) {
  const chosen = chosenAgencyId(job);
  return !!(chosen && String(chosen) !== String(agencyId));
}


export function applyRequestPane() {
  const postings = document.getElementById('requestPostingsPane');
  const matches = document.getElementById('requestMatchesPane');
  if (postings) postings.hidden = false;
  if (matches) matches.hidden = true;
  document.querySelectorAll('#requestSectionTabs [data-request-pane]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.requestPane === state.requestPane);
  });
  document.querySelectorAll('#postingStatusTabs [data-posting-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.postingTab === state.postingStatusTab);
  });
}


export function showRequestPane() {
  state.requestPane = 'postings';
  applyRequestPane();
}


export function setIdleLoader(visible, message) {
  const el = document.getElementById('pageIdleLoader');
  if (!el) return;
  const title = document.getElementById('pageIdleLoaderText');
  if (title && message) title.textContent = message;
  el.hidden = !visible;
}


export function getAgency(id) {
  const sid = String(id);
  return getAgencyCatalog().find((a) => String(a.id) === sid) || null;
}


const AGENCY_CATALOG_CACHE_KEY = 'farmez_agency_catalog_cache_v1';

export function hydrateCachedAgencies() {
  if (agencyCatalog.length) return true;
  try {
    const raw = JSON.parse(localStorage.getItem(AGENCY_CATALOG_CACHE_KEY) || 'null');
    if (raw && Array.isArray(raw.items) && raw.items.length) {
      agencyCatalog = raw.items;
      return true;
    }
  } catch (e) { /* ignore malformed cache */ }
  return false;
}

function waitForFarmezApi(timeoutMs = 8000) {
  const isReady = () => Boolean(
    typeof window !== 'undefined'
    && window.farmezAPI
    && !window.farmezAPI.__isShim
    && typeof window.farmezAPI.getVerifiedAgencies === 'function'
  );
  if (isReady()) return Promise.resolve(window.farmezAPI);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      clearTimeout(deadline);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('farmezAPIReady', onReady);
      }
      resolve(val);
    };
    const onReady = () => {
      if (isReady()) finish(window.farmezAPI);
    };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('farmezAPIReady', onReady, { once: true });
    }
    const timer = setInterval(() => {
      if (isReady()) finish(window.farmezAPI);
    }, 80);
    const deadline = setTimeout(() => {
      const api = typeof window !== 'undefined' ? window.farmezAPI : null;
      finish(api && typeof api.getVerifiedAgencies === 'function' ? api : null);
    }, timeoutMs);
  });
}

export async function loadAgenciesFromDatabase(onRatingsEnriched) {
  hydrateCachedAgencies();
  try {
    const api = await waitForFarmezApi();
    if (!api || typeof api.getVerifiedAgencies !== 'function') return agencyCatalog.length > 0;
    const data = await api.getVerifiedAgencies();
    agencyCatalog = (Array.isArray(data) ? data : []).map((a) => normalizeAgencyCard(a));
    try {
      const slimAgencies = agencyCatalog.map((a) => ({
        id: a.id, name: a.name, description: a.description, yearsInBusiness: a.yearsInBusiness,
        serviceArea: a.serviceArea, jobTypes: a.jobTypes, hourlyRate: a.hourlyRate,
        rateMin: a.rateMin, rateMax: a.rateMax, availableWorkers: a.availableWorkers,
        rating: a.rating, ratingCount: a.ratingCount, verified: a.verified,
      }));
      localStorage.setItem(AGENCY_CATALOG_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        items: slimAgencies,
      }));
    } catch (e) { /* storage quota */ }

    // Enrich ratings in the background so verified agencies render immediately without waiting on all ratings
    if (typeof api.listAgencyRatings === 'function' && agencyCatalog.length) {
      api.listAgencyRatings().then((ratings) => {
        const ratingRows = Array.isArray(ratings) ? ratings : [];
        if (!ratingRows.length) return;
        const byAgency = new Map();
        ratingRows.forEach((r) => {
          const aid = String(r.agencyId || r.agency_id || '');
          if (!aid) return;
          if (!byAgency.has(aid)) byAgency.set(aid, []);
          byAgency.get(aid).push(Number(r.score || 0));
        });
        let changed = false;
        agencyCatalog.forEach((card) => {
          const scores = byAgency.get(String(card.id));
          if (scores && scores.length) {
            const average = scores.reduce((sum, s) => sum + s, 0) / scores.length;
            card.rating = Math.round(average * 10) / 10;
            card.ratingCount = scores.length;
            changed = true;
          }
        });
        if (changed) {
          try {
            localStorage.setItem(AGENCY_CATALOG_CACHE_KEY, JSON.stringify({
              ts: Date.now(),
              items: agencyCatalog,
            }));
          } catch (e) { /* storage quota */ }
          if (typeof onRatingsEnriched === 'function') onRatingsEnriched();
        }
      }).catch(() => { /* optional ratings enrichment */ });
    }
    return agencyCatalog.length > 0;
  } catch (e) {
    console.warn('Could not load agencies. Check your connection and try again.', e);
    return agencyCatalog.length > 0;
  }
}


export let _jobPostingVM = null;

export let _jobPostingView = null;


export function getJobPostingVM() {
  if (_jobPostingVM) return _jobPostingVM;
  const VMClass = window.FarmEZMVVM?.ViewModels?.ClientJobPostingViewModel;
  const ViewClass = window.FarmEZMVVM?.Views?.ClientJobPostingView;
  if (!VMClass) return null;
  _jobPostingVM = new VMClass({ clientId: getClientId() || '' });
  if (ViewClass) {
    _jobPostingView = new ViewClass(_jobPostingVM, document).mount();
  }
  window.farmezClientJobPostingVM = _jobPostingVM;
  return _jobPostingVM;
}


export async function loadJobsFromDatabase(onJobsReady, options = {}) {
  const clientId = getClientId();
  if (!clientId) return false;
  try {
    const api = await waitForFarmezApi();
    if (!api) return false;
    const vm = getJobPostingVM();
    if (vm) {
      const { jobs, matchesByJobId } = await vm.loadClientJobs(clientId, {
        skipMatches: Boolean(options && options.skipMatches),
        onJobs: (earlyJobs) => {
          state.jobs = dedupeJobs((earlyJobs || []).map(normalizeLaborRequest).filter(Boolean)
            .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0)));
          state.useDatabase = true;
          persistAll();
          if (typeof onJobsReady === 'function') onJobsReady();
        },
      });
      state.jobs = dedupeJobs((jobs || []).map(normalizeLaborRequest).filter(Boolean)
        .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0)));
      if (!(options && options.skipMatches)) {
        state.matches = matchesByJobId || {};
      }
      state.useDatabase = true;
      persistAll();
      return true;
    }
    const requests = await api.getLaborRequestsByClient(clientId);
    state.jobs = dedupeJobs((requests || []).map(normalizeLaborRequest).filter(Boolean)
      .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0)));
    if (!(options && options.skipMatches)) {
      await loadMatchesFromDatabase();
    }
    state.useDatabase = true;
    persistAll();
    return true;
  } catch (e) {
    console.warn('Could not load jobs from database', e);
    return false;
  }
}

export async function loadMatchesFromDatabase() {
  const clientId = getClientId();
  if (!clientId) return false;
  try {
    const api = await waitForFarmezApi(4000);
    if (!api || typeof api.getMatchesForClient !== 'function') return false;
    const allMatches = await api.getMatchesForClient(clientId, 30);
    const grouped = {};
    (Array.isArray(allMatches) ? allMatches : []).forEach((m) => {
      const reqId = m.labor_request_id || m.laborRequestId;
      if (!reqId) return;
      if (!grouped[reqId]) grouped[reqId] = [];
      grouped[reqId].push({
        id: m.agency_id || m.agencyId,
        agencyId: m.agency_id || m.agencyId,
        name: m.agency_name || m.name || 'Matched Agency',
        score: toMatchPercent(m.score ?? m.compatibility_score ?? 0),
        breakdown: m.breakdown || {},
        verified: true,
        fromFirebase: true,
      });
    });
    if (Object.keys(grouped).length) {
      state.matches = { ...(state.matches || {}), ...grouped };
      persistAll();
    }
    return true;
  } catch (e) {
    return false;
  }
}


export function addActivity(text, icon) {
  state.activity.unshift({
    id: 'act_' + Date.now(),
    text,
    icon: icon || 'fa-bell',
    time: new Date().toISOString(),
  });
  state.activity = state.activity.slice(0, 20);
  save(storageKeys().activity, state.activity);
}


export function persistAll() {
  save(storageKeys().jobs, state.jobs);
  save(storageKeys().chats, state.chats);
  save(storageKeys().contracts, state.contracts);
  save(storageKeys().activity, state.activity);
  // Store slim match summaries in localStorage (full agency objects stay in memory)
  const slimMatches = {};
  Object.entries(state.matches || {}).forEach(([jobId, list]) => {
    slimMatches[jobId] = (Array.isArray(list) ? list : []).slice(0, 10).map((m) => ({
      id: m.id, agencyId: m.agencyId || m.id, name: m.name,
      score: m.score ?? m.compatibility ?? 0, compatibility: m.compatibility ?? m.score ?? 0,
      serviceArea: m.serviceArea || '', hourlyRate: m.hourlyRate || 0,
      rating: m.rating || 0, verified: m.verified !== false,
    }));
  });
  save(storageKeys().matches, slimMatches);
  if (state.viewingMatchJobId) {
    save(storageKeys().viewingJob, state.viewingMatchJobId);
  }
}


export function sortByCompatibility(agencies) {
  return [...agencies].sort((a, b) => {
    const diff = (Number(b.compatibility) || 0) - (Number(a.compatibility) || 0);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}


export function rankAgencies(job, agencies) {
  return [...agencies].sort((a, b) => {
    const fill = (crewCanFill(job, b) ? 1 : 0) - (crewCanFill(job, a) ? 1 : 0);
    if (fill !== 0) return fill;
    const diff = (Number(b.compatibility) || 0) - (Number(a.compatibility) || 0);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}


export function getJobForRecommendations() {
  if (state.viewingMatchJobId && state.matches[state.viewingMatchJobId]?.length) {
    return state.jobs.find((j) => j.id === state.viewingMatchJobId) || null;
  }
  const withMatches = state.jobs
    .filter((j) => state.matches[j.id]?.length)
    .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0));
  if (withMatches.length) return withMatches[0];
  const matching = state.jobs
    .filter((j) => ['Posted', 'Matching Agencies'].includes(j.status))
    .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0));
  return matching[0] || state.jobs[0] || null;
}


export function ensureMatchesForJobs() {
  if (!getAgencyCatalog().length || !state.jobs.length) return;
  state.jobs.forEach((job) => {
    if (!state.matches[job.id]?.length) {
      matchAgenciesForJob(job);
      return;
    }
    state.matches[job.id] = rankAgencies(job,
      state.matches[job.id].map((a) => {
        const normalized = normalizeAgencyCard(a);
        if (!normalized) return null;
        const scored = scoreAgencyMatch(job, normalized);
        return {
          ...normalized,
          compatibility: scored.score,
          breakdown: scored.breakdown,
        };
      }).filter(Boolean)
    );
  });
  save(storageKeys().matches, state.matches);
}


export function getMatchedListForView() {
  let list;
  if (state.viewingMatchJobId && state.matches[state.viewingMatchJobId]) {
    list = state.matches[state.viewingMatchJobId];
  } else {
    list = getMatchedAgenciesList();
  }
  return sortByCompatibility(list.map((a) => normalizeAgencyCard(a)).filter(Boolean));
}


export function initStorage() {
  pruneClientCacheBloat();
  const KEYS = storageKeys();
  if (!localStorage.getItem(KEYS.initFlag)) {
    LEGACY_CLIENT_STORAGE_KEYS.forEach((key) => { try { localStorage.removeItem(key); } catch (e) {} });
    [
      KEYS.jobs,
      KEYS.chats,
      KEYS.contracts,
      KEYS.activity,
      KEYS.matches,
      KEYS.viewingJob,
    ].forEach((key) => { try { localStorage.removeItem(key); } catch (e) {} });
    try { localStorage.setItem(KEYS.initFlag, '1'); } catch (e) { /* ignore */ }
  }

  state.viewingMatchJobId = load(KEYS.viewingJob, null);
  state.chats = load(KEYS.chats, {});
  state.contracts = load(KEYS.contracts, []);
  state.activity = load(KEYS.activity, []);

  if (state.useDatabase) {
    const jobIds = new Set(state.jobs.map((j) => j.id));
    state.contracts = state.contracts.filter((c) => jobIds.has(c.jobId));
    ensureMatchesForJobs();
    syncJobsFromFlow();
    persistAll();
    return;
  }

  state.jobs = load(KEYS.jobs, []);
  state.matches = load(KEYS.matches, {});

  Object.keys(state.matches).forEach((jobId) => {
    if (!state.jobs.find((j) => j.id === jobId)) delete state.matches[jobId];
  });

  ensureMatchesForJobs();
  syncJobsFromFlow();
  persistAll();
}
