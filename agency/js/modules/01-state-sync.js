/**
 * FarmEZ Agency Portal — Storage, Session, Flow Sync & Labor Profile Focus
 * Modular slice extracted from agency/js/portal.js
 */

import { openAgencyRequestScreen, renderClientRequests } from './02-overview-requests.js?v=20261217s';
import { renderAssignments, renderContracts, renderMessages, renderWorkerPool } from './04-contracts-payments-messages.js?v=20261217s';
import { applyRequestLookback, farmSitesOf, renderAll } from './06-offers-track-progress.js?v=20261217s';
import { crewSnapshot } from './05-analytics-workers.js?v=20261217s';
import { clampProgress, normalizeAttendance } from './03-matching-deployment.js?v=20261217s';

export const STORAGE_PREFIX = 'farmez_agency';


export function getStorageKeys() {
  const agencyId = getAgencyId() || 'session';
  return {
    requests: `${STORAGE_PREFIX}_${agencyId}_client_requests`,
    workers: `${STORAGE_PREFIX}_${agencyId}_workers`,
    assignments: `${STORAGE_PREFIX}_${agencyId}_assignments`,
    contracts: `${STORAGE_PREFIX}_${agencyId}_contracts`,
    messages: `${STORAGE_PREFIX}_${agencyId}_messages`,
    profile: `${STORAGE_PREFIX}_${agencyId}_profile`,
    activeMatchRequest: `${STORAGE_PREFIX}_${agencyId}_active_match`,
    initFlag: `${STORAGE_PREFIX}_${agencyId}_portal_v2`,
  };
}


export const LEGACY_STORAGE_KEYS = [
  'farmez_agency_client_requests',
  'farmez_agency_workers',
  'farmez_agency_assignments',
  'farmez_agency_contracts',
  'farmez_agency_messages',
  'farmez_agency_profile',
  'farmez_agency_active_match_request',
];


export const SKILL_TAGS = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SKILL_TAGS) || [
  'Planting', 'Harvesting', 'Cropping', 'Sugarcane Harvesting', 'Rice Planting', 'Corn Planting',
  'Land Preparation', 'Weeding', 'Fertilizing', 'Irrigation Support', 'Seedling Preparation',
  'Crop Maintenance', 'Post-Harvest Handling', 'Loading and Hauling', 'Pesticide or Spraying Assistance',
  'Livestock Handling', 'Animal Feeding', 'Cleaning Livestock Areas',
  'Cattle Care', 'Goat / Sheep Care', 'Poultry Care', 'Swine Care', 'Dairy Assistance',
  'Herd Health Monitoring', 'Milking Assistance', 'Pasture Maintenance', 'Livestock Transport',
  'Barn / Pen Maintenance',
];


export const SERVICE_TAGS = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SERVICE_TAGS) || [
  'Planting', 'Harvesting', 'Cropping', 'Livestock Handling', 'Land Preparation', 'Weeding',
  'Fertilizing', 'Irrigation Support', 'Post-Harvest Handling', 'Loading and Hauling', 'Spraying Assistance',
  'Animal Feeding', 'Cattle Care', 'Poultry Care', 'Dairy Assistance', 'Pasture Maintenance',
];


export const NEGROS_LOCATIONS = [
  'Bacolod City', 'Bago City', 'Cadiz City', 'Escalante City', 'Himamaylan City', 'Kabankalan City',
  'La Carlota City', 'Sagay City', 'San Carlos City', 'Silay City', 'Sipalay City', 'Talisay City',
  'Victorias City', 'Murcia', 'Hinigaran', 'Pulupandan', 'Valladolid', 'E.B. Magalona',
];


export const SAMPLE_WORKER_IDS = new Set([
  'WRK-001', 'WRK-002',
  'WRK-101', 'WRK-102', 'WRK-103', 'WRK-104', 'WRK-105', 'WRK-106',
  'WRK-107', 'WRK-108', 'WRK-109', 'WRK-110', 'WRK-111',
]);


export function dropSampleWorkers(workers) {
  return (Array.isArray(workers) ? workers : []).filter((w) => !SAMPLE_WORKER_IDS.has(String(w?.id || '')));
}


export let state = {
  requests: [],
  workers: [],
  assignments: [],
  contracts: [],
  messages: {},
  profile: {},
  activeChatClientId: null,
  activeChatFlowId: null,
  activeMatchRequestId: null,
  activeRequestFilter: 'all',
  requestsPage: 1,
  activeDetailFlowId: null,
  activeDeployFlowId: null,
  activeDeploySiteId: null,
  deployPickedWorkerIds: [],
  deployPickedBySite: {},
  deploySearchQuery: '',
  deployWorkerFilter: 'all',
  deployWorkersPage: 1,
  deployFarmsPage: 1,
  deployJobInfoCollapsed: false,
  deployReturnView: 'requestWorkspace',
  workerPickMode: null,
  selectedWorkerIds: [],
  workerFormSkills: [],
  profileServiceAreas: [],
  profileServices: [],
  profileEditing: false,
  editingWorkerId: null,
  globalSearchQuery: '',
  tabFilters: {},
  workerStatusFilter: 'all',
  rosterReady: false,
  contractScope: 'active',
  confirmationFilter: 'pending',
  confirmationReturn: 'myConfirmation',
  reviewFlowId: null,
  initialLoading: true,
  flowsLoading: true,
};


export const FILTER_MOUNTS = {
  clientRequests: 'clientRequestsFilterMount',
  workerPool: 'workerPoolFilterMount',
  assignments: 'assignmentsFilterMount',
  contracts: 'contractsFilterMount',
  messages: 'messagesFilterMount',
};


export function getTabFilter(key) {
  if (!state.tabFilters[key]) state.tabFilters[key] = { search: '', from: '', to: '', sort: 'recent' };
  return state.tabFilters[key];
}


export function agencyFilterToolbarHtml(id, withDates = true, withSort = true, withClear = true) {
  const lookback = id === 'clientRequestsFilter' ? `
      <select id="${id}Lookback" aria-label="Request lookback">
        <option value="all" selected>All dates (workforce planning)</option>
        <option value="6m">Last 6 months</option>
        <option value="12m">Last 12 months</option>
        <option value="24m">Last 24 months</option>
      </select>` : '';
  const dates = withDates ? `
      <div class="filter-date-range" aria-label="Date range">
        <label class="filter-date-label" for="${id}DateFrom">From</label>
        <input type="date" class="filter-date" id="${id}DateFrom" aria-label="From date">
        <label class="filter-date-label" for="${id}DateTo">To</label>
        <input type="date" class="filter-date" id="${id}DateTo" aria-label="To date">
      </div>` : '';
  const sort = withSort ? `
      <select id="${id}Sort" aria-label="Sort">
        <option value="recent">Most recent</option>
        <option value="oldest">Oldest first</option>
        <option value="name">Name A–Z</option>
      </select>` : '';
  return `
    <div class="agency-filter-toolbar" id="${id}">
      <input type="search" id="${id}Search" placeholder="Search this tab…" aria-label="Search">
      ${lookback}
      ${dates}
      ${sort}
      ${withClear ? `<button type="button" class="filter-clear-btn" data-filter-clear="${id}"><i class="fas fa-times"></i> Clear</button>` : ''}
    </div>`;
}


export function parseFilterDate(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}


export function recordSearchHaystack(record, extraFields) {
  return [record.id, record.clientName, record.jobTitle, record.workType, record.location, record.status,
  record.fullName, record.gender, record.contact, record.fileName, record.notes, ...(record.skills || []), ...(extraFields || [])].join(' ').toLowerCase();
}


