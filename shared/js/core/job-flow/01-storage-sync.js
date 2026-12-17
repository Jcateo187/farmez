/**
 * FarmEZ Job Request Flow — Storage, Normalization & Supabase Realtime Sync
 * Modular slice extracted from shared/js/core/job-request-flow.js
 */

import { flowId, sameId, uid, upsertFlow } from './02-lifecycle.js?v=20261217s';

export const STORAGE_KEY = 'farmez_job_flow';


export const DAILY_RATE_MIN = 450;

export const DAILY_RATE_MAX = 500;

export const DAILY_RATE_DEFAULT = 450;


export function clampDailyRate(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n) || n < DAILY_RATE_MIN) return DAILY_RATE_DEFAULT;
  return n;
}


export function formatDailyPeso(rate) {
  const n = Number(rate);
  if (Number.isNaN(n)) return '—';
  return `₱${n.toLocaleString('en-PH')}/day`;
}


export function computeOfferTotal(workers, dailySalary, agencyPercent) {
  const count = Math.max(0, Number(workers) || 0);
  const salary = clampDailyRate(dailySalary);
  const pct = Math.max(0, Number(agencyPercent) || 0);
  return Math.round(count * salary * (1 + pct / 100));
}


export const FLOW = {
  REQUEST_POSTED: 'request_posted',
  MATCHED: 'matched_agencies_found',
  REQUEST_SENT: 'request_sent',
  WAITING: 'waiting',
  OFFER_PENDING: 'offer_pending',
  OFFER_CONFIRMED: 'offer_confirmed',
  WORKERS_CONFIRMED: 'workers_confirmed',
  AGENCY_APPROVED: 'agency_approved',
  CONTRACT_PENDING: 'contract_pending_review',
  REVISION_REQUESTED: 'revision_requested',
  AGREEMENT_CONFIRMED: 'agreement_confirmed',
  WORKERS_DEPLOYED: 'workers_deployed',
  JOB_IN_PROGRESS: 'job_in_progress',
  JOB_COMPLETED: 'job_completed',
  RATED_ARCHIVED: 'rated_archived',
  REJECTED: 'rejected',
  TERMINATED: 'terminated_by_parties',
  EXTENSION_PENDING: 'extension_pending',
};


export const CLIENT_LABELS = {
  [FLOW.REQUEST_POSTED]: 'Request Posted',
  [FLOW.MATCHED]: 'Matched Agencies Found',
  [FLOW.REQUEST_SENT]: 'Request Sent to Agency',
  [FLOW.WAITING]: 'Waiting for Agency Decision',
  [FLOW.OFFER_PENDING]: 'Offer Pending Your Confirmation',
  [FLOW.OFFER_CONFIRMED]: 'Offer Confirmed',
  [FLOW.WORKERS_CONFIRMED]: 'Workers Confirmed',
  [FLOW.AGENCY_APPROVED]: 'Accepted — Walk-in Contract Signing',
  [FLOW.CONTRACT_PENDING]: 'Contract Pending Review',
  [FLOW.REVISION_REQUESTED]: 'Revision Requested',
  [FLOW.AGREEMENT_CONFIRMED]: 'Notarized Contract Uploaded',
  [FLOW.WORKERS_DEPLOYED]: 'Assigned Workers',
  [FLOW.JOB_IN_PROGRESS]: 'Job In Progress',
  [FLOW.JOB_COMPLETED]: 'Job Completed',
  [FLOW.RATED_ARCHIVED]: 'Rated / Archived',
  [FLOW.REJECTED]: 'Agency Declined',
  [FLOW.TERMINATED]: 'Ended by Client/Agency',
  [FLOW.EXTENSION_PENDING]: 'Extension Pending',
};


