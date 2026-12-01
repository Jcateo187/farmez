/**
 * FarmEZ — shared client ↔ agency job request flow (localStorage)
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'farmez_job_flow';

  const DAILY_RATE_MIN = 450;
  const DAILY_RATE_MAX = 500;
  const DAILY_RATE_DEFAULT = 450;

  function clampDailyRate(rate) {
    const n = Number(rate);
    if (!Number.isFinite(n) || n < DAILY_RATE_MIN) return DAILY_RATE_DEFAULT;
    return n;
  }

  function formatDailyPeso(rate) {
    const n = Number(rate);
    if (Number.isNaN(n)) return '—';
    return `₱${n.toLocaleString('en-PH')}/day`;
  }

  function computeOfferTotal(workers, dailySalary, agencyPercent) {
    const count = Math.max(0, Number(workers) || 0);
    const salary = clampDailyRate(dailySalary);
    const pct = Math.max(0, Number(agencyPercent) || 0);
    return Math.round(count * salary * (1 + pct / 100));
  }

  const FLOW = {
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

  const CLIENT_LABELS = {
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

  const AGENCY_LABELS = {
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

  const AGENCY_FILTER_MAP = {
    new: [FLOW.REQUEST_SENT],
    pending: [FLOW.REQUEST_SENT],
    accepted: [FLOW.AGENCY_APPROVED, FLOW.OFFER_PENDING, FLOW.OFFER_CONFIRMED, FLOW.WORKERS_CONFIRMED, FLOW.CONTRACT_PENDING, FLOW.REVISION_REQUESTED, FLOW.AGREEMENT_CONFIRMED],
    rejected: [FLOW.REJECTED],
    'in progress': [FLOW.WORKERS_DEPLOYED, FLOW.JOB_IN_PROGRESS, FLOW.EXTENSION_PENDING, FLOW.CONTRACT_PENDING, FLOW.REVISION_REQUESTED, FLOW.AGREEMENT_CONFIRMED],
    completed: [FLOW.JOB_COMPLETED, FLOW.RATED_ARCHIVED, FLOW.TERMINATED],
  };

  const DECLINE_REASONS = [
    'Unavailable workers',
    'Location not covered',
    'Rate not acceptable',
    'Schedule conflict',
    'Other reason',
  ];

  const CONTRACT_TYPES = [
    'Client-Agency Agreement',
    'Agency-Worker Agreement Record',
  ];

  const AGENCY_CATALOG = [
    { id: 'ag1', name: 'GreenHarvest Labor Solutions' },
    { id: 'ag2', name: 'AgriForce Staffing Co.' },
    { id: 'ag3', name: 'FarmLink Workforce Agency' },
    { id: 'ag4', name: 'HarvestPro Agri Services' },
    { id: 'ag5', name: 'Visayas Farm Crew Network' },
  ];

  let cache = [];
  const pendingWrites = new Map();
  let flushTimer = null;
  let flowUnsub = null;

  function postingKey(flow) {
    return [
      String(flow?.clientName || flow?.clientId || '').trim().toLowerCase(),
      String(flow?.agencyName || flow?.agencyId || '').trim().toLowerCase(),
      String(flow?.jobTitle || flow?.title || '').trim().toLowerCase(),
      flow?.startDate || flow?.dateNeeded || '',
      flow?.endDate || '',
    ].join('::');
  }

  function collapseDuplicateFlows(flows) {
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

  function normalizeCached(flows) {
    const rated = (Array.isArray(flows) ? flows : []).map((f) => ({
      ...f,
      hourlyRate: clampDailyRate(f.hourlyRate),
    }));
    return collapseDuplicateFlows(rated);
  }

  function load() {
    return normalizeCached(cache);
  }

  function sanitizeFlow(flow) {
    const copy = JSON.parse(JSON.stringify(flow));
    if (copy.contract && copy.contract.fileData && String(copy.contract.fileData).length > 700000) {
      copy.contract.fileData = '';
      copy.contract.fileOmitted = true;
      copy.contract.omitReason = 'This file is too large to share. Upload a smaller PDF or image (under about 500 KB).';
    }
    return copy;
  }

  function queuePersist(flows) {
    (flows || []).forEach((flow) => {
      if (flow && flow.id) pendingWrites.set(flow.id, flow);
    });
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flushPersist, 250);
  }

  async function flushPersist() {
    const api = global.farmezAPI;
    if (!api || typeof api.saveJobFlow !== 'function') {
      flushTimer = setTimeout(flushPersist, 400);
      return;
    }
    const batch = [...pendingWrites.entries()];
    pendingWrites.clear();
    let failed = false;
    for (const [id, flow] of batch) {
      try {
        await api.saveJobFlow(id, sanitizeFlow(flow));
      } catch (e) {
        failed = true;
        console.warn('Could not save this job for the other party. Check your connection and try again.', e);
        pendingWrites.set(id, flow);
      }
    }
    if (!failed) {
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    }
  }

  function save(flows) {
    cache = normalizeCached(flows);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cache)); } catch (e) { /* quota */ }
    queuePersist(cache);
  }

  function waitForApi() {
    return new Promise((resolve) => {
      let tries = 0;
      const timer = setInterval(() => {
        tries += 1;
        if (global.farmezAPI && typeof global.farmezAPI.listJobFlows === 'function') {
          clearInterval(timer);
          resolve(global.farmezAPI);
        } else if (tries > 40) {
          clearInterval(timer);
          resolve(null);
        }
      }, 100);
    });
  }

  function messageKey(message) {
    if (!message) return '';
    if (message.id) return String(message.id);
    return `${message.time || ''}|${message.sender || ''}|${message.text || ''}`;
  }

  function mergeMessageLists(primary, extra) {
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

  function mergeAvailabilityMap(remoteMap, localMap) {
    const out = { ...(remoteMap || {}) };
    Object.entries(localMap || {}).forEach(([id, row]) => {
      if (!row) return;
      const prev = out[id];
      if (!prev || String(row.at || '') >= String(prev.at || '')) out[id] = row;
    });
    return out;
  }

  function mergeDailyLogs(left, right) {
    const map = new Map();
    [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])].forEach((item) => {
      if (!item || !item.date) return;
      const prev = map.get(item.date);
      if (!prev || String(item.at || '') >= String(prev.at || '')) map.set(item.date, { ...item });
    });
    return [...map.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function mergeWorkerTracks(remoteTracks, localTracks) {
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

  function mergeFlowRecords(remote, local) {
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

  function absorbLocalStorage() {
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

  function applyRemoteRows(rows) {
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
    global.dispatchEvent(new CustomEvent('farmez:job-flows'));
  }

  function isRaeHarvestDeployment(flow) {
    if (!flow || flow.flowStatus !== FLOW.WORKERS_DEPLOYED) return false;
    const client = String(flow.clientName || '').trim().toLowerCase();
    const agency = String(flow.agencyName || '').trim().toLowerCase();
    const title = String(flow.jobTitle || '').trim().toLowerCase();
    return (client === 'rae' || client.startsWith('rae ')) && agency === 'emman agency' && title === 'harvesting';
  }

  function releaseStoredCrew(flowId, jobId, workerIds) {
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

  function cancelRaeHarvestDeployment() {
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

  function clearRaeEmmanWorkspace() {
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

  async function hydrate(scope) {
    clearRaeEmmanWorkspace();
    const api = await waitForApi();
    const clientId = scope && scope.clientId ? String(scope.clientId) : '';
    const clientName = scope && scope.clientName ? String(scope.clientName).trim().toLowerCase() : '';
    const agencyId = scope && scope.agencyId ? String(scope.agencyId) : '';
    const agencyName = scope && scope.agencyName ? String(scope.agencyName).trim().toLowerCase() : '';
    let remote = [];
    if (api) {
      try {
        remote = await api.listJobFlows(scope && scope.admin ? { admin: true } : { clientId, clientName: scope && scope.clientName, agencyId, agencyName: scope && scope.agencyName }) || [];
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

    if (api && typeof api.subscribeJobFlows === 'function') {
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

  function chatKey(jobId, agencyId) {
    return `${jobId}::${agencyId}`;
  }

  function flowId(jobId, agencyId) {
    return `flow_${jobId}_${agencyId}`;
  }

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getClientLabel(flowStatus) {
    return CLIENT_LABELS[flowStatus] || flowStatus;
  }

  function getAgencyLabel(flowStatus, underReview) {
    if (flowStatus === FLOW.REQUEST_SENT && underReview) return 'Under Review';
    if (flowStatus === FLOW.CONTRACT_PENDING) return 'Ready to Deploy';
    if (flowStatus === FLOW.AGREEMENT_CONFIRMED) return 'Ready to Deploy';
    return AGENCY_LABELS[flowStatus] || flowStatus;
  }

  function resolveAgencyCatalogId(agencyName, sessionId) {
    if (sessionId && AGENCY_CATALOG.some((a) => a.id === String(sessionId))) return String(sessionId);
    const name = String(agencyName || '').trim().toLowerCase();
    const hit = AGENCY_CATALOG.find((a) => a.name.toLowerCase() === name);
    if (hit) return hit.id;
    return sessionId ? String(sessionId) : null;
  }

  function sameId(a, b) {
    return String(a == null ? '' : a) === String(b == null ? '' : b);
  }

  const placeCityCache = Object.create(null);

  function locationLooksLikeCoords(text) {
    return /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(String(text || '').trim());
  }

  function coordsFromRecord(record) {
    const lat = Number(record?.latitude ?? record?.lat);
    const lng = Number(record?.longitude ?? record?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
      return { lat, lng };
    }
    const text = String(record?.location || '').trim();
    const match = text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (!match) return null;
    const parsedLat = Number(match[1]);
    const parsedLng = Number(match[2]);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return null;
    if (Math.abs(parsedLat) > 90 || Math.abs(parsedLng) > 180) return null;
    return { lat: parsedLat, lng: parsedLng };
  }

  function peekCity(lat, lng) {
    return placeCityCache[`${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`] || '';
  }

  async function cityForCoordinates(lat, lng) {
    const key = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
    if (placeCityCache[key]) return placeCityCache[key];
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
      if (!res.ok) return '';
      const data = await res.json();
      const address = data.address || {};
      const city = address.city || address.town || address.municipality || address.village || address.county || '';
      if (city) placeCityCache[key] = city;
      return city;
    } catch (e) {
      return '';
    }
  }

  function getFlow(jobId, agencyId) {
    return load().find((f) => sameId(f.jobId, jobId) && sameId(f.agencyId, agencyId)) || null;
  }

  function getFlowById(id) {
    return load().find((f) => sameId(f.id, id) || sameId(f.jobId, id)) || null;
  }

  function legacyAgencyStatusToFlow(status) {
    const map = {
      'New Request': FLOW.REQUEST_SENT,
      'Under Review': FLOW.REQUEST_SENT,
      Accepted: FLOW.AGENCY_APPROVED,
      'Pending Contract': FLOW.AGENCY_APPROVED,
      'Contract Uploaded': FLOW.CONTRACT_PENDING,
      'Waiting for Client Confirmation': FLOW.CONTRACT_PENDING,
      'Revision Requested': FLOW.REVISION_REQUESTED,
      'Agreement Confirmed': FLOW.AGREEMENT_CONFIRMED,
      'Deploy Workers': FLOW.AGREEMENT_CONFIRMED,
      'Workers Deployed': FLOW.WORKERS_DEPLOYED,
      'Job In Progress': FLOW.JOB_IN_PROGRESS,
      'In Progress': FLOW.JOB_IN_PROGRESS,
      Active: FLOW.JOB_IN_PROGRESS,
      Completed: FLOW.JOB_COMPLETED,
      Declined: FLOW.REJECTED,
      Rejected: FLOW.REJECTED,
    };
    return map[status] || FLOW.REQUEST_SENT;
  }

  function createFlowFromLegacyRequest(legacy, agencyId, agencyName) {
    const jobId = legacy.jobId || legacy.id;
    const existing = getFlow(jobId, agencyId) || getFlowById(legacy.id);
    if (existing) return existing;

    const flowStatus = legacy.flowStatus || legacyAgencyStatusToFlow(legacy.status);
    const record = {
      id: flowId(jobId, agencyId),
      jobId,
      agencyId: String(agencyId),
      agencyName: agencyName || legacy.agencyName || 'Agency',
      clientId: legacy.clientId || null,
      clientName: legacy.clientName || 'Client',
      flowStatus,
      underReview: legacy.status === 'Under Review' || !!legacy.underReview,
      declineReason: legacy.declineReason || null,
      jobTitle: legacy.jobTitle || legacy.title || 'Job Request',
      workType: legacy.workType || 'General',
      farmCategory: legacy.farmCategory || legacy.workType || 'General Agriculture',
      skills: legacy.skills || [],
      location: legacy.location || '',
      farmSites: Array.isArray(legacy.farmSites) ? legacy.farmSites : (Array.isArray(legacy.farm_sites) ? legacy.farm_sites : []),
      workerDistributionMode: legacy.workerDistributionMode || legacy.worker_distribution_mode || 'per_farm_quota',
      workersNeeded: legacy.workersNeeded || 1,
      startDate: legacy.startDate || legacy.dateNeeded || '',
      endDate: legacy.endDate || '',
      durationWeeks: legacy.durationWeeks || 1,
      hourlyRate: clampDailyRate(legacy.hourlyRate),
      notes: legacy.notes || '',
      dateNeeded: legacy.dateNeeded || legacy.startDate || '',
      contract: legacy.contract || null,
      deployment: legacy.deployment || {
        workersAssigned: legacy.workersAssigned || 0,
        workerIds: [],
        startDate: legacy.dateNeeded || legacy.startDate || '',
        endDate: legacy.endDate || '',
        status: flowStatus === FLOW.JOB_IN_PROGRESS ? 'in_progress' : 'not_assigned',
        agencyContactPerson: '',
        agencyContactPhone: '',
      },
      messages: legacy.messages || [{
        id: uid('msg'),
        sender: 'system',
        text: `[Request ${jobId}] Job: ${legacy.jobTitle || legacy.title} — use this thread for schedule, rate, and agreement details.`,
        time: new Date().toISOString(),
      }],
      rating: legacy.rating || null,
      clientMessage: legacy.clientMessage || null,
      updatedAt: new Date().toISOString(),
    };
    return upsertFlow(record);
  }

  function upsertFlow(record) {
    const flows = load();
    const idx = flows.findIndex((f) => f.id === record.id);
    record.updatedAt = new Date().toISOString();
    if (idx >= 0) flows[idx] = record;
    else flows.unshift(record);
    save(flows);
    return record;
  }

  function createFlowFromJob(job, agency, clientInfo) {
    const agencyId = String(agency.id);
    const existing = getFlow(job.id, agencyId);
    if (existing) return existing;

    const client = clientInfo || {};
    const record = {
      id: flowId(job.id, agencyId),
      jobId: job.id,
      agencyId,
      agencyName: agency.name || agency.agencyName || 'Agency',
      clientId: client.id || null,
      clientName: client.name || client.fullName || 'Client',
      flowStatus: FLOW.REQUEST_SENT,
      underReview: false,
      declineReason: null,
      jobTitle: job.title,
      workType: job.workType,
      farmCategory: job.farmCategory || 'General Agriculture',
      skills: job.skills || [],
      experienceYears: Number(job.experienceYears) || 0,
      location: job.location,
      farmSites: Array.isArray(job.farmSites) ? job.farmSites : (Array.isArray(job.farm_sites) ? job.farm_sites : []),
      workerDistributionMode: job.workerDistributionMode || job.worker_distribution_mode || 'per_farm_quota',
      workersNeeded: job.workersNeeded || 1,
      startDate: job.startDate || job.dateNeeded || '',
      endDate: job.endDate || '',
      startTime: job.startTime || '',
      endTime: job.endTime || '',
      durationWeeks: job.durationWeeks || (job.startDate && job.endDate
        ? Math.max(1, Math.ceil(((new Date(job.endDate) - new Date(job.startDate)) / 86400000 + 1) / 7))
        : 1),
      hourlyRate: clampDailyRate(job.hourlyRate || job.dailyRate),
      notes: job.notes || '',
      dateNeeded: job.startDate || job.dateNeeded || '',
      contract: null,
      deployment: {
        workersAssigned: 0,
        workerIds: [],
        startDate: job.startDate || '',
        endDate: job.endDate || '',
        status: 'not_assigned',
        agencyContactPerson: '',
        agencyContactPhone: '',
      },
      messages: [],
      rating: null,
      clientMessage: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    record.messages.push({
      id: uid('msg'),
      sender: 'system',
      text: `[Request ${record.id}] Job: ${record.jobTitle} — use this thread for schedule, rate, and agreement details.`,
      time: new Date().toISOString(),
    });

    return upsertFlow(record);
  }

  function setFlowStatus(record, status, extra) {
    record.flowStatus = status;
    if (extra) Object.assign(record, extra);
    return upsertFlow(record);
  }

  function addMessage(record, sender, text) {
    const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
    if (!latest) return record;
    if (!latest.messages) latest.messages = [];
    latest.messages = mergeMessageLists(latest.messages, record && record.messages);
    latest.messages.push({ id: uid('msg'), sender, text, time: new Date().toISOString() });
    return upsertFlow(latest);
  }

  function removeMessage(record, key) {
    const id = String(key || '');
    const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
    if (!latest || !id) return latest;
    latest.deletedMessageIds = [...new Set([...(latest.deletedMessageIds || []).map(String), id])];
    latest.messages = (latest.messages || []).filter((message) => messageKey(message) !== id);
    return upsertFlow(latest);
  }

  function clearMessages(record) {
    const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
    if (!latest) return latest;
    const removed = (latest.messages || []).map((message) => messageKey(message)).filter(Boolean);
    latest.deletedMessageIds = [...new Set([...(latest.deletedMessageIds || []).map(String), ...removed])];
    latest.messages = [];
    return upsertFlow(latest);
  }

  function syncClientJob(job, flow) {
    if (!job || !flow) return job;
    job.status = getClientLabel(flow.flowStatus);
    job.agencyId = flow.agencyId;
    job.agencyName = flow.agencyName;
    if (flow.clientMessage) job.clientMessage = flow.clientMessage;
    job.proposedWorkersNeeded = flow.proposedWorkersNeeded || null;
    job.workersNeeded = flow.workersNeeded || job.workersNeeded;
    if (flow.experienceYears != null) job.experienceYears = Number(flow.experienceYears) || 0;
    if (flow.hourlyRate) job.hourlyRate = Number(flow.hourlyRate);
    if (flow.workType) job.workType = flow.workType;
    if (Array.isArray(flow.skills) && flow.skills.length) job.skills = flow.skills;
    if (Array.isArray(flow.farmSites) && flow.farmSites.length) job.farmSites = flow.farmSites;
    if (flow.workerDistributionMode) job.workerDistributionMode = flow.workerDistributionMode;
    if (flow.endDate) job.endDate = flow.endDate;
    if (flow.startTime) job.startTime = flow.startTime;
    if (flow.endTime) job.endTime = flow.endTime;

    if (flow.flowStatus === FLOW.REJECTED) {
      job.clientMessage = flow.clientMessage || 'Agency declined your request. You may select another matched agency.';
    }

    const dep = flow.deployment || {};
    job.offer = flow.offer || null;
    const assigned = Math.max(Number(dep.workersAssigned) || 0, (dep.workerIds || []).length);
    job.workersAssigned = assigned;
    if (dep.status === 'scheduled' || dep.status === 'deployed' || dep.status === 'in_progress' || flow.flowStatus === FLOW.WORKERS_DEPLOYED || flow.flowStatus === FLOW.JOB_IN_PROGRESS) {
      job.deploymentStatus = assigned
        ? `${assigned} worker(s) deployed`
        : 'No workers saved on this job yet';
    } else if (dep.status === 'not_assigned' || flow.flowStatus === FLOW.WORKERS_CONFIRMED || flow.flowStatus === FLOW.OFFER_CONFIRMED) {
      job.deploymentStatus = 'Not yet deployed';
    } else if (flow.flowStatus === FLOW.AGREEMENT_CONFIRMED) {
      job.deploymentStatus = 'Awaiting worker deployment';
    } else if (flow.flowStatus === FLOW.REQUEST_SENT) {
      job.deploymentStatus = 'Awaiting agency response';
    } else {
      job.deploymentStatus = job.deploymentStatus || `${job.workersAssigned || 0}/${job.workersNeeded} workers`;
    }

    job.deploymentDetails = {
      workersAssigned: dep.workersAssigned || 0,
      deploymentStatus: dep.status || 'not_assigned',
      expectedStartDate: dep.startDate || job.startDate,
      expectedEndDate: dep.endDate || job.endDate || '',
      durationWeeks: job.durationWeeks,
      agencyContactPerson: dep.agencyContactPerson || flow.agencyName,
      agencyContactPhone: dep.agencyContactPhone || '',
      agencyOfficeAddress: dep.agencyOfficeAddress || '',
      agencyPayoutNotes: dep.agencyPayoutNotes || '',
      workerTracks: Array.isArray(dep.workerTracks) ? dep.workerTracks : [],
      siteAssignments: Array.isArray(dep.siteAssignments) ? dep.siteAssignments : [],
      farmSites: Array.isArray(flow.farmSites) ? flow.farmSites : (Array.isArray(job.farmSites) ? job.farmSites : []),
    };

    return job;
  }

  function flowToAgencyRequest(flow) {
    return {
      id: flow.id,
      flowId: flow.id,
      jobId: flow.jobId,
      clientId: flow.clientId || null,
      clientName: flow.clientName,
      clientPhone: flow.clientPhone || '',
      clientEmail: flow.clientEmail || '',
      clientFarmName: flow.clientFarmName || '',
      jobTitle: flow.jobTitle,
      workType: flow.workType,
      farmCategory: flow.farmCategory,
      skills: flow.skills || [],
      experienceYears: Number(flow.experienceYears) || 0,
      location: flow.location,
      farmSites: Array.isArray(flow.farmSites) ? flow.farmSites : [],
      workerDistributionMode: flow.workerDistributionMode || 'per_farm_quota',
      workersNeeded: flow.workersNeeded,
      hourlyRate: flow.hourlyRate,
      dateNeeded: flow.dateNeeded || flow.startDate,
      startDate: flow.startDate || flow.dateNeeded || '',
      endDate: flow.endDate || flow.deployment?.endDate || '',
      startTime: flow.startTime || '',
      endTime: flow.endTime || '',
      receivedAt: flow.createdAt || flow.updatedAt || '',
      durationWeeks: flow.durationWeeks,
      status: getAgencyLabel(flow.flowStatus, flow.underReview),
      flowStatus: flow.flowStatus,
      underReview: !!flow.underReview,
      notes: flow.notes,
      declineReason: flow.declineReason,
      contract: flow.contract,
      deployment: flow.deployment,
      proposedWorkersNeeded: flow.proposedWorkersNeeded,
      proposedWorkersReason: flow.proposedWorkersReason,
      extension: flow.extension,
      offer: flow.offer || null,
    };
  }

  function unifyClientIdsByName(flows) {
    const canonical = new Map();
    flows.forEach((flow) => {
      const name = String(flow.clientName || '').trim().toLowerCase();
      const id = String(flow.clientId || '');
      if (name && /^\d+$/.test(id) && !canonical.has(name)) canonical.set(name, id);
    });
    flows.forEach((flow) => {
      const name = String(flow.clientName || '').trim().toLowerCase();
      const id = canonical.get(name);
      const current = String(flow.clientId || '');
      if (!id || sameId(current, id) || /^\d+$/.test(current)) return;
      flow.clientId = id;
      upsertFlow(flow);
    });
    return flows;
  }

  function getFlowsForAgency(agencyName, sessionId) {
    const sid = sessionId ? String(sessionId) : '';
    const nameLower = String(agencyName || '').trim().toLowerCase();
    return unifyClientIdsByName(load().filter((f) => {
      if (!f) return false;
      const sameName = nameLower && String(f.agencyName || '').trim().toLowerCase() === nameLower;
      if (sid && sameId(f.agencyId, sid)) return true;
      if (sameName && (!sid || !f.agencyId || sameId(f.agencyId, sid))) return true;
      if (sameName && sid) return true;
      return false;
    }).map((f) => {
      if (sid && (f.agencyId == null || f.agencyId === '' || !sameId(f.agencyId, sid)) && nameLower && String(f.agencyName || '').trim().toLowerCase() === nameLower) {
        f.agencyId = sid;
        upsertFlow(f);
      }
      return f;
    }));
  }

  function getFlowsForClient(clientId, clientName) {
    const flows = load();
    const name = String(clientName || '').trim().toLowerCase();
    if (!clientId && !name) return [];
    return flows.filter((f) => {
      if (!f) return false;
      if (clientId && f.clientId != null && f.clientId !== '' && sameId(f.clientId, clientId)) return true;
      return name && String(f.clientName || '').trim().toLowerCase() === name;
    }).map((f) => {
      if (clientId && (f.clientId == null || f.clientId === '')) {
        f.clientId = String(clientId);
        upsertFlow(f);
      }
      return f;
    });
  }

  function approveRequest(record) {
    setFlowStatus(record, FLOW.AGENCY_APPROVED, {
      acceptedAt: new Date().toISOString(),
      clientMessage: 'Agency accepted your request. Visit the agency office (walk-in) to sign the contract if you agree with the deal.',
    });
    addMessage(record, 'system', 'Agency accepted this job request. Client notified to walk in and sign the contract; agency will upload the notarized contract next.');
    return record;
  }

  function confirmClientApproval(record) {
    if (!record || record.flowStatus !== FLOW.AGENCY_APPROVED) {
      throw new Error('The agency has not approved this request yet.');
    }
    setFlowStatus(record, FLOW.OFFER_CONFIRMED, {
      clientMessage: 'You confirmed this agency. They can deploy workers. Sign the paperwork face to face, then upload the signed scan in Contract Vault.',
    });
    addMessage(record, 'system', 'Client confirmed the agency. The agency can deploy workers. Upload the signed contract scan in Contract Vault after in-person signing.');
    return record;
  }

  function markWaiting(record) {
    record.underReview = true;
    setFlowStatus(record, FLOW.WAITING, { underReview: true });
    record.clientMessage = 'The agency is still deciding on this request.';
    addMessage(record, 'system', 'Agency marked this request as waiting.');
    return record;
  }

  function submitOffer(record, payload) {
    const workers = Math.max(1, parseInt(payload?.availableWorkers, 10) || 0);
    const salaryRaw = Number(payload?.workerDailySalary);
    if (!Number.isFinite(salaryRaw) || salaryRaw < DAILY_RATE_MIN) {
      throw new Error(`Worker daily salary has to be at least ₱${DAILY_RATE_MIN}. There is no maximum.`);
    }
    const salary = clampDailyRate(salaryRaw);
    const total = computeOfferTotal(workers, salary, 0);
    record.offer = {
      availableWorkers: workers,
      workerDailySalary: salary,
      agencyPercent: 0,
      total,
      notes: String(payload?.notes || '').trim(),
      submittedAt: new Date().toISOString(),
    };
    record.hourlyRate = salary;
    setFlowStatus(record, FLOW.OFFER_PENDING);
    record.clientMessage = 'The agency submitted an offer. Confirm it to continue.';
    addMessage(record, 'system', `Offer submitted: ${workers} worker(s) at ${formatDailyPeso(salary)}, total ₱${total.toLocaleString('en-PH')}/day.`);
    return record;
  }

  function confirmClientOffer(record) {
    if (!record || record.flowStatus !== FLOW.OFFER_PENDING || !record.offer) {
      throw new Error('There is no pending offer to confirm.');
    }
    setFlowStatus(record, FLOW.OFFER_CONFIRMED);
    record.clientMessage = 'You confirmed the agency offer. The agency will review and assign workers.';
    const pay = record.clientPayment;
    const payNote = pay
      ? ` Payment choice: ${pay.methodLabel}. Client pays ₱${Number(pay.total || 0).toLocaleString('en-PH')} (wages ₱${Number(pay.wages || 0).toLocaleString('en-PH')}, FarmEZ fee ₱${Number(pay.fee || 0).toLocaleString('en-PH')}).`
      : '';
    addMessage(record, 'system', `Client confirmed the agency offer.${payNote}`);
    return record;
  }

  function confirmWorkersAvailable(record) {
    if (!record || (record.flowStatus !== FLOW.OFFER_CONFIRMED && record.flowStatus !== FLOW.WORKERS_CONFIRMED)) {
      throw new Error('The client must confirm the offer before workers can be confirmed.');
    }
    setFlowStatus(record, FLOW.WORKERS_CONFIRMED);
    addMessage(record, 'system', 'Agency confirmed workers are available for this job.');
    record.clientMessage = 'The agency confirmed workers are available and will assign them next.';
    return record;
  }

  function contractUploadAllowed(record) {
    if (!record) return false;
    return [
      FLOW.AGENCY_APPROVED,
      FLOW.OFFER_CONFIRMED,
      FLOW.WORKERS_CONFIRMED,
      FLOW.CONTRACT_PENDING,
      FLOW.REVISION_REQUESTED,
      FLOW.AGREEMENT_CONFIRMED,
      FLOW.WORKERS_DEPLOYED,
      FLOW.JOB_IN_PROGRESS,
      FLOW.EXTENSION_PENDING,
      FLOW.JOB_COMPLETED,
      FLOW.RATED_ARCHIVED,
    ].includes(record.flowStatus);
  }

  function hasNotarizedContract(record) {
    return Boolean(record?.contract?.fileName);
  }

  function canDeployWorkers(record) {
    if (!record) return false;
    if (!hasNotarizedContract(record)) return false;
    return [
      FLOW.AGENCY_APPROVED,
      FLOW.OFFER_CONFIRMED,
      FLOW.WORKERS_CONFIRMED,
      FLOW.CONTRACT_PENDING,
      FLOW.REVISION_REQUESTED,
      FLOW.AGREEMENT_CONFIRMED,
    ].includes(record.flowStatus);
  }

  function declineRequest(record, reason) {
    record.declineReason = reason;
    record.clientMessage = 'Agency declined your request. You may select another matched agency.';
    setFlowStatus(record, FLOW.REJECTED, { declineReason: reason, clientMessage: record.clientMessage });
    addMessage(record, 'system', `Agency declined request. Reason: ${reason}`);
    return record;
  }

  function uploadContract(record, payload) {
    if (!contractUploadAllowed(record)) {
      throw new Error('Approve the request first, then upload the signed contract scan after face-to-face signing.');
    }
    const fileName = String(payload?.fileName || '').trim();
    const fileData = String(payload?.fileData || '');
    if (!fileName || !fileData.startsWith('data:')) {
      throw new Error('Choose a signed contract photo or PDF to upload.');
    }
    const party = payload?.uploadedBy === 'client' ? 'client' : 'agency';
    const uploadedDate = new Date().toISOString();
    const priorUploads = Array.isArray(record.contract?.uploads) ? record.contract.uploads.slice() : [];
    if (record.contract?.fileName && record.contract?.fileData) {
      priorUploads.push({
        party: record.contract.uploadedBy || 'agency',
        fileName: record.contract.fileName,
        fileData: record.contract.fileData,
        mimeType: record.contract.mimeType || '',
        notes: record.contract.notes || '',
        uploadedDate: record.contract.uploadedDate || '',
      });
    }
    record.contract = {
      id: record.contract?.id || uid('ctr'),
      jobId: record.jobId,
      jobTitle: record.jobTitle,
      agencyId: record.agencyId,
      agencyName: record.agencyName,
      fileName,
      fileData,
      mimeType: payload.mimeType || '',
      contractType: payload.contractType || CONTRACT_TYPES[0],
      notes: payload.notes || '',
      notarized: payload.notarized !== false,
      uploadedDate,
      uploadedBy: party,
      status: party === 'agency' ? 'Notarized contract on file' : 'Signed scan on file',
      uploads: priorUploads.slice(-8),
      eSign: {},
    };
    const advanceToDeploy = party === 'agency' && [
      FLOW.AGENCY_APPROVED,
      FLOW.OFFER_CONFIRMED,
      FLOW.WORKERS_CONFIRMED,
      FLOW.CONTRACT_PENDING,
      FLOW.REVISION_REQUESTED,
    ].includes(record.flowStatus);
    if (advanceToDeploy) {
      record.flowStatus = FLOW.AGREEMENT_CONFIRMED;
    }
    record.clientMessage = party === 'client'
      ? 'You uploaded a signed contract copy in Contract Vault.'
      : 'Notarized contract uploaded by the agency. Worker deployment is now unlocked.';
    upsertFlow(record);
    return addMessage(
      record,
      'system',
      `${party === 'client' ? 'Client' : 'Agency'} uploaded the notarized contract (${record.contract.contractType}). Worker deployment can now proceed.`
    );
  }

  function contractFileHtml(contract) {
    const file = contract?.fileData ? contract : contract?.contract;
    if (!file?.fileData) return '';
    const src = String(file.fileData);
    if (src.startsWith('data:image/')) {
      return `<img src="${src}" alt="" style="max-width:100%;max-height:280px;border-radius:8px;margin-top:8px;">`;
    }
    if (src.startsWith('data:application/pdf') || String(file.mimeType || '').includes('pdf')) {
      return `<iframe src="${src}" title="Agreement" style="width:100%;height:280px;border:1px solid #d7ebda;border-radius:8px;margin-top:8px;"></iframe>`;
    }
    return '';
  }

  function downloadContractFile(contract) {
    const file = contract?.fileData ? contract : contract?.contract;
    if (!file?.fileData || typeof document === 'undefined') return false;
    const link = document.createElement('a');
    link.href = file.fileData;
    link.download = file.fileName || 'agreement';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  function requestRevision(record) {
    if (record.contract) record.contract.status = 'Revision Requested';
    const keepWorkerStep = [
      FLOW.OFFER_CONFIRMED,
      FLOW.WORKERS_CONFIRMED,
      FLOW.AGENCY_APPROVED,
      FLOW.WORKERS_DEPLOYED,
      FLOW.JOB_IN_PROGRESS,
    ].includes(record.flowStatus);
    if (!keepWorkerStep) setFlowStatus(record, FLOW.REVISION_REQUESTED);
    else upsertFlow(record);
    addMessage(record, 'system', 'Client requested contract revision.');
    return record;
  }

  function signContract() {
    throw new Error('E-sign is disabled. Sign the contract face to face, then upload a photo or scan in Contract Vault.');
  }

  function bothPartiesSigned(record) {
    return !!(record?.contract?.fileName);
  }

  function finalizeIfFullySigned(record) {
    if (record?.contract?.fileName) record.contract.status = 'Signed scan on file';
    return upsertFlow(record);
  }

  function confirmAgreement() {
    throw new Error('E-sign is disabled. Sign face to face with the agency, then upload the signed scan in Contract Vault.');
  }

  function canTerminateArrangement(record) {
    if (!record) return false;
    return [
      FLOW.WAITING,
      FLOW.OFFER_PENDING,
      FLOW.OFFER_CONFIRMED,
      FLOW.WORKERS_CONFIRMED,
      FLOW.AGENCY_APPROVED,
      FLOW.CONTRACT_PENDING,
      FLOW.REVISION_REQUESTED,
      FLOW.AGREEMENT_CONFIRMED,
      FLOW.WORKERS_DEPLOYED,
      FLOW.JOB_IN_PROGRESS,
      FLOW.EXTENSION_PENDING,
    ].includes(record.flowStatus);
  }

  function adminContractStatus(record) {
    if (!record) return 'No partnership record';
    if (record.flowStatus === FLOW.TERMINATED) return record.contract?.status || 'Ended';
    if (!record.contract) return 'No agreement on file';
    return record.contract.status || 'On file';
  }

  function terminateArrangement(record, payload) {
    if (!canTerminateArrangement(record)) {
      throw new Error('This arrangement cannot be ended in its current status.');
    }
    const by = payload?.by === 'agency' ? 'agency' : 'client';
    const reason = String(payload?.reason || 'Ended by the parties').trim();
    record.terminatedBy = by;
    record.terminatedReason = reason;
    record.terminatedAt = new Date().toISOString();
    if (record.contract) record.contract.status = 'Ended';
    if (record.deployment) record.deployment.status = 'released';
    record.clientMessage = `This arrangement was ended by the ${by}. FarmEZ did not decide who was at fault.`;
    setFlowStatus(record, FLOW.TERMINATED, {
      terminatedBy: by,
      terminatedReason: reason,
      clientMessage: record.clientMessage,
    });
    addMessage(record, 'system', `Partnership ended by ${by}. ${reason ? 'Note: ' + reason : 'No additional note.'} FarmEZ did not investigate fault.`);
    return record;
  }

  function proposeWorkerCount(record, payload) {
    const count = Math.max(1, parseInt(payload?.count, 10) || 0);
    record.proposedWorkersNeeded = count;
    record.proposedWorkersReason = String(payload?.reason || '').trim();
    record.proposedWorkersAt = new Date().toISOString();
    addMessage(
      record,
      'agency',
      `Proposed worker count: ${count} (client asked for ${record.workersNeeded}). ${record.proposedWorkersReason || 'Based on the workload and timeframe.'}`
    );
    record.clientMessage = `The agency proposed ${count} workers instead of ${record.workersNeeded}. Reply in chat to accept or keep your original number.`;
    return upsertFlow(record);
  }

  function acceptProposedWorkerCount(record) {
    if (!record.proposedWorkersNeeded) return record;
    record.workersNeeded = record.proposedWorkersNeeded;
    addMessage(record, 'client', `Accepted proposed worker count: ${record.workersNeeded}.`);
    record.clientMessage = `Worker count updated to ${record.workersNeeded}.`;
    return upsertFlow(record);
  }

  function datesOverlap(startA, endA, startB, endB) {
    if (!startA || !endA || !startB || !endB) return false;
    const a1 = new Date(startA).getTime();
    const a2 = new Date(endA).getTime();
    const b1 = new Date(startB).getTime();
    const b2 = new Date(endB).getTime();
    if (Number.isNaN(a1) || Number.isNaN(a2) || Number.isNaN(b1) || Number.isNaN(b2)) return false;
    return a1 <= b2 && b1 <= a2;
  }

  function findWorkerScheduleConflicts(allFlows, workerIds, startDate, endDate, exceptFlowId) {
    const hits = [];
    const want = new Set(workerIds || []);
    if (!want.size) return hits;
    const busy = [
      FLOW.WORKERS_DEPLOYED,
      FLOW.JOB_IN_PROGRESS,
      FLOW.EXTENSION_PENDING,
      FLOW.AGREEMENT_CONFIRMED,
    ];
    (allFlows || []).forEach((f) => {
      if (!f || f.id === exceptFlowId) return;
      if (!busy.includes(f.flowStatus)) return;
      const assigned = f.deployment?.workerIds || [];
      const overlapIds = assigned.filter((id) => want.has(id));
      if (!overlapIds.length) return;
      const fs = f.deployment?.startDate || f.startDate;
      let fe = f.deployment?.endDate || f.endDate;
      if (f.extension?.status === 'pending' && f.extension.newEndDate) fe = f.extension.newEndDate;
      if (!datesOverlap(startDate, endDate, fs, fe)) return;
      overlapIds.forEach((wid) => {
        hits.push({
          workerId: wid,
          otherJobTitle: f.jobTitle,
          otherClient: f.clientName,
          otherFlowId: f.id,
          otherStart: fs,
          otherEnd: fe,
        });
      });
    });
    return hits;
  }

  function requestExtension(record, payload) {
    const newEndDate = payload?.newEndDate;
    if (!newEndDate) throw new Error('Choose a new end date.');
    if (record.endDate && new Date(newEndDate) < new Date(record.endDate)) {
      throw new Error('Extension end date must be after the current end date.');
    }
    record.extension = {
      previousEndDate: record.endDate || record.deployment?.endDate || '',
      newEndDate,
      reason: String(payload?.reason || '').trim(),
      requestedBy: payload?.by === 'agency' ? 'agency' : 'client',
      status: 'pending',
      requestedAt: new Date().toISOString(),
    };
    const prev = record.flowStatus;
    record.preExtensionStatus = prev;
    setFlowStatus(record, FLOW.EXTENSION_PENDING);
    addMessage(
      record,
      'system',
      `${record.extension.requestedBy} requested an extension to ${newEndDate}. ${record.extension.reason || ''} The other party must confirm. Check worker schedules before agreeing.`
    );
    record.clientMessage = 'A job extension is waiting for both parties to confirm.';
    return record;
  }

  function confirmExtension(record, payload) {
    if (!record.extension || record.extension.status !== 'pending') {
      throw new Error('No pending extension to confirm.');
    }
    record.endDate = record.extension.newEndDate;
    if (record.deployment) record.deployment.endDate = record.extension.newEndDate;
    record.extension.status = 'accepted';
    record.extension.confirmedBy = payload?.by || 'party';
    record.extension.confirmedAt = new Date().toISOString();
    const back = record.preExtensionStatus && record.preExtensionStatus !== FLOW.EXTENSION_PENDING
      ? record.preExtensionStatus
      : FLOW.JOB_IN_PROGRESS;
    setFlowStatus(record, back);
    addMessage(record, 'system', `Extension accepted. New end date: ${record.endDate}.`);
    record.clientMessage = `Job end date extended to ${record.endDate}.`;
    return record;
  }

  function declineExtension(record) {
    if (record.extension) record.extension.status = 'declined';
    const back = record.preExtensionStatus || FLOW.JOB_IN_PROGRESS;
    setFlowStatus(record, back);
    addMessage(record, 'system', 'Extension was declined. Original end date still applies.');
    return record;
  }

  function deployWorkers(record, payload) {
    const workerIds = payload.workerIds || [];
    const siteAssignments = Array.isArray(payload.siteAssignments) ? payload.siteAssignments : [];
    const workerTracks = Array.isArray(payload.workerTracks) && payload.workerTracks.length
      ? payload.workerTracks
      : workerIds.map((id) => ({
        workerId: id,
        name: String(id),
        status: 'Scheduled',
        note: '',
        siteId: null,
        updatedAt: new Date().toISOString(),
      }));
    record.deployment = {
      workersAssigned: payload.workersAssigned || 0,
      workerIds,
      siteAssignments,
      startDate: payload.startDate || record.startDate,
      endDate: payload.endDate || '',
      status: payload.scheduledOnly ? 'scheduled' : 'deployed',
      agencyContactPerson: payload.agencyContactPerson || '',
      agencyContactPhone: payload.agencyContactPhone || '',
      agencyOfficeAddress: payload.agencyOfficeAddress || '',
      agencyPayoutNotes: payload.agencyPayoutNotes || '',
      workerTracks,
    };
    setFlowStatus(record, FLOW.WORKERS_DEPLOYED);
    record.clientMessage = 'Workers have been assigned to your request. Please check the deployment details for the scheduled date, number of workers, and agency contact information.';
    addMessage(record, 'system', `${record.deployment.workersAssigned} worker(s) assigned to this job.`);
    return record;
  }

  function updateJobStatus(record, status) {
    if (status === 'job_in_progress') {
      const crew = (record.deployment?.workerIds || []).length || (record.deployment?.workerTracks || []).length;
      if (!record.contract && !crew) throw new Error('Deploy workers or upload the contract before marking the job active.');
      setFlowStatus(record, FLOW.JOB_IN_PROGRESS);
      if (record.deployment) record.deployment.status = 'in_progress';
    } else if (status === 'job_completed') {
      setFlowStatus(record, FLOW.JOB_COMPLETED);
      if (record.deployment) {
        record.deployment.status = 'completed';
        const tracks = Array.isArray(record.deployment.workerTracks) ? record.deployment.workerTracks : [];
        const ids = Array.isArray(record.deployment.workerIds) ? record.deployment.workerIds : [];
        const byId = new Map(tracks.map((row) => [String(row.workerId), row]));
        ids.forEach((id) => {
          if (id == null || id === '' || byId.has(String(id))) return;
          byId.set(String(id), { workerId: id, name: String(id), status: 'Finished', note: '', dailyLog: [] });
        });
        record.deployment.workerTracks = [...byId.values()].map((row) => ({
          ...row,
          progress: 100,
          status: String(row.status || '').toLowerCase() === 'unavailable' ? row.status : 'Finished',
        }));
      }
    } else if (status === 'deployment_scheduled') {
      if (record.deployment) record.deployment.status = 'scheduled';
      setFlowStatus(record, FLOW.WORKERS_DEPLOYED);
    }
    return upsertFlow(record);
  }

  const SERVICE_FEE_RATE = 0.10;
  const PAY_METHOD_LABELS = {
    external_transfer: 'External transfer (app / bank)',
    pay_in_person: 'Pay at agency (in person)',
    // Legacy labels kept for older settlement records
    gcash: 'GCash',
    maya: 'Maya',
    cash: 'Cash',
    bank: 'Bank transfer',
    bdo: 'BDO',
    bpi: 'BPI',
    pnb: 'PNB',
    metrobank: 'Metrobank',
  };

  /** FarmEZ receives the full payment; fee is kept and agency net is released after verification. */
  const FARMEZ_PAYMENT_DETAILS = {
    accountName: 'FarmEZ Platform',
    gcashName: 'FarmEZ Payments',
    gcashNumber: '0917 000 0000',
    bankName: 'BDO',
    bankAccountName: 'FarmEZ Inc.',
    bankAccountNumber: '0012 3456 7890',
    instructions: 'Pay the full amount to FarmEZ using your own GCash, Maya, or bank app. Do not use in-app checkout — copy these details in your external app. After you pay, upload a photo or screenshot of the receipt with the transaction reference.',
  };

  function settlementDayCount(record) {
    const start = new Date(record?.deployment?.startDate || record?.startDate || record?.dateNeeded || '');
    const end = new Date(record?.deployment?.endDate || record?.endDate || '');
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
    return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  }

  function settlementQuote(record) {
    const offer = record?.offer || {};
    const crew = Array.isArray(record?.deployment?.workerIds)
      ? record.deployment.workerIds.filter((id) => id != null && id !== '').length
      : 0;
    const workers = Math.max(1, crew || Number(offer.availableWorkers) || Number(record?.workersNeeded) || 1);
    const daily = Number(offer.workerDailySalary) || Number(record?.hourlyRate) || Number(record?.dailyRate) || DAILY_RATE_DEFAULT;
    const days = settlementDayCount(record);
    const wages = Math.round(workers * daily * days);
    const agreed = record?.clientPayment || {};
    const feeRate = Number.isFinite(Number(agreed.feeRate)) ? Number(agreed.feeRate) : SERVICE_FEE_RATE;
    const fee = Math.round(wages * feeRate);
    const total = wages + fee;
    const method = String(agreed.method || record?.settlement?.method || '');
    return {
      workers,
      daily,
      days,
      wages,
      fee,
      feeRate,
      total,
      agencyNet: wages,
      platformShare: fee,
      method,
      methodLabel: agreed.methodLabel || record?.settlement?.methodLabel || PAY_METHOD_LABELS[method] || '',
      payerName: agreed.payerName || record?.settlement?.payerName || '',
      referenceMask: agreed.referenceMask || record?.settlement?.referenceMask || '',
      paymentDetails: FARMEZ_PAYMENT_DETAILS,
    };
  }

  function settlementNote(record, note) {
    const settlement = record.settlement;
    if (!settlement) return;
    if (!Array.isArray(settlement.history)) settlement.history = [];
    settlement.history.push({ at: new Date().toISOString(), note });
  }

  function confirmOwnerCompletion(record) {
    if (!record) throw new Error('This job could not be found.');
    const deployed = [
      FLOW.WORKERS_DEPLOYED,
      FLOW.JOB_IN_PROGRESS,
      FLOW.EXTENSION_PENDING,
      FLOW.JOB_COMPLETED,
      FLOW.RATED_ARCHIVED,
    ].includes(record.flowStatus)
      || ['deployed', 'in_progress', 'completed'].includes(String(record.deployment?.status || ''))
      || (Array.isArray(record.deployment?.workerIds) && record.deployment.workerIds.length > 0);
    if (!deployed) throw new Error('Deploy workers before opening payment.');
    const done = record.flowStatus === FLOW.JOB_COMPLETED || record.flowStatus === FLOW.RATED_ARCHIVED;
    const prior = record.settlement || {};
    const already = !!prior.ownerConfirmedAt;
    const locked = !!(prior.paidAt || prior.receipt);
    record.settlement = {
      ...prior,
      ...(locked ? {} : settlementQuote(record)),
      history: prior.history || [],
      receipt: prior.receipt || null,
      paidAt: prior.paidAt || '',
      agencyConfirmedAt: prior.agencyConfirmedAt || '',
      status: prior.status && prior.status !== 'awaiting_owner' ? prior.status : 'summary',
      ownerConfirmedAt: prior.ownerConfirmedAt || new Date().toISOString(),
    };
    if (!already) {
      settlementNote(record, done
        ? 'Farm owner confirmed completion. Payment summary generated from the contract.'
        : 'Payment summary generated from the contract for the deployed crew.');
    }
    return upsertFlow(record);
  }

  function recordOwnerPayment(record, payload) {
    const settlement = record?.settlement;
    if (!settlement?.ownerConfirmedAt) throw new Error('Confirm completion before paying.');
    if (settlement.paidAt || settlement.status === 'paid' || settlement.status === 'confirmed' || settlement.status === 'awaiting_agency') {
      throw new Error('This payment was already submitted.');
    }
    let method = String(payload?.method || settlement.method || '').trim();
    if (method === 'gcash' || method === 'maya' || method === 'bank' || method === 'bdo' || method === 'bpi' || method === 'pnb' || method === 'metrobank') {
      method = 'external_transfer';
    }
    if (method === 'cash') method = 'pay_in_person';
    if (method !== 'external_transfer' && method !== 'pay_in_person') {
      throw new Error('Choose how you paid: external transfer or pay at the agency.');
    }
    const transactionRef = String(payload?.transactionRef || '').trim();
    if (transactionRef.length < 4) throw new Error('Enter the transaction reference number from your receipt.');
    const proofData = String(payload?.proof?.fileData || payload?.fileData || '');
    const proofName = String(payload?.proof?.fileName || payload?.fileName || '').trim();
    if (!proofData.startsWith('data:') || !proofName) {
      throw new Error('Upload a photo or screenshot of your payment receipt.');
    }
    const quote = settlementQuote(record);
    settlement.wages = settlement.wages ?? quote.wages;
    settlement.fee = settlement.fee ?? quote.fee;
    settlement.feeRate = settlement.feeRate ?? quote.feeRate;
    settlement.total = settlement.total ?? quote.total;
    settlement.agencyNet = settlement.wages;
    settlement.platformShare = settlement.fee;
    settlement.method = method;
    settlement.methodLabel = payload?.methodLabel || PAY_METHOD_LABELS[method] || method;
    settlement.transactionRef = transactionRef;
    settlement.payerName = String(payload?.payerName || settlement.payerName || '').trim();
    settlement.notes = String(payload?.notes || '').trim();
    settlement.proof = {
      fileName: proofName,
      fileData: proofData,
      mimeType: payload?.proof?.mimeType || payload?.mimeType || '',
      uploadedAt: new Date().toISOString(),
    };
    settlement.receipt = null;
    settlement.paidAt = new Date().toISOString();
    settlement.status = 'awaiting_agency';
    settlementNote(
      record,
      `Farm owner submitted proof (${settlement.methodLabel}, ref ${transactionRef}). FarmEZ receives ₱${Number(settlement.total || 0).toLocaleString('en-PH')}; after verify, agency gets ₱${Number(settlement.agencyNet || 0).toLocaleString('en-PH')} and FarmEZ keeps ₱${Number(settlement.platformShare || 0).toLocaleString('en-PH')}.`
    );
    return upsertFlow(record);
  }

  function confirmAgencyPayment(record) {
    return verifyAndReleasePayment(record);
  }

  function issueReceipt(record) {
    const settlement = record?.settlement;
    if (!settlement) throw new Error('No payment on file.');
    if (settlement.status === 'awaiting_agency' && !settlement.agencyConfirmedAt) {
      return verifyAndReleasePayment(record);
    }
    if (!settlement.agencyConfirmedAt) throw new Error('Verify the payment before issuing a receipt.');
    if (!settlement.receipt) {
      settlement.receipt = buildSettlementReceipt(record, settlement);
      settlementNote(record, `Receipt ${settlement.receipt.id} issued.`);
    }
    settlement.status = 'paid';
    return upsertFlow(record);
  }

  function buildSettlementReceipt(record, settlement) {
    const stamp = new Date();
    const tail = String(record.id || record.jobId || 'JOB').replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase() || 'JOB';
    return {
      id: `FEZ-${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}-${tail}`,
      issuedAt: stamp.toISOString(),
      total: settlement.total,
      wages: settlement.wages,
      fee: settlement.fee,
      agencyNet: settlement.agencyNet ?? settlement.wages,
      platformShare: settlement.platformShare ?? settlement.fee,
      methodLabel: settlement.methodLabel,
      transactionRef: settlement.transactionRef || '',
      jobTitle: record.jobTitle || '',
      clientName: record.clientName || '',
      agencyName: record.agencyName || '',
    };
  }

  /** Agency verifies proof once: FarmEZ fee kept, agency net released, receipt issued. */
  function verifyAndReleasePayment(record) {
    const settlement = record?.settlement;
    if (!settlement || settlement.status !== 'awaiting_agency') {
      throw new Error('The farm owner has not submitted payment proof yet.');
    }
    if (!settlement.proof?.fileData && !settlement.transactionRef) {
      throw new Error('Payment proof is missing. Ask the farm owner to upload a receipt.');
    }
    const now = new Date().toISOString();
    settlement.agencyNet = settlement.agencyNet ?? settlement.wages;
    settlement.platformShare = settlement.platformShare ?? settlement.fee;
    settlement.agencyConfirmedAt = now;
    settlement.releasedAt = now;
    settlement.release = {
      platformShare: settlement.platformShare,
      agencyNet: settlement.agencyNet,
      releasedAt: now,
      verifiedBy: 'agency',
    };
    if (!settlement.receipt) settlement.receipt = buildSettlementReceipt(record, settlement);
    settlement.status = 'paid';
    settlementNote(
      record,
      `Agency verified proof and released payment. FarmEZ kept ₱${Number(settlement.platformShare || 0).toLocaleString('en-PH')}; agency received ₱${Number(settlement.agencyNet || 0).toLocaleString('en-PH')}. Receipt ${settlement.receipt.id}.`
    );
    return upsertFlow(record);
  }

  function rateAgency(record, rating, comment) {
    record.rating = { score: rating, comment: comment || '', ratedAt: new Date().toISOString() };
    setFlowStatus(record, FLOW.RATED_ARCHIVED);
    return record;
  }

  function cancelClientRequest(record) {
    record.clientMessage = 'Request cancelled by client.';
    setFlowStatus(record, FLOW.REJECTED, { declineReason: 'Cancelled by client', clientMessage: record.clientMessage });
    return record;
  }

  function matchesAgencyFilter(flow, filterKey) {
    if (!filterKey || filterKey === 'all') return true;
    const key = String(filterKey).toLowerCase();
    if (key === 'new') {
      return flow.flowStatus === FLOW.REQUEST_SENT || flow.flowStatus === FLOW.WAITING;
    }
    if (key === 'pending') {
      return flow.flowStatus === FLOW.AGENCY_APPROVED
        || flow.flowStatus === FLOW.CONTRACT_PENDING
        || flow.flowStatus === FLOW.OFFER_PENDING
        || flow.flowStatus === FLOW.WAITING;
    }
    const keys = AGENCY_FILTER_MAP[key];
    if (!keys) return true;
    return keys.includes(flow.flowStatus);
  }

  global.JobRequestFlow = {
    clampDailyRate,
    formatDailyPeso,
    computeOfferTotal,
    DAILY_RATE_MIN,
    DAILY_RATE_MAX,
    DAILY_RATE_DEFAULT,
    FLOW,
    STORAGE_KEY,
    CLIENT_LABELS,
    AGENCY_LABELS,
    DECLINE_REASONS,
    CONTRACT_TYPES,
    AGENCY_CATALOG,
    load,
    save,
    hydrate,
    absorbLocalStorage,
    chatKey,
    getClientLabel,
    getAgencyLabel,
    resolveAgencyCatalogId,
    getFlow,
    getFlowById,
    locationLooksLikeCoords,
    coordsFromRecord,
    peekCity,
    cityForCoordinates,
    legacyAgencyStatusToFlow,
    createFlowFromLegacyRequest,
    upsertFlow,
    createFlowFromJob,
    setFlowStatus,
    addMessage,
    removeMessage,
    clearMessages,
    messageKey,
    syncClientJob,
    flowToAgencyRequest,
    getFlowsForAgency,
    getFlowsForClient,
    approveRequest,
    confirmClientApproval,
    markWaiting,
    submitOffer,
    confirmClientOffer,
    confirmWorkersAvailable,
    contractUploadAllowed,
    hasNotarizedContract,
    canDeployWorkers,
    declineRequest,
    uploadContract,
    contractFileHtml,
    downloadContractFile,
    requestRevision,
    confirmAgreement,
    signContract,
    bothPartiesSigned,
    finalizeIfFullySigned,
    canTerminateArrangement,
    adminContractStatus,
    terminateArrangement,
    proposeWorkerCount,
    acceptProposedWorkerCount,
    datesOverlap,
    findWorkerScheduleConflicts,
    requestExtension,
    confirmExtension,
    declineExtension,
    deployWorkers,
    updateJobStatus,
    settlementQuote,
    confirmOwnerCompletion,
    recordOwnerPayment,
    confirmAgencyPayment,
    issueReceipt,
    verifyAndReleasePayment,
    FARMEZ_PAYMENT_DETAILS,
    SERVICE_FEE_RATE,
    PAY_METHOD_LABELS,
    rateAgency,
    cancelClientRequest,
    matchesAgencyFilter,
  };
})(window);