export function applyTabFilters(records, filterKey, getDateField, getNameField, options) {
  const opts = options || {};
  const f = getTabFilter(filterKey);
  const barId = `${filterKey}Filter`;
  const searchBox = document.getElementById(`${barId}Search`);
  const search = (searchBox ? searchBox.value : (f.search || state.globalSearchQuery || '')).trim().toLowerCase();
  const from = opts.skipDates ? '' : (document.getElementById(`${barId}DateFrom`)?.value || f.from || '');
  const to = opts.skipDates ? '' : (document.getElementById(`${barId}DateTo`)?.value || f.to || '');
  const sort = document.getElementById(`${barId}Sort`)?.value || f.sort || 'recent';
  const fromDate = parseFilterDate(from);
  const toDate = parseFilterDate(to);
  if (toDate) toDate.setHours(23, 59, 59, 999);

  let rows = records.slice();
  if (search) {
    rows = rows.filter((r) => recordSearchHaystack(r).includes(search));
  }
  if (!opts.skipDates && (from || to)) {
    rows = rows.filter((r) => {
      const raw = getDateField(r);
      const d = parseFilterDate(raw);
      if (!d) return !!opts.keepUndated;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }
  rows.sort((a, b) => {
    if (sort === 'name') {
      return String(getNameField(a)).localeCompare(String(getNameField(b)));
    }
    const da = parseFilterDate(getDateField(a))?.getTime() || 0;
    const db = parseFilterDate(getDateField(b))?.getTime() || 0;
    return sort === 'oldest' ? da - db : db - da;
  });
  return rows;
}


export function mountTabFilters() {
  Object.entries(FILTER_MOUNTS).forEach(([key, mountId]) => {
    const mount = document.getElementById(mountId);
    if (!mount || mount.dataset.mounted === '1') return;
    const barId = `${key}Filter`;
    mount.innerHTML = agencyFilterToolbarHtml(barId, key !== 'messages', key !== 'messages', key !== 'messages');
    mount.dataset.mounted = '1';
    bindTabFilterBar(key, barId);
  });
}


export function bindTabFilterBar(key, barId) {
  const bar = document.getElementById(barId);
  if (!bar || bar.dataset.bound === '1') return;
  bar.dataset.bound = '1';
  const persistAndRender = () => {
    const f = getTabFilter(key);
    f.search = document.getElementById(`${barId}Search`)?.value || '';
    f.from = document.getElementById(`${barId}DateFrom`)?.value || '';
    f.to = document.getElementById(`${barId}DateTo`)?.value || '';
    f.sort = document.getElementById(`${barId}Sort`)?.value || 'recent';
    if (key === 'clientRequests') renderClientRequests();
    if (key === 'workerPool') renderWorkerPool();
    if (key === 'assignments') renderAssignments();
    if (key === 'contracts') renderContracts();
    if (key === 'messages') renderMessages();
  };
  bar.querySelectorAll('input, select').forEach((el) => {
    if (el.id === `${barId}Lookback`) {
      el.addEventListener('change', () => applyRequestLookback(el.value || 'all'));
      return;
    }
    el.addEventListener('input', persistAndRender);
    el.addEventListener('change', persistAndRender);
  });
  bar.querySelector(`[data-filter-clear="${barId}"]`)?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const search = document.getElementById(`${barId}Search`);
    const from = document.getElementById(`${barId}DateFrom`);
    const to = document.getElementById(`${barId}DateTo`);
    const sort = document.getElementById(`${barId}Sort`);
    const lookback = document.getElementById(`${barId}Lookback`);
    if (search) search.value = '';
    if (from) from.value = '';
    if (to) to.value = '';
    if (sort) sort.value = 'recent';
    if (lookback) lookback.value = 'all';
    state.globalSearchQuery = '';
    state.tabFilters[key] = { search: '', from: '', to: '', sort: 'recent' };
    persistAndRender();
  });
}


export function getAssignmentForRequest(r) {
  const id = r.flowId || r.id;
  return state.assignments.find((a) => a.requestId === id || a.requestId === r.id);
}


export function hasWorkersMatched(r) {
  const asg = getAssignmentForRequest(r);
  if (asg && (asg.workerIds || []).length) return true;
  const flow = flowApi()?.getFlowById(r.flowId || r.id);
  return !!((flow?.deployment?.workerIds || []).length);
}


export function flowApi() {
  return window.JobRequestFlow;
}


export function notifyApi() {
  return window.FarmEZNotifications;
}


export function resolveAgencyRecipientId() {
  return getAgencyId() || notifyApi()?.resolveAgencyRecipient()?.id || null;
}


export function agencyNotificationVisible(note) {
  if (!note || note.category === 'announcement' || note.category === 'admin' || note.recipientType === 'all') return true;
  if (note.category !== 'job' && note.category !== 'match') return true;
  const agencyId = getAgencyId();
  if (note.recipientId && agencyId && String(note.recipientId) === String(agencyId)) return true;
  const Flow = flowApi();
  if (!Flow || !agencyId || !note.refId) return false;
  return Flow.getFlowsForAgency(getAgencyDisplayName(), agencyId).some((flow) => (
    String(flow.jobId) === String(note.refId) || String(flow.id) === String(note.refId)
  ));
}


export function resolveClientRecipientId(flow) {
  const reg = window.FarmEZMockRegistry;
  if (flow?.clientId) return flow.clientId;
  if (flow?.clientName && reg?.getClientByName) return reg.getClientByName(flow.clientName)?.id || null;
  return null;
}


export function getAgencySession() {
  try {
    return JSON.parse(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency') || '{}');
  } catch (e) {
    return {};
  }
}


export function getAgencyDisplayName() {
  return state.profile.agencyName || getAgencySession().agencyName || getAgencySession().name || 'Agency';
}


export function migrateLegacyRequestsToFlow() {
  const Flow = flowApi();
  if (!Flow) return;
  const agencyId = getAgencyId();
  if (!agencyId) return;
  const agencyName = getAgencyDisplayName();
  const legacyList = load(getStorageKeys().requests, []);
  if (!Array.isArray(legacyList)) return;
  legacyList.forEach((legacy) => {
    if (!legacy || legacy.flowId) return;
    Flow.createFlowFromLegacyRequest(legacy, agencyId, agencyName);
  });
}


export function resolveRequestFlow(id, createIfMissing) {
  const Flow = flowApi();
  if (!Flow || !id) return null;
  let flow = Flow.getFlowById(id);
  if (flow) return flow;
  if (createIfMissing === false) return null;

  const legacy = state.requests.find((r) => r.id === id || r.flowId === id)
    || load(getStorageKeys().requests, []).find((r) => r.id === id || r.flowId === id);
  if (!legacy) return null;

  const agencyId = getAgencyId();
  if (!agencyId) return null;
  return Flow.createFlowFromLegacyRequest(legacy, agencyId, getAgencyDisplayName());
}


export function syncRequestsFromFlow() {
  const Flow = flowApi();
  if (!Flow) return;
  if (typeof Flow.absorbLocalStorage === 'function') Flow.absorbLocalStorage();
  migrateLegacyRequestsToFlow();
  const flows = Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId());
  state.requests = flows.map((f) => Flow.flowToAgencyRequest(f))
    .sort((a, b) => new Date(b.dateNeeded || 0) - new Date(a.dateNeeded || 0));

  flows.forEach((f) => {
    if (f.contract) {
      const idx = state.contracts.findIndex((c) => c.flowId === f.id || c.jobId === f.jobId);
      const row = {
        id: f.contract.id,
        flowId: f.id,
        jobId: f.jobId,
        clientName: f.clientName,
        jobTitle: f.jobTitle,
        fileName: f.contract.fileName,
        contractType: f.contract.contractType,
        notes: f.contract.notes,
        status: f.flowStatus === Flow.FLOW.REVISION_REQUESTED ? 'Revision Requested' : (f.contract.status || 'Signed scan on file'),
        uploadedDate: f.contract.uploadedDate,
        uploadedBy: f.contract.uploadedBy || 'agency',
        eSign: f.contract.eSign || {},
      };
      if (idx >= 0) state.contracts[idx] = row;
      else state.contracts.unshift(row);
    }
  });
}