export const AGENCY_LABELS = {
  [FLOW.REQUEST_SENT]: 'New Request',
  [FLOW.WAITING]: 'Waiting',
  [FLOW.OFFER_PENDING]: 'Offer Pending',
  [FLOW.OFFER_CONFIRMED]: 'Offer Confirmed',
  [FLOW.WORKERS_CONFIRMED]: 'Workers Confirmed',
  [FLOW.AGENCY_APPROVED]: 'Awaiting Notarized Contract',
  [FLOW.CONTRACT_PENDING]: 'Awaiting Notarized Contract',
  [FLOW.REVISION_REQUESTED]: 'Revision Requested',
  [FLOW.AGREEMENT_CONFIRMED]: 'Ready to Deploy',
  [FLOW.WORKERS_DEPLOYED]: 'Workers Deployed',
  [FLOW.JOB_IN_PROGRESS]: 'Active',
  [FLOW.JOB_COMPLETED]: 'Completed',
  [FLOW.RATED_ARCHIVED]: 'Completed',
  [FLOW.REJECTED]: 'Rejected',
  [FLOW.TERMINATED]: 'Ended by Parties',
  [FLOW.EXTENSION_PENDING]: 'Extension Pending',
};


export const AGENCY_FILTER_MAP = {
  new: [FLOW.REQUEST_SENT],
  pending: [FLOW.REQUEST_SENT],
  accepted: [FLOW.AGENCY_APPROVED, FLOW.OFFER_PENDING, FLOW.OFFER_CONFIRMED, FLOW.WORKERS_CONFIRMED, FLOW.CONTRACT_PENDING, FLOW.REVISION_REQUESTED, FLOW.AGREEMENT_CONFIRMED],
  rejected: [FLOW.REJECTED],
  'in progress': [FLOW.WORKERS_DEPLOYED, FLOW.JOB_IN_PROGRESS, FLOW.EXTENSION_PENDING, FLOW.CONTRACT_PENDING, FLOW.REVISION_REQUESTED, FLOW.AGREEMENT_CONFIRMED],
  completed: [FLOW.JOB_COMPLETED, FLOW.RATED_ARCHIVED, FLOW.TERMINATED],
};


export const DECLINE_REASONS = [
  'Unavailable workers',
  'Location not covered',
  'Rate not acceptable',
  'Schedule conflict',
  'Other reason',
];


export const CONTRACT_TYPES = [
  'Client-Agency Agreement',
  'Agency-Worker Agreement Record',
];


export const AGENCY_CATALOG = [
  { id: 'ag1', name: 'GreenHarvest Labor Solutions' },
  { id: 'ag2', name: 'AgriForce Staffing Co.' },
  { id: 'ag3', name: 'FarmLink Workforce Agency' },
  { id: 'ag4', name: 'HarvestPro Agri Services' },
  { id: 'ag5', name: 'Visayas Farm Crew Network' },
];


export let cache = [];

export const pendingWrites = new Map();

export let flushTimer = null;

export let flowUnsub = null;


export function postingKey(flow) {
  return [
    String(flow?.clientName || flow?.clientId || '').trim().toLowerCase(),
    String(flow?.agencyName || flow?.agencyId || '').trim().toLowerCase(),
    String(flow?.jobTitle || flow?.title || '').trim().toLowerCase(),
    flow?.startDate || flow?.dateNeeded || '',
    flow?.endDate || '',
  ].join('::');
}