export function syncContractsFromRequests() {
  state.requests.forEach((r) => {
    if (!r.contract) return;
    const idx = state.contracts.findIndex((c) => c.flowId === r.flowId || c.jobId === r.jobId);
    const row = {
      id: r.contract.id || ('CTR-' + r.jobId),
      flowId: r.flowId,
      jobId: r.jobId,
      clientName: r.clientName,
      jobTitle: r.jobTitle,
      fileName: r.contract.fileName,
      contractType: r.contract.contractType,
      notes: r.contract.notes,
      status: r.flowStatus === flowApi()?.FLOW.REVISION_REQUESTED ? 'Revision Requested' : (r.contract.status || 'Signed scan on file'),
      uploadedDate: r.contract.uploadedDate,
      uploadedBy: r.contract.uploadedBy || 'agency',
      eSign: r.contract.eSign || {},
    };
    if (idx >= 0) state.contracts[idx] = row;
    else state.contracts.unshift(row);
  });
}


export function getFlowRecord(id) {
  return resolveRequestFlow(id, false);
}


export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}


export function save(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (e) {
    console.warn('[FarmEZ Agency] localStorage quota full for', key, '— keeping data in memory.');
    return false;
  }
}


export function pruneOrphanPortalData() {
  const reqIds = new Set(state.requests.map((r) => String(r.flowId || r.id)));
  state.assignments = state.assignments.filter((a) => reqIds.has(String(a.requestId)));
  const flowJobIds = new Set(state.requests.map((r) => String(r.jobId || '')).filter(Boolean));
  state.contracts = state.contracts.filter((c) => {
    if (c.flowId && reqIds.has(String(c.flowId))) return true;
    if (c.jobId && flowJobIds.has(String(c.jobId))) return true;
    return false;
  });
  const clientNames = new Set(state.requests.map((r) => r.clientName).filter(Boolean));
  Object.keys(state.messages).forEach((key) => {
    const thread = state.messages[key];
    if (thread?.clientName && clientNames.size && !clientNames.has(thread.clientName)) {
      delete state.messages[key];
    }
  });
}


export function persistAll() {
  try { syncRequestsFromFlow(); } catch (e) { console.warn('Request sync skipped', e); }
  try { pruneOrphanPortalData(); } catch (e) { console.warn('Portal cleanup skipped', e); }
  const STORAGE = getStorageKeys();
  const write = (key, data) => {
    try { save(key, data); } catch (e) { console.warn('Could not save portal data', e); }
  };
  write(STORAGE.workers, state.workers);
  write(STORAGE.requests, state.requests);
  write(STORAGE.assignments, state.assignments);
  write(STORAGE.contracts, state.contracts);
  write(STORAGE.messages, state.messages);
  write(STORAGE.profile, state.profile);
  if (state.activeMatchRequestId) write(STORAGE.activeMatchRequest, state.activeMatchRequestId);
  scheduleProfilePublish();
}


export let profilePublishTimer = null;

export function scheduleProfilePublish() {
  clearTimeout(profilePublishTimer);
  profilePublishTimer = setTimeout(() => { publishAgencyProfile(); }, 500);
}


export async function publishAgencyProfile() {
  const id = getAgencyId();
  const api = window.farmezAPI;
  if (!id || !api?.updateAgency) return;
  const profile = state.profile || {};
  const payload = {};
  if (state.rosterReady) {
    payload.available_workers = (state.workers || []).filter((worker) => worker.status === 'Available').length;
    payload.crew = (state.workers || []).slice(0, 80).map(crewSnapshot);
  }
  if (Array.isArray(profile.serviceAreas) && profile.serviceAreas.length) payload.service_areas = profile.serviceAreas.slice();
  if (Array.isArray(profile.services) && profile.services.length) payload.job_types = profile.services.slice();
  if (profile.description) payload.description = profile.description;
  if (profile.specializations) payload.specializations = profile.specializations;
  if (profile.agencyName) payload.agency_name = profile.agencyName;
  if (profile.yearsInService !== '' && profile.yearsInService != null && !Number.isNaN(Number(profile.yearsInService))) {
    payload.years_in_service = Number(profile.yearsInService);
  }
  if (profile.profileSaved && profile.rateMin) payload.rate_min = Number(profile.rateMin);
  if (profile.profileSaved && profile.rateMax) payload.rate_max = Number(profile.rateMax);
  if (profile.providerTransactions !== '' && profile.providerTransactions != null && !Number.isNaN(Number(profile.providerTransactions))) {
    payload.provider_transactions = Number(profile.providerTransactions);
  }
  if (!Object.keys(payload).length) return;
  try {
    await api.updateAgency(id, payload);
  } catch (e) {
    console.warn('Agency profile sync skipped', e);
  }
}


export function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}


export function formatPesoRate(rate) {
  const Flow = flowApi();
  if (Flow?.formatDailyPeso) return Flow.formatDailyPeso(rate);
  const n = Number(rate);
  if (Number.isNaN(n)) return '—';
  return `₱${n.toLocaleString('en-PH')}/day`;
}


export function clampPesoRate(rate) {
  const Flow = flowApi();
  if (Flow?.clampDailyRate) return Flow.clampDailyRate(rate);
  const n = Number(rate);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}


export function shortRequestCode(record) {
  const name = String(record?.clientName || '').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  let initials = 'CL';
  if (parts.length === 1) initials = parts[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'CL';
  else if (parts.length) initials = parts.slice(0, 3).map((part) => part[0]).join('').toUpperCase();
  const seed = String(record?.jobId || record?.id || '');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 3; i += 1) {
    suffix = alphabet[hash % alphabet.length] + suffix;
    hash = Math.floor(hash / alphabet.length);
  }
  return `${initials}-${suffix}`;
}


export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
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


export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${date} · ${time}`;
}


export function formatClock(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const d = new Date();
  d.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}


export function statusClass(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '-').replace(/\//g, '');
  const map = {
    'new-request': 'st-new', 'under-review': 'st-review', accepted: 'st-accepted', declined: 'st-declined', rejected: 'st-declined',
    'approved-/-awaiting-agreement': 'st-accepted', 'approved-awaiting-agreement': 'st-accepted',
    'pending-contract': 'st-contract', 'contract-uploaded': 'st-contract', 'waiting-for-client-confirmation': 'st-sent',
    'revision-requested': 'st-declined', 'agreement-confirmed': 'st-accepted', 'deploy-workers': 'st-contract',
    'workers-deployed': 'st-progress', 'job-in-progress': 'st-progress', 'in-progress': 'st-progress', active: 'st-progress',
    completed: 'st-completed', cancelled: 'st-cancelled',
    available: 'st-available', assigned: 'st-assigned', deployed: 'st-progress', unavailable: 'st-unavail', inactive: 'st-inactive',
    'pending-upload': 'st-pending', 'sent-to-client': 'st-sent', 'pending-client-review': 'st-review',
    archived: 'st-inactive', 'pending-assignment': 'st-pending',
  };
  return map[s] || 'st-default';
}


export function getAgencyId() {
  try {
    const a = JSON.parse(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency') || '{}');
    return a.id ? String(a.id) : null;
  } catch (e) {
    return null;
  }
}


export function isAgencyVerified() {
  if (typeof isAgencyApprovedInStorage === 'function') return isAgencyApprovedInStorage();
  try {
    const a = JSON.parse(localStorage.getItem('farmez_agency') || '{}');
    return a.status === 'approved' || Number(a.is_verified) === 1;
  } catch (e) {
    return true;
  }
}


export function getVerificationLabel() {
  if (typeof parseStoredAgency === 'function') {
    const a = parseStoredAgency();
    if (a) {
      const st = typeof normalizeAccountStatus === 'function'
        ? normalizeAccountStatus(a.status, a.is_verified)
        : String(a.status || '').toLowerCase();
      if (st === 'approved') return 'Verified Agency';
      if (st === 'needs_resubmission') return 'Needs Re-submission';
      if (st === 'application_failed') return 'Application Failed';
      if (st === 'pending') return 'Pending Approval';
    }
  }
  if (isAgencyVerified()) return 'Verified Agency';
  return 'Pending Approval';
}


export function listField(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [];
}


export function fieldBlank(value) {
  return value == null || String(value).trim() === '';
}


export function registrationSources() {
  const sources = [];
  try {
    const user = JSON.parse(localStorage.getItem('farmez_user') || '{}');
    if (user && (user.role === 'agency' || user.agency_name || user.agencyName)) sources.push(user);
  } catch (e) { /* ignore */ }
  sources.push(getAgencySession());
  return sources;
}


export function applyRegistrationRecord(record) {
  if (!record || typeof record !== 'object') return false;
  if (!state.profile || typeof state.profile !== 'object') state.profile = {};
  const incoming = {
    agencyName: record.agency_name || record.agencyName || record.name || '',
    repName: record.representative_name || record.repName || record.representative || '',
    phone: record.contact_number || record.contact || record.phone || '',
    email: record.email || '',
    serviceAreas: listField(record.service_areas || record.serviceAreas),
    services: listField(record.job_types || record.jobTypes || record.services),
  };
  let changed = false;
  ['agencyName', 'repName', 'phone', 'email'].forEach((key) => {
    if (fieldBlank(state.profile[key]) && incoming[key]) {
      state.profile[key] = incoming[key];
      changed = true;
    }
  });
  if (!(state.profile.serviceAreas || []).length && incoming.serviceAreas.length) {
    state.profile.serviceAreas = incoming.serviceAreas.slice();
    state.profileServiceAreas = incoming.serviceAreas.slice();
    changed = true;
  }
  if (!(state.profile.services || []).length && incoming.services.length) {
    state.profile.services = incoming.services.slice();
    state.profileServices = incoming.services.slice();
    changed = true;
  }
  if (fieldBlank(state.profile.description) && record.description) {
    state.profile.description = record.description;
    changed = true;
  }
  const years = record.years_in_service ?? record.yearsInService ?? record.yearsInBusiness;
  if (fieldBlank(state.profile.yearsInService) && years != null && years !== '') {
    state.profile.yearsInService = years;
    changed = true;
  }
  if (!state.profile.profileSaved) {
    const rateMin = Number(record.rate_min ?? record.rateMin);
    const rateMax = Number(record.rate_max ?? record.rateMax);
    if (rateMin > 0 && state.profile.rateMin !== rateMin) {
      state.profile.rateMin = rateMin;
      changed = true;
    }
    if (rateMax > 0 && state.profile.rateMax !== rateMax) {
      state.profile.rateMax = rateMax;
      changed = true;
    }
  }
  if (!(state.profile.serviceAreas || []).length && record.serviceArea) {
    const area = String(record.serviceArea).trim();
    if (area) {
      state.profile.serviceAreas = [area];
      state.profileServiceAreas = [area];
      changed = true;
    }
  }
  if (fieldBlank(state.profile.providerTransactions) && record.provider_transactions != null && record.provider_transactions !== '') {
    state.profile.providerTransactions = record.provider_transactions;
    changed = true;
  }
  return changed;
}


export function profileFieldsMissing() {
  const yearsBlank = fieldBlank(state.profile?.yearsInService);
  const descBlank = fieldBlank(state.profile?.description);
  return { yearsBlank, descBlank, missing: yearsBlank || descBlank };
}


export function refreshAdminProfileNotice() {
  const { yearsBlank, descBlank, missing } = profileFieldsMissing();
  const banner = document.getElementById('adminProfileNotice');
  if (banner) banner.hidden = !missing;
  if (!missing) return;
  const N = window.FarmEZNotifications;
  const agencyId = getAgencyId();
  if (!N?.push || !N.getNotifications || !agencyId) return;
  const refId = `admin-profile-fields-${agencyId}`;
  if (N.getNotifications().some((note) => note.refId === refId)) return;
  const parts = [];
  if (yearsBlank) parts.push('Years in Service');
  if (descBlank) parts.push('Agency Description');
  N.push({
    recipientType: 'agency',
    recipientId: null,
    category: 'admin',
    title: 'Message from Admin',
    message: `Please fill in ${parts.join(' and ')} on your agency profile. Completing these helps your agency attract potential clients.`,
    refId,
  });
}


export async function lookupPinnedAddress(record) {
  const lat = Number(record?.latitude);
  const lng = Number(record?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  if ((state.profile.serviceAreas || []).length) return '';
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
    if (!res.ok) return '';
    const data = await res.json();
    return data.display_name || '';
  } catch (e) {
    return '';
  }
}


export async function hydrateProfileFromRegistration() {
  registrationSources().forEach((record) => applyRegistrationRecord(record));
  const id = getAgencyId();
  let remote = null;
  let remoteWorkers = [];
  let workersReadFailed = false;

  for (let attempt = 0; attempt < 25 && (!window.farmezAPI || window.farmezAPI.__isShim); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  // Strict 1-by-1 sequential load: worker roster first (capped at 40), then agency profile
  if (id && window.farmezAPI) {
    if (typeof window.farmezAPI.getWorkersByAgency === 'function') {
      try {
        const wRows = await window.farmezAPI.getWorkersByAgency(id, 40);
        if (Array.isArray(wRows)) {
          remoteWorkers = wRows.map((row) => {
            const worker = workerFromRemote(row);
            if (worker) worker.firestoreId = String(row.firestoreId || row.id || worker.id || '');
            return worker;
          }).filter(Boolean);
        }
      } catch (wErr) {
        workersReadFailed = true;
        console.warn('Agency worker roster sync skipped:', wErr?.message || wErr);
      }
    }

    if (typeof window.farmezAPI.getAgency === 'function') {
      try {
        remote = await window.farmezAPI.getAgency(id);
        if (remote) {
          applyRegistrationRecord(remote);
          if (!(state.profile.serviceAreas || []).length) {
            lookupPinnedAddress(remote).then((address) => {
              if (address) {
                state.profile.serviceAreas = [address];
                state.profileServiceAreas = [address];
              }
            }).catch(() => {});
          }
        }
      } catch (aErr) {
        console.warn('Agency profile registration sync skipped:', aErr?.message || aErr);
      }
    }
  } else if (id) {
    workersReadFailed = true;
  }
  state.profileServiceAreas = [...(state.profile.serviceAreas || [])];
  state.profileServices = [...(state.profile.services || [])];
  if (!remoteWorkers.length && remote && Array.isArray(remote.crew)) {
    remoteWorkers = remote.crew.map(workerFromRemote).filter(Boolean);
  }
  if (!remoteWorkers.length && workersReadFailed) {
    state.rosterReady = false;
    renderAll();
    refreshAdminProfileNotice();
    notifyProfileGaps();
    return;
  }
  if (remoteWorkers.length) {
    const local = state.workers || [];
    const localById = new Map(local.map((worker) => [String(worker.id), worker]));
    const remoteIds = new Set(remoteWorkers.map((worker) => String(worker.id)));
    const merged = remoteWorkers.map((remote) => {
      const saved = localById.get(String(remote.id));
      if (!saved) return remote;
      const contact = (!saved.contact || neatSeedContact(saved)) ? (remote.contact || saved.contact || '') : (saved.contact || remote.contact || '');
      const skills = Array.isArray(saved.skills) && saved.skills.length ? saved.skills : remote.skills;
      return normalizeWorkerRecord({
        ...remote,
        fullName: saved.fullName || remote.fullName,
        gender: saved.gender || remote.gender || '',
        street: saved.street || remote.street || '',
        city: saved.city || remote.city || '',
        province: saved.province || remote.province || '',
        location: saved.location || remote.location || '',
        skills,
        dailyRate: Number(saved.dailyRate) > 0 ? Number(saved.dailyRate) : remote.dailyRate,
        experience: saved.experience != null && saved.experience !== '' ? saved.experience : remote.experience,
        notes: saved.notes != null ? saved.notes : (remote.notes || ''),
        deployment: saved.deployment || remote.deployment || null,
        status: ['Deployed', 'Unavailable', 'Inactive'].includes(canonicalStatusName(saved.status))
          ? saved.status
          : (['Deployed', 'Unavailable', 'Inactive'].includes(canonicalStatusName(remote.status)) ? remote.status : (saved.status || remote.status)),
        progress: saved.progress,
        unavailableReason: saved.unavailableReason || '',
        firestoreId: saved.firestoreId || remote.firestoreId || '',
        contact,
        phone: contact || remote.phone || '',
      });
    });
    const extras = local.filter((worker) => !remoteIds.has(String(worker.id)) && !SAMPLE_WORKER_IDS.has(String(worker.id)));
    state.workers = merged.concat(extras);
  }
  state.rosterReady = true;
  renderAll();
  refreshAdminProfileNotice();
  notifyProfileGaps();
}


export function notifyProfileGaps() {
  const profile = state.profile || {};
  const missing = [];
  if (fieldBlank(profile.yearsInService)) missing.push('years in service');
  if (fieldBlank(profile.description)) missing.push('agency description');
  if (!(profile.services || state.profileServices || []).length) missing.push('services offered');
  if (!(profile.serviceAreas || state.profileServiceAreas || []).length) missing.push('service area');
  if (fieldBlank(profile.rateMin) || fieldBlank(profile.rateMax)) missing.push('daily rate range');
  if (!missing.length) return;
  const N = notifyApi();
  const agencyId = getAgencyId();
  if (!N?.push || !agencyId) return;
  const existing = N.getForRecipient?.('agency', agencyId) || [];
  if (existing.some((note) => note.category === 'profile' && !note.read)) return;
  N.push({
    recipientType: 'agency',
    recipientId: agencyId,
    category: 'profile',
    title: 'Add profile details for a higher match',
    message: `Add ${missing.join(', ')}. These fields can be left blank, and filling them in raises the chance of a higher match with clients.`,
    refId: agencyId,
  });
}


export function openAgencyNotification(note) {
  const blob = `${note?.category || ''} ${note?.title || ''} ${note?.message || ''}`.toLowerCase();
  if (blob.includes('profile') || blob.includes('blank') || blob.includes('years') || blob.includes('description')) {
    window.agencyPortalShowView?.('profile');
    return;
  }
  if (blob.includes('message') || blob.includes('chat')) {
    window.agencyPortalShowView?.('messages');
    return;
  }
  const ref = note?.refId;
  if (ref) {
    syncRequestsFromFlow();
    const matched = (state.requests || []).find((row) => (
      String(row.id) === String(ref) || String(row.flowId) === String(ref) || String(row.jobId) === String(ref)
    ));
    if (matched) {
      openAgencyRequestScreen(matched.flowId || matched.id, { forceInfo: true });
      return;
    }
  }
  if (blob.includes('contract') || blob.includes('agreement')) {
    window.agencyPortalShowView?.('contracts');
    return;
  }
  if (blob.includes('worker')) {
    window.agencyPortalShowView?.('workerPool');
    return;
  }
  window.agencyPortalShowView?.('clientRequests');
}


export function buildDefaultProfile() {
  const agency = getAgencySession();
  const profile = {
    agencyName: '',
    repName: '',
    phone: '',
    email: '',
    serviceAreas: [],
    services: [],
    yearsInService: '',
    providerTransactions: '',
    rateMin: 450,
    rateMax: 500,
    description: '',
    specializations: '',
  };
  state.profile = profile;
  registrationSources().forEach((record) => applyRegistrationRecord(record));
  if (!profile.agencyName) profile.agencyName = agency.agencyName || agency.name || '';
  if (!profile.email) profile.email = agency.email || '';
  return profile;
}


export function readWorkerList(key) {
  const list = load(key, []);
  return dropSampleWorkers(Array.isArray(list) ? list : []);
}


export function recoverWorkers(storage) {
  const current = readWorkerList(storage.workers);
  if (current.length) return current;
  const fallbacks = ['farmez_agency_session_workers', 'farmez_agency_workers'];
  for (let i = 0; i < fallbacks.length; i += 1) {
    if (fallbacks[i] === storage.workers) continue;
    const found = readWorkerList(fallbacks[i]);
    if (found.length) return found;
  }
  return [];
}


export function initStorage() {
  const STORAGE = getStorageKeys();
  if (!localStorage.getItem(STORAGE.initFlag)) {
    LEGACY_STORAGE_KEYS.forEach((key) => {
      if (key !== 'farmez_agency_workers') localStorage.removeItem(key);
    });
    [
      STORAGE.requests,
      STORAGE.assignments,
      STORAGE.contracts,
      STORAGE.messages,
      STORAGE.profile,
      STORAGE.activeMatchRequest,
    ].forEach((key) => localStorage.removeItem(key));
    localStorage.setItem(STORAGE.initFlag, '1');
  }

  state.requests = load(STORAGE.requests, []);
  state.workers = recoverWorkers(STORAGE);
  state.assignments = load(STORAGE.assignments, []);
  if (!Array.isArray(state.assignments)) state.assignments = [];
  state.contracts = load(STORAGE.contracts, []);
  state.messages = load(STORAGE.messages, {});
  state.profile = load(STORAGE.profile, null);
  state.activeMatchRequestId = load(STORAGE.activeMatchRequest, null);

  if (!state.profile || typeof state.profile !== 'object') {
    state.profile = buildDefaultProfile();
  } else {
    registrationSources().forEach((record) => applyRegistrationRecord(record));
    if (fieldBlank(state.profile.agencyName)) state.profile.agencyName = getAgencySession().agencyName || getAgencySession().name || '';
    if (fieldBlank(state.profile.email)) state.profile.email = getAgencySession().email || '';
  }

  state.profileServiceAreas = [...(state.profile.serviceAreas || [])];
  state.profileServices = [...(state.profile.services || [])];
  migrateLegacyRequestsToFlow();
  syncRequestsFromFlow();
  pruneOrphanPortalData();
  state.workers = (state.workers || []).map(normalizeWorkerRecord).filter(Boolean);
  clearSavedHarvestOnce();
  releaseWorkersNotYetDeployed();
  syncRosterFromFlows();
  publishDeployedCrew();
  persistAll();
}


export function clearSavedHarvestOnce() {
  const flag = 'farmez_harvest_cleared_20261028b';
  if (localStorage.getItem(flag)) return;
  const zeroLog = (log) => (Array.isArray(log) ? log.map((item) => (item ? { ...item, progress: 0 } : item)) : log);
  (state.workers || []).forEach((worker) => {
    if (!worker?.deployment) return;
    worker.deployment.progress = 0;
    worker.deployment.dailyLog = zeroLog(worker.deployment.dailyLog);
  });
  const Flow = flowApi();
  if (Flow?.getFlowsForAgency && Flow.upsertFlow) {
    Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()).forEach((flow) => {
      const tracks = flow?.deployment?.workerTracks;
      if (!Array.isArray(tracks) || !tracks.length) return;
      let changed = false;
      flow.deployment.workerTracks = tracks.map((row) => {
        const progress = clampProgress(row?.progress);
        const dailyLog = zeroLog(row?.dailyLog);
        if (progress || (Array.isArray(row?.dailyLog) && row.dailyLog.some((item) => clampProgress(item?.progress)))) changed = true;
        return { ...row, progress: 0, dailyLog };
      });
      if (changed) Flow.upsertFlow(flow);
    });
  }
  localStorage.setItem(flag, '1');
}


export function workerNameKey(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}


export function findRosterWorker(workerId, name) {
  const wanted = workerNameKey(name);
  const list = state.workers || [];
  const byId = findWorkerById(workerId);
  if (byId) return byId;
  if (!wanted) return null;
  const byName = list.find((worker) => workerNameKey(worker.fullName) === wanted);
  if (byName) return byName;
  const first = wanted.split(' ')[0];
  if (!first || first.length < 3) return null;
  const byFirst = list.filter((worker) => workerNameKey(worker.fullName).split(' ')[0] === first);
  return byFirst.length === 1 ? byFirst[0] : null;
}


export function syncRosterFromFlows() {
  const Flow = flowApi();
  if (!Flow?.getFlowsForAgency) return;
  const closed = new Set(['rated_archived', 'rejected', 'terminated_by_parties']);
  const agencyFlows = Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId());
  agencyFlows.forEach((flow) => {
    if (!flow || closed.has(String(flow.flowStatus || ''))) return;
    const dep = flow.deployment || {};
    const tracks = Array.isArray(dep.workerTracks) ? dep.workerTracks : [];
    const ids = Array.isArray(dep.workerIds) ? dep.workerIds : [];
    if (!tracks.length && !ids.length) return;
    if (!flowCrewIsActive(flow)) return;
    const people = new Map();
    ids.forEach((id) => {
      if (id == null || id === '') return;
      people.set(`id:${id}`, { workerId: id, name: '' });
    });
    tracks.forEach((row) => {
      if (!row) return;
      const key = `row:${row.workerId || row.name || ''}`;
      if (key === 'row:') return;
      people.set(key, row);
    });
    people.forEach((row) => {
      const worker = findRosterWorker(row.workerId, row.name);
      if (!worker || worker.status === 'Inactive') return;
      if (worker.deployment?.flowId && String(worker.deployment.flowId) !== String(flow.id) && (worker.status === 'Deployed' || worker.status === 'Unavailable')) return;
      const previous = worker.deployment || {};
      const mergeDailyLogs = (localLog, remoteLog) => {
        const map = new Map();
        (Array.isArray(localLog) ? localLog : []).forEach((item) => {
          if (item && item.date) map.set(String(item.date), { ...item });
        });
        (Array.isArray(remoteLog) ? remoteLog : []).forEach((item) => {
          if (!item || !item.date) return;
          const key = String(item.date);
          const prev = map.get(key);
          if (!prev || item.updatedBy === 'client' || String(item.at || '') >= String(prev.at || '')) {
            map.set(key, { ...prev, ...item });
          }
        });
        return [...map.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      };
      const mergedDailyLog = mergeDailyLogs(previous.dailyLog, row.dailyLog);
      const remoteHasClientLog = (Array.isArray(row.dailyLog) ? row.dailyLog : []).some((x) => x && x.updatedBy === 'client');
      const resolvedProgress = flowIsCompleted(flow)
        ? 100
        : ((remoteHasClientLog && row.progress != null && row.progress !== '')
          ? clampProgress(row.progress)
          : (previous.progress != null && previous.progress !== '' ? previous.progress : clampProgress(row.progress)));
      worker.deployment = {
        ...previous,
        clientName: flow.clientName || previous.clientName || '',
        jobTitle: flow.jobTitle || previous.jobTitle || '',
        startDate: dep.startDate || flow.startDate || previous.startDate || '',
        endDate: dep.endDate || flow.endDate || previous.endDate || '',
        flowId: flow.id,
        progress: resolvedProgress,
        fieldStatus: previous.fieldStatus || row.status || '',
        fieldNote: (remoteHasClientLog && row.note) ? row.note : (previous.fieldNote || row.note || ''),
        place: previous.place || row.place || '',
        scheduleMark: previous.scheduleMark || row.scheduleMark || '',
        dailyLog: mergedDailyLog,
        attendance: (row.attendance && row.attendanceDate)
          ? { date: row.attendanceDate, mark: normalizeAttendance(row.attendance) }
          : (previous.attendance || null),
        agencyContact: previous.agencyContact || dep.agencyContactPerson || '',
      };
      if (row.attendance && row.attendanceDate) {
        const current = worker.workAttendance;
        if (!current?.date || String(row.attendanceDate) >= String(current.date)) {
          worker.workAttendance = { date: row.attendanceDate, mark: normalizeAttendance(row.attendance) };
        }
      }
      if (worker.status !== 'Unavailable') worker.status = 'Deployed';
      else worker.statusBeforeLeave = 'Deployed';
      if (row.workerId && String(row.workerId) !== String(worker.id)) {
        const sameTrack = tracks.find((item) => String(item?.workerId) === String(worker.id));
        if (!sameTrack) row.workerId = worker.id;
      }
      if (!flow.deployment) flow.deployment = dep;
      if (!Array.isArray(flow.deployment.workerIds)) flow.deployment.workerIds = [];
      if (!flow.deployment.workerIds.some((id) => String(id) === String(worker.id))) {
        flow.deployment.workerIds.push(worker.id);
      }
    });
  });
}


export function publishDeployedCrew() {
  const Flow = flowApi();
  if (!Flow?.getFlowById || !Flow.upsertFlow) return;
  (state.workers || []).forEach((worker) => {
    const dep = worker?.deployment;
    if (!dep?.flowId) return;
    const flow = Flow.getFlowById(dep.flowId);
    if (!flow) return;
    flow.deployment = flow.deployment || {
      workersAssigned: 0,
      workerIds: [],
      startDate: dep.startDate || flow.startDate || '',
      endDate: dep.endDate || flow.endDate || '',
      status: 'deployed',
    };
    if (!Array.isArray(flow.deployment.workerIds)) flow.deployment.workerIds = [];
    if (!Array.isArray(flow.deployment.workerTracks)) flow.deployment.workerTracks = [];
    let changed = false;
    if (!flow.deployment.workerIds.some((id) => String(id) === String(worker.id))) {
      flow.deployment.workerIds.push(worker.id);
      changed = true;
    }
    let row = flow.deployment.workerTracks.find((item) => String(item.workerId) === String(worker.id));
    if (!row) {
      row = {
        workerId: worker.id,
        name: worker.fullName || worker.id,
        status: dep.fieldStatus || 'Scheduled',
        note: dep.fieldNote || '',
        place: dep.place || '',
        progress: clampProgress(dep.progress),
        scheduleMark: dep.scheduleMark || '',
        dailyLog: Array.isArray(dep.dailyLog) ? dep.dailyLog : [],
        attendance: worker.workAttendance?.mark || dep.attendance?.mark || '',
        attendanceDate: worker.workAttendance?.date || dep.attendance?.date || '',
        updatedAt: dep.fieldUpdatedAt || '',
      };
      flow.deployment.workerTracks.push(row);
      changed = true;
    } else {
      if ((row.progress == null || row.progress === '') && dep.progress != null) {
        row.progress = clampProgress(dep.progress);
        changed = true;
      }
      if (!row.note && dep.fieldNote) { row.note = dep.fieldNote; changed = true; }
      if (!row.place && dep.place) { row.place = dep.place; changed = true; }
      if ((!row.status || row.status === 'Scheduled') && dep.fieldStatus && dep.fieldStatus !== 'Scheduled') {
        row.status = dep.fieldStatus;
        changed = true;
      }
      if (!row.scheduleMark && dep.scheduleMark) { row.scheduleMark = dep.scheduleMark; changed = true; }
      if ((!Array.isArray(row.dailyLog) || !row.dailyLog.length) && Array.isArray(dep.dailyLog) && dep.dailyLog.length) {
        row.dailyLog = dep.dailyLog;
        changed = true;
      }
      const attendanceMark = worker.workAttendance?.mark || dep.attendance?.mark || '';
      const attendanceDate = worker.workAttendance?.date || dep.attendance?.date || '';
      const remoteClientSameDay = (Array.isArray(row.dailyLog) ? row.dailyLog : []).some(
        (item) => item && item.date === attendanceDate && item.updatedBy === 'client'
      );
      if (!remoteClientSameDay && attendanceMark && attendanceDate && (!row.attendanceDate || String(attendanceDate) > String(row.attendanceDate))) {
        row.attendance = attendanceMark;
        row.attendanceDate = attendanceDate;
        changed = true;
      }
      if (row.name !== (worker.fullName || row.name)) { row.name = worker.fullName || row.name; changed = true; }
    }
    if (row.progress != null && row.progress !== '' && dep.progress == null) dep.progress = clampProgress(row.progress);
    if (row.note && !dep.fieldNote) dep.fieldNote = row.note;
    if (row.place && !dep.place) dep.place = row.place;
    if (row.status && !dep.fieldStatus) dep.fieldStatus = row.status;
    if (changed) {
      flow.deployment.workersAssigned = flow.deployment.workerIds.length;
      Flow.upsertFlow(flow);
    }
  });
}


export function flowIsCompleted(flow) {
  const status = String(flow?.flowStatus || '');
  const dep = String(flow?.deployment?.status || '');
  return status === 'job_completed' || status === 'rated_archived' || dep === 'completed';
}


export function flowHasCrew(flow) {
  const ids = flow?.deployment?.workerIds || [];
  const tracks = flow?.deployment?.workerTracks || [];
  return ids.length > 0 || tracks.length > 0;
}


export function flowCrewIsActive(flow) {
  if (!flow) return false;
  const status = String(flow.flowStatus || '');
  if (['job_completed', 'rated_archived', 'terminated_by_parties', 'rejected'].includes(status)) return false;
  if (['workers_deployed', 'job_in_progress', 'extension_pending'].includes(status)) return true;
  const dep = String(flow.deployment?.status || '');
  return dep === 'deployed' || dep === 'in_progress';
}


export function flowIsDeployed(flow) {
  if (!flow) return false;
  if (flowCrewIsActive(flow)) return true;
  return String(flow.flowStatus || '') === 'job_completed';
}


export function workerIsOnDeployedJob(worker) {
  const dep = worker?.deployment;
  if (!dep?.flowId) return false;
  const flow = resolveRequestFlow(dep.flowId, false);
  if (!flow) return String(worker.status || '') === 'Deployed' && !!(dep.startDate && dep.endDate);
  return flowIsDeployed(flow);
}


export function releaseWorkersNotYetDeployed() {
  const Flow = flowApi();
  if (!Flow?.getFlowById) return;
  (state.workers || []).forEach((worker) => {
    const flowId = worker?.deployment?.flowId;
    if (!flowId) {
      if ((worker.status === 'Deployed' || worker.status === 'Assigned') && !worker.deployment) worker.status = 'Available';
      return;
    }
    const flow = Flow.getFlowById(flowId);
    const flowStatus = String(flow?.flowStatus || '');
    const ended = !flow || ['job_completed', 'rated_archived', 'terminated_by_parties', 'rejected'].includes(flowStatus)
      || ['completed', 'released'].includes(String(flow?.deployment?.status || ''));
    if (ended) {
      if (worker.status !== 'Inactive') worker.status = worker.status === 'Unavailable' ? 'Unavailable' : 'Available';
      if (worker.status === 'Unavailable') worker.statusBeforeLeave = 'Available';
      worker.deployment = null;
      worker.progress = 0;
      return;
    }
    if (flowIsDeployed(flow)) return;
    if (worker.status === 'Deployed' || worker.status === 'Assigned') worker.status = 'Available';
    else if (worker.statusBeforeLeave === 'Deployed' || worker.statusBeforeLeave === 'Assigned') worker.statusBeforeLeave = 'Available';
    worker.deployment = null;
    worker.progress = 0;
  });
}


export function composeWorkerLocation(w) {
  return [w.street, w.city, w.province].filter(Boolean).join(', ');
}


export function neatSeedContact(worker) {
  const match = String(worker?.id || '').match(/^a(\d{2})w(\d{2})$/i);
  if (!match) return false;
  const serial = (Number(match[1]) - 1) * 50 + (Number(match[2]) - 1);
  if (serial < 0) return false;
  const digits = String(worker.contact || worker.phone || '').replace(/\D/g, '');
  const shortSeed = `0918${match[1]}${match[2]}00`;
  return digits.endsWith(String(1000000 + serial)) || digits === shortSeed || digits === `63${shortSeed.slice(1)}`;
}


export function normalizeGender(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower === 'male' || lower === 'm') return 'Male';
  if (lower === 'female' || lower === 'f') return 'Female';
  if (lower === 'other' || lower === 'non-binary' || lower === 'nonbinary') return 'Other';
  if (lower === 'prefer not to say') return 'Prefer not to say';
  return raw;
}


export function genderBadgeHtml(value) {
  const g = normalizeGender(value);
  if (!g) return '<span style="color:#8aa696;">—</span>';
  const icon = g === 'Male'
    ? 'fa-mars'
    : (g === 'Female' ? 'fa-venus' : 'fa-user');
  const style = g === 'Male'
    ? 'background:#e8f1fe;color:#1d4ed8;'
    : (g === 'Female' ? 'background:#fce7f3;color:#be185d;' : 'background:#eef5f0;color:#2e5a40;');
  return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;${style}"><i class="fas ${icon}" aria-hidden="true"></i> ${escapeHtml(g)}</span>`;
}