export function collapseDuplicateFlows(flows) {
  const map = new Map();
  (Array.isArray(flows) ? flows : []).forEach((flow) => {
    if (!flow) return;
    const key = flow.jobTitle || flow.title ? postingKey(flow) : `id:${flow.id || ''}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, flow);
      return;
    }
    const newer = String(flow.updatedAt || flow.createdAt || '') >= String(prev.updatedAt || prev.createdAt || '') ? flow : prev;
    const older = newer === flow ? prev : flow;
    newer.messages = mergeMessageLists(newer.messages, older.messages);
    newer.deletedMessageIds = [...new Set([...(newer.deletedMessageIds || []), ...(older.deletedMessageIds || [])].map(String))];
    const removed = new Set(newer.deletedMessageIds);
    newer.messages = (newer.messages || []).filter((message) => !removed.has(messageKey(message)));
    map.set(key, newer);
  });
  return [...map.values()];
}


export function normalizeCached(flows) {
  const rated = (Array.isArray(flows) ? flows : []).map((f) => ({
    ...f,
    hourlyRate: clampDailyRate(f.hourlyRate),
  }));
  return collapseDuplicateFlows(rated);
}


export function load() {
  return normalizeCached(cache);
}


export let lastSaveErrorAt = 0;


export function isValidFileSource(src) {
  const s = String(src || '').trim();
  return s.startsWith('data:') || /^https?:\/\//i.test(s);
}


export function isImageFileSource(src, mimeType, fileName) {
  const s = String(src || '').trim();
  const mime = String(mimeType || '').toLowerCase();
  const name = String(fileName || '').toLowerCase();
  if (s.startsWith('data:image/')) return true;
  if (/^https?:\/\//i.test(s)) {
    if (mime.startsWith('image/')) return true;
    if (/\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(s) || /\.(jpe?g|png|webp|gif)$/i.test(name)) return true;
  }
  return false;
}


export function isPdfFileSource(src, mimeType, fileName) {
  const s = String(src || '').trim();
  const mime = String(mimeType || '').toLowerCase();
  const name = String(fileName || '').toLowerCase();
  if (s.startsWith('data:application/pdf') || mime.includes('pdf')) return true;
  if (/^https?:\/\//i.test(s) && (/\.pdf(\?|#|$)/i.test(s) || /\.pdf$/i.test(name))) return true;
  return false;
}


export function sanitizeFlow(flow) {
  const copy = JSON.parse(JSON.stringify(flow));
  // Only trim oversized raw base64 payloads if Storage upload isn't available; HTTPS Storage URLs are always kept.
  if (copy.contract && typeof copy.contract.fileData === 'string' && copy.contract.fileData.startsWith('data:') && copy.contract.fileData.length > 700000) {
    // Allow Supabase Storage offload inside saveJobFlow first; only omit if saveJobFlow isn't backed by Supabase Storage.
    if (!window.farmezAPI?.uploadToSupabaseStorage) {
      copy.contract.fileData = '';
      copy.contract.fileOmitted = true;
      copy.contract.omitReason = 'This file is too large to share inline. Upload a smaller PDF or image (under 500 KB) or configure Supabase Storage.';
    }
  }
  return copy;
}


export function notifyPersistError(err) {
  const msg = (err && err.message) ? err.message : 'Could not save this job to the database. Check your connection and try again.';
  console.error('[FarmEZJobFlow] Save failed:', err);
  try {
    window.dispatchEvent(new CustomEvent('farmez:flow-save-error', { detail: { message: msg, error: err } }));
  } catch (e) { /* ignore */ }
  const now = Date.now();
  if (now - lastSaveErrorAt < 15000) return;
  lastSaveErrorAt = now;
  if (typeof window.Swal !== 'undefined' && typeof window.Swal.fire === 'function') {
    window.Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'error',
      title: 'Job sync error',
      text: msg,
      showConfirmButton: false,
      timer: 6500,
      timerProgressBar: true,
    });
  }
}


export function queuePersist(flows) {
  (flows || []).forEach((flow) => {
    if (flow && flow.id) pendingWrites.set(flow.id, flow);
  });
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flushPersist, 250);
}


export async function persistFlowNow(flow) {
  if (!flow || !flow.id) return false;
  const api = window.farmezAPI || await waitForApi();
  if (!api || typeof api.saveJobFlow !== 'function') {
    throw new Error('FarmEZ database API is not ready yet. Please refresh and try again.');
  }
  pendingWrites.delete(flow.id);
  await api.saveJobFlow(flow.id, sanitizeFlow(flow));
  return true;
}


export async function flushPersist() {
  const api = window.farmezAPI;
  if (!api || typeof api.saveJobFlow !== 'function') {
    flushTimer = setTimeout(flushPersist, 400);
    return;
  }
  const batch = [...pendingWrites.entries()];
  pendingWrites.clear();
  let failed = false;
  let firstError = null;
  for (const [id, flow] of batch) {
    try {
      await api.saveJobFlow(id, sanitizeFlow(flow));
    } catch (e) {
      failed = true;
      if (!firstError) firstError = e;
      pendingWrites.set(id, flow);
    }
  }
  if (failed && firstError) {
    notifyPersistError(firstError);
  }
  if (!failed) {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }
}


export function save(flows) {
  cache = normalizeCached(flows);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cache)); } catch (e) { /* quota */ }
  queuePersist(cache);
}


export function waitForApi(timeoutMs = 8000) {
  const isReady = () => Boolean(
    typeof window !== 'undefined'
    && window.farmezAPI
    && !window.farmezAPI.__isShim
    && typeof window.farmezAPI.listJobFlows === 'function'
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
      finish(api && typeof api.listJobFlows === 'function' ? api : null);
    }, timeoutMs);
  });
}


export function messageKey(message) {
  if (!message) return '';
  if (message.id) return String(message.id);
  return `${message.time || ''}|${message.sender || ''}|${message.text || ''}`;
}


export function mergeMessageLists(primary, extra) {
  const map = new Map();
  [...(primary || []), ...(extra || [])].forEach((message) => {
    if (!message) return;
    const key = messageKey(message);
    if (!key) return;
    const prev = map.get(key);
    if (!prev || String(message.time || '') >= String(prev.time || '')) map.set(key, message);
  });
  return [...map.values()].sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
}


export function mergeAvailabilityMap(remoteMap, localMap) {
  const out = { ...(remoteMap || {}) };
  Object.entries(localMap || {}).forEach(([id, row]) => {
    if (!row) return;
    const prev = out[id];
    if (!prev || String(row.at || '') >= String(prev.at || '')) out[id] = row;
  });
  return out;
}


export function mergeDailyLogs(left, right) {
  const map = new Map();
  [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])].forEach((item) => {
    if (!item || !item.date) return;
    const prev = map.get(item.date);
    if (!prev || String(item.at || '') >= String(prev.at || '')) map.set(item.date, { ...item });
  });
  return [...map.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}


export function mergeWorkerTracks(remoteTracks, localTracks) {
  const map = new Map();
  const add = (row) => {
    if (!row || row.workerId == null || row.workerId === '') return;
    const key = String(row.workerId);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...row, dailyLog: mergeDailyLogs(row.dailyLog, []) });
      return;
    }
    const prevAt = String(prev.availabilityUpdatedAt || prev.updatedAt || '');
    const nextAt = String(row.availabilityUpdatedAt || row.updatedAt || '');
    const keepNext = nextAt >= prevAt;
    const newer = keepNext ? row : prev;
    const older = keepNext ? prev : row;
    map.set(key, {
      ...prev,
      ...row,
      name: row.name || prev.name,
      status: newer.status || older.status,
      note: newer.note != null && newer.note !== '' ? newer.note : (older.note || ''),
      place: newer.place != null && newer.place !== '' ? newer.place : (older.place || ''),
      progress: newer.progress != null && newer.progress !== '' ? newer.progress : older.progress,
      dailyLog: mergeDailyLogs(prev.dailyLog, row.dailyLog),
      updatedAt: keepNext ? (row.updatedAt || prev.updatedAt) : (prev.updatedAt || row.updatedAt),
      availability: keepNext ? (row.availability || prev.availability) : (prev.availability || row.availability),
      unavailableReason: keepNext ? (row.unavailableReason || prev.unavailableReason) : (prev.unavailableReason || row.unavailableReason),
      availabilityUpdatedAt: keepNext ? (row.availabilityUpdatedAt || prev.availabilityUpdatedAt) : (prev.availabilityUpdatedAt || row.availabilityUpdatedAt),
    });
  };
  (Array.isArray(remoteTracks) ? remoteTracks : []).forEach(add);
  (Array.isArray(localTracks) ? localTracks : []).forEach(add);
  return [...map.values()];
}


export function mergeFlowRecords(remote, local) {
  if (!remote) return local;
  if (!local) return remote;
  const remoteTime = String(remote.updatedAt || '');
  const localTime = String(local.updatedAt || '');
  const base = localTime >= remoteTime ? { ...remote, ...local } : { ...local, ...remote };
  const deleted = [...new Set([...(remote.deletedMessageIds || []), ...(local.deletedMessageIds || [])].map(String))];
  base.deletedMessageIds = deleted;
  const removed = new Set(deleted);
  base.messages = mergeMessageLists(remote.messages, local.messages).filter((message) => !removed.has(messageKey(message)));
  const remoteDep = remote.deployment || null;
  const localDep = local.deployment || null;
  if (remoteDep || localDep) {
    const newerIsLocal = localTime >= remoteTime;
    const depBase = newerIsLocal
      ? { ...(remoteDep || {}), ...(localDep || {}) }
      : { ...(localDep || {}), ...(remoteDep || {}) };
    const newerDep = newerIsLocal ? localDep : remoteDep;
    const crewCleared = newerDep && newerDep.status === 'not_assigned' && !(newerDep.workerIds || []).length;
    if (crewCleared) {
      depBase.workerTracks = [];
      depBase.workerIds = [];
      depBase.workersAssigned = 0;
      depBase.status = 'not_assigned';
    } else {
      depBase.workerTracks = mergeWorkerTracks(remoteDep && remoteDep.workerTracks, localDep && localDep.workerTracks);
    }
    base.deployment = depBase;
  }
  base.workerAvailability = mergeAvailabilityMap(remote.workerAvailability, local.workerAvailability);
  return base;
}


export function absorbLocalStorage() {
  let local = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    local = raw ? JSON.parse(raw) : [];
  } catch (e) {
    return cache;
  }
  if (!Array.isArray(local) || !local.length) return cache;
  const map = new Map(cache.filter((flow) => flow && flow.id).map((flow) => [flow.id, flow]));
  local.forEach((flow) => {
    if (!flow || !flow.id) return;
    map.set(flow.id, mergeFlowRecords(map.get(flow.id), flow));
  });
  cache = normalizeCached([...map.values()]);
  return cache;
}


export function applyRemoteRows(rows) {
  const map = new Map((rows || []).filter((row) => row && row.id).map((row) => [row.id, row]));
  const previous = new Map(cache.filter((flow) => flow && flow.id).map((flow) => [flow.id, flow]));
  map.forEach((remote, id) => {
    map.set(id, mergeFlowRecords(remote, previous.get(id)));
  });
  pendingWrites.forEach((flow, id) => {
    map.set(id, mergeFlowRecords(map.get(id), flow));
  });
  cache = normalizeCached([...map.values()]);
  cancelRaeHarvestDeployment();
  window.dispatchEvent(new CustomEvent('farmez:job-flows'));
}


export function isRaeHarvestDeployment(flow) {
  if (!flow || flow.flowStatus !== FLOW.WORKERS_DEPLOYED) return false;
  const client = String(flow.clientName || '').trim().toLowerCase();
  const agency = String(flow.agencyName || '').trim().toLowerCase();
  const title = String(flow.jobTitle || '').trim().toLowerCase();
  return (client === 'rae' || client.startsWith('rae ')) && agency === 'emman agency' && title === 'harvesting';
}


export function releaseStoredCrew(flowId, jobId, workerIds) {
  const ids = new Set((workerIds || []).map((id) => String(id)));
  const keys = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && (/_workers$/.test(key) || /_assignments$/.test(key))) keys.push(key);
  }
  keys.forEach((key) => {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return; }
    if (!Array.isArray(list)) return;
    let changed = false;
    if (/_assignments$/.test(key)) {
      const next = list.filter((row) => String(row?.requestId || '') !== String(flowId) && String(row?.requestId || '') !== String(jobId || ''));
      if (next.length !== list.length) {
        localStorage.setItem(key, JSON.stringify(next));
      }
      return;
    }
    list.forEach((worker) => {
      if (!worker) return;
      const onThis = worker.deployment && String(worker.deployment.flowId) === String(flowId);
      const listed = ids.has(String(worker.id));
      if (!onThis && !listed) return;
      if (worker.deployment?.flowId && String(worker.deployment.flowId) !== String(flowId)) return;
      if (worker.status === 'Deployed' || worker.status === 'Assigned') worker.status = 'Available';
      else if (worker.statusBeforeLeave === 'Deployed' || worker.statusBeforeLeave === 'Assigned') worker.statusBeforeLeave = 'Available';
      worker.deployment = null;
      worker.progress = 0;
      changed = true;
    });
    if (changed) localStorage.setItem(key, JSON.stringify(list));
  });
}


export function cancelRaeHarvestDeployment() {
  const flows = (cache || []).filter(isRaeHarvestDeployment);
  if (!flows.length) return false;
  flows.forEach((flow) => {
    const workerIds = [...(flow.deployment?.workerIds || [])];
    (flow.deployment?.workerTracks || []).forEach((row) => {
      if (row?.workerId) workerIds.push(row.workerId);
    });
    const startDate = flow.deployment?.startDate || flow.startDate || '';
    const endDate = flow.deployment?.endDate || flow.endDate || '';
    flow.deployment = {
      workersAssigned: 0,
      workerIds: [],
      startDate,
      endDate,
      status: 'not_assigned',
      agencyContactPerson: flow.deployment?.agencyContactPerson || '',
      agencyContactPhone: flow.deployment?.agencyContactPhone || '',
      workerTracks: [],
    };
    flow.flowStatus = FLOW.WORKERS_CONFIRMED;
    flow.clientMessage = 'The worker deployment for this job was cancelled. No workers are assigned yet.';
    if (!Array.isArray(flow.messages)) flow.messages = [];
    flow.messages.push({
      id: uid('msg'),
      sender: 'system',
      text: 'Worker deployment was cancelled. The crew is no longer assigned to this client.',
      time: new Date().toISOString(),
    });
    upsertFlow(flow);
    releaseStoredCrew(flow.id, flow.jobId, workerIds);
  });
  return true;
}


export function clearRaeEmmanWorkspace() {
  const flag = 'farmez_workspace_cleared_20261030';
  let already = '';
  try { already = localStorage.getItem(flag) || ''; } catch (e) { return; }
  if (already === '1') return;
  let agency = {};
  let user = {};
  try { agency = JSON.parse(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency') || '{}') || {}; } catch (e) { agency = {}; }
  try { user = JSON.parse(localStorage.getItem('farmez_user') || '{}') || {}; } catch (e) { user = {}; }
  const agencyId = String(agency.id || '');
  const agencyName = String(agency.agencyName || agency.name || '').trim().toLowerCase();
  const clientId = String(user.id || user.uid || '');
  const clientName = String(user.name || user.fullName || user.full_name || '').trim().toLowerCase();
  const agencyHit = agencyId === 'Wk5FPWHCNmdjuiwUFxHXyd9kjy22' || agencyName === 'emman agency';
  const clientHit = clientId === 'Wk5FPWHCNmdjuiwUFxHXyd9kjy22'
    || clientId === 'JboO6D0vb1NwpDXZpnLDdPIob4G2'
    || clientId === 'Zepp8v4lizTzbgboKW1Ykwkqvs73'
    || clientName === 'rae'
    || clientName === 'emman galimba';
  if (!agencyHit && !clientHit) return;
  const prefixes = [
    'farmez_agency_Wk5FPWHCNmdjuiwUFxHXyd9kjy22_',
    'farmez_client_Wk5FPWHCNmdjuiwUFxHXyd9kjy22_',
    'farmez_client_JboO6D0vb1NwpDXZpnLDdPIob4G2_',
    'farmez_client_Zepp8v4lizTzbgboKW1Ykwkqvs73_',
  ];
  if (agencyId) prefixes.push(`farmez_agency_${agencyId}_`);
  if (clientId) prefixes.push(`farmez_client_${clientId}_`);
  const drop = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && prefixes.some((prefix) => key.startsWith(prefix))) drop.push(key);
  }
  drop.forEach((key) => localStorage.removeItem(key));
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem('farmez_worker_availability');
  localStorage.removeItem('farmez_agency_workers');
  localStorage.removeItem('farmez_agency_session_workers');
  localStorage.setItem(flag, '1');
}


export async function hydrate(scope) {
  clearRaeEmmanWorkspace();
  const api = await waitForApi();
  const clientId = scope && scope.clientId ? String(scope.clientId) : '';
  const clientName = scope && scope.clientName ? String(scope.clientName).trim().toLowerCase() : '';
  const agencyId = scope && scope.agencyId ? String(scope.agencyId) : '';
  const agencyName = scope && scope.agencyName ? String(scope.agencyName).trim().toLowerCase() : '';
  let remote = [];
  if (api) {
    try {
      const lim = scope && scope.limit ? Number(scope.limit) : 35;
      remote = await api.listJobFlows(scope && scope.admin
        ? { admin: true, limit: lim }
        : { clientId, clientName: scope && scope.clientName, agencyId, agencyName: scope && scope.agencyName, limit: lim }) || [];
    } catch (e) {
      console.warn('Could not load shared jobs. Check your connection and try again.', e);
    }
  }

  let local = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    local = raw ? JSON.parse(raw) : [];
  } catch (e) {
    local = [];
  }

  const byId = new Map();
  remote.forEach((flow) => { if (flow && flow.id) byId.set(flow.id, flow); });
  const uploads = [];
  (Array.isArray(local) ? local : []).forEach((flow) => {
    if (!flow || !flow.id || byId.has(flow.id)) return;
    const flowClientName = String(flow.clientName || '').trim().toLowerCase();
    const flowAgencyName = String(flow.agencyName || '').trim().toLowerCase();
    const mine = (clientId && sameId(flow.clientId, clientId))
      || (clientName && flowClientName && flowClientName === clientName)
      || (agencyId && sameId(flow.agencyId, agencyId))
      || (agencyName && flowAgencyName && flowAgencyName === agencyName);
    if (!mine) return;
    byId.set(flow.id, flow);
    uploads.push(flow);
  });
  cache = normalizeCached([...byId.values()]);
  cancelRaeHarvestDeployment();

  let uploadFailed = false;
  if (api && uploads.length) {
    for (const flow of uploads) {
      try {
        await api.saveJobFlow(flow.id, sanitizeFlow(flow));
      } catch (e) {
        uploadFailed = true;
      }
    }
  }
  if (api && !uploadFailed) {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }

  if (!(scope && scope.skipSubscribe) && api && typeof api.subscribeJobFlows === 'function') {
    if (typeof flowUnsub === 'function') flowUnsub();
    flowUnsub = api.subscribeJobFlows(scope && scope.admin ? { admin: true } : {
      clientId,
      clientName: scope && scope.clientName,
      agencyId,
      agencyName: scope && scope.agencyName,
    }, applyRemoteRows);
  }
  return cache;
}