export function workerFromRemote(row) {
  if (!row || typeof row !== 'object') return null;
  const fullName = row.fullName || row.name || [row.first_name, row.last_name].filter(Boolean).join(' ');
  return normalizeWorkerRecord({
    id: String(row.id || ''),
    fullName,
    gender: normalizeGender(row.gender || row.sex || ''),
    skills: Array.isArray(row.skills) ? row.skills : [],
    experience: Number(row.experience ?? row.years_experience) || 0,
    status: row.status || (row.is_available === false ? 'Unavailable' : 'Available'),
    deployment: row.deployment || null,
    unavailableReason: row.unavailableReason || '',
    location: row.location || '',
    city: row.city || '',
    province: row.province || '',
    street: row.street || '',
    dailyRate: Number(row.dailyRate || row.daily_rate) || 0,
    contact: row.contact || row.phone || '',
    phone: row.phone || row.contact || '',
    notes: row.notes || '',
    email: row.email || '',
    firestoreId: row.firestoreId || '',
  });
}


export function canonicalStatusName(status) {
  const raw = String(status || '').trim().toLowerCase();
  if (raw === 'deployed' || raw === 'assigned') return 'Deployed';
  if (raw === 'unavailable') return 'Unavailable';
  if (raw === 'inactive' || raw === 'rejected') return 'Inactive';
  return 'Available';
}


export function workerStatusBucket(worker) {
  const named = canonicalStatusName(worker?.status);
  if (named === 'Inactive' || named === 'Unavailable') return named;
  if (named === 'Deployed' || workerIsOnDeployedJob(worker)) return 'Deployed';
  return 'Available';
}


export function findWorkerById(id) {
  const key = String(id || '');
  if (!key) return null;
  return (state.workers || []).find((worker) => String(worker.id) === key || String(worker.firestoreId || '') === key) || null;
}


export function normalizeWorkerRecord(w) {
  if (!w || typeof w !== 'object') return null;
  w.status = canonicalStatusName(w.status);
  if (!w.street && w.location) {
    const parts = String(w.location).split(',').map((s) => s.trim()).filter(Boolean);
    w.street = w.street || parts[0] || '';
    w.city = w.city || parts[1] || '';
    w.province = w.province || parts[2] || parts[1] || '';
  }
  w.location = composeWorkerLocation(w) || w.location || '';
  if (!Array.isArray(w.skills)) {
    w.skills = String(w.skills || '').split(/[;,]/).map((skill) => skill.trim()).filter(Boolean);
  }
  if (!w.fullName) w.fullName = '';
  w.gender = normalizeGender(w.gender || w.sex || '');
  return w;
}


export function contractUploadPartyLabel(contract) {
  const by = contract?.uploadedBy || contract?.eSign?.agency?.name || contract?.eSign?.client?.name;
  if (by === 'client') return 'Client scan';
  if (by === 'agency') return 'Agency scan';
  if (contract?.fileName) return 'Signed scan on file';
  return 'No file yet';
}


export function flowHasNotarizedContract(flow) {
  const Flow = flowApi();
  if (Flow?.hasNotarizedContract) return Flow.hasNotarizedContract(flow);
  return Boolean(flow?.contract?.fileName);
}


export function siteAssignedWorkerIds(flow, siteId) {
  if (!flow || !siteId) return [];
  const tracks = Array.isArray(flow.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
  const fromTracks = tracks
    .filter((t) => String(t.siteId || '') === String(siteId))
    .map((t) => String(t.workerId));
  if (fromTracks.length) return [...new Set(fromTracks)];
  const sites = farmSitesOf(flow);
  if (sites.length === 1 && String(sites[0].id) === String(siteId)) {
    return (flow.deployment?.workerIds || []).map(String);
  }
  const assigned = Array.isArray(flow.deployment?.siteAssignments) ? flow.deployment.siteAssignments : [];
  const found = assigned.find((row) => String(row.siteId) === String(siteId));
  return Array.isArray(found?.workerIds) ? [...new Set(found.workerIds.map(String))] : [];
}


export function remainingFarmsToDeploy(flow) {
  const sites = farmSitesOf(flow);
  return sites.filter((site) => {
    const need = Math.max(1, Number(site.workersNeeded) || 1);
    return siteAssignedWorkerIds(flow, site.id).length < need;
  });
}


export function agencyCanDeployFlow(flow) {
  const Flow = flowApi();
  if (!flow || !Flow) return false;
  if (!flowHasNotarizedContract(flow)) return false;
  const F = Flow.FLOW;
  if ([F.JOB_COMPLETED, F.RATED_ARCHIVED, F.REJECTED, F.TERMINATED].includes(flow.flowStatus)) return false;
  if (remainingFarmsToDeploy(flow).length > 0) return true;
  return !flowHasCrew(flow) && Flow.canDeployWorkers(flow);
}


export function isInactiveContract(c) {
  return /ended|completed|archived|terminated|inactive/i.test(String(c.status || ''));
}


export function buildAgencyLaborProfile() {
  const serviceSkills = state.profileServices.length
    ? state.profileServices
    : (state.profile.services || []);
  const workerSkills = state.workers.flatMap((w) => w.skills || []);
  const allSkills = [...new Set([...serviceSkills, ...workerSkills])];
  const LT = window.FarmEZLaborTypes;
  const profile = LT?.profileLaborSkills
    ? LT.profileLaborSkills(allSkills)
    : { crop: [], livestock: [], focus: 'General', total: allSkills.length };
  return { ...profile, allSkills, availableWorkers: state.workers.filter((w) => w.status === 'Available').length };
}


export function renderProfileFocusUI(badgeId, coverageId, summaryId) {
  const profile = buildAgencyLaborProfile();
  const badge = document.getElementById(badgeId);
  const coverage = document.getElementById(coverageId);
  const summary = document.getElementById(summaryId);

  if (badge) {
    badge.className = 'profile-focus-badge';
    let icon = 'fa-seedling';
    if (profile.focus.startsWith('Livestock')) {
      badge.classList.add('livestock');
      icon = 'fa-paw';
    } else if (profile.focus.startsWith('Mixed')) {
      badge.classList.add('mixed');
      icon = 'fa-layer-group';
    }
    badge.innerHTML = `<i class="fas ${icon}"></i> ${escapeHtml(profile.focus)}`;
  }

  if (coverage) {
    const cropTags = profile.crop.slice(0, 8).map((s) => `<span>${escapeHtml(s)}</span>`).join('');
    const liveTags = profile.livestock.slice(0, 8).map((s) => `<span class="livestock-tag">${escapeHtml(s)}</span>`).join('');
    coverage.innerHTML = (cropTags + liveTags) || '<span>No skills tagged yet</span>';
  }

  if (summary) {
    summary.textContent = `${profile.availableWorkers} available worker(s) · ${profile.crop.length} crop skill(s) · ${profile.livestock.length} livestock skill(s)`;
  }
}


export function renderAgencyProfilingPanels() {
  renderProfileFocusUI('agencyProfileFocusBadge', 'agencySkillCoverage', 'agencyProfileSummary');
}
