/**
 * FarmEZ Agency Verified Portal — shared job records in Firestore.
 */
(function () {
  'use strict';

  const STORAGE_PREFIX = 'farmez_agency';

  function getStorageKeys() {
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

  const LEGACY_STORAGE_KEYS = [
    'farmez_agency_client_requests',
    'farmez_agency_workers',
    'farmez_agency_assignments',
    'farmez_agency_contracts',
    'farmez_agency_messages',
    'farmez_agency_profile',
    'farmez_agency_active_match_request',
  ];

  const SKILL_TAGS = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SKILL_TAGS) || [
    'Planting', 'Harvesting', 'Cropping', 'Sugarcane Harvesting', 'Rice Planting', 'Corn Planting',
    'Land Preparation', 'Weeding', 'Fertilizing', 'Irrigation Support', 'Seedling Preparation',
    'Crop Maintenance', 'Post-Harvest Handling', 'Loading and Hauling', 'Pesticide or Spraying Assistance',
    'Livestock Handling', 'Animal Feeding', 'Cleaning Livestock Areas',
    'Cattle Care', 'Goat / Sheep Care', 'Poultry Care', 'Swine Care', 'Dairy Assistance',
    'Herd Health Monitoring', 'Milking Assistance', 'Pasture Maintenance', 'Livestock Transport',
    'Barn / Pen Maintenance',
  ];

  const SERVICE_TAGS = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SERVICE_TAGS) || [
    'Planting', 'Harvesting', 'Cropping', 'Livestock Handling', 'Land Preparation', 'Weeding',
    'Fertilizing', 'Irrigation Support', 'Post-Harvest Handling', 'Loading and Hauling', 'Spraying Assistance',
    'Animal Feeding', 'Cattle Care', 'Poultry Care', 'Dairy Assistance', 'Pasture Maintenance',
  ];

  const NEGROS_LOCATIONS = [
    'Bacolod City', 'Bago City', 'Cadiz City', 'Escalante City', 'Himamaylan City', 'Kabankalan City',
    'La Carlota City', 'Sagay City', 'San Carlos City', 'Silay City', 'Sipalay City', 'Talisay City',
    'Victorias City', 'Murcia', 'Hinigaran', 'Pulupandan', 'Valladolid', 'E.B. Magalona',
  ];

  const SAMPLE_WORKER_IDS = new Set([
    'WRK-001', 'WRK-002',
    'WRK-101', 'WRK-102', 'WRK-103', 'WRK-104', 'WRK-105', 'WRK-106',
    'WRK-107', 'WRK-108', 'WRK-109', 'WRK-110', 'WRK-111',
  ]);

  function dropSampleWorkers(workers) {
    return (Array.isArray(workers) ? workers : []).filter((w) => !SAMPLE_WORKER_IDS.has(String(w?.id || '')));
  }

  let state = {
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
  };

  const FILTER_MOUNTS = {
    clientRequests: 'clientRequestsFilterMount',
    workerPool: 'workerPoolFilterMount',
    assignments: 'assignmentsFilterMount',
    contracts: 'contractsFilterMount',
    messages: 'messagesFilterMount',
  };

  function getTabFilter(key) {
    if (!state.tabFilters[key]) state.tabFilters[key] = { search: '', from: '', to: '', sort: 'recent' };
    return state.tabFilters[key];
  }

  function agencyFilterToolbarHtml(id, withDates = true, withSort = true, withClear = true) {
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

  function parseFilterDate(val) {
    if (!val) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function recordSearchHaystack(record, extraFields) {
    return [record.id, record.clientName, record.jobTitle, record.workType, record.location, record.status,
      record.fullName, record.contact, record.fileName, record.notes, ...(record.skills || []), ...(extraFields || [])].join(' ').toLowerCase();
  }

  function applyTabFilters(records, filterKey, getDateField, getNameField, options) {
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

  function mountTabFilters() {
    Object.entries(FILTER_MOUNTS).forEach(([key, mountId]) => {
      const mount = document.getElementById(mountId);
      if (!mount || mount.dataset.mounted === '1') return;
      const barId = `${key}Filter`;
      mount.innerHTML = agencyFilterToolbarHtml(barId, key !== 'messages', key !== 'messages', key !== 'messages');
      mount.dataset.mounted = '1';
      bindTabFilterBar(key, barId);
    });
  }

  function bindTabFilterBar(key, barId) {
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

  function getAssignmentForRequest(r) {
    const id = r.flowId || r.id;
    return state.assignments.find((a) => a.requestId === id || a.requestId === r.id);
  }

  function hasWorkersMatched(r) {
    const asg = getAssignmentForRequest(r);
    if (asg && (asg.workerIds || []).length) return true;
    const flow = flowApi()?.getFlowById(r.flowId || r.id);
    return !!((flow?.deployment?.workerIds || []).length);
  }

  function flowApi() {
    return window.JobRequestFlow;
  }

  function notifyApi() {
    return window.FarmEZNotifications;
  }

  function resolveAgencyRecipientId() {
    return getAgencyId() || notifyApi()?.resolveAgencyRecipient()?.id || null;
  }

  function agencyNotificationVisible(note) {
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

  function resolveClientRecipientId(flow) {
    const reg = window.FarmEZMockRegistry;
    if (flow?.clientId) return flow.clientId;
    if (flow?.clientName && reg?.getClientByName) return reg.getClientByName(flow.clientName)?.id || null;
    return null;
  }

  function getAgencySession() {
    try {
      return JSON.parse(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency') || '{}');
    } catch (e) {
      return {};
    }
  }

  function getAgencyDisplayName() {
    return state.profile.agencyName || getAgencySession().agencyName || getAgencySession().name || 'Agency';
  }

  function migrateLegacyRequestsToFlow() {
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

  function resolveRequestFlow(id, createIfMissing) {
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

  function syncRequestsFromFlow() {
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

  function syncContractsFromRequests() {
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

  function getFlowRecord(id) {
    return resolveRequestFlow(id, false);
  }

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function save(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  function pruneOrphanPortalData() {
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

  function persistAll() {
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

  let profilePublishTimer = null;
  function scheduleProfilePublish() {
    clearTimeout(profilePublishTimer);
    profilePublishTimer = setTimeout(() => { publishAgencyProfile(); }, 500);
  }

  async function publishAgencyProfile() {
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

  function escapeHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function formatPesoRate(rate) {
    const Flow = flowApi();
    if (Flow?.formatDailyPeso) return Flow.formatDailyPeso(rate);
    const n = Number(rate);
    if (Number.isNaN(n)) return '—';
    return `₱${n.toLocaleString('en-PH')}/day`;
  }

  function clampPesoRate(rate) {
    const Flow = flowApi();
    if (Flow?.clampDailyRate) return Flow.clampDailyRate(rate);
    const n = Number(rate);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n;
  }

  function shortRequestCode(record) {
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

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function chatStamp(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    if (d.toDateString() === new Date().toDateString()) {
      return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    }
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function nameInitials(name) {
    const letter = String(name || '').trim().charAt(0);
    return (letter || '?').toUpperCase();
  }

  function previewText(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'No messages yet';
    return clean.length > 42 ? clean.slice(0, 42) + '…' : clean;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${date} · ${time}`;
  }

  function formatClock(value) {
    if (!value) return '';
    const match = String(value).match(/^(\d{1,2}):(\d{2})/);
    if (!match) return '';
    const d = new Date();
    d.setHours(Number(match[1]), Number(match[2]), 0, 0);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function statusClass(status) {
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

  function getAgencyId() {
    try {
      const a = JSON.parse(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency') || '{}');
      return a.id ? String(a.id) : null;
    } catch (e) {
      return null;
    }
  }

  function isAgencyVerified() {
    if (typeof isAgencyApprovedInStorage === 'function') return isAgencyApprovedInStorage();
    try {
      const a = JSON.parse(localStorage.getItem('farmez_agency') || '{}');
      return a.status === 'approved' || Number(a.is_verified) === 1;
    } catch (e) {
      return true;
    }
  }

  function getVerificationLabel() {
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

  function listField(value) {
    if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
    if (typeof value === 'string' && value.trim()) {
      return value.split(',').map((item) => item.trim()).filter(Boolean);
    }
    return [];
  }

  function fieldBlank(value) {
    return value == null || String(value).trim() === '';
  }

  function registrationSources() {
    const sources = [];
    try {
      const user = JSON.parse(localStorage.getItem('farmez_user') || '{}');
      if (user && (user.role === 'agency' || user.agency_name || user.agencyName)) sources.push(user);
    } catch (e) { /* ignore */ }
    sources.push(getAgencySession());
    return sources;
  }

  function applyRegistrationRecord(record) {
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

  function profileFieldsMissing() {
    const yearsBlank = fieldBlank(state.profile?.yearsInService);
    const descBlank = fieldBlank(state.profile?.description);
    return { yearsBlank, descBlank, missing: yearsBlank || descBlank };
  }

  function refreshAdminProfileNotice() {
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

  async function lookupPinnedAddress(record) {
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

  async function hydrateProfileFromRegistration() {
    registrationSources().forEach((record) => applyRegistrationRecord(record));
    const id = getAgencyId();
    let remote = null;
    if (id && window.farmezAPI?.getAgency) {
      try {
        remote = await farmezAPI.getAgency(id);
        if (remote) {
          applyRegistrationRecord(remote);
          if (!(state.profile.serviceAreas || []).length) {
            const address = await lookupPinnedAddress(remote);
            if (address) {
              state.profile.serviceAreas = [address];
              state.profileServiceAreas = [address];
            }
          }
        }
      } catch (e) {
        console.warn('Agency profile registration sync skipped:', e);
      }
    }
    state.profileServiceAreas = [...(state.profile.serviceAreas || [])];
    state.profileServices = [...(state.profile.services || [])];
    let remoteWorkers = [];
    let workersReadFailed = false;
    for (let attempt = 0; attempt < 15 && !window.farmezAPI?.getWorkersByAgency; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (id && window.farmezAPI?.getWorkersByAgency) {
      try {
        const rows = await window.farmezAPI.getWorkersByAgency(id);
        remoteWorkers = (rows || []).map((row) => {
          const worker = workerFromRemote(row);
          if (worker) worker.firestoreId = String(row.firestoreId || row.id || worker.id || '');
          return worker;
        }).filter(Boolean);
      } catch (e) {
        workersReadFailed = true;
      }
    } else if (id) {
      workersReadFailed = true;
    }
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

  function notifyProfileGaps() {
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

  function openAgencyNotification(note) {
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

  function buildDefaultProfile() {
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

  function readWorkerList(key) {
    const list = load(key, []);
    return dropSampleWorkers(Array.isArray(list) ? list : []);
  }

  function recoverWorkers(storage) {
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

  function initStorage() {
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
    try {
      const seedResult = window.FarmEZWorkforceSeed?.ensureAgencyWorkforceSeed?.({ agencyId: getAgencyId() });
      if (seedResult?.seeded) {
        state.workers = recoverWorkers(STORAGE);
      }
    } catch (e) { /* seed optional */ }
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

  function clearSavedHarvestOnce() {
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

  function workerNameKey(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function findRosterWorker(workerId, name) {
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

  function syncRosterFromFlows() {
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
        worker.deployment = {
          ...previous,
          clientName: flow.clientName || previous.clientName || '',
          jobTitle: flow.jobTitle || previous.jobTitle || '',
          startDate: dep.startDate || flow.startDate || previous.startDate || '',
          endDate: dep.endDate || flow.endDate || previous.endDate || '',
          flowId: flow.id,
          progress: flowIsCompleted(flow) ? 100 : (previous.progress != null && previous.progress !== '' ? previous.progress : clampProgress(row.progress)),
          fieldStatus: previous.fieldStatus || row.status || '',
          fieldNote: previous.fieldNote || row.note || '',
          place: previous.place || row.place || '',
          scheduleMark: previous.scheduleMark || row.scheduleMark || '',
          dailyLog: Array.isArray(previous.dailyLog) && previous.dailyLog.length ? previous.dailyLog : (Array.isArray(row.dailyLog) ? row.dailyLog : []),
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

  function publishDeployedCrew() {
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
        if (attendanceMark && attendanceDate && (row.attendance !== attendanceMark || row.attendanceDate !== attendanceDate)) {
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

  function flowIsCompleted(flow) {
    const status = String(flow?.flowStatus || '');
    const dep = String(flow?.deployment?.status || '');
    return status === 'job_completed' || status === 'rated_archived' || dep === 'completed';
  }

  function flowHasCrew(flow) {
    const ids = flow?.deployment?.workerIds || [];
    const tracks = flow?.deployment?.workerTracks || [];
    return ids.length > 0 || tracks.length > 0;
  }

  function flowCrewIsActive(flow) {
    if (!flow) return false;
    const status = String(flow.flowStatus || '');
    if (['job_completed', 'rated_archived', 'terminated_by_parties', 'rejected'].includes(status)) return false;
    if (['workers_deployed', 'job_in_progress', 'extension_pending'].includes(status)) return true;
    const dep = String(flow.deployment?.status || '');
    return dep === 'deployed' || dep === 'in_progress';
  }

  function flowIsDeployed(flow) {
    if (!flow) return false;
    if (flowCrewIsActive(flow)) return true;
    return String(flow.flowStatus || '') === 'job_completed';
  }

  function workerIsOnDeployedJob(worker) {
    const dep = worker?.deployment;
    if (!dep?.flowId) return false;
    const flow = resolveRequestFlow(dep.flowId, false);
    if (!flow) return String(worker.status || '') === 'Deployed' && !!(dep.startDate && dep.endDate);
    return flowIsDeployed(flow);
  }

  function releaseWorkersNotYetDeployed() {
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

  function composeWorkerLocation(w) {
    return [w.street, w.city, w.province].filter(Boolean).join(', ');
  }

  function neatSeedContact(worker) {
    const match = String(worker?.id || '').match(/^a(\d{2})w(\d{2})$/i);
    if (!match) return false;
    const serial = (Number(match[1]) - 1) * 50 + (Number(match[2]) - 1);
    if (serial < 0) return false;
    const digits = String(worker.contact || worker.phone || '').replace(/\D/g, '');
    const shortSeed = `0918${match[1]}${match[2]}00`;
    return digits.endsWith(String(1000000 + serial)) || digits === shortSeed || digits === `63${shortSeed.slice(1)}`;
  }

  function workerFromRemote(row) {
    if (!row || typeof row !== 'object') return null;
    const fullName = row.fullName || row.name || [row.first_name, row.last_name].filter(Boolean).join(' ');
    return normalizeWorkerRecord({
      id: String(row.id || ''),
      fullName,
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

  function canonicalStatusName(status) {
    const raw = String(status || '').trim().toLowerCase();
    if (raw === 'deployed' || raw === 'assigned') return 'Deployed';
    if (raw === 'unavailable') return 'Unavailable';
    if (raw === 'inactive' || raw === 'rejected') return 'Inactive';
    return 'Available';
  }

  function workerStatusBucket(worker) {
    const named = canonicalStatusName(worker?.status);
    if (named === 'Inactive' || named === 'Unavailable') return named;
    if (named === 'Deployed' || workerIsOnDeployedJob(worker)) return 'Deployed';
    return 'Available';
  }

  function findWorkerById(id) {
    const key = String(id || '');
    if (!key) return null;
    return (state.workers || []).find((worker) => String(worker.id) === key || String(worker.firestoreId || '') === key) || null;
  }

  function normalizeWorkerRecord(w) {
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
    return w;
  }

  function contractUploadPartyLabel(contract) {
    const by = contract?.uploadedBy || contract?.eSign?.agency?.name || contract?.eSign?.client?.name;
    if (by === 'client') return 'Client scan';
    if (by === 'agency') return 'Agency scan';
    if (contract?.fileName) return 'Signed scan on file';
    return 'No file yet';
  }

  function flowHasNotarizedContract(flow) {
    const Flow = flowApi();
    if (Flow?.hasNotarizedContract) return Flow.hasNotarizedContract(flow);
    return Boolean(flow?.contract?.fileName);
  }

  function siteAssignedWorkerIds(flow, siteId) {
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

  function remainingFarmsToDeploy(flow) {
    const sites = farmSitesOf(flow);
    return sites.filter((site) => {
      const need = Math.max(1, Number(site.workersNeeded) || 1);
      return siteAssignedWorkerIds(flow, site.id).length < need;
    });
  }

  function agencyCanDeployFlow(flow) {
    const Flow = flowApi();
    if (!flow || !Flow) return false;
    if (!flowHasNotarizedContract(flow)) return false;
    const F = Flow.FLOW;
    if ([F.JOB_COMPLETED, F.RATED_ARCHIVED, F.REJECTED, F.TERMINATED].includes(flow.flowStatus)) return false;
    if (remainingFarmsToDeploy(flow).length > 0) return true;
    return !flowHasCrew(flow) && Flow.canDeployWorkers(flow);
  }

  function isInactiveContract(c) {
    return /ended|completed|archived|terminated|inactive/i.test(String(c.status || ''));
  }

  function buildAgencyLaborProfile() {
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

  function renderProfileFocusUI(badgeId, coverageId, summaryId) {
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

  function renderAgencyProfilingPanels() {
    renderProfileFocusUI('agencyProfileFocusBadge', 'agencySkillCoverage', 'agencyProfileSummary');
  }

  async function loadFirebaseAgencyMatches() {
    const list = document.getElementById('agencyFirebaseMatches');
    if (!list) return;

    const agencyId = getAgencyId();
    if (!agencyId || typeof farmezAPI === 'undefined' || typeof farmezAPI.getMatchesForAgency !== 'function') {
      list.innerHTML = '<li><span>Connect Firebase to load ranked client job matches.</span></li>';
      return;
    }

    try {
      const matches = await farmezAPI.getMatchesForAgency(agencyId);
      if (!matches.length) {
        list.innerHTML = '<li><span>No ranked client jobs yet. Matches appear after clients post requests.</span></li>';
        return;
      }
      const top = matches
        .slice()
        .sort((a, b) => (b.compatibility_score || b.score || 0) - (a.compatibility_score || a.score || 0))
        .slice(0, 5);

      const enriched = await Promise.all(top.map(async (m) => {
        let req = null;
        try {
          if (farmezAPI.getLaborRequest) req = await farmezAPI.getLaborRequest(m.labor_request_id);
        } catch (e) { /* ignore */ }
        const score = Math.round(((m.compatibility_score ?? m.score) || 0) * ((m.compatibility_score ?? m.score) <= 1 ? 100 : 1));
        return { match: m, req, score, title: req?.title || m.labor_request_id };
      }));

      list.innerHTML = enriched.map((row) =>
        `<li style="cursor:pointer;" data-action="open-agency-match" data-request-id="${escapeHtml(row.match.labor_request_id)}">
          <span>${escapeHtml(row.title)}</span><span class="score">${row.score}% match</span>
        </li>`
      ).join('');

      state._lastAgencyFirebaseMatches = enriched;
    } catch (e) {
      list.innerHTML = `<li><span>Could not load matches: ${escapeHtml(e.message || 'error')}</span></li>`;
    }
  }

  function closeAgencyMatchResultsModal() {
    const modal = document.getElementById('agencyMatchResultsModal');
    if (modal) modal.style.display = 'none';
  }

  async function openAgencyMatchResultsModal(focusRequestId) {
    const modal = document.getElementById('agencyMatchResultsModal');
    const listEl = document.getElementById('agencyMatchResultsList');
    if (!modal || !listEl) return;

    listEl.innerHTML = '<p class="empty-note">Loading ranked client jobs…</p>';
    modal.style.display = 'flex';

    let enriched = state._lastAgencyFirebaseMatches;
    if (!enriched || !enriched.length) {
      await loadFirebaseAgencyMatches();
      enriched = state._lastAgencyFirebaseMatches || [];
    }

    if (focusRequestId) {
      enriched = enriched.slice().sort((a, b) =>
        (a.match.labor_request_id === focusRequestId ? -1 : 0) - (b.match.labor_request_id === focusRequestId ? -1 : 0)
      );
    }

    if (!enriched.length) {
      listEl.innerHTML = '<p class="empty-note">No client job matches yet. When farm owners post labor requests, ranked matches appear here.</p>';
      return;
    }

    listEl.innerHTML = enriched.map((row, idx) => {
      const req = row.req || {};
      const skills = [].concat(req.skills || req.job_types || req.workType || []).filter(Boolean).slice(0, 6).join(', ') || 'Farm labor';
      const workers = req.workers_needed || req.workersNeeded || '—';
      const location = req.location || req.farm_location || '—';
      const highlight = focusRequestId && row.match.labor_request_id === focusRequestId ? 'border:2px solid #1f7b3e;' : '';
      return `<div class="agency-card" style="margin:0;${highlight}">
        <div class="agency-card-header">
          <h4>#${idx + 1} ${escapeHtml(row.title)}</h4>
          <span class="compat-badge">${row.score}% Match</span>
        </div>
        <p class="agency-desc" style="margin:0 0 8px;">Client is looking for: <strong>${escapeHtml(skills)}</strong></p>
        <div class="agency-meta-grid">
          <span><i class="fas fa-users"></i> Workers needed: ${escapeHtml(String(workers))}</span>
          <span><i class="fas fa-map-marker-alt"></i> ${escapeHtml(String(location))}</span>
        </div>
      </div>`;
    }).join('');
  }

  function updateKpis() {
    syncRequestsFromFlow();
    const pending = state.requests.filter((r) => ['New Request', 'Under Review'].includes(r.status)).length;
    const available = state.workers.filter((w) => w.status === 'Available').length;
    const activeAsg = state.assignments.filter((a) => ['Assigned', 'In Progress', 'Pending Assignment', 'Deployed'].includes(a.status)).length;
    const contractsAction = state.contracts.filter((c) => ['Pending Upload', 'Revision Requested', 'Pending Client Review'].includes(c.status) || !c.fileName).length;
    const completed = state.requests.filter((r) => r.status === 'Completed' || r.flowStatus === flowApi()?.FLOW.JOB_COMPLETED).length;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('kpiPendingRequests', pending);
    set('kpiAvailableWorkers', available);
    set('kpiActiveAssignments', activeAsg);
    set('kpiContractsAction', contractsAction);
    paintDeploymentSummary();
    const extraCompleted = document.getElementById('kpiCompletedJobs');
    const extraWorkers = document.getElementById('kpiWorkerProfiles');
    if (extraCompleted) extraCompleted.textContent = completed;
    if (extraWorkers) extraWorkers.textContent = state.workers.length;
  }

  function renderVerificationBanner() {
    const el = document.getElementById('verificationBanner');
    if (!el) return;
    if (document.body.classList.contains('portal-features-locked')) {
      el.style.display = 'none';
      return;
    }
    const label = getVerificationLabel();
    const verified = isAgencyVerified();
    el.className = 'verification-banner ' + (verified ? 'banner-verified' : 'banner-pending');
    el.innerHTML = verified
      ? `<i class="fas fa-shield-alt"></i> <span><strong>${escapeHtml(label)}</strong> — your agency can receive client requests, match workers, and manage assignments.</span>`
      : `<i class="fas fa-clock"></i> <span><strong>${escapeHtml(label)}</strong> — your agency application is pending approval. Some features are limited until your documents are reviewed.</span>`;
    el.style.display = 'flex';
    document.body.classList.toggle('agency-pending', !verified);
  }

  function renderRecentActivity() {
    const el = document.getElementById('recentActivityList');
    if (!el) return;
    const items = [];
    state.requests.slice(0, 4).forEach((r) => {
      items.push({ text: `${r.clientName} — ${r.jobTitle} (${r.status})`, icon: 'fa-inbox', time: r.dateNeeded });
    });
    state.assignments.slice(0, 2).forEach((a) => {
      items.push({ text: `Assignment updated: ${a.jobTitle}`, icon: 'fa-clipboard-check', time: a.startDate });
    });
    el.innerHTML = items.length
      ? items.slice(0, 6).map((a) => `<li><i class="fas ${a.icon}"></i><span>${escapeHtml(a.text)}</span><time>${formatDate(a.time)}</time></li>`).join('')
      : '<li class="empty-note">No recent activity yet.</li>';
  }

  function renderDashboardContractsPreview() {
    const tbody = document.getElementById('dashboardContractsPreview');
    if (!tbody) return;
    const pending = state.contracts.filter((c) => !c.fileName || ['Pending Upload', 'Pending Client Review', 'Revision Requested'].includes(c.status)).slice(0, 4);
    tbody.innerHTML = pending.length
      ? pending.map((c) => `
        <tr>
          <td>${escapeHtml(c.jobTitle)}</td>
          <td>${escapeHtml(c.clientName)}</td>
          <td><span class="status-badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
          <td>${formatDate(c.uploadedDate)}</td>
          <td>${contractIcon('view-contract', 'fa-eye', 'View', `data-id="${c.id}"`)}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="empty-cell">No contracts needing action.</td></tr>';
  }

  function renderDashboardPreview() {
    const tbody = document.getElementById('dashboardRequestsPreview');
    if (!tbody) return;
    const rows = state.requests.slice(0, 4);
    tbody.innerHTML = rows.length ? rows.map((r) => `
      <tr class="confirm-row" role="button" tabindex="0" data-action="view-request" data-id="${escapeHtml(r.flowId || r.id)}">
      <td>${escapeHtml(r.clientName)}</td><td>${escapeHtml(r.jobTitle)}</td><td>${r.workersNeeded}</td>
      <td><span class="status-badge ${statusClass(r.status)}">${escapeHtml(r.status)}</span></td></tr>`).join('')
      : '<tr><td colspan="4" class="empty-note">No client requests yet.</td></tr>';
  }

  function requestFlowStatus(record) {
    const Flow = flowApi();
    const flow = Flow?.getFlowById(record?.flowId || record?.id);
    return flow?.flowStatus || record?.flowStatus || (Flow ? Flow.legacyAgencyStatusToFlow(record?.status) : '');
  }

  function jobPostingActions(record) {
    const Flow = flowApi();
    const F = Flow?.FLOW;
    const status = requestFlowStatus(record);
    const id = escapeHtml(record.flowId || record.id);
    const flow = Flow?.getFlowById(record.flowId || record.id);
    const icon = (action, glyph, label, extra) => contractIcon(action, glyph, label, `data-id="${id}"`, extra);
    if (status === F?.REQUEST_SENT || status === F?.WAITING || ['New Request', 'Under Review', 'Waiting'].includes(record.status)) {
      return `<span class="row-icons">${icon('approve-request', 'fa-check', 'Approve', 'btn-accept')}</span>`;
    }
    if (!flowHasNotarizedContract(flow) && ![F?.REJECTED, F?.TERMINATED, F?.JOB_COMPLETED, F?.RATED_ARCHIVED].includes(status)) {
      return `<span class="row-icons">${icon('upload-contract-request', 'fa-file-upload', 'Upload notarized contract', 'btn-accept')}</span>`;
    }
    if (agencyCanDeployFlow(flow)) {
      return `<span class="row-icons">${icon('confirm-deploy', 'fa-user-check', 'Deploy workers', 'btn-accept')}</span>`;
    }
    if (status === F?.WORKERS_DEPLOYED || record.status === 'Workers Deployed') {
      return `<span class="row-icons">${icon('mark-in-progress', 'fa-play', 'Active', 'btn-accept')}${icon('open-progress', 'fa-eye', 'Open progress')}${icon('add-worker', 'fa-user-plus', 'Add worker', 'btn-accept')}</span>`;
    }
    if (status === F?.JOB_IN_PROGRESS || status === F?.EXTENSION_PENDING || record.status === 'Job In Progress' || record.status === 'Active') {
      return `<span class="row-icons">${icon('mark-completed', 'fa-check-circle', 'Completed', 'btn-accept')}${icon('open-progress', 'fa-eye', 'Open progress')}${icon('add-worker', 'fa-user-plus', 'Add worker', 'btn-accept')}</span>`;
    }
    return '';
  }

  function confirmOfferWithClient(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return;
    if (flow.flowStatus === Flow.FLOW.OFFER_CONFIRMED) {
      state.reviewFlowId = flow.id;
      confirmWorkersFromReview();
      return;
    }
    if (flow.flowStatus !== Flow.FLOW.OFFER_PENDING || !flow.offer) {
      closeRequestDetailModal();
      openSubmitOffer(flow.id);
      return;
    }
    const salary = formatPesoRate(flow.offer.workerDailySalary || flow.hourlyRate);
    Swal.fire({
      title: 'Confirm this offer?',
      html: `<p style="text-align:left;">Confirm the offer with ${escapeHtml(flow.clientName || 'the client')} for "${escapeHtml(flow.jobTitle || 'this job')}" at ${salary} per worker.</p>`,
      showCancelButton: true,
      confirmButtonText: 'Confirm offer',
      confirmButtonColor: '#1f7b3e',
    }).then((res) => {
      if (!res.isConfirmed) return;
      try {
        Flow.confirmClientOffer(flow);
        syncRequestsFromFlow();
        persistAll();
        renderAll();
        closeRequestDetailModal();
        state.reviewFlowId = flow.id;
        openDeployModal(flow.id);
      } catch (err) {
        Swal.fire('Could not confirm', err.message || 'Try again.', 'warning');
      }
    });
  }

  const PAGE_SIZE_DEFAULT = 10;

  function renderPaginationBar(containerId, { page, pageSize, total, onPage }) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const size = Math.max(1, Number(pageSize) || PAGE_SIZE_DEFAULT);
    const totalPages = Math.max(1, Math.ceil(total / size));
    const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
    if (total <= size) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    const startIdx = (current - 1) * size + 1;
    const endIdx = Math.min(total, current * size);

    const pages = [];
    const windowStart = Math.max(1, current - 2);
    const windowEnd = Math.min(totalPages, current + 2);
    if (windowStart > 1) pages.push(1);
    if (windowStart > 2) pages.push('…');
    for (let p = windowStart; p <= windowEnd; p += 1) pages.push(p);
    if (windowEnd < totalPages - 1) pages.push('…');
    if (windowEnd < totalPages) pages.push(totalPages);

    el.hidden = false;
    el.innerHTML = `
      <span class="jp-page-info">Showing ${startIdx}–${endIdx} of ${total}</span>
      <div class="jp-page-controls">
        <button type="button" class="jp-page-btn" data-page="${current - 1}" ${current <= 1 ? 'disabled' : ''}>
          <i class="fas fa-chevron-left" aria-hidden="true"></i> Prev
        </button>
        ${pages.map((p) => (p === '…'
          ? '<span class="jp-page-info" style="padding:0 4px;">…</span>'
          : `<button type="button" class="jp-page-btn${p === current ? ' is-active' : ''}" data-page="${p}">${p}</button>`
        )).join('')}
        <button type="button" class="jp-page-btn" data-page="${current + 1}" ${current >= totalPages ? 'disabled' : ''}>
          Next <i class="fas fa-chevron-right" aria-hidden="true"></i>
        </button>
      </div>`;

    el.onclick = (e) => {
      const btn = e.target.closest('button[data-page]');
      if (!btn || btn.disabled) return;
      const next = parseInt(btn.dataset.page, 10);
      if (Number.isFinite(next) && next >= 1 && next <= totalPages && next !== current) {
        onPage(next);
      }
    };
  }

  function isIncomingNewRequestRow(r) {
    const Flow = flowApi();
    const F = Flow?.FLOW;
    const flow = resolveRequestFlow(r?.flowId || r?.id, false);
    const fs = flow?.flowStatus || r?.flowStatus;
    return fs === F?.REQUEST_SENT || fs === F?.WAITING || r?.status === 'New Request';
  }

  function updateRequestFilterTabCounts() {
    const Flow = flowApi();
    const bar = document.getElementById('requestStatusFilters');
    if (!bar) return;
    const allRows = state.requests || [];
    const baseLabels = {
      all: 'All',
      new: 'New',
      pending: 'Pending',
      accepted: 'Accepted',
      'in progress': 'Active',
      completed: 'Completed',
      rejected: 'Rejected',
    };
    bar.querySelectorAll('.status-filter[data-filter]').forEach((btn) => {
      const key = btn.dataset.filter || 'all';
      const label = baseLabels[key] || key;
      let count = allRows.length;
      if (Flow && key !== 'all') {
        count = allRows.filter((r) => {
          const flow = Flow.getFlowById(r.flowId || r.id);
          if (flow) return Flow.matchesAgencyFilter(flow, key);
          const fs = Flow.legacyAgencyStatusToFlow(r.status);
          return Flow.matchesAgencyFilter({ flowStatus: fs, underReview: r.status === 'Under Review' }, key);
        }).length;
      }
      btn.innerHTML = `${escapeHtml(label)}<span class="status-filter-count${count > 0 ? ' has-items' : ''}">${count}</span>`;
    });
  }

  function renderClientRequests() {
    syncRequestsFromFlow();
    mountTabFilters();
    updateRequestFilterTabCounts();
    const Flow = flowApi();
    const tbody = document.querySelector('#clientRequestsTable tbody');
    if (!tbody) return;
    let rows = (state.requests || []).slice();
    if (Flow && state.activeRequestFilter !== 'all') {
      rows = rows.filter((r) => {
        const flow = Flow.getFlowById(r.flowId || r.id);
        if (flow) return Flow.matchesAgencyFilter(flow, state.activeRequestFilter);
        const fs = Flow.legacyAgencyStatusToFlow(r.status);
        return Flow.matchesAgencyFilter({ flowStatus: fs, underReview: r.status === 'Under Review' }, state.activeRequestFilter);
      });
    }
    rows = applyTabFilters(rows, 'clientRequests', (r) => r.receivedAt || r.dateNeeded, (r) => r.clientName || r.jobTitle);
    // Keep New incoming requests pinned at the top, newest first
    rows.sort((a, b) => {
      const aNew = isIncomingNewRequestRow(a) ? 1 : 0;
      const bNew = isIncomingNewRequestRow(b) ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;
      const da = new Date(a.receivedAt || a.dateNeeded || 0).getTime() || 0;
      const db = new Date(b.receivedAt || b.dateNeeded || 0).getTime() || 0;
      return db - da;
    });

    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE_DEFAULT));
    state.requestsPage = Math.min(Math.max(1, Number(state.requestsPage) || 1), totalPages);
    const start = (state.requestsPage - 1) * PAGE_SIZE_DEFAULT;
    const pageRows = rows.slice(start, start + PAGE_SIZE_DEFAULT);

    tbody.innerHTML = pageRows.length ? pageRows.map((r) => {
      const isNew = isIncomingNewRequestRow(r);
      return `
      <tr class="confirm-row" role="button" tabindex="0" aria-label="Review ${escapeHtml(r.clientName)} request" data-action="view-request" data-id="${escapeHtml(r.flowId || r.id)}">
        <td>${escapeHtml(shortRequestCode(r))}</td>
        <td>${escapeHtml(r.clientName)}</td>
        <td>${escapeHtml(r.jobTitle)}${isNew ? '<span class="req-new-pill">New</span>' : ''}</td>
        <td>${escapeHtml(r.workType)}</td><td>${locationHtml(r)}</td><td>${r.workersNeeded}</td>
        <td>${formatPesoRate(r.hourlyRate)}</td><td>${formatDate(r.startDate || r.dateNeeded)}</td><td>${formatDate(r.endDate) || '—'}</td>
        <td><span class="status-badge ${statusClass(r.status)}">${escapeHtml(r.status)}</span></td>
        <td class="action-cell">${jobPostingActions(r)}</td>
      </tr>`;
    }).join('')
      : '<tr><td colspan="11" class="empty-cell">No client requests for this filter.</td></tr>';
    fillCityLabels(tbody);

    renderPaginationBar('clientRequestsPagination', {
      page: state.requestsPage,
      pageSize: PAGE_SIZE_DEFAULT,
      total: rows.length,
      onPage: (nextPage) => {
        state.requestsPage = nextPage;
        renderClientRequests();
      },
    });
  }

  function renderAgencyNewRequestBanner() {
    const incoming = (state.requests || []).filter(isIncomingNewRequestRow);
    const navItem = document.getElementById('agencyJobRequestsNavItem')
      || document.querySelector('.sidebar .nav-links li[data-tab="clientRequests"]');
    if (navItem) {
      navItem.classList.toggle('has-new-request', incoming.length > 0);
    }
    const badge = document.getElementById('agencyNewRequestsBadge');
    if (badge) {
      badge.hidden = incoming.length === 0;
      badge.textContent = incoming.length > 0 ? `New · ${incoming.length}` : '0';
    }
  }

  function inclusiveJobDays(start, end) {
    const s = parseDayKey(start);
    const e = parseDayKey(end);
    if (!s || !e || e < s) return 1;
    return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
  }

  const requestHydrationInFlight = new Set();
  let lastJobRequestsRefreshAt = 0;

  function normalizeFetchedFarmSites(rawList, fallbackLocation, fallbackWorkers) {
    const list = Array.isArray(rawList) ? rawList : [];
    const normalized = list
      .filter(Boolean)
      .map((site, idx) => ({
        id: String(site.id || `farm-${idx + 1}`),
        name: String(site.name || site.farmName || site.label || `Farm ${idx + 1}`).trim() || `Farm ${idx + 1}`,
        location: String(site.location || site.address || '').trim(),
        workersNeeded: Math.max(0, Number(site.workersNeeded ?? site.workers_needed ?? 0) || 0),
        latitude: site.latitude != null ? Number(site.latitude) : (site.lat != null ? Number(site.lat) : null),
        longitude: site.longitude != null ? Number(site.longitude) : (site.lng != null ? Number(site.lng) : null),
      }))
      .filter((s) => s.location || s.workersNeeded > 0 || (s.latitude != null && s.longitude != null));
    if (normalized.length) return normalized;
    const loc = String(fallbackLocation || '').trim();
    const wCount = Math.max(0, Number(fallbackWorkers) || 0);
    if (loc || wCount > 0) {
      return [{ id: 'farm-1', name: 'Farm 1', location: loc, workersNeeded: Math.max(1, wCount), latitude: null, longitude: null }];
    }
    return [];
  }

  async function waitForFarmezApi(maxWaitMs = 3000) {
    if (window.farmezAPI) return window.farmezAPI;
    const start = Date.now();
    while (!window.farmezAPI && Date.now() - start < maxWaitMs) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    return window.farmezAPI || null;
  }

  async function hydrateRequestDetailsFromDb(flowId) {
    const Flow = flowApi();
    const api = await waitForFarmezApi(3000);
    const flow = resolveRequestFlow(flowId, false);
    if (!Flow || !flow || !api) return;
    const key = String(flow.id || flowId);
    if (requestHydrationInFlight.has(key)) return;
    requestHydrationInFlight.add(key);

    try {
      let changed = false;
      let laborReq = null;
      if (flow.jobId && typeof api.getLaborRequest === 'function') {
        try {
          laborReq = await api.getLaborRequest(String(flow.jobId));
        } catch (e) { /* ignore fetch error */ }
      }

      if (laborReq && typeof laborReq === 'object') {
        const fetchedTitle = String(laborReq.title || '').trim();
        if (fetchedTitle && (!flow.jobTitle || flow.jobTitle === 'Untitled request' || flow.jobTitle === 'Job Request')) {
          flow.jobTitle = fetchedTitle;
          changed = true;
        }
        const fetchedWorkType = String(laborReq.work_type || laborReq.workType || '').trim();
        if (fetchedWorkType && flow.workType !== fetchedWorkType) {
          flow.workType = fetchedWorkType;
          changed = true;
        }
        const fetchedCategory = String(laborReq.farm_category || laborReq.farmCategory || '').trim();
        if (fetchedCategory && (!flow.farmCategory || flow.farmCategory === 'General Agriculture')) {
          flow.farmCategory = fetchedCategory;
          changed = true;
        }
        const fetchedSkills = Array.isArray(laborReq.skills) ? laborReq.skills.filter(Boolean) : [];
        if (fetchedSkills.length && (!Array.isArray(flow.skills) || flow.skills.length < fetchedSkills.length)) {
          flow.skills = fetchedSkills;
          changed = true;
        }
        const fetchedSites = normalizeFetchedFarmSites(
          laborReq.farm_sites || laborReq.farmSites,
          laborReq.location || flow.location,
          laborReq.workers_needed ?? laborReq.workersNeeded ?? flow.workersNeeded
        );
        const existingSites = Array.isArray(flow.farmSites) ? flow.farmSites : [];
        const existingHasLoc = existingSites.some((s) => String(s?.location || '').trim());
        const fetchedHasLoc = fetchedSites.some((s) => String(s?.location || '').trim());
        if (fetchedSites.length && (!existingSites.length || fetchedSites.length > existingSites.length || (!existingHasLoc && fetchedHasLoc))) {
          flow.farmSites = fetchedSites;
          changed = true;
        }
        const fetchedLoc = String(laborReq.location || fetchedSites[0]?.location || '').trim();
        if (fetchedLoc && !String(flow.location || '').trim()) {
          flow.location = fetchedLoc;
          changed = true;
        }
        const siteWorkersSum = (flow.farmSites || []).reduce((sum, s) => sum + (Number(s?.workersNeeded) || 0), 0);
        const fetchedWorkers = siteWorkersSum || Number(laborReq.workers_needed ?? laborReq.workersNeeded ?? 0);
        if (fetchedWorkers > 0 && (!Number(flow.workersNeeded) || Number(flow.workersNeeded) !== fetchedWorkers)) {
          flow.workersNeeded = fetchedWorkers;
          changed = true;
        }
        const fetchedRate = Number(laborReq.hourly_rate ?? laborReq.hourlyRate);
        if (Number.isFinite(fetchedRate) && fetchedRate > 0 && (!Number(flow.hourlyRate) || Number(flow.hourlyRate) !== fetchedRate)) {
          flow.hourlyRate = fetchedRate;
          changed = true;
        }
        const fetchedExp = Number(laborReq.experience_years ?? laborReq.experienceYears);
        if (Number.isFinite(fetchedExp) && fetchedExp >= 0 && (flow.experienceYears == null || Number(flow.experienceYears) !== fetchedExp)) {
          flow.experienceYears = fetchedExp;
          changed = true;
        }
        const fetchedStart = String(laborReq.start_date || laborReq.startDate || '').trim();
        if (fetchedStart && !flow.startDate) {
          flow.startDate = fetchedStart;
          if (!flow.dateNeeded) flow.dateNeeded = fetchedStart;
          changed = true;
        }
        const fetchedEnd = String(laborReq.end_date || laborReq.endDate || '').trim();
        if (fetchedEnd && !flow.endDate) {
          flow.endDate = fetchedEnd;
          changed = true;
        }
        const fetchedStartTime = String(laborReq.start_time || laborReq.startTime || '').trim();
        if (fetchedStartTime && !flow.startTime) {
          flow.startTime = fetchedStartTime;
          changed = true;
        }
        const fetchedEndTime = String(laborReq.end_time || laborReq.endTime || '').trim();
        if (fetchedEndTime && !flow.endTime) {
          flow.endTime = fetchedEndTime;
          changed = true;
        }
        const fetchedWeeks = Number(laborReq.duration_weeks ?? laborReq.durationWeeks);
        if (Number.isFinite(fetchedWeeks) && fetchedWeeks > 0 && !Number(flow.durationWeeks)) {
          flow.durationWeeks = fetchedWeeks;
          changed = true;
        }
        const fetchedNotes = String(laborReq.notes || '').trim();
        if (fetchedNotes && !String(flow.notes || '').trim()) {
          flow.notes = fetchedNotes;
          changed = true;
        }
        if (laborReq.client_id && !flow.clientId) {
          flow.clientId = String(laborReq.client_id);
          changed = true;
        }
      }

      const clientId = flow.clientId || laborReq?.client_id || null;
      if (clientId && typeof api.getClient === 'function') {
        try {
          const clientDoc = await api.getClient(String(clientId));
          if (clientDoc && typeof clientDoc === 'object') {
            const cName = String(clientDoc.full_name || clientDoc.name || clientDoc.fullName || '').trim();
            const cPhone = String(clientDoc.phone || clientDoc.contact_number || clientDoc.contactNumber || clientDoc.mobile || '').trim();
            const cEmail = String(clientDoc.email || '').trim();
            const cFarm = String(clientDoc.farm_name || clientDoc.farmName || clientDoc.business_name || '').trim();
            if (cName && (!flow.clientName || flow.clientName === 'Client')) {
              flow.clientName = cName;
              changed = true;
            }
            if (cPhone && flow.clientPhone !== cPhone) {
              flow.clientPhone = cPhone;
              changed = true;
            }
            if (cEmail && flow.clientEmail !== cEmail) {
              flow.clientEmail = cEmail;
              changed = true;
            }
            if (cFarm && flow.clientFarmName !== cFarm) {
              flow.clientFarmName = cFarm;
              changed = true;
            }
          }
        } catch (e) { /* ignore client fetch error */ }
      }

      if (changed) {
        Flow.upsertFlow(flow);
        syncRequestsFromFlow();
        renderClientRequests();
        renderAgencyNewRequestBanner();
      }
      if (document.getElementById('agencyRequestView')?.classList.contains('is-active') && String(state.activeDetailFlowId) === String(flow.id)) {
        renderAgencyRequestScreen();
      }
      if (document.getElementById('agencyDeployWorkerView')?.classList.contains('is-active') && String(state.activeDeployFlowId) === String(flow.id)) {
        renderAgencyDeployScreen();
      }
    } finally {
      requestHydrationInFlight.delete(key);
    }
  }

  async function refreshJobRequests(opts) {
    const Flow = flowApi();
    if (!Flow) return;
    const now = Date.now();
    if (!opts?.force && now - lastJobRequestsRefreshAt < 4000) {
      syncRequestsFromFlow();
      renderClientRequests();
      renderAgencyNewRequestBanner();
      return;
    }
    lastJobRequestsRefreshAt = now;
    const agencyId = getAgencyId();
    try {
      if (typeof Flow.hydrate === 'function' && (agencyId || getAgencyDisplayName())) {
        await Flow.hydrate({ agencyId, agencyName: getAgencyDisplayName() });
      }
    } catch (e) { /* ignore hydration error */ }
    syncRequestsFromFlow();
    renderClientRequests();
    renderAgencyNewRequestBanner();
    updateKpis();
    if (document.getElementById('agencyRequestView')?.classList.contains('is-active')) {
      renderAgencyRequestScreen();
    }
    if (document.getElementById('agencyDeployWorkerView')?.classList.contains('is-active')) {
      renderAgencyDeployScreen();
    }
    // Enrich visible/recent requests that are missing labor_requests or client fields in the background
    const toEnrich = (state.requests || [])
      .filter((r) => r && r.jobId && (
        !r.workType
        || !r.startDate
        || !r.endDate
        || !r.location
        || !(Array.isArray(r.skills) && r.skills.length)
        || !(Array.isArray(r.farmSites) && r.farmSites.length)
        || (!r.clientPhone && !r.clientEmail)
      ))
      .slice(0, 10);
    if (toEnrich.length) {
      Promise.allSettled(toEnrich.map((r) => hydrateRequestDetailsFromDb(r.flowId || r.id)));
    }
  }

  function openAgencyRequestScreen(flowId, opts) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    const r = flow ? Flow.flowToAgencyRequest(flow) : state.requests.find((x) => x.id === flowId || x.flowId === flowId);
    if (!r) return;
    closeRequestDetailModal();
    state.activeDetailFlowId = flow?.id || r.flowId || flowId;

    renderAgencyRequestScreen();
    window.agencyPortalShowView?.('requestWorkspace');
    hydrateRequestDetailsFromDb(state.activeDetailFlowId);
  }

  function renderAgencyRequestScreen() {
    const Flow = flowApi();
    const flowId = state.activeDetailFlowId;
    const flow = resolveRequestFlow(flowId, true);
    const r = flow ? Flow.flowToAgencyRequest(flow) : state.requests.find((x) => x.id === flowId || x.flowId === flowId);
    if (!r) return;

    const F = Flow?.FLOW;
    const fs = flow?.flowStatus || r.flowStatus || (Flow ? Flow.legacyAgencyStatusToFlow(r.status) : null);
    const isIncoming = fs === F?.REQUEST_SENT || fs === F?.WAITING || ['New Request', 'Under Review', 'Waiting'].includes(r.status);
    const isRejected = fs === F?.REJECTED || r.status === 'Rejected';
    const isTerminated = fs === F?.TERMINATED;
    const isCompleted = fs === F?.JOB_COMPLETED || fs === F?.RATED_ARCHIVED || r.status === 'Completed';
    const isInProgress = fs === F?.JOB_IN_PROGRESS || r.status === 'Active' || r.status === 'In Progress';
    const hasNotarized = flowHasNotarizedContract(flow);
    const sites = farmSitesOf(flow || r);
    const remainingFarms = flow ? remainingFarmsToDeploy(flow) : sites;
    const allFarmsDeployed = hasNotarized && sites.length > 0 && remainingFarms.length === 0 && flowHasCrew(flow);
    const canUploadContract = !isIncoming && !isRejected && !isTerminated && !isCompleted;
    const canDeploy = Boolean(flow && hasNotarized && !isRejected && !isTerminated && !isCompleted);

    const titleEl = document.getElementById('agencyReqTitle');
    const statusPill = document.getElementById('agencyReqStatusPill');
    const codeMeta = document.getElementById('agencyReqCodeMeta');
    if (titleEl) titleEl.textContent = r.jobTitle || 'Job Request';
    if (codeMeta) codeMeta.textContent = `${shortRequestCode(r)} · Received ${formatDateTime(r.receivedAt)}`;
    if (statusPill) {
      let pillLabel = r.status || 'New Request';
      let pillTone = '';
      if (isIncoming) { pillLabel = 'New Request'; pillTone = ' is-pending'; }
      else if (isRejected) { pillLabel = 'Declined'; pillTone = ' is-pending'; }
      else if (!hasNotarized && !isCompleted && !isTerminated) { pillLabel = 'Awaiting Notarized Contract'; pillTone = ' is-warning'; }
      else if (canDeploy && !allFarmsDeployed) { pillLabel = 'Ready to Deploy'; pillTone = ' is-ready'; }
      else if (allFarmsDeployed && !isInProgress && !isCompleted) { pillLabel = 'Workers Deployed'; pillTone = ' is-ready'; }
      else if (isInProgress) { pillLabel = 'Active'; pillTone = ' is-ready'; }
      else if (isCompleted) { pillLabel = 'Completed'; pillTone = ' is-ready'; }
      statusPill.textContent = pillLabel;
      statusPill.className = `jp-farm-pill${pillTone}`;
    }

    // Top-header actions (Accept / Decline on new request, Upload Notarized Contract after accept, Deploy Workers after notarized upload)
    const actionsEl = document.getElementById('agencyReqTopActions');
    if (actionsEl) {
      const detailId = escapeHtml(state.activeDetailFlowId);
      let topHtml = '';
      if (isIncoming) {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-danger-outline" data-action="decline-request" data-id="${detailId}">
            <i class="fas fa-times" aria-hidden="true"></i><span>Decline</span>
          </button>
          <button type="button" class="jp-btn jp-btn-primary" data-action="approve-request" data-id="${detailId}">
            <i class="fas fa-check" aria-hidden="true"></i><span>Confirm</span>
          </button>`;
      } else if (isRejected || isTerminated) {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>`;
      } else if (!hasNotarized && canUploadContract) {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>
          <button type="button" class="jp-btn jp-btn-primary" data-action="upload-contract-request" data-id="${detailId}">
            <i class="fas fa-file-upload" aria-hidden="true"></i><span>Upload &amp; send contract</span>
          </button>`;
      } else if (canDeploy && !allFarmsDeployed) {
        const nextSite = remainingFarms[0] || sites[0];
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>
          <button type="button" class="jp-btn jp-btn-primary" data-deploy-farm-btn="${escapeHtml(nextSite?.id || '')}" data-flow-id="${detailId}">
            <i class="fas fa-users" aria-hidden="true"></i><span>Deploy workers</span>
          </button>`;
      } else if (allFarmsDeployed && !isInProgress && !isCompleted) {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>
          <button type="button" class="jp-btn jp-btn-primary" data-action="mark-in-progress" data-id="${detailId}">
            <i class="fas fa-play" aria-hidden="true"></i><span>Mark Active</span>
          </button>`;
      } else if (isInProgress && !isCompleted) {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>
          <button type="button" class="jp-btn jp-btn-primary" data-action="mark-completed" data-id="${detailId}">
            <i class="fas fa-check-double" aria-hidden="true"></i><span>Mark Completed</span>
          </button>`;
      } else {
        topHtml = `
          <button type="button" class="jp-btn jp-btn-ghost" data-action="chat-request" data-id="${detailId}">
            <i class="fas fa-comments" aria-hidden="true"></i><span>Chat</span>
          </button>`;
      }
      actionsEl.innerHTML = topHtml;
    }

    // 4-Step Workflow Stepper
    const stepperEl = document.getElementById('agencyReqStepper');
    if (stepperEl) {
      const step1 = isIncoming ? 'is-current' : (isRejected ? '' : 'is-done');
      const step2 = isIncoming || isRejected ? '' : (hasNotarized ? 'is-done' : 'is-current');
      const step3 = isIncoming || isRejected ? '' : (hasNotarized ? 'is-done' : 'is-current');
      const step4 = !hasNotarized || isRejected ? '' : (allFarmsDeployed || isCompleted ? 'is-done' : 'is-current');
      const iconOrNum = (cls, num) => (cls === 'is-done' ? '<i class="fas fa-check" aria-hidden="true"></i>' : String(num));
      stepperEl.innerHTML = `
        <div class="ar-step ${step1}">
          <span class="ar-step-num">${iconOrNum(step1, 1)}</span>
          <div class="ar-step-copy"><strong>Review Request</strong><span>${isIncoming ? 'Accept or decline' : (isRejected ? 'Declined' : 'Accepted')}</span></div>
        </div>
        <div class="ar-step ${step2}">
          <span class="ar-step-num">${iconOrNum(step2, 2)}</span>
          <div class="ar-step-copy"><strong>Walk-in Signing</strong><span>${hasNotarized ? 'Completed' : (isIncoming ? 'Pending accept' : 'Client notified')}</span></div>
        </div>
        <div class="ar-step ${step3}">
          <span class="ar-step-num">${iconOrNum(step3, 3)}</span>
          <div class="ar-step-copy"><strong>Notarized Contract</strong><span>${hasNotarized ? 'Uploaded' : 'Upload required'}</span></div>
        </div>
        <div class="ar-step ${step4}">
          <span class="ar-step-num">${iconOrNum(step4, 4)}</span>
          <div class="ar-step-copy"><strong>Deploy Workers</strong><span>${allFarmsDeployed ? 'All farms deployed' : (hasNotarized ? `${sites.length - remainingFarms.length}/${sites.length} farms` : 'Locked')}</span></div>
        </div>`;
    }

    // Job Information Grid (complete fetched job & client data)
    const infoGrid = document.getElementById('agencyReqInfoGrid');
    if (infoGrid) {
      const record = flow || r;
      const neededWorkers = Math.max(1, requestedCrewCap(record));
      const startDate = r.startDate || r.dateNeeded || '';
      const endDate = r.endDate || '';
      const days = inclusiveJobDays(startDate, endDate || startDate);
      const rateNum = Number(r.hourlyRate) || 0;
      const estTotal = rateNum > 0 ? Math.round(neededWorkers * rateNum * days) : 0;
      const skillsList = requestSkillNames(record);
      const clientContactParts = [r.clientPhone, r.clientEmail].filter(Boolean);
      const clientLabel = r.clientFarmName
        ? `${r.clientName || 'Client'} (${r.clientFarmName})`
        : (r.clientName || 'Client');
      const shiftText = (r.startTime || r.endTime)
        ? `${formatClock(r.startTime) || '—'} – ${formatClock(r.endTime) || '—'}`
        : '—';
      const datesText = startDate
        ? `${formatDate(startDate)} – ${endDate ? formatDate(endDate) : '—'} (${days} day${days === 1 ? '' : 's'})`
        : '—';

      infoGrid.innerHTML = `
        <div class="ar-info-cell"><span><i class="fas fa-briefcase" aria-hidden="true"></i> Job title</span><strong>${escapeHtml(r.jobTitle || 'Untitled request')}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-user" aria-hidden="true"></i> Client</span><strong>${escapeHtml(clientLabel)}</strong></div>
        ${clientContactParts.length ? `<div class="ar-info-cell"><span><i class="fas fa-address-book" aria-hidden="true"></i> Client contact</span><strong>${escapeHtml(clientContactParts.join(' · '))}</strong></div>` : ''}
        <div class="ar-info-cell"><span><i class="fas fa-layer-group" aria-hidden="true"></i> Type of work</span><strong>${escapeHtml(r.workType || '—')}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-seedling" aria-hidden="true"></i> Farm category</span><strong>${escapeHtml(r.farmCategory || 'General Agriculture')}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-coins" aria-hidden="true"></i> Daily rate</span><strong>${escapeHtml(formatPesoRate(r.hourlyRate))}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-award" aria-hidden="true"></i> Experience wanted</span><strong>${Number(r.experienceYears) || 0} year${Number(r.experienceYears) === 1 ? '' : 's'}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-users" aria-hidden="true"></i> Workers needed</span><strong>${neededWorkers} worker${neededWorkers === 1 ? '' : 's'}</strong></div>
        <div class="ar-info-cell"><span><i class="far fa-calendar-alt" aria-hidden="true"></i> Schedule</span><strong>${escapeHtml(datesText)}</strong></div>
        <div class="ar-info-cell"><span><i class="far fa-clock" aria-hidden="true"></i> Daily shift</span><strong>${escapeHtml(shiftText)}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-calculator" aria-hidden="true"></i> Est. total labor</span><strong>${estTotal > 0 ? `₱${estTotal.toLocaleString('en-PH')}` : '—'}</strong></div>
        <div class="ar-info-cell"><span><i class="fas fa-map-pin" aria-hidden="true"></i> Farms</span><strong>${sites.length} location${sites.length === 1 ? '' : 's'}</strong></div>
        ${skillsList.length ? `<div class="ar-info-cell is-full"><span><i class="fas fa-tools" aria-hidden="true"></i> Skills required</span><div class="ar-skill-chips" style="padding:4px 0 0;">${skillsList.map((s) => `<span class="ar-skill-chip">${escapeHtml(s)}</span>`).join('')}</div></div>` : ''}
        ${r.notes ? `<div class="ar-info-cell is-full"><span><i class="fas fa-sticky-note" aria-hidden="true"></i> Client notes</span><strong>${escapeHtml(r.notes)}</strong></div>` : ''}`;
    }

    // Notarized Contract Strip
    const contractStrip = document.getElementById('agencyReqContractStrip');
    if (contractStrip) {
      const detailId = escapeHtml(state.activeDetailFlowId);
      contractStrip.className = `ar-contract-strip${hasNotarized ? ' is-uploaded' : ''}`;
      if (hasNotarized) {
        contractStrip.innerHTML = `
          <div class="ar-contract-info">
            <span class="ar-contract-icon"><i class="fas fa-file-contract" aria-hidden="true"></i></span>
            <div class="ar-contract-copy">
              <strong>Notarized contract uploaded</strong>
              <span>${escapeHtml(flow.contract.fileName)} · ${formatDate(flow.contract.uploadedDate)}</span>
            </div>
          </div>
          <div class="ma-card-head-tools">
            <button type="button" class="jp-btn jp-btn-ghost" data-action="view-contract-flow" data-id="${detailId}">
              <i class="far fa-eye" aria-hidden="true"></i><span>View</span>
            </button>
            <button type="button" class="jp-btn jp-btn-secondary" data-action="upload-contract-request" data-id="${detailId}">
              <i class="fas fa-sync-alt" aria-hidden="true"></i><span>Replace</span>
            </button>
          </div>`;
      } else if (isIncoming) {
        contractStrip.innerHTML = `
          <div class="ar-contract-info">
            <span class="ar-contract-icon"><i class="fas fa-file-signature" aria-hidden="true"></i></span>
            <div class="ar-contract-copy">
              <strong>Contract step locked</strong>
              <span>Accept the request first to notify the client for walk-in contract signing.</span>
            </div>
          </div>`;
      } else if (isRejected || isTerminated) {
        contractStrip.innerHTML = `
          <div class="ar-contract-info">
            <span class="ar-contract-icon"><i class="fas fa-ban" aria-hidden="true"></i></span>
            <div class="ar-contract-copy">
              <strong>Request closed</strong>
              <span>No contract upload required.</span>
            </div>
          </div>`;
      } else {
        contractStrip.innerHTML = `
          <div class="ar-contract-info">
            <span class="ar-contract-icon"><i class="fas fa-file-upload" aria-hidden="true"></i></span>
            <div class="ar-contract-copy">
              <strong>Awaiting notarized contract</strong>
              <span>Client has been notified to walk in and sign. Upload the notarized contract to unlock worker deployment.</span>
            </div>
          </div>
          <button type="button" class="jp-btn jp-btn-primary" data-action="upload-contract-request" data-id="${detailId}">
            <i class="fas fa-file-upload" aria-hidden="true"></i><span>Upload notarized contract</span>
          </button>`;
      }
    }

    // Bottom Farm List (for multi-farm, click each farm to deploy its workers; for single farm, click goes to worker pool)
    const farmsPill = document.getElementById('agencyReqFarmsPill');
    const farmRowsEl = document.getElementById('agencyReqFarmRows');
    if (farmsPill) {
      farmsPill.textContent = `${sites.length} farm${sites.length === 1 ? '' : 's'}`;
    }
    if (farmRowsEl) {
      const detailId = escapeHtml(state.activeDetailFlowId);
      farmRowsEl.innerHTML = sites.map((site, idx) => {
        const siteId = String(site.id || `farm-${idx + 1}`);
        const quota = Math.max(1, Number(site.workersNeeded) || 1);
        const assignedIds = flow ? siteAssignedWorkerIds(flow, siteId) : [];
        const assignedCount = assignedIds.length;
        const isFarmDone = assignedCount >= quota;
        const assignedNames = assignedIds.map((wid) => findWorkerById(wid)?.fullName || wid).slice(0, 3);
        const statusCls = !hasNotarized ? '' : (isFarmDone ? ' is-deployed' : ' is-ready');
        const statusText = !hasNotarized
          ? 'Locked (upload contract)'
          : (isFarmDone ? 'Deployed' : (assignedCount > 0 ? 'Partial' : 'Ready to deploy'));
        const rowClickable = canDeploy ? ' is-clickable' : '';
        const actionBtn = canDeploy
          ? `<button type="button" class="jp-btn ${isFarmDone ? 'jp-btn-secondary' : 'jp-btn-primary'}" data-deploy-farm-btn="${escapeHtml(siteId)}" data-flow-id="${detailId}">
              <i class="fas ${isFarmDone ? 'fa-user-edit' : 'fa-users'}" aria-hidden="true"></i>
              <span>${isFarmDone ? 'Manage crew' : 'Deploy workers'}</span>
            </button>`
          : `<span class="ar-farm-status"><i class="fas fa-lock" aria-hidden="true"></i> Locked</span>`;
        return `<div class="ar-farm-row${rowClickable}${isFarmDone ? ' is-done' : ''}" ${canDeploy ? `data-deploy-farm-row="${escapeHtml(siteId)}" data-flow-id="${detailId}"` : ''}>
          <div class="ar-farm-name"><i class="fas fa-tractor" aria-hidden="true"></i> ${escapeHtml(site.name || `Farm ${idx + 1}`)}</div>
          <div class="ar-farm-addr"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> <span>${escapeHtml(site.location || r.location || '—')}</span></div>
          <div class="ar-farm-quota">
            ${assignedCount} / ${quota} workers
            ${assignedNames.length ? `<small>${escapeHtml(assignedNames.join(', '))}${assignedIds.length > 3 ? ` +${assignedIds.length - 3}` : ''}</small>` : '<small>Not assigned yet</small>'}
          </div>
          <div><span class="ar-farm-status${statusCls}">${escapeHtml(statusText)}</span></div>
          <div class="ar-farm-actions">${actionBtn}</div>
        </div>`;
      }).join('') || '<div class="ma-empty-state"><i class="fas fa-map-marker-alt"></i><strong>No farms listed</strong></div>';
    }
  }

  function openAgencyDeployScreen(flowId, siteId, opts) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    if (!flowHasNotarizedContract(flow)) {
      return Swal.fire('Notarized contract required', 'Upload and send the notarized contract first to unlock worker deployment.', 'info');
    }
    const sites = farmSitesOf(flow);
    const targetSite = sites.find((s) => String(s.id) === String(siteId)) || remainingFarmsToDeploy(flow)[0] || sites[0] || {
      id: 'farm-1',
      name: 'Farm 1',
      location: flow.location || '',
      workersNeeded: requestedCrewCap(flow),
    };

    const isSameJob = String(state.activeDeployFlowId || '') === String(flow.id);
    state.activeDetailFlowId = flow.id;
    state.activeDeployFlowId = flow.id;
    state.activeDeploySiteId = String(targetSite.id);
    state.deployReturnView = opts?.returnView || 'requestWorkspace';
    state.deploySearchQuery = '';
    state.deployWorkerFilter = 'all';
    state.deployWorkersPage = 1;
    state.deployFarmsPage = 1;
    if (!isSameJob) {
      state.deployPickedBySite = {};
      state.deployJobInfoCollapsed = false;
    }
    const searchInput = document.getElementById('agencyDeploySearchInput');
    if (searchInput) searchInput.value = '';

    // Pre-select workers currently assigned (or drafted) for this farm
    state.deployPickedWorkerIds = Array.isArray(state.deployPickedBySite?.[state.activeDeploySiteId])
      ? state.deployPickedBySite[state.activeDeploySiteId].slice()
      : siteAssignedWorkerIds(flow, targetSite.id);

    const cp = document.getElementById('agencyDeployContactPerson');
    const cph = document.getElementById('agencyDeployContactPhone');
    if (cp) cp.value = flow.deployment?.agencyContactPerson || state.profile.repName || '';
    if (cph) cph.value = flow.deployment?.agencyContactPhone || state.profile.phone || '';

    renderAgencyDeployScreen();
    window.agencyPortalShowView?.('deployWorkspace');
    hydrateRequestDetailsFromDb(flow.id);
  }

  function switchDeployActiveFarm(nextSiteId) {
    const flow = resolveRequestFlow(state.activeDeployFlowId || state.activeDetailFlowId, true);
    if (!flow) return;
    const prevSiteId = String(state.activeDeploySiteId || '');
    if (prevSiteId) {
      state.deployPickedBySite = state.deployPickedBySite || {};
      state.deployPickedBySite[prevSiteId] = (state.deployPickedWorkerIds || []).slice();
    }
    const targetId = String(nextSiteId || '');
    state.activeDeploySiteId = targetId;
    state.deployWorkersPage = 1;
    state.deployPickedWorkerIds = Array.isArray(state.deployPickedBySite?.[targetId])
      ? state.deployPickedBySite[targetId].slice()
      : siteAssignedWorkerIds(flow, targetId);
    renderAgencyDeployScreen();
  }

  function personInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'WK';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function renderAgencyDeployScreen() {
    const rowsEl = document.getElementById('agencyDeployWorkerRows');
    if (!rowsEl) return;
    const flow = resolveRequestFlow(state.activeDeployFlowId || state.activeDetailFlowId, true);
    if (!flow) return;

    const sites = farmSitesOf(flow);
    const targetSite = sites.find((s) => String(s.id) === String(state.activeDeploySiteId)) || sites[0] || {
      id: 'farm-1',
      name: 'Farm 1',
      location: flow.location || '',
      workersNeeded: requestedCrewCap(flow),
    };
    const siteId = String(targetSite.id);
    state.activeDeploySiteId = siteId;
    const farmQuota = Math.max(1, Number(targetSite.workersNeeded) || requestedCrewCap(flow));

    // Overall progress pill in sticky header
    const totalNeeded = sites.reduce((sum, s) => sum + Math.max(1, Number(s.workersNeeded) || 1), 0);
    const totalDeployed = sites.reduce((sum, s) => sum + siteAssignedWorkerIds(flow, s.id).length, 0);
    const overallPill = document.getElementById('agencyDeployOverallPill');
    if (overallPill) {
      overallPill.textContent = `${totalDeployed} / ${totalNeeded} workers deployed`;
      overallPill.className = `jp-farm-pill ${totalDeployed >= totalNeeded && totalNeeded > 0 ? 'is-ready' : ''}`;
    }

    // Top Full-Width Collapsible Job Information Card
    const jobInfoCard = document.getElementById('wdJobInfoCard');
    const toggleBtn = document.getElementById('wdToggleJobInfoBtn');
    const inlineSummary = document.getElementById('wdJobInlineSummary');
    if (jobInfoCard) {
      jobInfoCard.classList.toggle('is-collapsed', Boolean(state.deployJobInfoCollapsed));
    }
    if (toggleBtn) {
      const collapsed = Boolean(state.deployJobInfoCollapsed);
      toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      toggleBtn.innerHTML = collapsed
        ? '<i class="fas fa-chevron-down" aria-hidden="true"></i><span>Expand</span>'
        : '<i class="fas fa-chevron-up" aria-hidden="true"></i><span>Hide</span>';
    }
    if (inlineSummary) {
      inlineSummary.textContent = `${flow.jobTitle || 'Job'} · ${flow.clientName || 'Client'} · ${totalNeeded} workers · ${formatPesoRate(flow.hourlyRate)}`;
    }

    const summaryEl = document.getElementById('agencyDeploySummaryGrid');
    if (summaryEl) {
      summaryEl.innerHTML = `
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-briefcase" aria-hidden="true"></i> Job title</span>
          <span class="ma-summary-value" title="${escapeHtml(flow.jobTitle || '')}">${escapeHtml(flow.jobTitle || 'Job')}</span>
        </div>
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-user" aria-hidden="true"></i> Client</span>
          <span class="ma-summary-value">${escapeHtml(flow.clientName || 'Client')}</span>
        </div>
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-layer-group" aria-hidden="true"></i> Type of work</span>
          <span class="ma-summary-value">${escapeHtml(flow.workType || '—')}</span>
        </div>
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-coins" aria-hidden="true"></i> Daily rate</span>
          <span class="ma-summary-value">${escapeHtml(formatPesoRate(flow.hourlyRate))}</span>
        </div>
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-calendar-alt" aria-hidden="true"></i> Schedule</span>
          <span class="ma-summary-value">${formatDate(flow.startDate)} – ${formatDate(flow.endDate) || '—'}</span>
        </div>
        <div class="ma-summary-item">
          <span class="ma-summary-label"><i class="fas fa-file-contract" aria-hidden="true"></i> Contract</span>
          <span class="ma-summary-value" title="${escapeHtml(flow.contract?.fileName || '')}">${escapeHtml(flow.contract?.fileName || 'Notarized on file')}</span>
        </div>`;
    }

    // Left Column: Farm List (paginated at 10 farms per page)
    const farmsCountPill = document.getElementById('wdFarmsCountPill');
    if (farmsCountPill) {
      farmsCountPill.textContent = `${sites.length} farm${sites.length === 1 ? '' : 's'}`;
    }
    const farmListEl = document.getElementById('wdFarmList');
    if (farmListEl) {
      const farmTotalPages = Math.max(1, Math.ceil(sites.length / PAGE_SIZE_DEFAULT));
      state.deployFarmsPage = Math.min(Math.max(1, Number(state.deployFarmsPage) || 1), farmTotalPages);
      const farmStart = (state.deployFarmsPage - 1) * PAGE_SIZE_DEFAULT;
      const pageFarms = sites.slice(farmStart, farmStart + PAGE_SIZE_DEFAULT);

      farmListEl.innerHTML = pageFarms.map((s, i) => {
        const sid = String(s.id || `farm-${farmStart + i + 1}`);
        const isActive = sid === siteId;
        const quota = Math.max(1, Number(s.workersNeeded) || 1);
        const deployedCount = siteAssignedWorkerIds(flow, sid).length;
        const pct = Math.min(100, Math.round((deployedCount / quota) * 100));
        const isDone = deployedCount >= quota;
        const statusCls = isDone ? ' is-deployed' : ' is-ready';
        const statusLabel = isDone ? 'Deployed' : (deployedCount > 0 ? 'Partial' : 'Pending');
        return `<button type="button" class="wd-farm-item${isActive ? ' is-active' : ''}" data-wd-farm-id="${escapeHtml(sid)}">
          <div class="wd-farm-item-top">
            <span class="wd-farm-item-name"><i class="fas fa-tractor" aria-hidden="true"></i> ${escapeHtml(s.name || `Farm ${farmStart + i + 1}`)}</span>
            <span class="ar-farm-status${statusCls}">${escapeHtml(statusLabel)}</span>
          </div>
          <span class="wd-farm-item-addr"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> <span>${escapeHtml(s.location || flow.location || '—')}</span></span>
          <div class="wd-farm-bar"><i style="width:${pct}%;"></i></div>
          <div class="wd-farm-item-foot">
            <span>${deployedCount} / ${quota} workers</span>
            <span>${isActive ? 'Editing →' : 'Click to deploy'}</span>
          </div>
        </button>`;
      }).join('');

      renderPaginationBar('wdFarmsPagination', {
        page: state.deployFarmsPage,
        pageSize: PAGE_SIZE_DEFAULT,
        total: sites.length,
        onPage: (nextPage) => {
          state.deployFarmsPage = nextPage;
          renderAgencyDeployScreen();
        },
      });
    }

    // Right Column: Worker Pool for currently active farm (Confirm Deployment lives here ONLY)
    const otherFarmMap = new Map();
    sites.forEach((s) => {
      if (String(s.id) === siteId) return;
      siteAssignedWorkerIds(flow, s.id).forEach((wid) => {
        otherFarmMap.set(String(wid), s.name || 'Another farm');
      });
    });

    const pickedSet = new Set((state.deployPickedWorkerIds || []).map(String));
    const activeFarmTitle = document.getElementById('wdActiveFarmTitle');
    const activeFarmSub = document.getElementById('wdActiveFarmSub');
    const countPill = document.getElementById('agencyDeployCountPill');
    const confirmBtn = document.getElementById('agencyDeployConfirmBtn');

    if (activeFarmTitle) {
      activeFarmTitle.textContent = `${targetSite.name || 'Farm 1'} · Worker Pool`;
    }
    if (activeFarmSub) {
      activeFarmSub.innerHTML = `<i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escapeHtml(targetSite.location || flow.location || '—')}`;
    }
    if (countPill) {
      countPill.textContent = `${pickedSet.size} / ${farmQuota} selected`;
      countPill.className = `jp-farm-pill ${pickedSet.size === farmQuota ? 'is-ready' : (pickedSet.size > farmQuota ? 'is-pending' : '')}`;
    }
    if (confirmBtn) {
      confirmBtn.disabled = pickedSet.size === 0 || pickedSet.size > farmQuota;
    }

    document.querySelectorAll('#wdWorkerFilterPills .wd-filter-pill').forEach((pill) => {
      pill.classList.toggle('is-active', (pill.dataset.wdFilter || 'all') === (state.deployWorkerFilter || 'all'));
    });

    const q = String(state.deploySearchQuery || '').trim().toLowerCase();
    const alreadyOnThisSiteSet = new Set(siteAssignedWorkerIds(flow, siteId));
    const scored = (state.workers || []).map((w) => {
      const wid = String(w.id);
      const onOtherFarm = otherFarmMap.get(wid) || '';
      const alreadyHere = alreadyOnThisSiteSet.has(wid);
      const bucket = workerStatusBucket(w);
      const busy = alreadyHere ? '' : workerBusyHint(w, flow);
      const isAvail = !onOtherFarm && (alreadyHere || (bucket === 'Available' && !busy));
      return {
        ...w,
        closeness: scoreWorkerCloseness(flow, w),
        meets: workerMeetsSkillRequest(w, flow),
        onOtherFarm,
        alreadyHere,
        bucket,
        busy,
        isAvail,
      };
    }).sort((a, b) => {
      const aPicked = pickedSet.has(String(a.id)) ? 1 : 0;
      const bPicked = pickedSet.has(String(b.id)) ? 1 : 0;
      if (aPicked !== bPicked) return bPicked - aPicked;
      const aAvail = a.isAvail ? 1 : 0;
      const bAvail = b.isAvail ? 1 : 0;
      if (aAvail !== bAvail) return bAvail - aAvail;
      const skill = (b.meets ? 1 : 0) - (a.meets ? 1 : 0);
      if (skill) return skill;
      return (Number(b.closeness) || 0) - (Number(a.closeness) || 0);
    });

    const filterMode = state.deployWorkerFilter || 'all';
    const filtered = scored.filter((w) => {
      if (filterMode === 'recommended' && !w.meets) return false;
      if (filterMode === 'available' && !w.isAvail) return false;
      if (!q) return true;
      return [w.fullName, w.location, ...workerSkillNames(w)].join(' ').toLowerCase().includes(q);
    });

    // 10 rows per page pagination
    const workerTotalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE_DEFAULT));
    state.deployWorkersPage = Math.min(Math.max(1, Number(state.deployWorkersPage) || 1), workerTotalPages);
    const pageStart = (state.deployWorkersPage - 1) * PAGE_SIZE_DEFAULT;
    const pageWorkers = filtered.slice(pageStart, pageStart + PAGE_SIZE_DEFAULT);

    const atCap = pickedSet.size >= farmQuota;
    rowsEl.innerHTML = pageWorkers.length ? pageWorkers.map((w, idx) => {
      const wid = String(w.id);
      const globalRank = pageStart + idx + 1;
      const isSelected = pickedSet.has(wid);
      const unavailableReason = w.onOtherFarm
        ? `Assigned to ${w.onOtherFarm}`
        : (!w.alreadyHere && w.bucket !== 'Available' ? w.bucket : (w.busy || ''));
      const lockedByCap = !isSelected && atCap;
      const disabled = Boolean(!isAgencyVerified() || unavailableReason || lockedByCap);
      const rowCls = isSelected ? ' is-selected' : (disabled ? ' is-locked' : '');
      const skills = workerSkillNames(w).slice(0, 3);
      const scoreTone = w.closeness >= 70 ? '' : (w.closeness >= 45 ? ' is-mid' : ' is-low');
      const expText = `${Number(w.experience ?? w.yearsExperience) || 0} yrs`;
      const rateText = w.dailyRate ? formatPesoRate(w.dailyRate) : '—';
      const toggleLabel = unavailableReason
        ? `<span>${escapeHtml(w.onOtherFarm ? w.onOtherFarm : w.bucket)}</span>`
        : (isSelected
          ? '<i class="fas fa-check" aria-hidden="true"></i><span>Selected</span>'
          : '<i class="fas fa-plus" aria-hidden="true"></i><span>Select</span>');

      return `<div class="ma-agency-row${rowCls}" data-deploy-worker-row="${escapeHtml(wid)}">
        <div class="ma-col-select">
          <input type="checkbox" class="ma-checkbox" data-deploy-worker-toggle="${escapeHtml(wid)}"
            aria-label="Select ${escapeHtml(w.fullName)}" ${isSelected ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
          <span class="ma-rank-badge${w.meets ? ' is-top' : ''}">#${globalRank}</span>
        </div>
        <div class="ma-col-agency">
          <span class="ma-agency-avatar" aria-hidden="true">${escapeHtml(personInitials(w.fullName))}</span>
          <div class="ma-agency-info">
            <div class="ma-agency-name-row">
              <h3 class="ma-agency-name">${escapeHtml(w.fullName || 'Worker')}</h3>
            </div>
            <span class="ma-agency-area"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escapeHtml(w.location || '—')}</span>
            ${skills.length ? `<div class="ma-agency-tags">${skills.map((s) => `<span class="ma-agency-tag">${escapeHtml(s)}</span>`).join('')}</div>` : ''}
          </div>
        </div>
        <div class="ma-col-match">
          <span class="ma-score-pill${scoreTone}"><i class="fas fa-bullseye" aria-hidden="true"></i> ${w.closeness}%</span>
          <span class="ma-metric-sub">${w.meets ? 'Recommended' : 'Partial'}</span>
        </div>
        <div class="ma-metric-col ma-col-rate">
          <span class="ma-mobile-label">Daily rate</span>
          <span class="ma-metric-main">${escapeHtml(rateText)}</span>
        </div>
        <div class="ma-metric-col ma-col-exp">
          <span class="ma-mobile-label">Experience</span>
          <span class="ma-metric-main">${escapeHtml(expText)}</span>
          <span class="ma-metric-sub">${escapeHtml(unavailableReason || 'Available')}</span>
        </div>
        <div class="ma-col-actions">
          <button type="button" class="ma-action-btn ma-btn-toggle${isSelected ? ' is-selected' : ''}" data-action="toggle-deploy-worker" data-worker-id="${escapeHtml(wid)}" ${disabled ? 'disabled' : ''}>
            ${toggleLabel}
          </button>
        </div>
      </div>`;
    }).join('') : '<div class="ma-empty-state"><i class="fas fa-users"></i><strong>No workers match this filter</strong><span>Try switching to All or clearing the search box.</span></div>';

    renderPaginationBar('wdWorkersPagination', {
      page: state.deployWorkersPage,
      pageSize: PAGE_SIZE_DEFAULT,
      total: filtered.length,
      onPage: (nextPage) => {
        state.deployWorkersPage = nextPage;
        renderAgencyDeployScreen();
      },
    });
  }

  function toggleDeployWorkerSelection(workerId) {
    const wid = String(workerId || '');
    if (!wid) return;
    const flow = resolveRequestFlow(state.activeDeployFlowId || state.activeDetailFlowId, true);
    if (!flow) return;
    const sites = farmSitesOf(flow);
    const targetSite = sites.find((s) => String(s.id) === String(state.activeDeploySiteId)) || sites[0];
    const farmQuota = Math.max(1, Number(targetSite?.workersNeeded) || requestedCrewCap(flow));
    const current = new Set((state.deployPickedWorkerIds || []).map(String));
    if (current.has(wid)) {
      current.delete(wid);
    } else {
      if (current.size >= farmQuota) return;
      current.add(wid);
    }
    state.deployPickedWorkerIds = [...current];
    renderAgencyDeployScreen();
  }

  function confirmAgencyFarmDeployment() {
    const Flow = flowApi();
    const flow = resolveRequestFlow(state.activeDeployFlowId || state.activeDetailFlowId, true);
    if (!flow || !Flow) return;
    const sites = farmSitesOf(flow);
    const targetSite = sites.find((s) => String(s.id) === String(state.activeDeploySiteId)) || sites[0] || {
      id: 'farm-1',
      name: 'Farm 1',
      location: flow.location || '',
      workersNeeded: requestedCrewCap(flow),
    };
    const siteId = String(targetSite.id);
    const farmQuota = Math.max(1, Number(targetSite.workersNeeded) || requestedCrewCap(flow));
    const pickedIds = [...new Set((state.deployPickedWorkerIds || []).map(String))];
    if (!pickedIds.length) {
      return Swal.fire('Select workers', `Select at least one worker to deploy to ${targetSite.name || 'this farm'}.`, 'warning');
    }
    if (pickedIds.length > farmQuota) {
      return Swal.fire('Worker limit', `${targetSite.name || 'This farm'} only needs ${farmQuota} worker${farmQuota === 1 ? '' : 's'}.`, 'info');
    }

    let resolvedEnd = flow.endDate || '';
    if (!resolvedEnd && flow.startDate) {
      const d = new Date(flow.startDate);
      d.setDate(d.getDate() + (flow.durationWeeks || 1) * 7);
      resolvedEnd = d.toISOString().slice(0, 10);
    }
    if (!resolvedEnd) resolvedEnd = new Date().toISOString().slice(0, 10);

    const hits = collectWorkerConflicts(pickedIds, flow.startDate, resolvedEnd, flow);
    if (hits.length) {
      return Swal.fire('Schedule conflict', `${formatConflictList(hits)}\n\nPick other workers without overlapping schedules.`, 'warning');
    }

    const contactPerson = document.getElementById('agencyDeployContactPerson')?.value?.trim() || state.profile.repName || '';
    const contactPhone = document.getElementById('agencyDeployContactPhone')?.value?.trim() || state.profile.phone || '';

    // Release workers previously assigned to THIS farm who were unchecked
    const prevSiteIds = siteAssignedWorkerIds(flow, siteId);
    prevSiteIds.forEach((wid) => {
      if (pickedIds.includes(wid)) return;
      const w = findWorkerById(wid);
      if (w && String(w.deployment?.flowId || '') === String(flow.id)) {
        w.status = 'Available';
        w.deployment = null;
        publishEditedWorker(w);
      }
    });

    // Preserve tracks from OTHER farms on this same job
    const priorTracks = Array.isArray(flow.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
    const otherTracks = priorTracks.filter((t) => String(t.siteId || '') !== siteId);

    const newSiteTracks = pickedIds.map((wid) => {
      const worker = findWorkerById(wid);
      if (worker) {
        worker.status = 'Deployed';
        worker.deployment = {
          clientName: flow.clientName,
          jobTitle: flow.jobTitle,
          startDate: flow.startDate,
          endDate: resolvedEnd,
          flowId: flow.id,
          siteId,
          fieldStatus: 'Scheduled',
          fieldNote: '',
          progress: clampProgress(worker.progress),
          agencyContact: contactPerson,
        };
        publishEditedWorker(worker);
      }
      return {
        workerId: wid,
        name: worker?.fullName || wid,
        status: 'Scheduled',
        note: '',
        siteId,
        siteName: targetSite.name || 'Farm',
        place: targetSite.location || flow.location || '',
        progress: clampProgress(worker?.progress),
        updatedAt: new Date().toISOString(),
      };
    });

    const mergedTracks = otherTracks.concat(newSiteTracks);
    const mergedIds = [...new Set(mergedTracks.map((t) => String(t.workerId)))];
    const siteAssignments = sites.map((site) => ({
      siteId: site.id,
      siteName: site.name,
      location: site.location,
      workersNeeded: Number(site.workersNeeded) || 0,
      workerIds: mergedTracks.filter((row) => String(row.siteId) === String(site.id)).map((row) => row.workerId),
    }));

    const priorStatus = flow.flowStatus;
    const keepProgress = priorStatus === Flow.FLOW.JOB_IN_PROGRESS;
    Flow.deployWorkers(flow, {
      workersAssigned: mergedIds.length,
      workerIds: mergedIds,
      workerTracks: mergedTracks,
      siteAssignments,
      startDate: flow.startDate,
      endDate: resolvedEnd,
      agencyContactPerson: contactPerson,
      agencyContactPhone: contactPhone,
      agencyOfficeAddress: state.profile.officeAddress || '',
      agencyPayoutNotes: state.profile.payoutNotes || '',
    });
    if (keepProgress && flow.contract) {
      Flow.updateJobStatus(flow, 'job_in_progress');
    }

    let asg = state.assignments.find((a) => a.requestId === flow.id || a.requestId === flow.jobId);
    if (!asg) {
      asg = { id: 'ASG-' + Date.now(), requestId: flow.id, clientName: flow.clientName, jobTitle: flow.jobTitle, assignedCount: mergedIds.length, workerIds: mergedIds, location: flow.location, startDate: flow.startDate, endDate: resolvedEnd, status: keepProgress ? 'In Progress' : 'Deployed' };
      state.assignments.unshift(asg);
    } else {
      asg.workerIds = mergedIds;
      asg.assignedCount = mergedIds.length;
      if (!keepProgress && asg.status !== 'In Progress') asg.status = 'Deployed';
    }

    persistAll();
    syncRequestsFromFlow();
    renderAll();

    const N = notifyApi();
    const clientId = resolveClientRecipientId(flow);
    if (N) {
      N.notifyMatch(
        'client',
        clientId,
        'Workers deployed',
        `${getAgencyDisplayName()} deployed ${pickedIds.length} worker${pickedIds.length === 1 ? '' : 's'} to ${targetSite.name || 'your farm'} for "${flow.jobTitle}".`,
        flow.jobId
      );
    }

    if (state.deployPickedBySite) delete state.deployPickedBySite[siteId];
    const stillRemaining = remainingFarmsToDeploy(flow);
    if (sites.length > 1 && stillRemaining.length > 0) {
      // Stay right inside the split Worker Deployment view and auto-advance to the next farm!
      switchDeployActiveFarm(stillRemaining[0].id);
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `${targetSite.name || 'Farm'} deployed (${pickedIds.length}). Now deploying ${stillRemaining[0].name || 'next farm'}.`,
        showConfirmButton: false,
        timer: 3000,
      });
    } else {
      renderAgencyDeployScreen();
      successPopup(
        'Deployment Confirmed',
        sites.length > 1
          ? `Workers deployed across all ${sites.length} farms for "${flow.jobTitle}".`
          : `${pickedIds.length} worker${pickedIds.length === 1 ? '' : 's'} deployed for "${flow.jobTitle}".`
      ).then(() => {
        openAgencyRequestScreen(flow.id, { forceInfo: true });
      });
    }
  }

  function openRequestDetailModal(flowId, opts) {
    openAgencyRequestScreen(flowId, opts);
  }

  function requestSkillNames(record) {
    const raw = [].concat(
      record?.skills || [],
      record?.skill_tags || [],
      record?.job_types || [],
      record?.jobTypes || [],
      record?.workType || [],
      record?.work_type || []
    );
    const list = window.FarmEZLaborTypes?.skillList
      ? window.FarmEZLaborTypes.skillList(raw)
      : raw.flatMap((skill) => String(skill || '').split(/[;,]/)).map((skill) => skill.trim()).filter(Boolean);
    return [...new Set(list)];
  }

  function workerSkillNames(worker) {
    const raw = [].concat(worker?.skills || [], worker?.skill_tags || [], worker?.workTypes || [], worker?.jobTypes || []);
    return window.FarmEZLaborTypes?.skillList ? window.FarmEZLaborTypes.skillList(raw) : raw.map((skill) => String(skill || '').trim()).filter(Boolean);
  }

  function workerMeetsSkillRequest(worker, record) {
    const needed = requestSkillNames(record);
    if (!needed.length) return true;
    if (window.FarmEZLaborTypes?.skillsOverlap) return window.FarmEZLaborTypes.skillsOverlap(workerSkillNames(worker), needed);
    const have = workerSkillNames(worker).map((skill) => skill.toLowerCase());
    return needed.some((skill) => have.includes(String(skill).toLowerCase()));
  }

  function workerMatchesRequest(worker, record) {
    if (workerStatusBucket(worker) !== 'Available') return false;
    const otherJob = worker?.deployment?.flowId && String(worker.deployment.flowId) !== String(record?.flowId || record?.id || '');
    if (otherJob) return false;
    return workerMeetsSkillRequest(worker, record);
  }

  function scaleLabelClass(label) {
    const text = String(label || '').toLowerCase();
    if (/none|not listed|not set|not enough|no minimum/.test(text)) return 'is-none';
    if (text === 'low') return 'is-low';
    return '';
  }

  function scaleOpenButton(action, attrs, title, summary, aside) {
    return `<button type="button" class="scale-open" data-action="${action}" ${attrs}>
      <span class="scale-open-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(summary)}</small></span>
      <em>${escapeHtml(aside)}</em>
    </button>`;
  }

  function openScaleDetails(kicker, title, lead, cards) {
    const modal = document.getElementById('scaleDetailsModal');
    const kickerEl = document.getElementById('scaleDetailsKicker');
    const titleEl = document.getElementById('scaleDetailsTitle');
    const leadEl = document.getElementById('scaleDetailsLead');
    const body = document.getElementById('scaleDetailsBody');
    if (!modal || !body) return;
    if (kickerEl) kickerEl.textContent = kicker;
    if (titleEl) titleEl.textContent = title;
    if (leadEl) leadEl.textContent = lead;
    body.innerHTML = (cards || []).map((card) => `
      <article class="scale-detail-card">
        <div class="scale-detail-top">
          <h3>${escapeHtml(card.name)}</h3>
          <span class="scale-detail-label ${scaleLabelClass(card.label)}">${escapeHtml(card.label)}</span>
        </div>
        <p class="scale-detail-value">${escapeHtml(card.value)}</p>
        ${card.note ? `<p class="scale-detail-note">${escapeHtml(card.note)}</p>` : ''}
      </article>`).join('');
    modal.style.display = 'flex';
  }

  function closeScaleDetails() {
    const modal = document.getElementById('scaleDetailsModal');
    if (modal) modal.style.display = 'none';
  }

  function jobScaleCards(record) {
    const work = String(record?.workType || '').trim();
    const skills = requestSkillNames(record);
    const years = Number(record?.experienceYears) || 0;
    const rate = Number(record?.hourlyRate);
    const hasRate = Number.isFinite(rate) && rate > 0;
    return [
      {
        name: 'Type of work',
        label: work ? 'Task' : 'Not listed',
        value: work || 'Not added yet',
        note: 'The kind of farm work the client posted.',
      },
      {
        name: 'Skills',
        label: skills.length ? `${skills.length} listed` : 'Not listed',
        value: skills.join(', ') || 'Not added yet',
        note: 'A worker appears in this list when they can do these skills.',
      },
      {
        name: 'Daily rate',
        label: hasRate ? 'Per worker' : 'Not set',
        value: hasRate ? formatPesoRate(rate) : 'Not set',
        note: 'What the client offered for one worker for one day.',
      },
      {
        name: 'Experience',
        label: years ? 'Minimum' : 'No minimum',
        value: years ? `${years} ${years === 1 ? 'year' : 'years'}` : 'Not set',
        note: years
          ? 'How many years the client wants the crew to have done this kind of work.'
          : 'The client did not set a minimum number of years.',
      },
    ];
  }

  function openJobScaleDetails(record) {
    if (!record) return;
    openScaleDetails(
      'Job scales',
      record.jobTitle || 'This request',
      'Each part of the request is listed on its own so you can read the work, skills, pay, and experience.',
      jobScaleCards(record)
    );
  }

  function matchingWorkersHtml(record) {
    const matches = (state.workers || [])
      .filter((worker) => {
        const sameJob = worker?.deployment?.flowId && String(worker.deployment.flowId) === String(record.flowId || record.id || '');
        return sameJob || workerMatchesRequest(worker, record);
      })
      .sort((a, b) => (Number(b.experience) || 0) - (Number(a.experience) || 0));
    const skills = requestSkillNames(record).join(', ') || record.workType || 'this job';
    const hint = requestSkillNames(record)[0] || record.workType || 'Work, skills, pay';
    const note = scaleOpenButton(
      'view-job-scales',
      `data-id="${escapeHtml(record.flowId || record.id || '')}"`,
      'Job scales',
      `${hint} · ${formatPesoRate(record.hourlyRate)}`,
      'View'
    );
    const alreadyDeployed = flowHasCrew(flowApi()?.getFlowById(record.flowId || record.id) || record);
    const cap = requestedCrewCap(record);
    const head = alreadyDeployed
      ? `<div class="match-crew-head"><button type="button" class="btn-outline-sm" disabled>Workers deployed</button></div>`
      : `<div class="match-crew-head"><button type="button" class="btn-outline-sm btn-accept" data-action="deploy-matched">Deploy workers</button></div>`;
    if (!matches.length) {
      return `${head}${note}<p class="match-worker-empty">No available worker matches this request yet. Add a worker with ${escapeHtml(skills)} to show them here.</p>`;
    }
    const cards = matches.map((worker) => {
      const years = Number(worker.experience) || 0;
      const place = worker.location || [worker.city, worker.province].filter(Boolean).join(', ') || 'Location not added';
      const wanted = Number(worker.dailyRate) > 0 ? formatPesoRate(worker.dailyRate) : 'Daily rate not added';
      const busy = workerBusyHint(worker, record);
      const locked = alreadyDeployed || workerStatusBucket(worker) !== 'Available' || !!busy;
      return `<label class="match-worker${locked ? ' is-busy' : ''}">
        <input type="checkbox" class="match-worker-check" value="${escapeHtml(worker.id)}" ${locked ? 'disabled' : ''}>
        <span class="match-worker-copy">
          <strong>${escapeHtml(worker.fullName || 'Worker')}</strong>
          <span>${escapeHtml(workerSkillNames(worker).join(', ') || 'No skills listed')}</span>
          <span>${escapeHtml(place)} · ${escapeHtml(wanted)}/day · ${years} ${years === 1 ? 'year' : 'years'}${busy ? ` · ${escapeHtml(busy)}` : ''}</span>
        </span>
      </label>`;
    }).join('');
    return `${head}${note}<div data-worker-cap="${cap}"><p class="match-crew-note">This client asked for ${cap} ${cap === 1 ? 'worker' : 'workers'}. You can select that many and no more.</p>${cards}</div>`;
  }

  function requestedCrewCap(flow) {
    const count = Number(flow?.workersNeeded);
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
  }

  function activeAssignedCount(flow) {
    const ids = (flow?.deployment?.workerIds || []).map(String).filter(Boolean);
    const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
    return ids.filter((id) => {
      const track = tracks.find((row) => String(row.workerId) === String(id));
      return String(track?.status || '').toLowerCase() !== 'unavailable';
    }).length;
  }

  function jobOnCrew(flow, record) {
    if (!flowHasCrew(flow)) return false;
    const status = String(flow?.flowStatus || record?.flowStatus || '');
    if (['workers_deployed', 'job_in_progress', 'extension_pending', 'job_completed'].includes(status)) return true;
    return /workers deployed|job in progress|completed/i.test(String(record?.status || ''));
  }

  function dateInputValue(value) {
    const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
  }

  function jobProgressHtml(flow, record) {
    const done = String(flow?.flowStatus || '') === 'job_completed' || /completed/i.test(String(record?.status || ''));
    const ids = flow?.deployment?.workerIds || [];
    const workers = ids.map((id) => {
      const worker = findWorkerById(id);
      const track = (flow?.deployment?.workerTracks || []).find((row) => String(row.workerId) === String(id));
      const stateLabel = workMonitorStatus(worker, flow, track) || (done ? 'Completed' : 'Pending');
      return { id, worker, track, stateLabel, reason: worker?.unavailableReason || track?.unavailableReason || '' };
    });
    const names = workers.map((item) => item.worker?.fullName || item.id).join(', ') || 'None yet';
    const flowId = escapeHtml(flow?.id || record?.flowId || record?.id || '');
    const rows = workers.map((item) => {
      const name = item.worker?.fullName || item.id;
      const sick = !done && item.stateLabel !== 'Unavailable' && item.stateLabel !== 'Inactive'
        ? `<button type="button" class="btn-outline-sm" data-action="mark-worker-unavailable" data-id="${escapeHtml(item.id)}" data-flow="${flowId}">Unavailable</button>`
        : '';
      const note = monitorNote(item.worker, item.track);
      return `<div class="job-progress-worker">
        <div><strong>${escapeHtml(name)}</strong>${workPill(item.stateLabel)}${item.reason ? `<span class="work-note">${escapeHtml(item.reason)}</span>` : ''}${note && note !== item.reason ? `<span class="work-note">${escapeHtml(note)}</span>` : ''}</div>
        <div class="attendance-row"><span>Today</span>${attendanceSwitch(item.id, shownAttendance(item.worker, item.track, item.stateLabel), name)}</div>
        ${sick}
      </div>`;
    }).join('') || '<p class="match-worker-empty">No workers are on this job yet.</p>';
    const dateControls = done ? '' : `<div class="job-date-row">
      <label>Start date<input type="date" id="progressStartDate" value="${escapeHtml(dateInputValue(flow?.startDate || record?.startDate))}"></label>
      <label>End date<input type="date" id="progressEndDate" value="${escapeHtml(dateInputValue(flow?.endDate || flow?.deployment?.endDate || record?.endDate))}"></label>
      <button type="button" class="btn-outline-sm" data-action="save-job-dates" data-id="${flowId}">Change date</button>
    </div>`;
    const complete = done ? '' : `<button type="button" class="btn-outline-sm btn-accept" data-action="mark-completed" data-id="${flowId}">Completed</button>`;
    return `<div class="job-progress-sheet">
      <dl class="job-progress-facts">
        <div><dt>Request ID</dt><dd>${escapeHtml(shortRequestCode(record))}</dd></div>
        <div><dt>Client</dt><dd>${escapeHtml(record.clientName || '—')}</dd></div>
        <div><dt>Job title</dt><dd>${escapeHtml(record.jobTitle || '—')}</dd></div>
        <div><dt>Work type</dt><dd>${escapeHtml(record.workType || '—')}</dd></div>
        <div><dt>Farms / locations</dt><dd>${farmsLocationHtml(record)}</dd></div>
        <div><dt>Daily rate</dt><dd>${formatPesoRate(record.hourlyRate)}</dd></div>
        <div><dt>Date</dt><dd>${escapeHtml(formatDate(record.startDate || record.dateNeeded))} – ${escapeHtml(formatDate(record.endDate) || '—')}</dd></div>
        <div><dt>Time</dt><dd>${escapeHtml(formatClock(record.startTime) || '—')} – ${escapeHtml(formatClock(record.endTime) || '—')}</dd></div>
      </dl>
      <p class="match-crew-note">Workers deployed: ${escapeHtml(names)}. ${done ? 'This job is completed.' : 'Work status follows the job. Set today’s attendance for each worker.'}</p>
      ${rows}
      ${dateControls}
      ${state.workerPickMode === 'add' ? addWorkerPickerHtml(flow) : ''}
      <div class="match-crew-head">${complete}</div>
    </div>`;
  }

  function addWorkerPickerHtml(flow) {
    const open = Math.max(0, requestedCrewCap(flow) - activeAssignedCount(flow));
    if (!open) {
      return '<p class="match-worker-empty">This request already has the workers the client asked for.</p>';
    }
    const onJob = new Set((flow?.deployment?.workerIds || []).map(String));
    const people = (state.workers || []).filter((worker) => workerStatusBucket(worker) === 'Available' && !onJob.has(String(worker.id)));
    const flowId = escapeHtml(flow?.id || '');
    if (!people.length) {
      return '<p class="match-worker-empty">No available workers to add. Set a worker to Available, then add them here.</p>';
    }
    const cards = people.map((worker) => {
      const years = Number(worker.experience) || 0;
      return `<label class="match-worker">
        <input type="checkbox" class="match-worker-check" value="${escapeHtml(worker.id)}">
        <span class="match-worker-copy">
          <strong>${escapeHtml(worker.fullName || 'Worker')}</strong>
          <span>${escapeHtml(workerSkillNames(worker).slice(0, 3).join(', ') || 'No skills listed')}</span>
          <span>${years} ${years === 1 ? 'year' : 'years'}</span>
        </span>
      </label>`;
    }).join('');
    return `<div data-worker-cap="${open}"><p class="match-crew-note">This client asked for ${requestedCrewCap(flow)} workers. You can add ${open} more.</p>${cards}<div class="match-crew-head"><button type="button" class="btn-outline-sm btn-accept" data-action="confirm-add-worker" data-id="${flowId}">Add selected</button></div></div>`;
  }

  function closeRequestDetailModal(opts) {
    const modal = document.getElementById('requestDetailModal');
    if (modal) modal.style.display = 'none';
    if (opts?.clearActive) state.activeDetailFlowId = null;
    state.workerPickMode = null;
  }

  function workerLabel(id) {
    const w = state.workers.find((x) => x.id === id);
    return w ? w.fullName : id;
  }

  function assignmentScheduleConflicts(workerIds, startDate, endDate, exceptRequestId) {
    const Flow = flowApi();
    const hits = [];
    (state.assignments || []).forEach((a) => {
      if (!a || a.requestId === exceptRequestId) return;
      if (!['Assigned', 'In Progress', 'Pending Assignment', 'Deployed'].includes(a.status)) return;
      const overlap = (a.workerIds || []).filter((id) => workerIds.includes(id));
      if (!overlap.length) return;
      if (Flow && !Flow.datesOverlap(startDate, endDate, a.startDate, a.endDate)) return;
      overlap.forEach((wid) => hits.push({ workerId: wid, otherJobTitle: a.jobTitle, otherClient: a.clientName }));
    });
    return hits;
  }

  function collectWorkerConflicts(workerIds, startDate, endDate, exceptFlow) {
    const Flow = flowApi();
    const exceptId = exceptFlow?.id;
    const exceptReq = exceptFlow?.id || exceptFlow?.jobId;
    const fromFlows = Flow?.findWorkerScheduleConflicts
      ? Flow.findWorkerScheduleConflicts(Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()), workerIds, startDate, endDate, exceptId)
      : [];
    const fromAsg = assignmentScheduleConflicts(workerIds, startDate, endDate, exceptReq);
    const seen = new Set();
    return [...fromFlows, ...fromAsg].filter((h) => {
      const k = `${h.workerId}|${h.otherFlowId || h.otherJobTitle}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function formatConflictList(hits) {
    return hits.map((h) => `${workerLabel(h.workerId)} is already booked for “${h.otherJobTitle}” (${h.otherClient})`).join('\n');
  }

  function jobWindowForFlow(flow) {
    const start = flow.deployment?.startDate || flow.startDate || flow.dateNeeded;
    let end = flow.deployment?.endDate || flow.endDate;
    if (!end && start) {
      const d = new Date(start);
      d.setDate(d.getDate() + (flow.durationWeeks || 1) * 7);
      end = d.toISOString().slice(0, 10);
    }
    return { start, end: end || start };
  }

  function workerBusyHint(worker, flow) {
    const { start, end } = jobWindowForFlow(flow);
    const hits = collectWorkerConflicts([worker.id], start, end, flow);
    if (!hits.length) return '';
    return `Busy: ${hits[0].otherJobTitle} for ${hits[0].otherClient}`;
  }

  function promptProposeWorkerCount(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow?.proposeWorkerCount) return;
    Swal.fire({
      title: 'Propose worker count',
      html: `<p style="text-align:left;font-size:13px;">The client asked for <strong>${flow.workersNeeded}</strong> worker(s). If that is not enough (or too many) for the workload and timeframe, propose a number. The client can accept it or keep the original.</p>
        <input id="swalPropCount" type="number" min="1" class="swal2-input" value="${Math.max((flow.workersNeeded || 1) + 2, 1)}">
        <textarea id="swalPropReason" class="swal2-textarea" placeholder="Why this count fits the work and dates"></textarea>`,
      showCancelButton: true,
      confirmButtonColor: '#1f7b3e',
      confirmButtonText: 'Send proposal',
      preConfirm: () => {
        const count = parseInt(document.getElementById('swalPropCount')?.value, 10);
        if (!count || count < 1) {
          Swal.showValidationMessage('Enter a worker count of at least 1');
          return false;
        }
        return { count, reason: document.getElementById('swalPropReason')?.value?.trim() || '' };
      },
    }).then((res) => {
      if (!res.isConfirmed) return;
      Flow.proposeWorkerCount(flow, res.value);
      syncRequestsFromFlow();
      persistAll();
      renderAll();
      successPopup('Sent', 'The client can accept this count from their job request.');
    });
  }

  function sendAgencyExtension(flow, payload) {
    const Flow = flowApi();
    const updated = Flow.requestExtension(flow, {
      newEndDate: payload.newEndDate,
      reason: payload.notes,
      by: 'agency',
    });
    Flow.uploadContract(updated, {
      fileName: payload.fileName,
      fileData: payload.fileData,
      mimeType: payload.mimeType,
      contractType: 'Contract extension',
      notes: payload.notes,
    });
    syncRequestsFromFlow();
    syncContractsFromRequests();
    persistAll();
    renderAll();
    const N = notifyApi();
    const clientId = resolveClientRecipientId(updated);
    if (N) {
      N.notifyMatch('client', clientId, 'Contract extended', `${getAgencyDisplayName()} sent an extended agreement for "${updated.jobTitle}". Review it in Contract Vault.`, updated.jobId);
    }
    successPopup('Extension sent', 'The client can review the extended agreement in Contract Vault.');
  }

  function promptAgencyExtension(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return;
    const currentEnd = formatDate(flow.endDate || flow.deployment?.endDate) || 'not set';
    Swal.fire({
      title: 'Extend contract',
      html: `
        <div class="agreement-upload">
          <p class="agreement-upload-kicker">Client–agency agreement</p>
          <p class="agreement-upload-note">Current end date: ${escapeHtml(currentEnd)}. Choose the extended agreement. The client will see this file in Contract Vault.</p>
          <label for="swalExtDate">New end date</label>
          <input type="date" id="swalExtDate">
          <label class="agreement-file-btn" for="swalContractFile"><i class="fas fa-file-upload"></i> Choose file</label>
          <input type="file" id="swalContractFile" class="agreement-file-input" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
          <p id="swalContractFileName" class="agreement-file-name">No file chosen</p>
          <label for="swalContractNotes">Notes to client</label>
          <textarea id="swalContractNotes" rows="2" placeholder="Typhoon, holiday, or other reason the job needs more time"></textarea>
        </div>`,
      showCancelButton: true,
      showCloseButton: true,
      allowOutsideClick: true,
      confirmButtonText: 'Upload',
      confirmButtonColor: '#1f7b3e',
      width: 460,
      didOpen: () => {
        const input = document.getElementById('swalContractFile');
        const name = document.getElementById('swalContractFileName');
        input?.addEventListener('change', () => {
          const file = input.files && input.files[0];
          if (name) name.textContent = file ? file.name : 'No file chosen';
        });
      },
      preConfirm: () => {
        const newEndDate = document.getElementById('swalExtDate')?.value;
        const current = flow.endDate || flow.deployment?.endDate || '';
        if (!newEndDate) {
          Swal.showValidationMessage('Choose a new end date');
          return false;
        }
        if (current && newEndDate < current) {
          Swal.showValidationMessage('The new end date has to be after the current end date');
          return false;
        }
        const file = document.getElementById('swalContractFile')?.files?.[0];
        return readContractFile(file).then((read) => ({
          ...read,
          newEndDate,
          notes: document.getElementById('swalContractNotes')?.value?.trim() || '',
        })).catch((err) => {
          Swal.showValidationMessage(err.message || 'Choose a contract file');
        });
      },
    }).then((res) => {
      if (!res.isConfirmed || !res.value) return;
      const ids = flow.deployment?.workerIds || [];
      const start = flow.startDate || flow.deployment?.startDate;
      const hits = collectWorkerConflicts(ids, start, res.value.newEndDate, flow);
      const finish = () => {
        try {
          sendAgencyExtension(flow, res.value);
        } catch (err) {
          Swal.fire('Could not extend', err.message || 'Try again.', 'error');
        }
      };
      if (!hits.length) {
        finish();
        return;
      }
      Swal.fire({
        icon: 'warning',
        title: 'Schedule conflict',
        text: `${formatConflictList(hits)}\n\nSend the extended agreement anyway? The other client keeps their booking unless you reassign workers.`,
        showCancelButton: true,
        confirmButtonText: 'Send anyway',
        confirmButtonColor: '#c0392b',
      }).then((ok) => {
        if (ok.isConfirmed) finish();
      });
    });
  }

  function applyAgencyExtensionDecision(flowId, accept) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !flow.extension || flow.extension.status !== 'pending') {
      return Swal.fire('No pending extension', 'There is no extension waiting for confirmation.', 'info');
    }
    if (accept) {
      const ids = flow.deployment?.workerIds || [];
      const start = flow.startDate || flow.deployment?.startDate;
      const hits = collectWorkerConflicts(ids, start, flow.extension.newEndDate, flow);
      if (hits.length) {
        return Swal.fire({
          icon: 'warning',
          title: 'Preferred workers are already booked',
          html: `<p style="text-align:left;white-space:pre-wrap;">${escapeHtml(formatConflictList(hits))}</p>
            <p style="text-align:left;font-size:13px;">Both clients prefer the same workers. Confirming this extension overlaps the later job. Decline the extension, or confirm and reassign the later job’s crew.</p>`,
          showCancelButton: true,
          confirmButtonText: 'Confirm extension anyway',
          cancelButtonText: 'Keep original end date',
          confirmButtonColor: '#c0392b',
        }).then((res) => {
          if (!res.isConfirmed) {
            Flow.declineExtension(flow);
            syncRequestsFromFlow();
            persistAll();
            renderAll();
            return;
          }
          Flow.confirmExtension(flow, { by: 'agency' });
          syncRequestsFromFlow();
          persistAll();
          renderAll();
          successPopup('Extended', `New end date: ${flow.endDate}. Reassign the overlapping job if needed.`);
        });
      }
      Flow.confirmExtension(flow, { by: 'agency' });
    } else {
      Flow.declineExtension(flow);
    }
    syncRequestsFromFlow();
    persistAll();
    renderAll();
    successPopup(accept ? 'Extended' : 'Declined', accept ? `New end date: ${flow.endDate}.` : 'Original end date still applies.');
  }

  function openDeployModal(flowId, siteId) {
    const flow = resolveRequestFlow(flowId, true);
    if (!flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    if (!flowHasNotarizedContract(flow)) {
      return Swal.fire({
        icon: 'info',
        title: 'Notarized contract required',
        text: 'Upload the notarized contract first after walk-in signing, then proceed to worker deployment.',
        showCancelButton: true,
        confirmButtonText: 'Upload notarized contract',
        confirmButtonColor: '#1f7b3e',
      }).then((res) => {
        if (res.isConfirmed) promptUploadContract(flow.id);
      });
    }
    const sites = farmSitesOf(flow);
    const nextSite = siteId || remainingFarmsToDeploy(flow)[0]?.id || sites[0]?.id || null;
    openAgencyDeployScreen(flow.id, nextSite);
  }

  function openMatchWorkersModal(requestId) {
    const flow = resolveRequestFlow(requestId, true);
    if (!flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    state.activeDeployFlowId = flow.id;
    state.workerPickMode = 'match';
    state.selectedWorkerIds = [];
    const summary = document.getElementById('deployJobSummary');
    const list = document.getElementById('deployWorkersList');
    const modal = document.getElementById('deployWorkersModal');
    const confirmBtn = document.getElementById('confirmDeployBtn');
    if (!summary || !list || !modal) return;

    const sites = farmSitesOf(flow);
    const multiFarm = sites.length > 1;
    const needed = requestedCrewCap(flow);
    summary.innerHTML = `
      <p><strong>${escapeHtml(flow.jobTitle)}</strong> · ${escapeHtml(flow.clientName)}</p>
      <p>Matched workers are <strong>recommendations</strong>. Confirming deploys only the crew you select.</p>
      <p>Workers required: <strong>${needed}</strong> · Skills: ${escapeHtml((flow.skills || []).join(', '))}</p>
      <p>You choose the final deployment manually — skills, availability, and required headcount.${multiFarm ? ' Assign workers to each farm up to that farm’s quota.' : ''}</p>
      <div style="margin-top:6px;">${farmsLocationHtml(flow)}</div>
      ${multiFarm ? '<p style="font-size:12px;color:#6f9a7c;margin-top:6px;"><strong>Review default:</strong> per-farm quotas — pick a farm for each selected worker.</p>' : ''}`;

    list.innerHTML = deployWorkerChoicesHtml(flow);
    list.dataset.workerCap = String(needed);
    updateDeploySelectionCounter(needed, 0);

    if (confirmBtn) confirmBtn.innerHTML = '<i class="fas fa-user-check"></i> Confirm deployment';
    modal.style.display = 'flex';
  }

  function updateDeploySelectionCounter(required, selected) {
    const wrap = document.getElementById('deploySelectionCounter');
    const selectedEl = document.getElementById('deploySelectedCount');
    const requiredEl = document.getElementById('deployRequiredCount');
    const list = document.getElementById('deployWorkersList');
    const needed = Number.isFinite(Number(required))
      ? Number(required)
      : Number(list?.dataset.workerCap || 0);
    const count = Number.isFinite(Number(selected))
      ? Number(selected)
      : document.querySelectorAll('#deployWorkersList .deploy-worker-check:checked').length;
    if (selectedEl) selectedEl.textContent = String(count);
    if (requiredEl) requiredEl.textContent = String(needed);
    if (!wrap) return;
    wrap.classList.toggle('is-complete', needed > 0 && count === needed);
    wrap.classList.toggle('is-over', needed > 0 && count > needed);
    wrap.setAttribute('aria-label', `Selected ${count} of ${needed} required workers`);
  }

  function scoreWorkerCloseness(flow, worker) {
    const needed = [].concat(flow?.skills || [], flow?.workType || []);
    let skill = workerMeetsSkillRequest(worker, flow) ? 1 : 0;
    if (!needed.filter(Boolean).length) skill = 0.5;
    const wanted = Number(flow?.experienceYears) || 0;
    const have = Number(worker?.experience ?? worker?.yearsExperience) || 0;
    const experience = wanted > 0 ? Math.min(1, have / wanted) : Math.min(1, have / 10);
    const jobLoc = String(flow?.location || '').toLowerCase();
    const workerLoc = String(worker?.location || '').toLowerCase();
    let location = 0.5;
    if (jobLoc && workerLoc) {
      const city = jobLoc.split(',')[0].trim();
      if (city && workerLoc.includes(city)) location = 1;
      else if (jobLoc.split(/[\s,]+/).filter((t) => t.length > 3).some((t) => workerLoc.includes(t))) location = 0.6;
      else location = 0.25;
    }
    return Math.round((0.5 * skill + 0.3 * experience + 0.2 * location) * 100);
  }

  function deployWorkerChoicesHtml(flow) {
    const sites = farmSitesOf(flow);
    const multiFarm = sites.length > 1;
    const siteOptions = sites.map((site) =>
      `<option value="${escapeHtml(site.id)}">${escapeHtml(site.name || 'Farm')} (${Number(site.workersNeeded) || 0})</option>`
    ).join('');
    const scored = (state.workers || []).map((w) => ({
      ...w,
      closeness: scoreWorkerCloseness(flow, w),
      meets: workerMeetsSkillRequest(w, flow),
    }));
    const ordered = scored.slice().sort((a, b) => {
      const skill = (b.meets ? 1 : 0) - (a.meets ? 1 : 0);
      if (skill) return skill;
      const close = (Number(b.closeness) || 0) - (Number(a.closeness) || 0);
      if (close) return close;
      return (String(b.status || '') === 'Available' ? 1 : 0) - (String(a.status || '') === 'Available' ? 1 : 0);
    });
    const topClosest = ordered.filter((w) => workerStatusBucket(w) === 'Available').slice(0, 10);
    const noneFit = ordered.every((w) => !w.meets);
    const farmHint = multiFarm
      ? `<p class="match-crew-note">Per-farm quotas: ${sites.map((s) => `${escapeHtml(s.name || 'Farm')}: ${Number(s.workersNeeded) || 0}`).join(' · ')}</p>`
      : '';
    const matchHint = noneFit
      ? `<div class="no-match-panel" style="margin-bottom:10px;"><p><strong>No strong skill matches right now.</strong> Closest available workers are shown as <em>recommendations</em> only — you still decide the final crew.</p></div>`
      : `<p class="match-crew-note">System recommendations: up to 10 workers closest to this request (${topClosest.length} highlighted). Final deployment is your manual decision.</p>`;
    const highlightIds = new Set(topClosest.map((w) => String(w.id)));
    const rows = ordered.map((w) => {
      const busy = workerBusyHint(w, flow);
      const meets = !!w.meets;
      const available = workerStatusBucket(w) === 'Available';
      const disabled = !isAgencyVerified() || !available || !!busy;
      const contactBits = [w.contact, w.communityContact ? `via ${w.communityContact}` : ''].filter(Boolean).join(' · ');
      const isRecommended = highlightIds.has(String(w.id));
      let badge = '';
      if (isRecommended) {
        badge = meets
          ? '<span class="match-badge match-high is-recommendation">Recommendation · Meets skills</span>'
          : `<span class="match-badge is-recommendation">Recommendation · Closest ${w.closeness}%</span>`;
      } else if (meets) {
        badge = '<span class="match-badge match-high">Meets skills</span>';
      }
      const farmSelect = multiFarm
        ? `<select class="deploy-worker-site" data-worker-id="${w.id}" ${disabled ? 'disabled' : ''} style="margin-top:6px;max-width:100%;"><option value="">Assign to farm…</option>${siteOptions}</select>`
        : (sites[0] ? `<input type="hidden" class="deploy-worker-site" data-worker-id="${w.id}" value="${escapeHtml(sites[0].id)}">` : '');
      return `<div class="deploy-worker-row ${disabled ? 'disabled' : ''}${isRecommended ? ' is-top-match' : ''}">
        <label style="display:flex;gap:10px;align-items:flex-start;flex:1;margin:0;cursor:pointer;">
          <input type="checkbox" class="deploy-worker-check" value="${w.id}" ${disabled ? 'disabled' : ''}>
          <span style="flex:1;"><strong>${escapeHtml(w.fullName)}</strong> · ${escapeHtml(w.location)} · ${escapeHtml(w.status)}<br>
          <small>${escapeHtml(workerSkillNames(w).join(', ') || 'No skills listed')}${contactBits ? ' · ' + escapeHtml(contactBits) : ''}${busy ? ' · ' + escapeHtml(busy) : ''}</small></span>
        </label>
        ${farmSelect}${badge}
      </div>`;
    }).join('') || '<p class="empty-note">No workers in pool. Add workers first.</p>';
    return farmHint + matchHint + rows;
  }

  function closeDeployModal() {
    const modal = document.getElementById('deployWorkersModal');
    if (modal) modal.style.display = 'none';
    state.activeDeployFlowId = null;
    state.workerPickMode = null;
    state.selectedWorkerIds = [];
  }

  const FIELD_TRACK_STATUSES = ['Scheduled', 'On site', 'Delayed', 'Finished'];

  function successPopup(title, text) {
    return Swal.fire({
      title,
      text,
      iconHtml: '<i class="fas fa-check"></i>',
      customClass: { icon: 'worker-created-mark' },
      confirmButtonText: 'OK',
      confirmButtonColor: '#1f7b3e',
    });
  }

  function parseDayKey(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function harvestPace(start, end, onDate) {
    const startDate = parseDayKey(start);
    const endDate = parseDayKey(end);
    const day = onDate instanceof Date
      ? new Date(onDate.getFullYear(), onDate.getMonth(), onDate.getDate())
      : (parseDayKey(onDate) || new Date());
    if (!startDate || !endDate || endDate < startDate) {
      return { percent: 0, perDay: 0, total: 0, dayNumber: 0, ready: false };
    }
    const total = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
    const perDay = 100 / total;
    if (day < startDate) return { percent: 0, perDay, total, dayNumber: 0, ready: true };
    if (day > endDate) return { percent: 100, perDay, total, dayNumber: total, ready: true };
    const dayNumber = Math.round((day.getTime() - startDate.getTime()) / 86400000) + 1;
    return { percent: Math.round((dayNumber / total) * 100), perDay, total, dayNumber, ready: true };
  }

  function datesBetween(from, to) {
    const start = parseDayKey(from);
    const end = parseDayKey(to);
    if (!start || !end || end < start) return [];
    const days = [];
    const cursor = new Date(start.getTime());
    while (cursor <= end && days.length < 45) {
      days.push(localDateKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  function dailyLogForWorker(worker) {
    const own = worker?.deployment?.dailyLog;
    if (Array.isArray(own) && own.length) return own;
    const flow = worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, false) : null;
    const row = (flow?.deployment?.workerTracks || []).find((item) => String(item.workerId) === String(worker.id));
    return Array.isArray(row?.dailyLog) ? row.dailyLog : [];
  }

  function deploymentWindow(worker) {
    const dep = worker?.deployment || {};
    const flow = dep.flowId ? resolveRequestFlow(dep.flowId, false) : null;
    const request = (state.requests || []).find((row) => String(row.flowId || row.id) === String(dep.flowId || ''));
    const assignment = (state.assignments || []).find((row) => String(row.requestId) === String(dep.flowId || '') || (row.workerIds || []).some((id) => String(id) === String(worker?.id || '')));
    return {
      startDate: dep.startDate || flow?.deployment?.startDate || flow?.startDate || flow?.dateNeeded || request?.startDate || request?.dateNeeded || assignment?.startDate || '',
      endDate: dep.endDate || flow?.deployment?.endDate || flow?.endDate || request?.endDate || assignment?.endDate || '',
    };
  }

  function dayKey(value) {
    const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
  }

  function harvestLookupBlock(worker) {
    const span = deploymentWindow(worker);
    if (!state.harvestRanges) state.harvestRanges = {};
    if (!state.harvestRanges[worker.id]) {
      state.harvestRanges[worker.id] = { from: dayKey(span.startDate), to: dayKey(span.endDate) };
    }
    const range = state.harvestRanges[worker.id];
    const days = datesBetween(range.from, range.to);
    const log = dailyLogForWorker(worker);
    let list = '<p class="harvest-lookup-empty">Choose From and To to see where this worker was.</p>';
    if (range.from && range.to && !days.length) {
      list = '<p class="harvest-lookup-empty">To has to be on or after From.</p>';
    } else if (days.length) {
      list = `<ul class="harvest-log">${days.map((key) => {
        const entry = log.find((item) => item.date === key);
        const where = entry?.place ? escapeHtml(entry.place) : 'No location logged';
        const note = entry?.note ? ` · ${escapeHtml(entry.note)}` : '';
        const attend = normalizeAttendance(entry?.attendance);
        const attendText = attend ? ` · ${escapeHtml(attendanceLabel(attend))}` : '';
        return `<li><span>${escapeHtml(formatDayKey(key))}</span> ${where}${note}${attendText}</li>`;
      }).join('')}</ul>`;
    }
    return `<div class="harvest-lookup">
      <div class="filter-date-range">
        <label class="filter-date-label" for="harvestFrom-${escapeHtml(worker.id)}">From</label>
        <input type="date" class="filter-date" id="harvestFrom-${escapeHtml(worker.id)}" data-harvest-role="from" data-worker-id="${escapeHtml(worker.id)}" value="${escapeHtml(range.from || '')}" aria-label="From date for ${escapeHtml(worker.fullName)}">
        <label class="filter-date-label" for="harvestTo-${escapeHtml(worker.id)}">To</label>
        <input type="date" class="filter-date" id="harvestTo-${escapeHtml(worker.id)}" data-harvest-role="to" data-worker-id="${escapeHtml(worker.id)}" value="${escapeHtml(range.to || '')}" aria-label="To date for ${escapeHtml(worker.fullName)}">
      </div>
      ${list}
    </div>`;
  }

  function localDateKey(date = new Date()) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function formatDayKey(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return formatDate(value);
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function clampProgress(value) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(100, number));
  }

  function latestDaily(row) {
    const log = Array.isArray(row?.dailyLog) ? row.dailyLog : [];
    return log.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
  }

  function upsertDailyLog(existing, entry) {
    const list = Array.isArray(existing) ? existing.map((item) => ({ ...item })) : [];
    const index = list.findIndex((item) => item.date === entry.date);
    if (index >= 0) list[index] = { ...list[index], ...entry };
    else list.push(entry);
    return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function round1(value) {
    const number = Math.round(Number(value) * 10) / 10;
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  }

  function normalizeAttendance(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'present') return 'present';
    if (raw === 'absent') return 'absent';
    if (raw === 'late') return 'late';
    return '';
  }

  function attendanceLabel(mark) {
    if (mark === 'present') return 'Present';
    if (mark === 'absent') return 'Absent';
    if (mark === 'late') return 'Late';
    return '';
  }

  function trackLooksUnavailable(track) {
    const blob = `${track?.availability || ''} ${track?.status || ''} ${track?.unavailableReason || ''}`.toLowerCase();
    return /unavailable|called away|called-away/.test(blob);
  }

  function trackLooksCompleted(track) {
    const status = String(track?.status || '').toLowerCase();
    const availability = String(track?.availability || '').toLowerCase();
    return status === 'finished' || status === 'completed' || availability === 'completed';
  }

  function workerTrack(worker, flow) {
    const tracks = flow?.deployment?.workerTracks || [];
    return tracks.find((row) => String(row?.workerId) === String(worker?.id || '')) || null;
  }

  function workMonitorStatus(worker, flow, track) {
    const bucket = worker ? workerStatusBucket(worker) : '';
    if (bucket === 'Inactive' || /inactive/i.test(String(track?.availability || ''))) return 'Inactive';
    if (bucket === 'Unavailable' || trackLooksUnavailable(track)) return 'Unavailable';
    const linked = flow || (worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, false) : null);
    const row = track || workerTrack(worker, linked);
    if (!track && trackLooksUnavailable(row)) return 'Unavailable';
    if (flowIsCompleted(linked) || trackLooksCompleted(row)) return 'Completed';
    const status = String(linked?.flowStatus || '');
    if (status === 'job_in_progress' || status === 'extension_pending') return 'In progress';
    if (linked && flowHasCrew(linked) && (status === 'workers_deployed' || flowCrewIsActive(linked))) return 'Deployed';
    if (linked && (flowHasCrew(linked) || worker?.deployment?.flowId) && !flowIsDeployed(linked)) return 'Pending';
    return '';
  }

  function attendanceFromLog(log, today) {
    const entry = (Array.isArray(log) ? log : []).find((item) => item && item.date === today);
    return normalizeAttendance(entry?.attendance);
  }

  function storedAttendance(worker, track) {
    const today = localDateKey();
    if (worker?.workAttendance?.date === today) {
      const mark = normalizeAttendance(worker.workAttendance.mark);
      if (mark) return mark;
    }
    if (worker?.deployment?.attendance?.date === today) {
      const mark = normalizeAttendance(worker.deployment.attendance.mark);
      if (mark) return mark;
    }
    if (track?.attendanceDate === today) {
      const mark = normalizeAttendance(track.attendance);
      if (mark) return mark;
    }
    return attendanceFromLog(track?.dailyLog, today)
      || attendanceFromLog(worker?.deployment?.dailyLog, today)
      || attendanceFromLog(dailyLogForWorker(worker), today);
  }

  function shownAttendance(worker, track, status) {
    const saved = storedAttendance(worker, track);
    if (saved) return saved;
    if (status === 'Deployed' || status === 'In progress') return 'present';
    return '';
  }

  function workPill(label) {
    const key = String(label || 'pending').toLowerCase().replace(/\s+/g, '-');
    return `<span class="work-pill work-pill-${key}">${escapeHtml(label)}</span>`;
  }

  function attendanceSwitch(workerId, mark, name) {
    const id = escapeHtml(workerId);
    const who = escapeHtml(name || 'this worker');
    return `<div class="attendance-switch" role="group" aria-label="Today's attendance for ${who}">${['present', 'absent', 'late'].map((value) => `<button type="button" class="attendance-choice${mark === value ? ' is-on' : ''}" data-action="set-attendance" data-id="${id}" data-mark="${value}">${attendanceLabel(value)}</button>`).join('')}</div>`;
  }

  function monitorNote(worker, track) {
    const note = String(track?.note || worker?.deployment?.fieldNote || worker?.unavailableReason || '').trim();
    if (!note || /^\d+\s*%/.test(note)) return '';
    return note;
  }

  function workStatusPanel(worker) {
    const flow = worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, false) : null;
    const track = workerTrack(worker, flow);
    const named = workMonitorStatus(worker, flow, track);
    const label = named || workerStatusBucket(worker);
    const note = monitorNote(worker, track);
    const showAttendance = !!named && (!!flow || !!worker?.deployment || named !== 'Inactive');
    const attendance = showAttendance
      ? `<div class="attendance-row"><span>Today</span>${attendanceSwitch(worker.id, shownAttendance(worker, track, named), worker.fullName)}</div>`
      : '<p class="harvest-cap">Not on a job. Today’s attendance is set once this worker is on a request.</p>';
    return `<div class="work-monitor">
      <div class="work-monitor-head"><span>Work status</span>${workPill(label)}</div>
      ${attendance}
      ${note ? `<p class="work-note">${escapeHtml(note)}</p>` : ''}
    </div>`;
  }

  function deploymentSummaryCounts() {
    const Flow = flowApi();
    const flows = Flow?.getFlowsForAgency ? Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()) : [];
    const deployedIds = new Set();
    let active = 0;
    let completed = 0;
    (flows || []).forEach((flow) => {
      const status = String(flow?.flowStatus || '');
      if (status === 'job_in_progress') active += 1;
      if (status === 'job_completed' || status === 'rated_archived') completed += 1;
      if (!['workers_deployed', 'job_in_progress', 'extension_pending'].includes(status)) return;
      const ids = Array.isArray(flow?.deployment?.workerIds) ? flow.deployment.workerIds : [];
      const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
      const crew = new Set(ids.map((id) => String(id)).filter(Boolean));
      tracks.forEach((row) => {
        const id = String(row?.workerId || '');
        if (id) crew.add(id);
      });
      if (!crew.size) return;
      crew.forEach((id) => deployedIds.add(id));
    });
    return { deployed: deployedIds.size, active, completed };
  }

  function paintDeploymentSummary() {
    const counts = deploymentSummaryCounts();
    document.querySelectorAll('[data-deploy-count="deployed"]').forEach((el) => { el.textContent = String(counts.deployed); });
    document.querySelectorAll('[data-deploy-count="active"]').forEach((el) => { el.textContent = String(counts.active); });
    document.querySelectorAll('[data-deploy-count="completed"]').forEach((el) => { el.textContent = String(counts.completed); });
  }

  function setTodayAttendance(workerId, mark) {
    const worker = findWorkerById(workerId);
    const normalized = normalizeAttendance(mark);
    if (!worker || !normalized) return;
    const today = localDateKey();
    const stamp = { date: today, mark: normalized };
    worker.workAttendance = stamp;
    const flow = worker.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, true) : null;
    const existing = workerTrack(worker, flow);
    const entry = {
      date: today,
      attendance: normalized,
      place: existing?.place || worker.deployment?.place || '',
      note: existing?.note || worker.deployment?.fieldNote || '',
      at: new Date().toISOString(),
    };
    if (worker.deployment) {
      worker.deployment.attendance = stamp;
      worker.deployment.dailyLog = upsertDailyLog(worker.deployment.dailyLog, entry);
    }
    if (flow?.deployment) {
      const tracks = ensureWorkerTracks(flow);
      flow.deployment.workerTracks = tracks.map((row) => (
        String(row.workerId) === String(worker.id)
          ? { ...row, attendance: normalized, attendanceDate: today, dailyLog: upsertDailyLog(row.dailyLog, entry) }
          : row
      ));
      flowApi()?.upsertFlow(flow);
    }
    persistAll();
    renderAll();
    if (state.activeDetailFlowId) openRequestDetailModal(state.activeDetailFlowId);
  }

  function ensureWorkerTracks(flow) {
    if (!flow || !flow.deployment) return [];
    if (!Array.isArray(flow.deployment.workerTracks)) flow.deployment.workerTracks = [];
    (flow.deployment.workerIds || []).forEach((id) => {
      if (flow.deployment.workerTracks.some((row) => String(row.workerId) === String(id))) return;
      const worker = state.workers.find((item) => String(item.id) === String(id));
      flow.deployment.workerTracks.push({
        workerId: id,
        name: worker?.fullName || id,
        status: worker?.deployment?.fieldStatus || 'Scheduled',
        note: worker?.deployment?.fieldNote || '',
        place: worker?.deployment?.place || '',
        progress: worker?.deployment?.progress || 0,
        scheduleMark: worker?.deployment?.scheduleMark || '',
        dailyLog: Array.isArray(worker?.deployment?.dailyLog) ? worker.deployment.dailyLog : [],
        attendance: worker?.workAttendance?.mark || worker?.deployment?.attendance?.mark || '',
        attendanceDate: worker?.workAttendance?.date || worker?.deployment?.attendance?.date || '',
        updatedAt: worker?.deployment?.fieldUpdatedAt || '',
      });
    });
    return flow.deployment.workerTracks;
  }

  function saveWorkerTracks(flow, tracks) {
    if (!flow?.deployment) return;
    const now = new Date().toISOString();
    flow.deployment.workerTracks = tracks.map((row) => ({
      workerId: row.workerId,
      name: row.name,
      status: FIELD_TRACK_STATUSES.includes(row.status) ? row.status : 'Scheduled',
      note: row.note || '',
      place: row.place || '',
      progress: clampProgress(row.progress),
      scheduleMark: ['On time', 'Delayed', 'Late'].includes(row.scheduleMark) ? row.scheduleMark : (row.scheduleMark || ''),
      dailyLog: Array.isArray(row.dailyLog) ? row.dailyLog : [],
      updatedAt: now,
      availability: row.availability || '',
      unavailableReason: row.unavailableReason || '',
      availabilityUpdatedAt: row.availabilityUpdatedAt || '',
      attendance: normalizeAttendance(row.attendance),
      attendanceDate: row.attendanceDate || '',
    }));
    flow.deployment.workerTracks.forEach((row) => {
      const worker = state.workers.find((item) => String(item.id) === String(row.workerId));
      if (!worker) return;
      worker.deployment = worker.deployment || {};
      worker.deployment.fieldStatus = row.status;
      worker.deployment.fieldNote = row.note;
      worker.deployment.place = row.place;
      worker.deployment.progress = row.progress;
      worker.deployment.scheduleMark = row.scheduleMark || worker.deployment.scheduleMark || '';
      worker.deployment.dailyLog = row.dailyLog;
      worker.deployment.fieldUpdatedAt = now;
      worker.deployment.flowId = flow.id;
      if (row.attendance && row.attendanceDate) {
        worker.workAttendance = { date: row.attendanceDate, mark: row.attendance };
        worker.deployment.attendance = worker.workAttendance;
      }
    });
    flowApi()?.upsertFlow(flow);
    persistAll();
    syncRequestsFromFlow();
    renderAll();
    const N = notifyApi();
    if (N) {
      N.notifyMatch('client', resolveClientRecipientId(flow), 'Crew location', `${getAgencyDisplayName()} logged where the crew worked on "${flow.jobTitle}".`, flow.jobId);
    }
  }

  function promptScheduleMark(workerId) {
    const worker = state.workers.find((item) => String(item.id) === String(workerId));
    const flow = worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, true) : null;
    if (!worker?.deployment || !flow?.deployment) {
      Swal.fire('Not deployed', 'This worker is not on a client job yet.', 'info');
      return;
    }
    const current = ['On time', 'Delayed', 'Late'].includes(worker.deployment.scheduleMark)
      ? worker.deployment.scheduleMark
      : 'On time';
    const choices = [
      ['On time', 'Arrived as planned'],
      ['Delayed', 'Running behind the plan'],
      ['Late', 'Missed the start time'],
    ];
    Swal.fire({
      title: worker.fullName,
      html: `<p class="schedule-lead">How is their schedule?</p><div class="schedule-choices" role="radiogroup">${choices.map(([label, hint]) => `<button type="button" class="schedule-choice${label === current ? ' is-on' : ''}" data-schedule="${label}"><span class="schedule-dot" aria-hidden="true"></span><span class="schedule-copy"><strong>${label}</strong><small>${hint}</small></span></button>`).join('')}</div>`,
      showCancelButton: true,
      confirmButtonText: 'Save',
      cancelButtonText: 'Cancel',
      buttonsStyling: false,
      customClass: {
        popup: 'schedule-sheet',
        title: 'schedule-sheet-title',
        htmlContainer: 'schedule-sheet-body',
        actions: 'schedule-sheet-actions',
        confirmButton: 'schedule-sheet-save',
        cancelButton: 'schedule-sheet-cancel',
      },
      didOpen: (popup) => {
        popup.querySelectorAll('[data-schedule]').forEach((button) => {
          button.addEventListener('click', () => {
            popup.querySelectorAll('[data-schedule]').forEach((item) => item.classList.remove('is-on'));
            button.classList.add('is-on');
          });
        });
      },
      preConfirm: () => document.querySelector('.schedule-sheet [data-schedule].is-on')?.getAttribute('data-schedule') || current,
    }).then((res) => {
      if (!res.isConfirmed || !res.value) return;
      const tracks = ensureWorkerTracks(flow).map((row) => (
        String(row.workerId) === String(workerId) ? { ...row, scheduleMark: res.value } : row
      ));
      saveWorkerTracks(flow, tracks);
      successPopup('Schedule saved', `${worker.fullName} is marked ${res.value}.`);
    });
  }

  function openWorkerTracking(flow, title) {
    if (!flow?.deployment) {
      return Swal.fire('Not deployed', 'Deploy workers on this job before tracking them.', 'info');
    }
    const tracks = ensureWorkerTracks(flow);
    if (!tracks.length) {
      return Swal.fire('No workers', 'This job has no deployed workers to track.', 'info');
    }
    const today = localDateKey();
    const options = (current) => FIELD_TRACK_STATUSES.map((status) => (
      `<option value="${status}"${status === current ? ' selected' : ''}>${status}</option>`
    )).join('');
    Swal.fire({
      title: title || 'Where they worked',
      html: `<div class="track-crew">
        <p class="track-crew-lead">${escapeHtml(flow.clientName || '')} · ${escapeHtml(flow.jobTitle || '')}. Record where the crew worked today.</p>
        ${tracks.map((row) => {
          const todayEntry = (Array.isArray(row.dailyLog) ? row.dailyLog : []).find((item) => item.date === today);
          const older = (Array.isArray(row.dailyLog) ? row.dailyLog : [])
            .filter((item) => item.date && item.date !== today)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
            .slice(0, 4);
          return `<div class="track-crew-card">
          <div class="track-crew-row">
            <strong>${escapeHtml(row.name || row.workerId)}</strong>
            <select data-track-status="${escapeHtml(row.workerId)}" aria-label="Status for ${escapeHtml(row.name || '')}">${options(row.status || 'Scheduled')}</select>
          </div>
          <input class="track-crew-note" data-track-place="${escapeHtml(row.workerId)}" placeholder="Where they worked today" value="${escapeHtml(todayEntry?.place || '')}">
          <input class="track-crew-note" data-track-note="${escapeHtml(row.workerId)}" placeholder="What they finished today" value="${escapeHtml(todayEntry?.note || '')}">
          ${older.length ? `<ul class="harvest-log">${older.map((item) => `<li><span>${escapeHtml(formatDayKey(item.date))}</span> ${escapeHtml(item.place || 'Location not added')}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</li>`).join('')}</ul>` : ''}
        </div>`;
        }).join('')}
      </div>`,
      showCancelButton: true,
      confirmButtonText: 'Save today',
      confirmButtonColor: '#1f7b3e',
      width: 560,
      preConfirm: () => tracks.map((row) => {
        const place = document.querySelector(`[data-track-place="${row.workerId}"]`)?.value?.trim() || '';
        const note = document.querySelector(`[data-track-note="${row.workerId}"]`)?.value?.trim() || '';
        return {
          ...row,
          status: document.querySelector(`[data-track-status="${row.workerId}"]`)?.value || 'Scheduled',
          note,
          place,
          progress: clampProgress(row.progress),
          dailyLog: upsertDailyLog(row.dailyLog, {
            date: today,
            place,
            progress: clampProgress(row.progress),
            note,
            at: new Date().toISOString(),
          }),
        };
      }),
    }).then((res) => {
      if (!res.isConfirmed || !res.value) return;
      saveWorkerTracks(flow, res.value);
      successPopup('Location saved', 'The client can see where the crew worked today.');
    });
  }

  function confirmMatchWorkers() {
    if (!isAgencyVerified()) return Swal.fire('Limited', 'Available after agency verification.', 'info');
    const flow = resolveRequestFlow(state.activeDeployFlowId, true);
    if (!flow) return Swal.fire('Select request', 'Choose an approved client request first.', 'warning');
    const ids = [...document.querySelectorAll('.deploy-worker-check:checked')].map((c) => c.value);
    if (!ids.length) return Swal.fire('Select workers', 'Choose at least one worker to assign.', 'warning');
    const cap = requestedCrewCap(flow);
    if (ids.length > cap) {
      return Swal.fire('Worker limit', `This client asked for ${cap} ${cap === 1 ? 'worker' : 'workers'}. Uncheck the extra names.`, 'info');
    }
    const win = jobWindowForFlow(flow);
    const hits = collectWorkerConflicts(ids, win.start, win.end, flow);
    if (hits.length) {
      return Swal.fire('Schedule conflict', `${formatConflictList(hits)}\n\nChoose other workers or wait until the overlapping job ends.`, 'warning');
    }
    let asg = state.assignments.find((a) => a.requestId === flow.id || a.requestId === flow.jobId);
    if (!asg) {
      asg = {
        id: 'ASG-' + Date.now(),
        requestId: flow.id,
        clientName: flow.clientName,
        jobTitle: flow.jobTitle,
        assignedCount: ids.length,
        workerIds: ids,
        location: flow.location,
        startDate: flow.startDate || flow.dateNeeded,
        endDate: flow.startDate || flow.dateNeeded,
        status: 'Pending Assignment',
      };
      state.assignments.unshift(asg);
    } else {
      asg.workerIds = [...new Set([...(asg.workerIds || []), ...ids])];
      asg.assignedCount = asg.workerIds.length;
      asg.status = 'Pending Assignment';
    }
    flow.workersMatched = true;
    flowApi()?.upsertFlow(flow);
    const req = state.requests.find((r) => (r.flowId || r.id) === flow.id || r.id === flow.jobId);
    if (req) req.status = 'Workers Assigned';
    state.selectedWorkerIds = [];
    persistAll();
    closeDeployModal();
    closeRequestDetailModal();
    renderAll();
    const N = notifyApi();
    const clientId = resolveClientRecipientId(flow);
    if (N) {
      N.notifyMatch('client', clientId, 'Workers matched', `${getAgencyDisplayName()} matched ${ids.length} worker(s) to "${flow.jobTitle}".`, flow.jobId);
      N.notifyMatch('agency', resolveAgencyRecipientId(), 'Workers assigned', `${ids.length} worker(s) assigned to "${flow.jobTitle}". Deploy them next.`, flow.jobId);
    }
    successPopup('Workers assigned', `${ids.length} worker(s) assigned to ${flow.jobTitle}.`);
  }

  function confirmDeployWorkers(chosenIds) {
    if (state.workerPickMode === 'match') {
      confirmMatchWorkers();
      return;
    }
    const Flow = flowApi();
    const flowId = state.activeDeployFlowId;
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return;
    const ids = Array.isArray(chosenIds) && chosenIds.length
      ? chosenIds
      : [...document.querySelectorAll('.deploy-worker-check:checked')].map((c) => c.value);
    if (!ids.length) return Swal.fire('Select workers', 'Choose at least one worker to assign.', 'warning');
    const adding = state.workerPickMode === 'add';
    const priorIds = (flow.deployment?.workerIds || []).map(String);
    const freshIds = adding ? ids.filter((id) => !priorIds.includes(String(id))) : ids;
    const nextCount = adding ? activeAssignedCount(flow) + freshIds.length : ids.length;
    const cap = requestedCrewCap(flow);
    if (nextCount > cap) {
      return Swal.fire('Worker limit', `This client asked for ${cap} ${cap === 1 ? 'worker' : 'workers'}. You cannot select more than that.`, 'info');
    }

    const sites = farmSitesOf(flow);
    const siteByWorker = {};
    const countsBySite = {};
    let missingFarm = false;
    ids.forEach((wid) => {
      const select = [...document.querySelectorAll('.deploy-worker-site')].find(
        (el) => String(el.getAttribute('data-worker-id')) === String(wid)
      );
      const siteId = select?.value || (sites.length === 1 ? sites[0].id : '');
      if (sites.length > 1 && !siteId) missingFarm = true;
      siteByWorker[String(wid)] = siteId || null;
      if (siteId) countsBySite[siteId] = (countsBySite[siteId] || 0) + 1;
    });
    if (missingFarm) {
      return Swal.fire('Assign farms', 'This request has multiple farms. Choose which farm each selected worker is assigned to.', 'warning');
    }
    for (const site of sites) {
      const quota = Number(site.workersNeeded) || 0;
      const assigned = countsBySite[site.id] || 0;
      if (quota > 0 && assigned > quota) {
        return Swal.fire(
          'Farm quota',
          `“${site.name || 'Farm'}” only needs ${quota} worker${quota === 1 ? '' : 's'}. You selected ${assigned}.`,
          'info'
        );
      }
    }
    const alreadyOut = ids.map((id) => findWorkerById(id)).filter((worker) => {
      if (!worker) return false;
      if (workerStatusBucket(worker) === 'Inactive' || workerStatusBucket(worker) === 'Unavailable') return true;
      return worker.deployment?.flowId && String(worker.deployment.flowId) !== String(flow.id);
    });
    if (alreadyOut.length) {
      const names = alreadyOut.map((worker) => worker.fullName || worker.id).join(', ');
      return Swal.fire('Already deployed', `${names} cannot be sent to another job until that job ends or their status changes.`, 'warning');
    }

    let resolvedEnd = flow.endDate || '';
    if (!resolvedEnd && flow.startDate) {
      const d = new Date(flow.startDate);
      d.setDate(d.getDate() + (flow.durationWeeks || 1) * 7);
      resolvedEnd = d.toISOString().slice(0, 10);
    }
    if (!resolvedEnd) resolvedEnd = new Date().toISOString().slice(0, 10);

    const hits = collectWorkerConflicts(ids, flow.startDate, resolvedEnd, flow);
    if (hits.length) {
      return Swal.fire('Schedule conflict', `${formatConflictList(hits)}\n\nThe same worker cannot be on two overlapping jobs. Pick substitutes or decline one of the requests.`, 'warning');
    }

    ids.forEach((wid) => {
      const w = findWorkerById(wid);
      if (w) {
        w.status = 'Deployed';
        w.deployment = {
          clientName: flow.clientName,
          jobTitle: flow.jobTitle,
          startDate: flow.startDate,
          endDate: resolvedEnd,
          flowId: flow.id,
          progress: clampProgress(w.progress),
          agencyContact: document.getElementById('deployContactPerson')?.value?.trim() || state.profile.repName || '',
        };
      }
    });

    const workerTracks = ids.map((wid) => {
      const worker = findWorkerById(wid);
      const siteId = siteByWorker[String(wid)] || null;
      const site = sites.find((s) => String(s.id) === String(siteId));
      return {
        workerId: wid,
        name: worker?.fullName || wid,
        status: 'Scheduled',
        note: '',
        siteId,
        siteName: site?.name || '',
        place: site?.location || flow.location || '',
        progress: clampProgress(worker?.progress),
        updatedAt: new Date().toISOString(),
      };
    });
    ids.forEach((wid) => {
      const worker = findWorkerById(wid);
      if (worker?.deployment) {
        worker.deployment.fieldStatus = 'Scheduled';
        worker.deployment.fieldNote = '';
        worker.deployment.siteId = siteByWorker[String(wid)] || null;
      }
      if (worker) publishEditedWorker(worker);
    });

    const priorStatus = flow.flowStatus;
    const priorTracks = Array.isArray(flow.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
    const nextIds = adding ? [...new Set([...priorIds, ...ids.map(String)])] : ids;
    const addedTracks = (adding ? ids.filter((id) => !priorIds.includes(String(id))) : ids).map((wid) => {
      const worker = findWorkerById(wid);
      const siteId = siteByWorker[String(wid)] || null;
      const site = sites.find((s) => String(s.id) === String(siteId));
      return {
        workerId: wid,
        name: worker?.fullName || wid,
        status: 'Scheduled',
        note: '',
        siteId,
        siteName: site?.name || '',
        place: site?.location || flow.location || '',
        progress: clampProgress(worker?.progress),
        updatedAt: new Date().toISOString(),
      };
    });
    const nextTracks = adding ? priorTracks.concat(addedTracks) : workerTracks;
    const siteAssignments = sites.map((site) => ({
      siteId: site.id,
      siteName: site.name,
      location: site.location,
      workersNeeded: Number(site.workersNeeded) || 0,
      workerIds: nextTracks.filter((row) => String(row.siteId) === String(site.id)).map((row) => row.workerId),
    }));
    const keepProgress = priorStatus === Flow.FLOW.JOB_IN_PROGRESS;
    Flow.deployWorkers(flow, {
      workersAssigned: nextIds.length,
      workerIds: nextIds,
      workerTracks: nextTracks,
      siteAssignments,
      startDate: flow.startDate,
      endDate: resolvedEnd,
      agencyContactPerson: document.getElementById('deployContactPerson')?.value?.trim() || state.profile.repName,
      agencyContactPhone: document.getElementById('deployContactPhone')?.value?.trim() || state.profile.phone,
      agencyOfficeAddress: state.profile.officeAddress || '',
      agencyPayoutNotes: state.profile.payoutNotes || '',
    });
    if (keepProgress && flow.contract) {
      Flow.updateJobStatus(flow, 'job_in_progress');
    } else if (adding && priorStatus === Flow.FLOW.EXTENSION_PENDING) {
      Flow.setFlowStatus(flow, Flow.FLOW.EXTENSION_PENDING);
    }
    state.workerPickMode = null;

    let asg = state.assignments.find((a) => a.requestId === flow.id || a.requestId === flow.jobId);
    if (!asg) {
      asg = { id: 'ASG-' + Date.now(), requestId: flow.id, clientName: flow.clientName, jobTitle: flow.jobTitle, assignedCount: nextIds.length, workerIds: nextIds, location: flow.location, startDate: flow.startDate, endDate: resolvedEnd, status: keepProgress ? 'In Progress' : 'Deployed' };
      state.assignments.unshift(asg);
    } else {
      asg.workerIds = [...new Set([...(asg.workerIds || []).map(String), ...nextIds.map(String)])];
      asg.assignedCount = asg.workerIds.length;
      if (!keepProgress && asg.status !== 'In Progress') asg.status = 'Deployed';
    }

    persistAll();
    closeDeployModal();
    syncRequestsFromFlow();
    renderAll();
    const stillOpen = state.activeDetailFlowId || flow.id;
    if (stillOpen) openRequestDetailModal(stillOpen);
    successPopup(adding ? 'Worker added' : 'Deployed', adding ? `${ids.length} more worker(s) added to this job.` : `${ids.length} worker(s) deployed. This request now says Workers deployed.`);
    const N = notifyApi();
    const clientId = resolveClientRecipientId(flow);
    if (N) {
      N.notifyMatch('client', clientId, 'Workers deployed', `${getAgencyDisplayName()} deployed ${ids.length} worker(s) for "${flow.jobTitle}".`, flow.jobId);
    }
  }

  function readContractFile(file) {
    const maxBytes = 900 * 1024;
    if (!file) return Promise.reject(new Error('Choose a contract file to upload.'));
    if (file.size > maxBytes) return Promise.reject(new Error('File must be 900 KB or smaller.'));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        fileName: file.name,
        fileData: String(reader.result || ''),
        mimeType: file.type || '',
      });
      reader.onerror = () => reject(new Error('Could not read that file.'));
      reader.readAsDataURL(file);
    });
  }

  function promptUploadContract(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    if (!Flow.contractUploadAllowed(flow)) {
      return Swal.fire('Not yet', 'Accept the job request first, complete walk-in signing, then upload the notarized contract here.', 'info');
    }
    const replacing = !!flow.contract?.fileName;
    Swal.fire({
      title: replacing ? 'Replace notarized contract' : 'Upload notarized contract',
      html: `
        <div class="agreement-upload">
          <p class="agreement-upload-kicker">Notarized Client–Agency Agreement</p>
          <p class="agreement-upload-note">Upload the PDF or photo of the signed and notarized contract. Uploading unlocks worker deployment.</p>
          <label class="agreement-file-btn" for="swalContractFile"><i class="fas fa-file-upload"></i> Choose PDF or photo</label>
          <input type="file" id="swalContractFile" class="agreement-file-input" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
          <p id="swalContractFileName" class="agreement-file-name">No file chosen</p>
          <label for="swalContractNotes">Notes (optional)</label>
          <textarea id="swalContractNotes" rows="2" placeholder="Notary reference number or signing notes"></textarea>
        </div>`,
      showCancelButton: true,
      showCloseButton: true,
      allowOutsideClick: true,
      confirmButtonText: 'Upload notarized contract',
      confirmButtonColor: '#1f7b3e',
      width: 460,
      didOpen: () => {
        const input = document.getElementById('swalContractFile');
        const name = document.getElementById('swalContractFileName');
        input?.addEventListener('change', () => {
          const file = input.files && input.files[0];
          if (name) name.textContent = file ? file.name : 'No file chosen';
        });
      },
      preConfirm: () => {
        const file = document.getElementById('swalContractFile')?.files?.[0];
        return readContractFile(file).then((read) => ({
          ...read,
          contractType: 'Notarized Client-Agency Agreement',
          notarized: true,
          notes: document.getElementById('swalContractNotes')?.value?.trim() || '',
          uploadedBy: 'agency',
        })).catch((err) => {
          Swal.showValidationMessage(err.message || 'Choose a notarized contract file');
        });
      },
    }).then((res) => {
      if (!res.isConfirmed) return;
      try {
        Flow.uploadContract(flow, res.value);
      } catch (err) {
        Swal.fire('Could not upload', err.message || 'Try again.', 'warning');
        return;
      }
      syncRequestsFromFlow();
      syncContractsFromRequests();
      persistAll();
      renderAll();
      const N = notifyApi();
      const clientId = resolveClientRecipientId(flow);
      if (N) {
        N.notifyMatch('client', clientId, 'Notarized contract uploaded', `${getAgencyDisplayName()} uploaded the notarized contract for "${flow.jobTitle}". Worker deployment is next.`, flow.jobId);
      }
      openAgencyRequestScreen(flow.id, { forceInfo: true });
      successPopup(
        'Notarized Contract Sent',
        'The notarized contract has been sent to the client. Click Deploy Workers in the top header to proceed to Worker Deployment.'
      );
    });
  }

  function yearCountLabel(value) {
    const count = Number(value) || 0;
    return `${count} ${count === 1 ? 'year' : 'years'}`;
  }

  function workerMatchesWorkDates(worker, from, to) {
    const fromDate = parseDayKey(from);
    const toDate = parseDayKey(to);
    if (toDate) toDate.setHours(23, 59, 59, 999);
    const inside = (value) => {
      const day = parseDayKey(value);
      if (!day) return false;
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      return true;
    };
    if (dailyLogForWorker(worker).some((item) => inside(item.date))) return true;
    const start = parseDayKey(worker.deployment?.startDate);
    const end = parseDayKey(worker.deployment?.endDate) || start;
    if (!start) return false;
    if (fromDate && end < fromDate) return false;
    if (toDate && start > toDate) return false;
    return true;
  }

  const WORKER_PROFILE_REVIEW_DAYS = 14;
  const WORKER_PROFILE_SNOOZE_DAYS = 3;

  function workerProfileReviewKey() {
    return `farmez_worker_profile_review_${getAgencyId() || 'agency'}`;
  }

  function readWorkerProfileReviewState() {
    try {
      return JSON.parse(localStorage.getItem(workerProfileReviewKey()) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function writeWorkerProfileReviewState(next) {
    try {
      localStorage.setItem(workerProfileReviewKey(), JSON.stringify(next || {}));
    } catch (e) { /* ignore */ }
  }

  function workerStatusCounts(workers) {
    const list = Array.isArray(workers) ? workers : (state.workers || []);
    const counts = {
      total: list.length,
      Available: 0,
      Deployed: 0,
      Unavailable: 0,
      Inactive: 0,
    };
    list.forEach((worker) => {
      const bucket = workerStatusBucket(worker);
      if (Object.prototype.hasOwnProperty.call(counts, bucket)) counts[bucket] += 1;
    });
    return counts;
  }

  function paintWorkerPoolStats(workers) {
    const counts = workerStatusCounts(workers);
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(value);
    };
    set('workerCountTotal', counts.total);
    set('workerCountAvailable', counts.Available);
    set('workerCountDeployed', counts.Deployed);
    set('workerCountUnavailable', counts.Unavailable);
    set('workerCountInactive', counts.Inactive);
    set('workerFilterCountAll', counts.total);
    set('workerFilterCountAvailable', counts.Available);
    set('workerFilterCountDeployed', counts.Deployed);
    set('workerFilterCountUnavailable', counts.Unavailable);
    set('workerFilterCountInactive', counts.Inactive);
    return counts;
  }

  function workerProfileReviewDue(stateData) {
    const now = Date.now();
    const snoozeUntil = Date.parse(stateData?.snoozeUntil || '');
    if (Number.isFinite(snoozeUntil) && snoozeUntil > now) return false;
    const lastReviewed = Date.parse(stateData?.lastReviewedAt || '');
    if (!Number.isFinite(lastReviewed)) return true;
    const elapsedDays = (now - lastReviewed) / 86400000;
    return elapsedDays >= WORKER_PROFILE_REVIEW_DAYS;
  }

  function paintWorkerProfileReminder() {
    const banner = document.getElementById('workerProfileReminder');
    if (!banner) return;
    const due = workerProfileReviewDue(readWorkerProfileReviewState());
    banner.hidden = !due || !(state.workers || []).length;
  }

  function pushWorkerProfileReviewNotification(force) {
    const N = notifyApi();
    if (!N?.notifyJob) return;
    const review = readWorkerProfileReviewState();
    if (!force && !workerProfileReviewDue(review)) return;
    const lastPushed = Date.parse(review.lastNotifiedAt || '');
    if (!force && Number.isFinite(lastPushed) && (Date.now() - lastPushed) < WORKER_PROFILE_SNOOZE_DAYS * 86400000) return;
    N.notifyJob(
      'agency',
      resolveAgencyRecipientId(),
      'Review worker profiles',
      'Please review and update your workers’ skills, contact details, experience, and status so matching uses current data.',
      'worker-profile-review'
    );
    writeWorkerProfileReviewState({
      ...review,
      lastNotifiedAt: new Date().toISOString(),
    });
  }

  function markWorkerProfilesReviewed() {
    const review = readWorkerProfileReviewState();
    writeWorkerProfileReviewState({
      ...review,
      lastReviewedAt: new Date().toISOString(),
      snoozeUntil: null,
    });
    paintWorkerProfileReminder();
    successPopup('Profiles marked reviewed', 'Thanks. FarmEZ will remind you again in about two weeks so matching stays accurate.');
  }

  function snoozeWorkerProfileReminder() {
    const review = readWorkerProfileReviewState();
    const until = new Date(Date.now() + WORKER_PROFILE_SNOOZE_DAYS * 86400000).toISOString();
    writeWorkerProfileReviewState({
      ...review,
      snoozeUntil: until,
    });
    paintWorkerProfileReminder();
  }

  function renderWorkerPool() {
    mountTabFilters();
    const tbody = document.getElementById('workerPoolBody');
    if (!tbody) return;
    syncRosterFromFlows();
    releaseWorkersNotYetDeployed();
    syncRosterFromFlows();
    state.workers = (state.workers || []).map(normalizeWorkerRecord).filter(Boolean);
    state.workers.forEach((worker) => {
      worker.status = workerStatusBucket(worker);
      if (!workerIsOnDeployedJob(worker)) return;
      const span = deploymentWindow(worker);
      if (!worker.deployment) return;
      if (!worker.deployment.startDate && span.startDate) worker.deployment.startDate = span.startDate;
      if (!worker.deployment.endDate && span.endDate) worker.deployment.endDate = span.endDate;
    });
    paintWorkerPoolStats(state.workers);
    paintWorkerProfileReminder();
    pushWorkerProfileReviewNotification(false);
    let rows = state.workers.slice();
    if (state.workerStatusFilter && state.workerStatusFilter !== 'all') {
      rows = rows.filter((w) => workerStatusBucket(w) === state.workerStatusFilter);
    }
    rows = applyTabFilters(rows, 'workerPool', (w) => w.createdAt || '', (w) => w.fullName, { skipDates: true });
    const range = getTabFilter('workerPool');
    const rangeFrom = document.getElementById('workerPoolFilterDateFrom')?.value || range.from || '';
    const rangeTo = document.getElementById('workerPoolFilterDateTo')?.value || range.to || '';
    if (rangeFrom || rangeTo) {
      rows = rows.filter((worker) => workerMatchesWorkDates(worker, rangeFrom, rangeTo));
    }
    const emptyMsg = !state.workers.length
      ? 'No workers yet.'
      : 'No workers match this filter.';
    tbody.innerHTML = rows.map((w) => {
      const dep = w.deployment;
      const span = dep ? deploymentWindow(w) : { startDate: '', endDate: '' };
      const depHtml = dep
        ? `${escapeHtml(dep.jobTitle || 'Job')} · ${escapeHtml(dep.clientName || '')}<br><small>${formatDate(span.startDate)} – ${formatDate(span.endDate)}</small>${dep.fieldStatus ? `<br><span class="field-status">${escapeHtml(dep.fieldStatus)}</span>` : ''}${dep.scheduleMark ? ` <span class="field-status">${escapeHtml(dep.scheduleMark)}</span>` : ''}`
        : ((w.status === 'Unavailable' || w.status === 'Inactive') && w.unavailableReason ? `<small>${escapeHtml(w.unavailableReason)}</small>` : '—');
      return `
      <tr>
        <td>${escapeHtml(w.id)}</td><td>${escapeHtml(w.fullName)}</td>
        <td class="worker-phone">${escapeHtml(phDisplayNumber(w.contact))}</td>
        <td>${escapeHtml((w.skills || []).slice(0, 3).join(', '))}${(w.skills || []).length > 3 ? '…' : ''}</td>
        <td>${yearCountLabel(w.experience)}</td>
        <td class="pool-status"><span class="pool-status-stack"><span class="status-badge ${statusClass(w.status)}">${escapeHtml(w.status)}</span>${(w.status === 'Unavailable' || w.status === 'Inactive') && w.unavailableReason ? `<span class="pool-status-reason">${escapeHtml(w.unavailableReason)}</span>` : ''}</span></td>
        <td>${depHtml}</td>
      </tr>
      <tr class="worker-status-space">
        <td colspan="7">
          <div class="worker-progress-panel">
            ${workStatusPanel(w)}
            <div class="worker-status-bar">
              ${dep ? `<button type="button" class="btn-outline-sm" data-action="set-schedule" data-id="${w.id}">Schedule</button>` : ''}
              <button type="button" class="btn-outline-sm" data-action="edit-worker" data-id="${escapeHtml(w.id)}">Edit profile</button>
              <button type="button" class="btn-outline-sm worker-status-end" data-action="set-worker-status" data-id="${escapeHtml(w.id)}">Change status</button>
            </div>
          </div>
        </td>
      </tr>`;
    }).join('') || `<tr><td colspan="7" class="empty-cell">${emptyMsg}</td></tr>`;
  }

  function renderAssignments() {
    mountTabFilters();
    const tbody = document.querySelector('#assignmentsTable tbody');
    const preview = document.getElementById('dashboardAssignmentsPreview');
    const rows = applyTabFilters(state.assignments, 'assignments', (a) => a.startDate, (a) => a.clientName || a.jobTitle);
    const rowHtml = rows.map((a) => `
      <tr class="confirm-row" role="button" tabindex="0" data-action="open-progress" data-id="${escapeHtml(a.requestId || a.id)}">
        <td>${escapeHtml(a.id)}</td><td>${escapeHtml(a.clientName)}</td><td>${escapeHtml(a.jobTitle)}</td>
        <td>${a.assignedCount || (a.workerIds || []).length}</td><td>${escapeHtml(a.location)}</td>
        <td>${formatDate(a.startDate)}</td><td>${formatDate(a.endDate)}</td>
        <td><span class="status-badge ${statusClass(a.status)}">${escapeHtml(a.status)}</span></td>
        <td>
          <span class="row-icons">${contractIcon('open-progress', 'fa-eye', 'Open progress', `data-id="${escapeHtml(a.requestId || a.id)}"`)}${contractIcon('add-worker', 'fa-user-plus', 'Add worker', `data-id="${escapeHtml(a.requestId || a.id)}"`, 'btn-accept')}</span>
        </td>
      </tr>`).join('');
    if (tbody) tbody.innerHTML = rowHtml || '<tr><td colspan="9" class="empty-cell">No assignments match your search.</td></tr>';
    if (preview) {
      preview.innerHTML = state.assignments.slice(0, 5).map((a) => `
        <tr class="confirm-row" role="button" tabindex="0" data-action="open-progress" data-id="${escapeHtml(a.requestId || a.id)}">
          <td><strong>${escapeHtml(a.jobTitle)}</strong></td>
          <td>${escapeHtml(a.clientName)}</td>
          <td>${a.assignedCount || (a.workerIds || []).length}</td>
          <td>${escapeHtml(a.location)}</td>
          <td><span class="status-badge ${statusClass(a.status)}">${escapeHtml(a.status)}</span></td>
          <td>${formatDate(a.startDate)}</td>
          <td><span class="row-icons">${contractIcon('open-progress', 'fa-eye', 'Open progress', `data-id="${escapeHtml(a.requestId || a.id)}"`)}</span></td>
        </tr>`).join('') || '<tr><td colspan="7" class="empty-cell">No active assignments yet.</td></tr>';
    }
  }

  function pendingContractRows() {
    const Flow = flowApi();
    if (!Flow) return [];
    const listed = new Set(state.contracts.map((c) => String(c.flowId || '')));
    return state.requests.flatMap((r) => {
      const flow = Flow.getFlowById(r.flowId || r.id);
      if (!flow || flow.contract || listed.has(String(flow.id))) return [];
      if (!Flow.contractUploadAllowed(flow)) return [];
      return [{
        id: flow.id,
        flowId: flow.id,
        jobId: flow.jobId,
        clientName: flow.clientName,
        jobTitle: flow.jobTitle,
        fileName: '',
        status: 'Pending Upload',
        uploadedDate: flow.updatedAt || '',
        eSign: {},
      }];
    });
  }

  function contractUploadTargets() {
    const Flow = flowApi();
    if (!Flow) return [];
    return state.requests.filter((r) => {
      const flow = resolveRequestFlow(r.flowId || r.id, false);
      if (!flow || !Flow.contractUploadAllowed(flow)) return false;
      return !flow.contract || flow.contract.status === 'Revision Requested' || flow.flowStatus === Flow.FLOW.REVISION_REQUESTED;
    });
  }

  function openUploadContractPicker() {
    if (!isAgencyVerified()) return Swal.fire('Limited', 'Upload contracts after verification.', 'info');
    const Flow = flowApi();
    const targets = (state.requests || []).filter((r) => {
      const flow = resolveRequestFlow(r.flowId || r.id, false);
      return flow && Flow?.contractUploadAllowed?.(flow);
    });
    if (!targets.length) {
      return Swal.fire('No jobs yet', 'Approve a client request first. After face-to-face signing, upload the signed scan here.', 'info');
    }
    if (targets.length === 1) return promptUploadContract(targets[0].flowId || targets[0].id);
    Swal.fire({
      title: 'Choose a job',
      html: `<div style="display:flex;flex-direction:column;gap:8px;">${targets.map((r) => `<button type="button" class="swal-action-btn" data-flow="${escapeHtml(r.flowId || r.id)}" style="padding:10px 12px;border:1px solid #d7ebda;border-radius:8px;background:#f4faf5;cursor:pointer;text-align:left;">${escapeHtml(r.clientName)} — ${escapeHtml(r.jobTitle)}</button>`).join('')}</div>`,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: () => {
        document.querySelectorAll('.swal-action-btn').forEach((b) => {
          b.onclick = () => {
            const flowId = b.dataset.flow;
            Swal.close();
            promptUploadContract(flowId);
          };
        });
      },
    });
  }

  function contractIcon(action, icon, label, attrs, extraClass) {
    return `<button type="button" class="btn-outline-sm btn-icon${extraClass ? ' ' + extraClass : ''}" data-action="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${attrs || ''}><i class="fas ${icon}" aria-hidden="true"></i></button>`;
  }

  function renderContracts() {
    mountTabFilters();
    const tbody = document.querySelector('#contractsTable tbody');
    if (!tbody) return;
    let list = applyTabFilters(state.contracts.concat(pendingContractRows()), 'contracts', (c) => c.uploadedDate, (c) => c.clientName || c.jobTitle);
    if (state.contractScope === 'inactive') list = list.filter(isInactiveContract);
    else list = list.filter((c) => !isInactiveContract(c));
    tbody.innerHTML = list.map((c) => `
      <tr>
        <td><strong>With ${escapeHtml(c.clientName || 'Client')}</strong></td><td>${escapeHtml(c.jobTitle)}</td>
        <td>${c.fileName ? `<i class="fas fa-file-pdf"></i> ${escapeHtml(c.fileName)}` : '—'}</td>
        <td><span class="status-badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
        <td>${escapeHtml(contractUploadPartyLabel(c))}</td>
        <td>${formatDate(c.uploadedDate)}</td>
        <td>
          ${c.fileName ? contractIcon('view-contract', 'fa-eye', 'View', `data-id="${c.id}"`) : ''}
          ${contractIcon('upload-contract-row', c.fileName ? 'fa-sync-alt' : 'fa-upload', c.fileName ? 'Replace scan' : 'Upload scan', `data-id="${escapeHtml(c.flowId || c.id)}" ${!isAgencyVerified() ? 'disabled' : ''}`)}
          ${isInactiveContract(c) ? '' : contractIcon('extend-contract', 'fa-calendar-plus', 'Extend contract', `data-id="${escapeHtml(c.flowId || c.id)}"`)}
          ${['Ended', 'Ended by Parties'].includes(c.status) ? '' : contractIcon('end-arrangement', 'fa-ban', 'End arrangement', `data-id="${escapeHtml(c.flowId || c.id)}"`)}
        </td>
      </tr>`).join('') || `<tr><td colspan="7" class="empty-cell">No ${state.contractScope === 'inactive' ? 'inactive' : 'active'} client agreements.</td></tr>`;
    renderPaymentHistory();
  }

  function paymentStatusLabel(status) {
    if (status === 'paid') return 'Verified & released';
    if (status === 'confirmed') return 'Verified';
    if (status === 'awaiting_agency') return 'Proof submitted — verify';
    if (status === 'summary') return 'Awaiting client payment';
    return 'Awaiting farm owner';
  }

  function renderPaymentHistory() {
    const body = document.querySelector('#paymentHistoryTable tbody');
    if (!body) return;
    const Flow = flowApi();
    const flows = Flow ? Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()).filter((flow) => flow.settlement?.ownerConfirmedAt) : [];
    body.innerHTML = flows.length
      ? flows.map((flow) => {
        const settlement = flow.settlement;
        const agencyNet = settlement.agencyNet ?? settlement.wages ?? 0;
        return `<tr>
          <td>${formatDateTime(settlement.paidAt || settlement.ownerConfirmedAt)}</td>
          <td>${escapeHtml(flow.jobTitle || 'Job')}</td>
          <td>${escapeHtml(flow.clientName || 'Client')}</td>
          <td>₱${Number(settlement.total || 0).toLocaleString('en-PH')}</td>
          <td>₱${Number(agencyNet).toLocaleString('en-PH')}</td>
          <td>${escapeHtml(settlement.methodLabel || '—')}</td>
          <td><span class="status-badge">${escapeHtml(paymentStatusLabel(settlement.status))}</span></td>
          <td>${escapeHtml(settlement.receipt?.id || '—')}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="8" class="empty-cell">No payment transactions yet.</td></tr>';
  }

  function receiptHtml(flow) {
    const settlement = flow?.settlement || {};
    const receipt = settlement.receipt || {};
    const agencyNet = settlement.agencyNet ?? settlement.wages ?? 0;
    const platformShare = settlement.platformShare ?? settlement.fee ?? 0;
    const proof = settlement.proof?.fileData && String(settlement.proof.fileData).startsWith('data:image/')
      ? `<img src="${settlement.proof.fileData}" alt="Proof" style="max-width:100%;max-height:180px;border-radius:8px;margin-top:8px;">`
      : (settlement.proof?.fileName ? `<p style="margin:8px 0 0;font-size:13px;">Proof: ${escapeHtml(settlement.proof.fileName)}</p>` : '');
    return `<div style="text-align:left;font-size:14px;line-height:1.7;">
      <p style="margin:0 0 8px;"><strong>${escapeHtml(receipt.id || 'Receipt')}</strong></p>
      <p style="margin:0;">${escapeHtml(flow.jobTitle || 'Job')}</p>
      <p style="margin:0;">${escapeHtml(flow.clientName || 'Farm owner')} → FarmEZ → ${escapeHtml(flow.agencyName || 'agency')}</p>
      <p style="margin:8px 0 0;">Total received by FarmEZ <strong>₱${Number(settlement.total || 0).toLocaleString('en-PH')}</strong></p>
      <p style="margin:0;">FarmEZ fee (kept) ₱${Number(platformShare).toLocaleString('en-PH')}</p>
      <p style="margin:0;">Agency share (released) <strong>₱${Number(agencyNet).toLocaleString('en-PH')}</strong></p>
      <p style="margin:8px 0 0;">Method ${escapeHtml(settlement.methodLabel || '—')}</p>
      <p style="margin:0;">Reference ${escapeHtml(settlement.transactionRef || receipt.transactionRef || '—')}</p>
      ${proof}
    </div>`;
  }

  function openVerifyPayment(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    const settlement = flow.settlement;
    if (!settlement || settlement.status !== 'awaiting_agency') {
      return Swal.fire('Not ready', 'The farm owner has not submitted payment proof yet.', 'info');
    }
    const agencyNet = settlement.agencyNet ?? settlement.wages ?? 0;
    const platformShare = settlement.platformShare ?? settlement.fee ?? 0;
    const proof = settlement.proof?.fileData && String(settlement.proof.fileData).startsWith('data:image/')
      ? `<img src="${settlement.proof.fileData}" alt="Proof" style="max-width:100%;max-height:220px;border-radius:8px;margin-top:8px;">`
      : (settlement.proof?.fileName
        ? `<p style="text-align:left;font-size:13px;">Proof file: ${escapeHtml(settlement.proof.fileName)}</p>`
        : '<p style="text-align:left;color:#b45309;">No image attached — check the reference number carefully.</p>');
    Swal.fire({
      title: 'Verify & release payment',
      html: `<div style="text-align:left;font-size:14px;line-height:1.6;">
        <p><strong>${escapeHtml(flow.jobTitle || 'Job')}</strong> · ${escapeHtml(flow.clientName || 'Client')}</p>
        <p style="margin:8px 0 0;">Client paid <strong>₱${Number(settlement.total || 0).toLocaleString('en-PH')}</strong> to FarmEZ (${escapeHtml(settlement.methodLabel || '—')})</p>
        <p style="margin:0;">Reference: <strong>${escapeHtml(settlement.transactionRef || '—')}</strong></p>
        ${settlement.payerName ? `<p style="margin:0;">Payer: ${escapeHtml(settlement.payerName)}</p>` : ''}
        ${settlement.notes ? `<p style="margin:0;">Notes: ${escapeHtml(settlement.notes)}</p>` : ''}
        ${proof}
        <hr style="border:none;border-top:1px solid #e8f0e4;margin:12px 0;">
        <p style="margin:0;"><strong>Who does what</strong></p>
        <p style="margin:4px 0 0;font-size:13px;">• Client: paid outside the app and uploaded proof<br>
        • You (agency): verify this proof once<br>
        • FarmEZ: keeps ₱${Number(platformShare).toLocaleString('en-PH')} fee<br>
        • You receive: ₱${Number(agencyNet).toLocaleString('en-PH')} wages released</p>
      </div>`,
      showCancelButton: true,
      confirmButtonText: 'Verify & release',
      confirmButtonColor: '#1f7b3e',
      width: 480,
    }).then((res) => {
      if (!res.isConfirmed) return;
      try {
        if (typeof Flow.verifyAndReleasePayment === 'function') Flow.verifyAndReleasePayment(flow);
        else {
          Flow.confirmAgencyPayment(flow);
          Flow.issueReceipt(flow);
        }
        syncRequestsFromFlow();
        persistAll();
        renderAll();
        if (state.activeDetailFlowId) openRequestDetailModal(state.activeDetailFlowId);
        Swal.fire({ title: 'Payment released', html: receiptHtml(flow), confirmButtonColor: '#1f7b3e' });
      } catch (err) {
        Swal.fire('Could not verify', err.message || 'Try again.', 'warning');
      }
    });
  }

  function askDeleteMessage(flowId) {
    if (!flowId) return;
    Swal.fire({
      title: 'Delete conversation?',
      showCancelButton: true,
      confirmButtonText: 'Delete',
      cancelButtonText: 'Cancel',
      buttonsStyling: false,
      customClass: {
        popup: 'schedule-sheet',
        title: 'schedule-sheet-title',
        actions: 'schedule-sheet-actions',
        confirmButton: 'ig-delete-btn',
        cancelButton: 'schedule-sheet-cancel',
      },
    }).then((res) => {
      if (!res.isConfirmed) return;
      const Flow = flowApi();
      const flow = getFlowRecord(flowId);
      if (!Flow?.clearMessages || !flow) return;
      Flow.clearMessages(flow);
      renderMessages();
    });
  }

  function messageReadKey() {
    return `farmez_agency_${getAgencyId() || 'session'}_message_reads`;
  }

  function loadMessageReads() {
    try { return JSON.parse(localStorage.getItem(messageReadKey()) || '{}'); } catch (e) { return {}; }
  }

  function latestIncomingTime(messages, selfSender) {
    let latest = 0;
    (messages || []).forEach((message) => {
      if (!message || message.sender === selfSender || message.sender === 'system') return;
      const time = Date.parse(message.time || '') || 0;
      if (time > latest) latest = time;
    });
    return latest;
  }

  function conversationUnread(id, messages, selfSender) {
    const latest = latestIncomingTime(messages, selfSender);
    if (!latest) return false;
    return latest > Number(loadMessageReads()[id] || 0);
  }

  function ensureReadBaseline(entries) {
    if (localStorage.getItem(messageReadKey()) != null) return;
    if (!entries.length) return;
    const map = {};
    entries.forEach((entry) => {
      let latest = 0;
      (entry.messages || []).forEach((message) => {
        const time = Date.parse(message && message.time) || 0;
        if (time > latest) latest = time;
      });
      if (entry.id) map[entry.id] = Math.max(latest, Date.now());
    });
    localStorage.setItem(messageReadKey(), JSON.stringify(map));
  }

  function markConversationRead(id, messages) {
    if (!id) return;
    const map = loadMessageReads();
    let latest = 0;
    (messages || []).forEach((message) => {
      const time = Date.parse(message && message.time) || 0;
      if (time > latest) latest = time;
    });
    map[id] = Math.max(latest, Date.now());
    localStorage.setItem(messageReadKey(), JSON.stringify(map));
  }

  function messagesPaneOpen() {
    const view = document.getElementById('messagesView');
    return !!view && view.style.display !== 'none';
  }

  function latestMessageTime(flow) {
    let latest = Date.parse(flow?.updatedAt || '') || 0;
    (flow?.messages || []).forEach((message) => {
      const time = Date.parse(message && message.time) || 0;
      if (time > latest) latest = time;
    });
    return latest;
  }

  function renderMessages() {
    syncRequestsFromFlow();
    mountTabFilters();
    const Flow = flowApi();
    const list = document.getElementById('conversationList');
    if (!list) return;

    let flows = Flow ? Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()).filter((f) => f.flowStatus !== Flow.FLOW.REJECTED && f.flowStatus !== Flow.FLOW.RATED_ARCHIVED) : [];
    flows = flows.slice().sort((a, b) => latestMessageTime(b) - latestMessageTime(a));
    ensureReadBaseline(flows.map((flow) => ({ id: flow.id, messages: flow.messages })));
    if (messagesPaneOpen() && state.activeChatFlowId) {
      const openFlow = getFlowRecord(state.activeChatFlowId);
      if (openFlow) markConversationRead(openFlow.id, openFlow.messages);
    }
    const unreadCount = flows.filter((flow) => conversationUnread(flow.id, flow.messages, 'agency')).length;
    const f = getTabFilter('messages');
    const barId = 'messagesFilter';
    const searchBox = document.getElementById(`${barId}Search`);
    const search = (searchBox ? searchBox.value : (f.search || state.globalSearchQuery || '')).trim().toLowerCase();
    if (search) {
      flows = flows.filter((fl) => [fl.clientName, fl.jobTitle, fl.id, ...(fl.messages || []).map((m) => m.text)].join(' ').toLowerCase().includes(search));
    }
    document.querySelector('.nav-links li[data-tab="messages"]')?.classList.toggle('has-unread', unreadCount > 0);
    list.innerHTML = flows.length ? flows.map((f) => {
      const active = state.activeChatFlowId === f.id ? ' active' : '';
      const unread = conversationUnread(f.id, f.messages, 'agency');
      const last = (f.messages || []).slice(-1)[0];
      return `<button type="button" class="conv-item${active}${unread ? ' unread' : ''}" data-flow-id="${escapeHtml(f.id)}">
        <span class="ig-avatar">${escapeHtml(nameInitials(f.clientName))}</span>
        <span class="ig-conv-copy">
          <strong>${escapeHtml(f.clientName)}</strong>
          <small>${escapeHtml(previewText(last?.text || f.jobTitle))}</small>
        </span>
        ${unread ? '<span class="unread-dot" aria-label="New message"></span>' : `<time>${escapeHtml(chatStamp(last?.time))}</time>`}
      </button>`;
    }).join('') : '<p class="ig-empty">No messages yet</p>';

    const flow = state.activeChatFlowId ? getFlowRecord(state.activeChatFlowId) : null;
    const header = document.getElementById('chatAgencyHeader');
    const area = document.getElementById('chatMessagesArea');
    const inputWrap = document.getElementById('chatInputWrap');
    if (!flow) {
      if (header) header.innerHTML = '<div class="ig-chat-id"><h3>Your messages</h3><p>Select a conversation</p></div>';
      if (area) area.innerHTML = '<div class="chat-empty">Send a message</div>';
      if (inputWrap) inputWrap.style.display = 'none';
      return;
    }
    state.activeChatClientId = flow.clientName;
    if (header) header.innerHTML = `<div class="ig-chat-head">
      <span class="ig-avatar">${escapeHtml(nameInitials(flow.clientName))}</span>
      <div class="ig-chat-id">
        <h3>${escapeHtml(flow.clientName)}</h3>
        <p>${escapeHtml(flow.jobTitle || shortRequestCode(flow))}</p>
      </div>
      <div class="chat-header-actions">
        <button type="button" class="ig-icon-btn" data-action="report-user" data-id="${escapeHtml(flow.id)}" data-client="${escapeHtml(flow.clientName)}" aria-label="Report user"><i class="fas fa-flag"></i></button>
        <button type="button" class="ig-icon-btn" data-action="delete-conversation" data-id="${escapeHtml(flow.id)}" aria-label="Delete conversation"><i class="fas fa-trash"></i></button>
      </div>
    </div>`;
    if (area) {
      const thread = flow.messages || [];
      area.innerHTML = thread.length ? thread.map((m) => {
        const cls = m.sender === 'agency' ? 'outgoing' : (m.sender === 'system' ? 'system' : 'incoming');
        const stamp = m.sender === 'system' ? '' : `<time>${escapeHtml(chatStamp(m.time))}</time>`;
        return `<div class="chat-msg ${cls}"><div class="chat-bubble">${escapeHtml(m.text)}</div>${stamp}</div>`;
      }).join('') : '<div class="chat-empty">Send a message</div>';
      area.scrollTop = area.scrollHeight;
    }
    if (inputWrap) inputWrap.style.display = 'block';
    const offerRow = document.getElementById('chatSubmitOfferRow');
    const offerBtn = document.getElementById('chatSubmitOfferBtn');
    const showOffer = canSubmitOfferFromChat(flow);
    if (offerRow) offerRow.hidden = !showOffer;
    if (offerBtn) offerBtn.dataset.id = showOffer ? flow.id : '';
  }

  function clientSentJobPosting(flow) {
    if (!flow || flow.offerSource === 'conversation') return false;
    if (flow.offer?.fromJobPosting) return true;
    const text = (flow.messages || []).map((message) => String(message?.text || '')).join('\n');
    if (/job request submitted/i.test(text)) return true;
    return !!(flow.jobId && flow.jobTitle && (Number(flow.workersNeeded) > 0 || Number(flow.hourlyRate) > 0));
  }

  function canSubmitOfferFromChat(flow) {
    if (!flow || flow.offer || clientSentJobPosting(flow)) return false;
    const Flow = flowApi();
    const closed = [
      Flow?.FLOW?.REJECTED,
      Flow?.FLOW?.WORKERS_DEPLOYED,
      Flow?.FLOW?.JOB_IN_PROGRESS,
      Flow?.FLOW?.EXTENSION_PENDING,
      Flow?.FLOW?.JOB_COMPLETED,
      Flow?.FLOW?.RATED_ARCHIVED,
      Flow?.FLOW?.TERMINATED,
    ];
    return !closed.includes(flow.flowStatus);
  }

  function collectWorkerLogEntries(worker) {
    const logs = []
      .concat(Array.isArray(worker?.deployment?.dailyLog) ? worker.deployment.dailyLog : [])
      .concat(Array.isArray(worker?.dailyLog) ? worker.dailyLog : []);
    return logs.filter((entry) => entry && entry.date);
  }

  function agencyStoredRatings() {
    try {
      const all = JSON.parse(localStorage.getItem('farmez_agency_ratings') || '{}') || {};
      const id = String(getAgencyId() || '');
      const byId = Array.isArray(all[id]) ? all[id] : [];
      const byName = Object.values(all).flat().filter((row) => row && String(row.agencyName || '') === String(getAgencyDisplayName()));
      const merged = byId.concat(byName);
      const seen = new Set();
      return merged.filter((row) => {
        const key = `${row.ratedAt || ''}|${row.score}|${row.jobId || ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    } catch (e) {
      return [];
    }
  }

  function computeWorkforceAnalytics(range) {
    const Range = window.FarmEZAnalyticsRange;
    const inR = (iso) => (!Range || !range || range.preset === 'all' ? true : Range.inRange(iso, range));
    let present = 0;
    let absent = 0;
    let late = 0;
    const rankings = [];
    (state.workers || []).forEach((worker) => {
      const logs = collectWorkerLogEntries(worker).filter((entry) => inR(entry.date || entry.at));
      let workerPresent = 0;
      let workerAbsent = 0;
      let workerLate = 0;
      let progressSum = 0;
      logs.forEach((entry) => {
        const mark = String(entry.attendance || '').toLowerCase();
        if (mark === 'present') { present += 1; workerPresent += 1; }
        else if (mark === 'absent') { absent += 1; workerAbsent += 1; }
        else if (mark === 'late') { late += 1; workerLate += 1; }
        progressSum += Number(entry.dayShare != null ? entry.dayShare : entry.progress) || 0;
      });
      const days = workerPresent + workerAbsent + workerLate;
      const avgProgress = logs.length ? Math.round(progressSum / logs.length) : Math.round(Number(worker.deployment?.progress) || 0);
      const attendanceRate = days ? Math.round((workerPresent / days) * 100) : null;
      rankings.push({
        id: worker.id,
        name: worker.fullName || worker.id,
        status: workerStatusBucket(worker),
        avgProgress,
        attendanceRate,
        logDays: days,
        skills: (worker.skills || []).slice(0, 2).join(', '),
      });
    });
    const marked = present + absent + late;
    rankings.sort((a, b) => (b.avgProgress - a.avgProgress) || String(a.name).localeCompare(String(b.name)));
    return {
      present,
      absent,
      late,
      marked,
      attendanceRate: marked ? Math.round((present / marked) * 100) : null,
      rankings,
    };
  }

  function renderAnalytics() {
    const Range = window.FarmEZAnalyticsRange;
    const preset = document.getElementById('anRangePreset')?.value || 'all';
    const from = document.getElementById('anRangeFrom')?.value || '';
    const to = document.getElementById('anRangeTo')?.value || '';
    const range = Range ? Range.resolveRange(preset, from, to) : null;
    const prior = range && Range ? Range.previousRange(range) : null;
    const inR = (iso, r) => (!Range || !r ? true : Range.inRange(iso, r));

    const reqs = state.requests.filter((r) => inR(r.dateReceived || r.receivedAt || r.startDate, range));
    const prevReqs = prior ? state.requests.filter((r) => inR(r.dateReceived || r.receivedAt || r.startDate, prior)) : [];
    const accepted = reqs.filter((r) => ['Accepted', 'In Progress', 'Active', 'Completed', 'Agreement Confirmed', 'Workers Deployed', 'Job In Progress'].includes(r.status) || /progress|accepted|confirmed|deployed|approved/i.test(r.status || '')).length;
    const declined = reqs.filter((r) => /declin|reject|ended/i.test(r.status || '')).length;
    const completed = reqs.filter((r) => /completed/i.test(r.status || '')).length;
    const available = state.workers.filter((w) => workerStatusBucket(w) === 'Available').length;
    const assigned = state.workers.filter((w) => workerStatusBucket(w) === 'Deployed').length;
    const skillCounts = {};
    reqs.forEach((r) => (r.skills || [r.workType]).forEach((s) => { if (s) skillCounts[s] = (skillCounts[s] || 0) + 1; }));
    const topSkillEntry = Object.entries(skillCounts).sort((a, b) => b[1] - a[1])[0];
    const topService = topSkillEntry?.[0] || '—';
    const workforce = computeWorkforceAnalytics(range);
    const ratings = agencyStoredRatings().filter((row) => !range || range.preset === 'all' || inR(row.ratedAt, range));
    const avgRating = ratings.length
      ? (ratings.reduce((sum, row) => sum + (Number(row.score) || 0), 0) / ratings.length)
      : null;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const rangeLabel = !range || preset === 'all' ? 'All time' : (preset === 'custom' ? `${range.fromYmd} to ${range.toYmd}` : (document.getElementById('anRangePreset')?.selectedOptions?.[0]?.text || 'Selected range'));
    set('anRangeCaption', rangeLabel);
    set('anTotalRequests', reqs.length);
    set('anAcceptedDeclined', `${accepted} / ${declined}`);
    set('anCompleted', completed);
    set('anWorkersAvail', available);
    set('anWorkersAssigned', assigned);
    set('anTopService', topService);
    set('anAttendanceRate', workforce.attendanceRate != null ? `${workforce.attendanceRate}%` : 'No logs yet');
    set('anClientRating', avgRating != null ? avgRating.toFixed(1) : 'No ratings yet');
    set('anTotalRequestsSub', Range && preset !== 'all' ? Range.percentDelta(reqs.length, prevReqs.length) : 'Measured: requests with received/start date in this range');
    set('anAcceptedDeclinedSub', `Measured: ${accepted} accepted/active vs ${declined} declined/ended`);
    set('anCompletedSub', 'Measured: requests whose status includes completed');
    set('anWorkersSub', `Measured: current statuses — ${available} available, ${assigned} deployed of ${state.workers.length} workers`);
    set('anTopServiceSub', topSkillEntry ? `Measured: “${topService}” on ${topSkillEntry[1]} of ${reqs.length} ranged requests` : 'Measured: skill/work-type tags on ranged requests');
    set('anAttendanceSub', workforce.marked
      ? `Measured: ${workforce.present} present · ${workforce.absent} absent · ${workforce.late} late (${workforce.marked} marks)`
      : 'Measured: present ÷ (present + absent + late) from worker daily logs');
    set('anClientRatingSub', avgRating != null
      ? `Measured: mean of ${ratings.length} stored client rating(s)`
      : 'Measured: mean score from farmez_agency_ratings for this agency');

    const breakdown = document.getElementById('anContractBreakdown');
    if (breakdown) {
      const counts = {};
      const contracts = range ? state.contracts.filter((c) => inR(c.uploadedDate, range)) : state.contracts;
      contracts.forEach((c) => { counts[c.status] = (counts[c.status] || 0) + 1; });
      breakdown.innerHTML = Object.entries(counts).map(([s, n]) => `<div class="an-row"><span>${escapeHtml(s)}</span><strong>${n}</strong></div>`).join('') || '<div class="an-row"><span>No contracts in range</span><strong>0</strong></div>';
    }

    const rankEl = document.getElementById('anWorkerRankings');
    if (rankEl) {
      const top = workforce.rankings.filter((row) => row.logDays > 0 || row.avgProgress > 0).slice(0, 8);
      rankEl.innerHTML = top.length
        ? top.map((row, index) => `<div class="an-row"><span>${index + 1}. ${escapeHtml(row.name)}${row.skills ? ` <em style="font-style:normal;color:#6f9a7c;">· ${escapeHtml(row.skills)}</em>` : ''}</span><strong>${row.avgProgress}% avg · ${row.attendanceRate != null ? `${row.attendanceRate}% att.` : 'n/a'}</strong></div>`).join('')
        : '<div class="an-row"><span>No attendance/progress logs yet</span><strong>0</strong></div>';
    }

    const mixEl = document.getElementById('anAttendanceMix');
    if (mixEl) {
      mixEl.innerHTML = workforce.marked
        ? `
          <div class="an-row"><span>Present</span><strong>${workforce.present}</strong></div>
          <div class="an-row"><span>Absent</span><strong>${workforce.absent}</strong></div>
          <div class="an-row"><span>Late</span><strong>${workforce.late}</strong></div>`
        : '<div class="an-row"><span>No attendance marks in worker daily logs</span><strong>0</strong></div>';
    }

    const insights = [];
    if (!reqs.length) insights.push('No client requests fall in this period — widen the range or wait for new job requests.');
    else {
      const acceptRate = Math.round((accepted / reqs.length) * 100);
      insights.push(`${reqs.length} client request(s) in range; ${acceptRate}% are accepted/active and ${declined} were declined/ended.`);
      if (topSkillEntry) insights.push(`Most requested labor skill/service is “${topService}” (${topSkillEntry[1]} request tag${topSkillEntry[1] === 1 ? '' : 's'}).`);
    }
    if (state.workers.length) {
      insights.push(`Workforce pool: ${state.workers.length} workers — ${available} available for new jobs, ${assigned} currently deployed.`);
    } else {
      insights.push('No workers in the pool yet — add profiles so rankings and attendance analytics can run.');
    }
    if (workforce.attendanceRate != null) {
      const weak = workforce.rankings.filter((row) => row.attendanceRate != null && row.attendanceRate < 80 && row.logDays >= 3);
      insights.push(`Overall attendance rate is ${workforce.attendanceRate}% from ${workforce.marked} logged day-marks.${weak.length ? ` ${weak.length} worker(s) are under 80% attendance.` : ''}`);
    } else {
      insights.push('Attendance analytics need daily present/absent/late marks on deployed workers.');
    }
    const topPerformer = workforce.rankings.find((row) => row.avgProgress > 0);
    if (topPerformer) insights.push(`Highest logged daily progress: ${topPerformer.name} at about ${topPerformer.avgProgress}% average day-share.`);
    if (avgRating != null) insights.push(`Clients rated this agency ${avgRating.toFixed(1)} / 5 across ${ratings.length} stored rating(s).`);
    else insights.push('No client ratings stored yet for this agency — ratings appear after completed jobs are rated.');
    if (!state.contracts.length) insights.push('Contract vault is empty — signed-scan uploads will show in Contracts by Status.');

    const insightList = document.getElementById('anInsightList');
    if (insightList) {
      insightList.innerHTML = insights.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    }
    const coverage = document.getElementById('anDataCoverageNote');
    if (coverage) {
      const demoCount = (state.workers || []).filter((w) => String(w.id || '').startsWith('DEMO-W-')).length;
      coverage.textContent = demoCount
        ? `Data coverage: ${demoCount} demo workforce records are included so rankings/attendance/performance have enough sample history. Replace with live workers anytime.`
        : `Data coverage: ${state.workers.length} workers · ${reqs.length} ranged requests · ${ratings.length} ratings · ${workforce.marked} attendance marks.`;
    }
  }

  function renderProfileForm() {
    if (state.profileEditing) return;
    const p = state.profile;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    setVal('agencyName', p.agencyName);
    setVal('repName', p.repName);
    setVal('agencyPhone', p.phone);
    setVal('agencyEmail', p.email);
    setVal('yearsService', p.yearsInService);
    setVal('providerTransactions', p.providerTransactions);
    setVal('rateMin', p.rateMin);
    setVal('rateMax', p.rateMax);
    setVal('agencyDescription', p.description);
    setVal('specializations', p.specializations);
    setVal('officeAddress', p.officeAddress);
    setVal('payoutNotes', p.payoutNotes);
    const vs = document.getElementById('verifStatusDisplay');
    if (vs) {
      const label = getVerificationLabel();
      if ('value' in vs) vs.value = label;
      else vs.textContent = label;
    }
    renderProfileTags();
    renderLocationPicker();
    setAgencyProfileEditing(false);
    refreshAdminProfileNotice();
  }

  function setAgencyProfileEditing(editing) {
    state.profileEditing = !!editing;
    ['agencyName', 'repName', 'agencyPhone', 'agencyEmail', 'locationPicker', 'yearsService', 'providerTransactions', 'rateMin', 'rateMax', 'specializations', 'agencyDescription', 'officeAddress', 'payoutNotes'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = !state.profileEditing;
    });
    const status = document.getElementById('verifStatusDisplay');
    if (status) status.disabled = true;
    const btn = document.getElementById('editAgencyProfileBtn');
    if (btn) {
      btn.innerHTML = state.profileEditing
        ? '<i class="fas fa-check"></i> Save Profile'
        : '<i class="fas fa-edit"></i> Edit Profile';
    }
    renderProfileTags();
    renderLocationPicker();
  }

  function saveAgencyProfile() {
    state.profile = {
      ...state.profile,
      agencyName: document.getElementById('agencyName')?.value,
      repName: document.getElementById('repName')?.value,
      phone: document.getElementById('agencyPhone')?.value,
      email: document.getElementById('agencyEmail')?.value,
      serviceAreas: [...state.profileServiceAreas],
      services: [...state.profileServices],
      yearsInService: (() => {
        const raw = document.getElementById('yearsService')?.value;
        if (raw === '' || raw == null) return '';
        const years = parseInt(raw, 10);
        return Number.isNaN(years) ? '' : years;
      })(),
      providerTransactions: (() => {
        const raw = document.getElementById('providerTransactions')?.value;
        if (raw === '' || raw == null) return '';
        const count = parseInt(raw, 10);
        return Number.isNaN(count) ? '' : count;
      })(),
      rateMin: clampPesoRate(parseFloat(document.getElementById('rateMin')?.value) || 450),
      rateMax: clampPesoRate(parseFloat(document.getElementById('rateMax')?.value) || 500),
      profileSaved: true,
      description: document.getElementById('agencyDescription')?.value,
      specializations: document.getElementById('specializations')?.value,
      officeAddress: document.getElementById('officeAddress')?.value?.trim() || '',
      payoutNotes: document.getElementById('payoutNotes')?.value?.trim() || '',
    };
    persistAll();
    setAgencyProfileEditing(false);
    refreshAdminProfileNotice();
    successPopup('Saved', 'Agency profile updated.');
  }

  function renderProfileTags() {
    const sa = document.getElementById('serviceAreaTags');
    const sv = document.getElementById('servicesTags');
    const remove = state.profileEditing ? ' <i class="fas fa-times remove-area"></i>' : '';
    if (sa) sa.innerHTML = state.profileServiceAreas.map((t) => `<span class="skill-tag selected" data-area="${escapeHtml(t)}">${escapeHtml(t)}${remove}</span>`).join('');
    const serviceTags = SERVICE_TAGS.concat(state.profileServices.filter((service) => !SERVICE_TAGS.includes(service)));
    if (sv) sv.innerHTML = serviceTags.map((t) => `<button type="button" class="skill-tag pick-tag ${state.profileServices.includes(t) ? 'selected' : ''}" data-service="${escapeHtml(t)}" ${state.profileEditing ? '' : 'disabled'}>${escapeHtml(t)}</button>`).join('');
  }

  function renderLocationPicker() {
    const sel = document.getElementById('locationPicker');
    if (!sel) return;
    sel.innerHTML = '<option value="">Add service area…</option>' + NEGROS_LOCATIONS.filter((l) => !state.profileServiceAreas.includes(l)).map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
  }

  function workTypeCatalog() {
    const groups = window.FarmEZLaborTypes?.SKILL_GROUPS || [];
    return groups.flatMap((group) => (group.options || []).map((name) => ({ name, group: group.label })));
  }

  function renderWorkerSkillTags(selected) {
    state.workerFormSkills = selected || state.workerFormSkills || [];
    const el = document.getElementById('workerSkillPicker');
    if (!el || !window.FarmEZServiceAutocomplete?.mount) return;
    if (el._workPicker) {
      el._workPicker.setSelected(state.workerFormSkills);
      return;
    }
    el._workPicker = window.FarmEZServiceAutocomplete.mount(el, {
      initial: state.workerFormSkills,
      catalog: workTypeCatalog(),
      openOnFocus: true,
      allowCustom: false,
      label: 'Skills',
      placeholder: 'Select skills',
      onChange: (list) => {
        state.workerFormSkills = list;
      },
    });
  }

  function addCustomWorkerSkill() {
    const input = document.getElementById('workerCustomSkill');
    const val = input?.value?.trim();
    if (!val) return;
    if (!state.workerFormSkills.includes(val)) state.workerFormSkills.push(val);
    if (input) input.value = '';
    renderWorkerSkillTags(state.workerFormSkills);
  }

  function promptWorkerStatus(workerId) {
    const worker = state.workers.find((item) => String(item.id) === String(workerId));
    if (!worker) return;
    const current = worker.status === 'Assigned' ? 'Deployed' : (worker.status || 'Available');
    Swal.fire({
      title: `Status for ${worker.fullName}`,
      html: `
        <p style="text-align:left;font-size:13px;margin:0 0 10px;">Now: ${escapeHtml(current)}${current === 'Deployed' ? '. Choosing Available keeps them on the current job. Unavailable is a day off. Inactive removes them from jobs.' : ''}</p>
        <label style="display:block;text-align:left;font-size:13px;font-weight:600;margin-bottom:6px;">Set status</label>
        <select id="swalWorkerStatus" class="swal2-input">
          <option value="Available">Available</option>
          <option value="Unavailable">Unavailable (day off or rest)</option>
          <option value="Inactive">Inactive</option>
        </select>
        <label id="swalReasonLabel" style="display:none;text-align:left;font-size:13px;font-weight:600;margin:8px 0 6px;">Reason</label>
        <input id="swalWorkerReason" class="status-reason-input" placeholder="e.g., Day off, illness, family matter" style="display:none;">`,
      showCancelButton: true,
      confirmButtonText: 'Save status',
      confirmButtonColor: '#1f7b3e',
      didOpen: () => {
        const select = document.getElementById('swalWorkerStatus');
        const reason = document.getElementById('swalWorkerReason');
        const label = document.getElementById('swalReasonLabel');
        if (select) select.value = ['Available', 'Unavailable', 'Inactive'].includes(current) ? current : 'Available';
        const sync = () => {
          const value = select?.value || '';
          const show = value === 'Unavailable' || value === 'Inactive';
          if (reason) {
            reason.style.display = show ? 'block' : 'none';
            reason.placeholder = value === 'Inactive'
              ? 'e.g., Left the crew, contract ended'
              : 'e.g., Day off, illness, family matter';
          }
          if (label) label.style.display = show ? 'block' : 'none';
        };
        select?.addEventListener('change', sync);
        if (reason && worker.unavailableReason) reason.value = worker.unavailableReason;
        sync();
      },
      preConfirm: () => {
        const status = document.getElementById('swalWorkerStatus')?.value || 'Available';
        const reason = document.getElementById('swalWorkerReason')?.value?.trim() || '';
        if ((status === 'Unavailable' || status === 'Inactive') && !reason) {
          Swal.showValidationMessage(status === 'Inactive' ? 'Enter why this worker is inactive.' : 'Enter why this worker is unavailable.');
          return false;
        }
        return { status, reason };
      },
    }).then((res) => {
      if (!res.isConfirmed || !res.value) return;
      const next = res.value.status;
      if (next === 'Unavailable') {
        if (current === 'Deployed' || worker.deployment) worker.statusBeforeLeave = 'Deployed';
        worker.status = 'Unavailable';
        worker.unavailableReason = res.value.reason;
      } else if (next === 'Inactive') {
        worker.status = 'Inactive';
        worker.unavailableReason = res.value.reason;
        worker.deployment = null;
        delete worker.statusBeforeLeave;
      } else if ((worker.statusBeforeLeave === 'Deployed' || current === 'Deployed') && worker.deployment) {
        worker.status = 'Deployed';
        worker.unavailableReason = '';
        delete worker.statusBeforeLeave;
      } else {
        worker.status = 'Available';
        worker.unavailableReason = '';
        worker.deployment = null;
        delete worker.statusBeforeLeave;
      }
      worker.statusUpdatedAt = new Date().toISOString();
      mirrorWorkerAvailability(worker);
      publishWorkerAvailability(worker);
      persistAll();
      renderAll();
    });
  }

  function mirrorWorkerAvailability(worker) {
    if (!worker?.id) return;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !/^farmez_agency_.+_workers$/.test(key)) continue;
      if (key === getStorageKeys().workers) continue;
      try {
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(list)) continue;
        let changed = false;
        list.forEach((row) => {
          if (String(row.id) !== String(worker.id)) return;
          row.status = worker.status;
          row.unavailableReason = worker.unavailableReason || '';
          row.statusUpdatedAt = worker.statusUpdatedAt;
          changed = true;
        });
        if (changed) localStorage.setItem(key, JSON.stringify(list));
      } catch (e) { /* ignore a bad roster */ }
    }
  }

  function availabilityRecord(worker) {
    return {
      status: worker.status,
      reason: worker.unavailableReason || '',
      at: worker.statusUpdatedAt || new Date().toISOString(),
      agencyId: String(getAgencyId() || ''),
      name: worker.fullName || '',
    };
  }

  function writeAvailabilityBoard(worker) {
    const key = 'farmez_worker_availability';
    let board = {};
    try { board = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { board = {}; }
    if (!board || typeof board !== 'object' || Array.isArray(board)) board = {};
    board[String(worker.id)] = availabilityRecord(worker);
    localStorage.setItem(key, JSON.stringify(board));
    try {
      const channel = new BroadcastChannel('farmez-worker-availability');
      channel.postMessage({ id: String(worker.id), ...board[String(worker.id)] });
      channel.close();
    } catch (e) { /* this browser has no broadcast channel */ }
  }

  function publishWorkerAvailability(worker) {
    if (!worker?.id) return;
    writeAvailabilityBoard(worker);
    const Flow = window.JobRequestFlow;
    const record = availabilityRecord(worker);
    const flowIds = new Set();
    if (worker.deployment?.flowId) flowIds.add(String(worker.deployment.flowId));
    const name = String(worker.fullName || '').trim().toLowerCase();
    (Flow?.load?.() || []).forEach((flow) => {
      if (!flow?.id) return;
      const ids = new Set([
        ...(flow?.deployment?.workerIds || []).map((id) => String(id)),
        ...((flow?.deployment?.workerTracks || []).map((row) => String(row.workerId))),
      ]);
      const names = (flow?.deployment?.workerTracks || []).map((row) => String(row.name || '').trim().toLowerCase());
      const onFlow = ids.has(String(worker.id)) || flowIds.has(String(flow.id)) || (name && names.includes(name));
      if (!onFlow) return;
      flowIds.add(String(flow.id));
      flow.workerAvailability = { ...(flow.workerAvailability || {}), [String(worker.id)]: record };
      if (flow.deployment) {
        if (!Array.isArray(flow.deployment.workerTracks)) flow.deployment.workerTracks = [];
        let row = flow.deployment.workerTracks.find((item) => String(item.workerId) === String(worker.id))
          || flow.deployment.workerTracks.find((item) => name && String(item.name || '').trim().toLowerCase() === name);
        if (!row) {
          row = {
            workerId: worker.id,
            name: worker.fullName || worker.id,
            status: 'Scheduled',
            note: '',
            updatedAt: record.at,
          };
          flow.deployment.workerTracks.push(row);
        }
        row.availability = worker.status;
        row.unavailableReason = worker.unavailableReason || '';
        row.availabilityUpdatedAt = record.at;
        if (worker.deployment && worker.deployment.progress != null && worker.deployment.progress !== '') {
          row.progress = clampProgress(worker.deployment.progress);
        }
        if (Array.isArray(worker.deployment?.dailyLog) && worker.deployment.dailyLog.length) {
          row.dailyLog = worker.deployment.dailyLog;
        }
      }
      Flow.upsertFlow?.(flow);
    });
    if (window.farmezAPI?.patchWorkerAvailability) {
      flowIds.forEach((flowId) => {
        window.farmezAPI.patchWorkerAvailability(flowId, worker.id, { ...record, workerId: String(worker.id) })
          .catch((err) => console.warn('Could not share this worker status with the client.', err));
      });
    }
  }

  function promptAgencyEsign() {
    return Swal.fire('Face-to-face only', 'E-sign is disabled. Sign with the client in person, then upload a photo or PDF of the signed contract in Contract Vault.', 'info');
  }

  const WORKER_IMPORT_FIELDS = [
    { key: 'fullName', label: 'Full name', aliases: ['full name', 'name', 'worker name'] },
    { key: 'contact', label: 'Contact number', aliases: ['contact number', 'contact', 'phone', 'mobile'] },
    { key: 'communityContact', label: 'Community contact person', aliases: ['community contact person', 'community contact'] },
    { key: 'communityPhone', label: 'Community contact phone', aliases: ['community contact phone', 'community phone'] },
    { key: 'communityArea', label: 'Community / barangay', aliases: ['community / barangay', 'community', 'barangay', 'community area'] },
    { key: 'street', label: 'Street', aliases: ['street', 'purok'] },
    { key: 'city', label: 'City', aliases: ['city', 'municipality'] },
    { key: 'province', label: 'Province', aliases: ['province'] },
    { key: 'skills', label: 'Skills', aliases: ['skills', 'skill'] },
    { key: 'experience', label: 'Experience (years)', aliases: ['experience (years)', 'experience', 'years', 'years of experience'] },
    { key: 'status', label: 'Status', aliases: ['status', 'current status'] },
    { key: 'unavailableReason', label: 'Reason unavailable', aliases: ['reason unavailable', 'unavailable reason', 'reason'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'note'] },
  ];

  let workerImportReady = [];
  let pendingWorkerNames = [];

  function nextWorkerId() {
    let max = 0;
    state.workers.forEach((w) => {
      const match = String(w?.id || '').match(/(\d+)$/);
      if (match) max = Math.max(max, Number(match[1]));
    });
    let id = '';
    do {
      max += 1;
      id = 'WRK-' + String(max).padStart(3, '0');
    } while (SAMPLE_WORKER_IDS.has(id));
    return id;
  }

  function revealWorkerPool() {
    state.workerStatusFilter = 'all';
    state.tabFilters.workerPool = { search: '', from: '', to: '', sort: 'recent' };
    const search = document.getElementById('workerPoolFilterSearch');
    const from = document.getElementById('workerPoolFilterDateFrom');
    const to = document.getElementById('workerPoolFilterDateTo');
    const sort = document.getElementById('workerPoolFilterSort');
    if (search) search.value = '';
    if (from) from.value = '';
    if (to) to.value = '';
    if (sort) sort.value = 'recent';
    document.querySelectorAll('#workerStatusFilters .status-filter').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.workerStatus === 'all');
    });
  }

  function workerTemplateCsv() {
    return `${WORKER_IMPORT_FIELDS.map((field) => field.label).join(',')}\n`;
  }

  function downloadWorkerTemplate() {
    const blob = new Blob([workerTemplateCsv()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'farmez-workers-template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function parseWorkerSheet(text) {
    const raw = String(text || '').replace(/^\uFEFF/, '');
    const headerLine = raw.split(/\r?\n/).find((line) => line.trim()) || '';
    const delimiter = (headerLine.match(/\t/g) || []).length > (headerLine.match(/,/g) || []).length ? '\t' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const source = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      const next = source[i + 1];
      if (quoted) {
        if (char === '"' && next === '"') { cell += '"'; i += 1; }
        else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"') quoted = true;
      else if (char === delimiter) { row.push(cell); cell = ''; }
      else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += char;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((cells) => cells.some((value) => String(value || '').trim()));
  }

  function workerImportHeaderIndex(headers) {
    const index = {};
    headers.forEach((header, position) => {
      const name = String(header || '').trim().toLowerCase();
      WORKER_IMPORT_FIELDS.forEach((field) => {
        if (field.aliases.includes(name) || field.label.toLowerCase() === name) index[field.key] = position;
      });
    });
    return index;
  }

  function normalizeImportedSkills(value) {
    return String(value || '').split(/[;,]/).map((skill) => skill.trim()).filter(Boolean).map((skill) => {
      const known = SKILL_TAGS.find((tag) => tag.toLowerCase() === skill.toLowerCase());
      return known || skill;
    });
  }

  function buildWorkerImport(text) {
    const grid = parseWorkerSheet(text);
    if (!grid.length) return { ready: [], problems: [{ line: 0, name: '', detail: 'The sheet is empty.' }] };
    const index = workerImportHeaderIndex(grid[0]);
    if (index.fullName === undefined || index.street === undefined || index.city === undefined || index.province === undefined) {
      return { ready: [], problems: [{ line: 1, name: '', detail: 'Use the template header: Full name, Street, City, and Province are required columns.' }] };
    }
    const ready = [];
    const problems = [];
    grid.slice(1).forEach((cells, offset) => {
      const line = offset + 2;
      const read = (key) => String(cells[index[key]] || '').trim();
      const fullName = read('fullName');
      if (!fullName || fullName.startsWith('#')) return;
      const street = read('street');
      const city = read('city');
      const province = read('province');
      const missing = [];
      if (!street) missing.push('street');
      if (!city) missing.push('city');
      if (!province) missing.push('province');
      const statusRaw = read('status').toLowerCase();
      let status = 'Available';
      let note = read('notes');
      if (statusRaw === 'unavailable') status = 'Unavailable';
      else if (statusRaw === 'inactive') status = 'Inactive';
      else if (statusRaw === 'deployed' || statusRaw === 'assigned') {
        status = 'Available';
        note = [note, 'Uploaded as Available because a spreadsheet row has no job assignment.'].filter(Boolean).join(' ');
      } else if (statusRaw && statusRaw !== 'available') {
        problems.push({ line, name: fullName, detail: 'Status must be Available, Unavailable, or Inactive.' });
        return;
      }
      const reason = read('unavailableReason');
      if ((status === 'Unavailable' || status === 'Inactive') && !reason) {
        problems.push({ line, name: fullName, detail: `${status} workers need a reason.` });
        return;
      }
      if (missing.length) {
        problems.push({ line, name: fullName, detail: `Missing ${missing.join(', ')}.` });
        return;
      }
      let experience = read('experience');
      if (!experience) experience = '1';
      const years = Number(experience);
      if (!Number.isFinite(years) || years < 0 || years > 50) {
        problems.push({ line, name: fullName, detail: 'Experience must be a number from 0 to 50.' });
        return;
      }
      ready.push({
        line,
        fullName,
        contact: read('contact'),
        communityContact: read('communityContact'),
        communityPhone: read('communityPhone'),
        communityArea: read('communityArea'),
        street,
        city,
        province,
        location: [street, city, province].join(', '),
        skills: normalizeImportedSkills(read('skills')),
        experience: years,
        status,
        unavailableReason: (status === 'Unavailable' || status === 'Inactive') ? reason : '',
        notes: note,
        deployment: null,
      });
    });
    return { ready, problems };
  }

  function renderWorkerImportPreview(result) {
    workerImportReady = result.ready;
    const summary = document.getElementById('workerImportSummary');
    const preview = document.getElementById('workerImportPreview');
    const confirmBtn = document.getElementById('workerImportConfirmBtn');
    const readyCount = result.ready.length;
    const problemCount = result.problems.length;
    if (summary) {
      summary.textContent = readyCount
        ? `${readyCount} worker${readyCount === 1 ? '' : 's'} ready to add${problemCount ? `. ${problemCount} row${problemCount === 1 ? '' : 's'} skipped.` : '.'}`
        : (problemCount ? result.problems[0].detail : 'Add a file or paste rows to preview them.');
    }
    if (confirmBtn) {
      confirmBtn.disabled = !readyCount;
      confirmBtn.textContent = readyCount ? `Add ${readyCount} worker${readyCount === 1 ? '' : 's'}` : 'Add workers';
    }
    if (!preview) return;
    const problemRows = result.problems.filter((item) => item.line).map((item) =>
      `<tr class="import-row-bad"><td>${item.line}</td><td>${escapeHtml(item.name || '—')}</td><td>—</td><td>${escapeHtml(item.detail)}</td></tr>`
    ).join('');
    const readyRows = result.ready.map((worker) =>
      `<tr><td>${worker.line}</td><td>${escapeHtml(worker.fullName)}</td><td>${escapeHtml(worker.city)}</td><td>${escapeHtml(worker.status)}${worker.skills.length ? ` · ${escapeHtml(worker.skills.join(', '))}` : ''}</td></tr>`
    ).join('');
    if (!readyRows && !problemRows) {
      preview.hidden = true;
      preview.innerHTML = '';
      return;
    }
    preview.hidden = false;
    preview.innerHTML = `<table><thead><tr><th>Row</th><th>Name</th><th>City</th><th>Result</th></tr></thead><tbody>${readyRows}${problemRows}</tbody></table>`;
  }

  function openWorkerImportModal() {
    if (!isAgencyVerified()) return Swal.fire('Limited', 'Add worker profiles after verification.', 'info');
    workerImportReady = [];
    const paste = document.getElementById('workerImportPaste');
    const file = document.getElementById('workerImportFile');
    const fileName = document.getElementById('workerImportFileName');
    if (paste) paste.value = '';
    if (file) file.value = '';
    if (fileName) fileName.textContent = '';
    renderWorkerImportPreview({ ready: [], problems: [] });
    const modal = document.getElementById('workerImportModal');
    if (modal) modal.style.display = 'flex';
  }

  function commitWorkerImport() {
    if (!workerImportReady.length) return;
    workerImportReady.forEach((worker) => {
      const row = { ...worker };
      delete row.line;
      state.workers.push({ id: nextWorkerId(), createdAt: new Date().toISOString(), ...row });
    });
    const count = workerImportReady.length;
    workerImportReady = [];
    revealWorkerPool();
    renderAll();
    const modal = document.getElementById('workerImportModal');
    if (modal) modal.style.display = 'none';
    successPopup('Workers added', `${count} worker profile${count === 1 ? '' : 's'} added to Worker Management.`);
  }

  function renderWorkerNameChips() {
    const el = document.getElementById('workerNameChips');
    const addBtn = document.getElementById('addWorkerNameBtn');
    const hint = document.getElementById('workerNamesHint');
    const editing = !!state.editingWorkerId;
    if (addBtn) addBtn.style.display = editing ? 'none' : '';
    if (hint) hint.style.display = editing ? 'none' : '';
    if (!el) return;
    if (editing) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = pendingWorkerNames.map((name, index) => `
      <span class="skill-tag selected">${escapeHtml(name)} <i class="fas fa-times remove-worker-name" data-index="${index}" style="cursor:pointer;font-size:10px;"></i></span>
    `).join('');
  }

  function queueWorkerName() {
    const input = document.getElementById('workerName');
    const name = input?.value?.trim();
    if (!name || state.editingWorkerId) return;
    if (!pendingWorkerNames.some((item) => item.toLowerCase() === name.toLowerCase())) pendingWorkerNames.push(name);
    if (input) input.value = '';
    renderWorkerNameChips();
  }

  function phLocalDigits(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('63')) digits = digits.slice(2);
    if (digits.startsWith('0')) digits = digits.slice(1);
    return digits.slice(0, 10);
  }

  function phStoredNumber(value) {
    const digits = phLocalDigits(value);
    return digits ? `+63${digits}` : '';
  }

  function phDisplayNumber(value) {
    const digits = phLocalDigits(value);
    if (!digits) return '—';
    if (digits.length === 10) return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
    return `+63 ${digits}`;
  }

  function crewSnapshot(worker) {
    return {
      id: String(worker.id || ''),
      firestoreId: String(worker.firestoreId || ''),
      fullName: String(worker.fullName || ''),
      skills: (worker.skills || []).slice(0, 12).map((skill) => String(skill)),
      street: String(worker.street || ''),
      city: String(worker.city || ''),
      province: String(worker.province || ''),
      location: String(worker.location || [worker.street, worker.city, worker.province].filter(Boolean).join(', ')),
      dailyRate: Number(worker.dailyRate) || 0,
      experience: Number(worker.experience) || 0,
      notes: String(worker.notes || '').slice(0, 500),
      status: worker.status || 'Available',
      unavailableReason: String(worker.unavailableReason || '').slice(0, 200),
      workAttendance: worker.workAttendance && worker.workAttendance.date ? {
        date: String(worker.workAttendance.date),
        mark: normalizeAttendance(worker.workAttendance.mark),
      } : null,
      deployment: worker.deployment ? {
        flowId: String(worker.deployment.flowId || ''),
        clientName: String(worker.deployment.clientName || ''),
        jobTitle: String(worker.deployment.jobTitle || ''),
        startDate: String(worker.deployment.startDate || ''),
        endDate: String(worker.deployment.endDate || ''),
        fieldStatus: String(worker.deployment.fieldStatus || ''),
        attendance: worker.deployment.attendance && worker.deployment.attendance.date ? {
          date: String(worker.deployment.attendance.date),
          mark: normalizeAttendance(worker.deployment.attendance.mark),
        } : null,
      } : null,
      contact: String(worker.contact || worker.phone || ''),
      phone: String(worker.phone || worker.contact || ''),
    };
  }

  function publishEditedWorker(worker) {
    const api = window.farmezAPI;
    const docId = String(worker?.firestoreId || worker?.id || '');
    if (!api?.updateWorker || !docId) return;
    const snap = crewSnapshot(worker);
    delete snap.firestoreId;
    api.updateWorker(docId, snap).catch((err) => {
      console.warn('Worker profile cloud save skipped', err);
    });
  }

  function openWorkerModal(workerId) {
    state.editingWorkerId = workerId || null;
    const modal = document.getElementById('addWorkerModal');
    const title = document.getElementById('workerModalTitle');
    const submitBtn = document.getElementById('workerFormSubmitBtn');
    const form = document.getElementById('addWorkerForm');
    if (!modal || !form) return;
    if (workerId) {
      const w = state.workers.find((x) => String(x.id) === String(workerId));
      if (!w) return;
      document.getElementById('editingWorkerId').value = workerId;
      document.getElementById('workerName').value = w.fullName || '';
      document.getElementById('workerContact').value = phLocalDigits(w.contact);
      const cc = document.getElementById('workerCommunityContact');
      const cp = document.getElementById('workerCommunityPhone');
      const ca = document.getElementById('workerCommunityArea');
      if (cc) cc.value = w.communityContact || '';
      if (cp) cp.value = phLocalDigits(w.communityPhone);
      if (ca) ca.value = w.communityArea || '';
      const street = document.getElementById('workerStreet');
      const city = document.getElementById('workerCity');
      const prov = document.getElementById('workerProvince');
      if (street) street.value = w.street || '';
      if (city) city.value = w.city || '';
      if (prov) prov.value = w.province || '';
      const rate = document.getElementById('workerDailyRate');
      if (rate) rate.value = w.dailyRate || '';
      document.getElementById('workerExperience').value = w.experience || 0;
      document.getElementById('workerNotes').value = w.notes || '';
      renderWorkerSkillTags([...(w.skills || [])]);
      pendingWorkerNames = [];
      renderWorkerNameChips();
      if (title) title.textContent = 'Edit Worker Profile';
      if (submitBtn) submitBtn.textContent = 'Save Changes';
    } else {
      form.reset();
      document.getElementById('editingWorkerId').value = '';
      pendingWorkerNames = [];
      renderWorkerNameChips();
      renderWorkerSkillTags([]);
      if (title) title.textContent = 'Add Worker Profile';
      if (submitBtn) submitBtn.textContent = 'Create Worker Profile';
    }
    modal.style.display = 'flex';
  }

  function availablePoolCount() {
    return state.workers.filter((w) => w.status === 'Available').length;
  }

  function refreshOfferTotal() {
    const Flow = flowApi();
    const workers = Number(document.getElementById('offerWorkers')?.value) || 0;
    const salary = Number(document.getElementById('offerSalary')?.value) || 0;
    const totalEl = document.getElementById('offerTotal');
    if (!totalEl || !Flow?.computeOfferTotal) return;
    const total = Flow.computeOfferTotal(workers, salary, 0);
    totalEl.value = `₱${total.toLocaleString('en-PH')}/day`;
  }

  function openSubmitOffer(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow) return Swal.fire('Error', 'Could not find this conversation.', 'warning');
    if (clientSentJobPosting(flow) || flow.offer?.fromJobPosting) return;
    if (flow.offer) return Swal.fire('Offer already sent', 'This conversation already has an offer.', 'info');
    state.activeDetailFlowId = flow.id;
    const jobEl = document.getElementById('submitOfferJob');
    if (jobEl) jobEl.textContent = `${flow.jobTitle} · ${flow.clientName} · ${flow.workersNeeded} workers requested`;
    const workers = document.getElementById('offerWorkers');
    const salary = document.getElementById('offerSalary');
    const notes = document.getElementById('offerNotes');
    if (workers) workers.value = String(Math.max(1, availablePoolCount() || flow.workersNeeded || 1));
    if (salary) salary.value = String(flow.hourlyRate || 450);
    if (notes) notes.value = '';
    refreshOfferTotal();
    const modal = document.getElementById('submitOfferModal');
    if (modal) modal.style.display = 'flex';
  }

  function submitOfferForm(e) {
    e.preventDefault();
    const Flow = flowApi();
    const flow = resolveRequestFlow(state.activeDetailFlowId, true);
    if (!flow || !Flow) return;
    try {
      flow.offerSource = 'conversation';
      Flow.submitOffer(flow, {
        availableWorkers: document.getElementById('offerWorkers')?.value,
        workerDailySalary: document.getElementById('offerSalary')?.value,
        agencyPercent: 0,
        notes: document.getElementById('offerNotes')?.value,
      });
    } catch (err) {
      Swal.fire('Check the offer', err.message || 'Could not submit this offer.', 'warning');
      return;
    }
    const modal = document.getElementById('submitOfferModal');
    if (modal) modal.style.display = 'none';
    closeRequestDetailModal();
    syncRequestsFromFlow();
    persistAll();
    renderAll();
    const N = notifyApi();
    const clientId = resolveClientRecipientId(flow);
    if (N) {
      N.notifyJob('client', clientId, 'Offer received', `${getAgencyDisplayName()} sent an offer for "${flow.jobTitle}". Confirm it to continue.`, flow.jobId);
    }
    successPopup('Offer sent', 'The client can confirm this offer. It is listed under My Confirmation as pending.');
  }

  function markRequestWaiting(id) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(id, true);
    if (!flow || !Flow) return;
    Flow.markWaiting(flow);
    syncRequestsFromFlow();
    persistAll();
    renderAll();
    closeRequestDetailModal();
    Swal.fire('Waiting', 'This posting stays undecided until you confirm or decline.', 'info');
  }

  function renderMyConfirmation() {
    const tbody = document.getElementById('myConfirmationBody');
    if (!tbody) return;
    const Flow = flowApi();
    if (!Flow) return;
    const pending = Flow.FLOW.OFFER_PENDING;
    const confirmedStatuses = [
      Flow.FLOW.OFFER_CONFIRMED,
      Flow.FLOW.WORKERS_CONFIRMED,
      Flow.FLOW.WORKERS_DEPLOYED,
      Flow.FLOW.JOB_IN_PROGRESS,
      Flow.FLOW.CONTRACT_PENDING,
      Flow.FLOW.REVISION_REQUESTED,
      Flow.FLOW.AGREEMENT_CONFIRMED,
      Flow.FLOW.EXTENSION_PENDING,
      Flow.FLOW.JOB_COMPLETED,
    ];
    const rows = state.requests.filter((r) => {
      const flow = Flow.getFlowById(r.flowId || r.id);
      if (!flow?.offer) return false;
      const isPending = flow.flowStatus === pending;
      const isConfirmed = confirmedStatuses.includes(flow.flowStatus);
      if (state.confirmationFilter === 'pending') return isPending;
      if (state.confirmationFilter === 'all') return isPending || isConfirmed;
      return isConfirmed;
    });
    tbody.innerHTML = rows.length ? rows.map((r) => {
      const flow = Flow.getFlowById(r.flowId || r.id);
      const offer = flow?.offer || {};
      const confirmed = flow?.flowStatus !== pending;
      return `<tr class="confirm-row" role="button" aria-label="Review ${escapeHtml(r.clientName)} request" data-action="open-confirmation" data-id="${escapeHtml(r.flowId || r.id)}" tabindex="0">
        <td>${escapeHtml(r.jobTitle)}</td>
        <td>${escapeHtml(r.clientName)}</td>
        <td>${offer.availableWorkers ?? '—'}</td>
        <td>${offer.workerDailySalary ? formatPesoRate(offer.workerDailySalary) : '—'}</td>
        <td>${offer.total != null ? `₱${Number(offer.total).toLocaleString('en-PH')}/day` : '—'}</td>
        <td>${confirmed ? 'Confirmed' : 'Pending'}</td>
        <td><span class="confirm-row-go">Review</span></td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="empty-cell">No offers in this list.</td></tr>';
  }

  const placeNameCache = Object.create(null);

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

  function placeLabelSync(record) {
    const text = String(record?.location || '').trim();
    const coords = coordsFromRecord(record);
    if (!coords) return text || '—';
    if (text && !/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(text)) return text;
    const key = `${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}`;
    return placeNameCache[key] || '';
  }

  function farmSitesOf(record) {
    const raw = record?.farmSites || record?.farm_sites || [];
    const list = Array.isArray(raw) ? raw.filter(Boolean) : [];
    if (list.length) {
      return list.map((site, idx) => ({
        id: String(site.id || `farm-${idx + 1}`),
        name: String(site.name || site.farmName || site.label || `Farm ${idx + 1}`).trim() || `Farm ${idx + 1}`,
        location: String(site.location || site.address || record?.location || '').trim(),
        workersNeeded: Math.max(1, Number(site.workersNeeded ?? site.workers_needed ?? 0) || 1),
        latitude: site.latitude != null ? Number(site.latitude) : (site.lat != null ? Number(site.lat) : null),
        longitude: site.longitude != null ? Number(site.longitude) : (site.lng != null ? Number(site.lng) : null),
      }));
    }
    const loc = String(record?.location || '').trim();
    const workers = Number(record?.workersNeeded ?? record?.workers_needed ?? 0);
    if (loc || workers > 0) {
      return [{
        id: 'farm-1',
        name: 'Farm 1',
        location: loc,
        workersNeeded: Math.max(1, workers || 1),
        latitude: record?.latitude != null ? Number(record.latitude) : null,
        longitude: record?.longitude != null ? Number(record.longitude) : null,
      }];
    }
    return [];
  }

  function farmsLocationHtml(record) {
    const sites = farmSitesOf(record);
    if (sites.length > 1) {
      return sites.map((site) => {
        const workers = Number(site.workersNeeded) || 0;
        return `<div style="margin-bottom:4px;"><strong>${escapeHtml(site.name || 'Farm')}</strong> — ${escapeHtml(site.location || '—')} · ${workers} worker${workers === 1 ? '' : 's'}</div>`;
      }).join('');
    }
    if (sites.length === 1 && sites[0].location) {
      const workers = Number(sites[0].workersNeeded) || 0;
      const label = sites[0].name && sites[0].name !== 'Primary farm'
        ? `<strong>${escapeHtml(sites[0].name)}</strong> — ${escapeHtml(sites[0].location)}`
        : escapeHtml(sites[0].location);
      return `${label}${workers ? ` · ${workers} worker${workers === 1 ? '' : 's'}` : ''}`;
    }
    return locationHtml(record);
  }

  function locationHtml(record) {
    const text = String(record?.location || '').trim();
    const coords = coordsFromRecord(record);
    if (!coords || (text && !/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(text))) {
      return escapeHtml(text || '—');
    }
    const cached = placeLabelSync(record);
    if (cached) return escapeHtml(cached);
    return `<span data-place-lat="${coords.lat}" data-place-lng="${coords.lng}">Looking up the city…</span>`;
  }

  function fillCityLabels(root) {
    (root || document).querySelectorAll('[data-place-lat]').forEach((el) => {
      const lat = el.getAttribute('data-place-lat');
      const lng = el.getAttribute('data-place-lng');
      el.removeAttribute('data-place-lat');
      resolvePlaceName({ latitude: lat, longitude: lng, location: `${lat}, ${lng}` }).then((name) => {
        if (name) el.textContent = name;
      });
    });
  }

  async function resolvePlaceName(record) {
    const ready = placeLabelSync(record);
    if (ready) return ready;
    const coords = coordsFromRecord(record);
    if (!coords) return '—';
    const key = `${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}`;
    const Places = flowApi();
    const city = Places?.cityForCoordinates ? await Places.cityForCoordinates(coords.lat, coords.lng) : '';
    if (city) {
      placeNameCache[key] = city;
      return city;
    }
    return 'Pinned city';
  }

  function closeConfirmationScreen() {
    const pane = document.getElementById('confirmationDetailPane');
    const list = document.getElementById('confirmationListPane');
    if (pane) pane.hidden = true;
    if (list) list.hidden = false;
  }

  function restoreConfirmationDetail() {
    let id = '';
    let back = 'myConfirmation';
    let view = '';
    try {
      id = sessionStorage.getItem('farmez_agency_confirm_id') || '';
      back = sessionStorage.getItem('farmez_agency_confirm_back') || 'myConfirmation';
      view = sessionStorage.getItem('farmez_agency_active_view') || '';
    } catch (e) {
      return;
    }
    if (!id || view !== 'myConfirmation') return;
    closeConfirmationScreen();
    openRequestDetailModal(id);
  }

  function openWorkerReview(flowId) {
    const flow = resolveRequestFlow(flowId, true);
    if (!flow) {
      state.reviewFlowId = null;
      try {
        sessionStorage.removeItem('farmez_agency_confirm_id');
        sessionStorage.removeItem('farmez_agency_confirm_back');
      } catch (e) { /* ignore */ }
      closeConfirmationScreen();
      return;
    }
    const back = state.confirmationReturn || 'myConfirmation';
    state.confirmationReturn = back;
    state.reviewFlowId = flow.id;
    try {
      sessionStorage.setItem('farmez_agency_confirm_id', flow.id);
      sessionStorage.setItem('farmez_agency_confirm_back', back);
    } catch (e) { /* ignore */ }
    window.__farmezKeepConfirmDetail = true;
    if (window.agencyPortalShowView) window.agencyPortalShowView('myConfirmation');
    window.__farmezKeepConfirmDetail = false;

    const body = document.getElementById('confirmationDetailBody');
    const Flow = flowApi();
    const available = availablePoolCount();
    const skills = (flow.skills || []).join(', ') || flow.workType || '—';
    const offer = flow.offer || {};
    const pending = flow.flowStatus === Flow?.FLOW.OFFER_PENDING;
    const deployed = flow.flowStatus === Flow?.FLOW.WORKERS_DEPLOYED
      || flow.flowStatus === Flow?.FLOW.JOB_IN_PROGRESS
      || flow.flowStatus === Flow?.FLOW.JOB_COMPLETED;
    let actionLabel = '';
    if (pending) actionLabel = 'Confirm offer';
    else if (!deployed) actionLabel = 'Confirm';
    const placeNow = placeLabelSync(flow);
    const place = placeNow || (coordsFromRecord(flow) ? 'Looking up the place…' : '—');
    const salary = offer.workerDailySalary || flow.hourlyRate;
    if (body) {
      body.innerHTML = `
        <article class="confirm-sheet">
          <p class="confirm-kicker">${pending ? 'Pending confirmation' : 'Confirmed offer'}</p>
          <h2>${escapeHtml(flow.jobTitle || 'Job')}</h2>
          <p class="confirm-with">With ${escapeHtml(flow.clientName || 'the client')}</p>
          <div class="confirm-grid">
            <div class="confirm-tile"><span>Place</span><strong id="confirmationPlace">${escapeHtml(place)}</strong></div>
            <div class="confirm-tile"><span>Workers</span><strong>${escapeHtml(String(offer.availableWorkers ?? flow.workersNeeded ?? '—'))}</strong></div>
            <div class="confirm-tile"><span>Daily salary</span><strong>${salary ? formatPesoRate(salary) : '—'}</strong></div>
            <div class="confirm-tile"><span>Dates</span><strong>${escapeHtml(formatDate(flow.startDate))} – ${escapeHtml(formatDate(flow.endDate))}</strong></div>
            <div class="confirm-tile"><span>Work type</span><strong>${escapeHtml(flow.workType || '—')}</strong></div>
            <div class="confirm-tile"><span>Status</span><strong>${pending ? 'Ready to confirm' : 'Client confirmed'}</strong></div>
            <div class="confirm-tile confirm-tile-wide"><span>Skills</span><strong>${escapeHtml(skills)}</strong></div>
          </div>
          ${flow.notes ? `<p class="confirm-notes">${escapeHtml(flow.notes)}</p>` : ''}
          <p class="confirm-notes">${pending ? 'Confirm the offer with the client. They will see it as confirmed.' : `${available} worker${available === 1 ? '' : 's'} available in your pool.`}</p>
          ${actionLabel ? `<div class="confirm-sheet-actions"><button type="button" class="btn-primary-modal" data-action="confirm-workers-review">${escapeHtml(actionLabel)}</button></div>` : ''}
        </article>`;
    }
    const list = document.getElementById('confirmationListPane');
    const pane = document.getElementById('confirmationDetailPane');
    if (list) list.hidden = true;
    if (pane) pane.hidden = false;
    if (!placeNow && coordsFromRecord(flow)) {
      resolvePlaceName(flow).then((name) => {
        const el = document.getElementById('confirmationPlace');
        if (el && state.reviewFlowId === flow.id) el.textContent = name;
      });
    }
  }

  function confirmWorkersFromReview() {
    const Flow = flowApi();
    const flow = resolveRequestFlow(state.reviewFlowId || state.activeDetailFlowId, true);
    if (!flow || !Flow) return;
    if (flow.flowStatus === Flow.FLOW.OFFER_PENDING) {
      confirmOfferWithClient(flow.id);
      return;
    }
    const closed = [Flow.FLOW.JOB_COMPLETED, Flow.FLOW.RATED_ARCHIVED, Flow.FLOW.REJECTED, Flow.FLOW.TERMINATED].includes(flow.flowStatus);
    if (closed) return;
    openDeployModal(flow.id);
  }

  function deployFromMatchPane() {
    const Flow = flowApi();
    const flow = resolveRequestFlow(state.activeDetailFlowId, true);
    if (!flow || !Flow) return Swal.fire('Select request', 'Open a client request first.', 'warning');
    const deployed = flowHasCrew(flow) && (flow.flowStatus === Flow.FLOW.WORKERS_DEPLOYED
      || flow.flowStatus === Flow.FLOW.JOB_IN_PROGRESS
      || flow.flowStatus === Flow.FLOW.JOB_COMPLETED);
    if (deployed) return Swal.fire('Already deployed', 'Workers are already on this job.', 'info');
    if (!agencyCanDeployFlow(flow)) {
      return Swal.fire('Not ready', 'Approve this request first. Then select matched workers and press Deploy. Contracts are signed face to face and uploaded in Contract Vault.', 'info');
    }
    const ids = [...document.querySelectorAll('#requestMatchCrew .match-worker-check:checked')].map((box) => box.value);
    if (!ids.length) return Swal.fire('Select workers', 'Check the workers to deploy, or press All.', 'warning');
    state.activeDeployFlowId = flow.id;
    state.workerPickMode = 'split';
    confirmDeployWorkers(ids);
  }

  function renderAll() {
    syncRequestsFromFlow();
    syncContractsFromRequests();
    renderVerificationBanner();
    renderAgencyNewRequestBanner();
    updateKpis();
    renderAgencyProfilingPanels();
    loadFirebaseAgencyMatches();
    renderDashboardPreview();
    renderDashboardContractsPreview();
    renderRecentActivity();
    renderClientRequests();
    renderMyConfirmation();
    renderWorkerPool();
    renderAssignments();
    renderContracts();
    renderMessages();
    renderAnalytics();
    renderProfileForm();
    if (document.getElementById('agencyRequestView')?.classList.contains('is-active')) {
      renderAgencyRequestScreen();
    }
    if (document.getElementById('agencyDeployWorkerView')?.classList.contains('is-active')) {
      renderAgencyDeployScreen();
    }
    persistAll();
  }

  function approveRequest(id) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(id, true);
    if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    flow.underReview = true;
    Flow.approveRequest(flow);
    syncRequestsFromFlow();
    persistAll();
    renderAll();
    closeRequestDetailModal();
    const N = notifyApi();
    const clientId = resolveClientRecipientId(flow);
    if (N) {
      N.notifyMatch(
        'client',
        clientId,
        'Request accepted — Walk-in contract signing',
        `${getAgencyDisplayName()} accepted your job "${flow.jobTitle}". Visit the agency office (walk-in) to sign the contract if you agree with the deal. After signing, the agency will upload the notarized contract and deploy workers.`,
        flow.jobId
      );
      N.notifyJob(
        'agency',
        resolveAgencyRecipientId(),
        'Request accepted',
        `You accepted "${flow.jobTitle}". After walk-in signing, upload the notarized contract to unlock worker deployment.`,
        flow.id
      );
    }
    openAgencyRequestScreen(flow.id, { forceInfo: true });
    successPopup('Request Accepted', 'The client has been notified to walk in and sign the contract. Upload the notarized contract next to unlock worker deployment.');
  }

  function promptAgencyEndArrangement(flowId) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(flowId, true);
    if (!flow || !Flow?.canTerminateArrangement?.(flow)) {
      return Swal.fire('Not available', 'There is no active arrangement to end, or it is already closed.', 'info');
    }
    Swal.fire({
      title: 'End this arrangement?',
      html: '<p style="text-align:left;">You and the client can end this partnership directly. FarmEZ admin will <strong>not</strong> investigate who is at fault.</p>',
      input: 'textarea',
      inputPlaceholder: 'Optional note for the client',
      showCancelButton: true,
      confirmButtonText: 'End arrangement',
      confirmButtonColor: '#c0392b',
    }).then((res) => {
      if (!res.isConfirmed) return;
      try {
        Flow.terminateArrangement(flow, { by: 'agency', reason: res.value || '' });
        const workerIds = flow.deployment?.workerIds || [];
        workerIds.forEach((wid) => {
          const w = findWorkerById(wid);
          if (w && (w.status === 'Assigned' || w.status === 'Deployed')) {
            w.status = 'Available';
            w.deployment = null;
          }
        });
        syncRequestsFromFlow();
        persistAll();
        renderAll();
        closeRequestDetailModal();
        const N = notifyApi();
        const clientId = resolveClientRecipientId(flow);
        if (N) {
          N.notifyJob('client', clientId, 'Arrangement ended', `${getAgencyDisplayName()} ended the arrangement for "${flow.jobTitle}".`, flow.jobId);
        }
        successPopup('Ended', 'The Client–Agency arrangement is closed. Admin did not decide fault.');
      } catch (err) {
        Swal.fire('Could not end', err.message || 'Try again from Contract Vault.', 'error');
      }
    });
  }

  function declineRequest(id) {
    const Flow = flowApi();
    const flow = resolveRequestFlow(id, true);
    if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
    Swal.fire({
      title: 'Decline Request',
      input: 'select',
      inputOptions: Flow.DECLINE_REASONS.reduce((o, r) => { o[r] = r; return o; }, {}),
      inputPlaceholder: 'Select a reason',
      showCancelButton: true,
      confirmButtonColor: '#1f7b3e',
      inputValidator: (v) => (!v ? 'Please select a decline reason' : undefined),
    }).then((res) => {
      if (!res.isConfirmed) return;
      Flow.declineRequest(flow, res.value);
      syncRequestsFromFlow();
      persistAll();
      renderAll();
      closeRequestDetailModal();
      const N = notifyApi();
      const clientId = resolveClientRecipientId(flow);
      if (N) {
        N.notifyJob('client', clientId, 'Request declined', `${getAgencyDisplayName()} declined "${flow.jobTitle}". You may select another agency.`, flow.jobId);
      }
      window.agencyPortalShowView?.('clientRequests');
      Swal.fire('Declined', 'Client will be notified they may select another agency.', 'info');
    });
  }

  function openChatForFlow(flowId) {
    const flow = resolveRequestFlow(flowId, true);
    if (!flow) return Swal.fire('No chat', 'Could not open chat for this request.', 'info');
    state.activeChatFlowId = flow.id;
    if (window.agencyPortalShowView) window.agencyPortalShowView('messages');
    renderMessages();
  }

  function bindActions() {
    document.getElementById('agencyReqBackBtn')?.addEventListener('click', () => {
      window.agencyPortalShowView?.('clientRequests');
    });
    document.getElementById('agencyDeployBackBtn')?.addEventListener('click', () => {
      if (state.activeDetailFlowId) {
        openAgencyRequestScreen(state.activeDetailFlowId, { forceInfo: true });
      } else {
        window.agencyPortalShowView?.('clientRequests');
      }
    });
    document.getElementById('agencyDeployViewInfoBtn')?.addEventListener('click', () => {
      if (state.activeDetailFlowId) openAgencyRequestScreen(state.activeDetailFlowId, { forceInfo: true });
    });
    document.getElementById('wdToggleJobInfoBtn')?.addEventListener('click', () => {
      state.deployJobInfoCollapsed = !state.deployJobInfoCollapsed;
      renderAgencyDeployScreen();
    });
    document.getElementById('wdFarmList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-wd-farm-id]');
      if (!btn) return;
      switchDeployActiveFarm(btn.dataset.wdFarmId);
    });
    document.getElementById('wdWorkerFilterPills')?.addEventListener('click', (e) => {
      const pill = e.target.closest('.wd-filter-pill[data-wd-filter]');
      if (!pill) return;
      state.deployWorkerFilter = pill.dataset.wdFilter || 'all';
      state.deployWorkersPage = 1;
      renderAgencyDeployScreen();
    });
    document.getElementById('agencyDeployConfirmBtn')?.addEventListener('click', confirmAgencyFarmDeployment);
    document.getElementById('agencyDeploySearchInput')?.addEventListener('input', (e) => {
      state.deploySearchQuery = e.target.value || '';
      state.deployWorkersPage = 1;
      renderAgencyDeployScreen();
    });
    document.getElementById('agencyDeployClearBtn')?.addEventListener('click', () => {
      state.deployPickedWorkerIds = [];
      renderAgencyDeployScreen();
    });
    document.getElementById('agencyDeployAutoPickBtn')?.addEventListener('click', () => {
      const flow = resolveRequestFlow(state.activeDeployFlowId || state.activeDetailFlowId, true);
      if (!flow) return;
      const sites = farmSitesOf(flow);
      const targetSite = sites.find((s) => String(s.id) === String(state.activeDeploySiteId)) || sites[0];
      const siteId = String(targetSite?.id || 'farm-1');
      const farmQuota = Math.max(1, Number(targetSite?.workersNeeded) || requestedCrewCap(flow));
      const otherIds = new Set();
      sites.forEach((s) => {
        if (String(s.id) === siteId) return;
        siteAssignedWorkerIds(flow, s.id).forEach((wid) => otherIds.add(String(wid)));
      });
      const alreadyOnSite = new Set(siteAssignedWorkerIds(flow, siteId));
      const candidates = (state.workers || [])
        .map((w) => ({ ...w, closeness: scoreWorkerCloseness(flow, w), meets: workerMeetsSkillRequest(w, flow) }))
        .filter((w) => {
          const wid = String(w.id);
          if (otherIds.has(wid)) return false;
          if (!alreadyOnSite.has(wid) && workerStatusBucket(w) !== 'Available') return false;
          if (!alreadyOnSite.has(wid) && workerBusyHint(w, flow)) return false;
          return true;
        })
        .sort((a, b) => ((b.meets ? 1 : 0) - (a.meets ? 1 : 0)) || ((b.closeness || 0) - (a.closeness || 0)));
      state.deployPickedWorkerIds = candidates.slice(0, farmQuota).map((w) => String(w.id));
      renderAgencyDeployScreen();
    });
    document.getElementById('agencyDeployWorkerRows')?.addEventListener('change', (e) => {
      const box = e.target.closest('input[data-deploy-worker-toggle]');
      if (!box) return;
      toggleDeployWorkerSelection(box.getAttribute('data-deploy-worker-toggle'));
    });
    document.getElementById('agencyDeployWorkerRows')?.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-action="toggle-deploy-worker"]');
      if (!toggleBtn) return;
      e.stopPropagation();
      toggleDeployWorkerSelection(toggleBtn.dataset.workerId);
    });
    document.getElementById('agencyRequestView')?.addEventListener('click', (e) => {
      const farmBtn = e.target.closest('[data-deploy-farm-btn]');
      if (farmBtn) {
        e.stopPropagation();
        openAgencyDeployScreen(farmBtn.dataset.flowId || state.activeDetailFlowId, farmBtn.dataset.deployFarmBtn, { returnView: 'requestWorkspace' });
        return;
      }
      const farmRow = e.target.closest('[data-deploy-farm-row]');
      if (farmRow && !e.target.closest('button, a')) {
        openAgencyDeployScreen(farmRow.dataset.flowId || state.activeDetailFlowId, farmRow.dataset.deployFarmRow, { returnView: 'requestWorkspace' });
        return;
      }
      const viewContractBtn = e.target.closest('[data-action="view-contract-flow"]');
      if (viewContractBtn) {
        const flow = resolveRequestFlow(viewContractBtn.dataset.id || state.activeDetailFlowId, true);
        if (flow?.contract) {
          const Flow = flowApi();
          Swal.fire({
            title: 'Notarized contract',
            html: `<p style="text-align:left;">${escapeHtml(flow.jobTitle || 'Job')} with <strong>${escapeHtml(flow.clientName || 'Client')}</strong></p>
              <p style="text-align:left;font-size:13px;"><i class="fas fa-file-pdf"></i> ${escapeHtml(flow.contract.fileName)}</p>
              ${flow.contract.notes ? `<p style="text-align:left;font-size:13px;">Notes: ${escapeHtml(flow.contract.notes)}</p>` : ''}
              ${Flow?.contractFileHtml ? Flow.contractFileHtml(flow.contract) : ''}`,
            showCancelButton: !!flow.contract.fileData,
            cancelButtonText: 'Download',
            confirmButtonText: 'Close',
            confirmButtonColor: '#1f7b3e',
          }).then((res) => {
            if (res.dismiss === Swal.DismissReason.cancel) Flow?.downloadContractFile?.(flow.contract);
          });
        }
      }
    });

    document.getElementById('anRangePreset')?.addEventListener('change', () => {
      const custom = document.getElementById('anRangeCustomWrap');
      if (custom) custom.style.display = document.getElementById('anRangePreset').value === 'custom' ? 'flex' : 'none';
      renderAnalytics();
    });
    document.getElementById('anRangeFrom')?.addEventListener('change', renderAnalytics);
    document.getElementById('anRangeTo')?.addEventListener('change', renderAnalytics);
    document.getElementById('anRangeApplyBtn')?.addEventListener('click', renderAnalytics);

    document.getElementById('viewAgencyMatchesPopupBtn')?.addEventListener('click', () => {
      openAgencyMatchResultsModal(null);
    });
    document.getElementById('closeAgencyMatchResultsBtn')?.addEventListener('click', closeAgencyMatchResultsModal);
    document.getElementById('agencyMatchResultsDoneBtn')?.addEventListener('click', closeAgencyMatchResultsModal);
    document.getElementById('agencyMatchResultsModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'agencyMatchResultsModal') closeAgencyMatchResultsModal();
    });

    document.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const client = btn.dataset.client;
      if (action === 'view-job-scales') {
        const flow = resolveRequestFlow(id, true);
        const record = flow
          ? flowApi()?.flowToAgencyRequest(flow)
          : state.requests.find((item) => item.id === id || item.flowId === id);
        if (record) openJobScaleDetails(record);
        return;
      }
      if (action === 'confirm-posting' || action === 'submit-offer') openSubmitOffer(id);
      if (action === 'confirm-with-client') confirmOfferWithClient(id);
      if (action === 'open-confirmation') {
        closeConfirmationScreen();
        openRequestDetailModal(id);
      }
      if (action === 'confirm-workers-review') confirmWorkersFromReview();
      if (action === 'review-workers') {
        closeRequestDetailModal();
        state.reviewFlowId = id;
        confirmWorkersFromReview();
      }
      if (action === 'approve-request' || action === 'accept-request') {
        e.stopPropagation();
        approveRequest(id || state.activeDetailFlowId);
        return;
      }
      if (action === 'decline-request') {
        e.stopPropagation();
        declineRequest(id || state.activeDetailFlowId);
        return;
      }
      if (action === 'view-request' || action === 'open-progress') {
        const pressed = e.target.closest('button, a, input, select, textarea');
        if (pressed && pressed !== btn) return;
        state.workerPickMode = null;
        openRequestDetailModal(id);
        return;
      }
      if (action === 'add-worker') {
        state.workerPickMode = 'add';
        openRequestDetailModal(id);
      }
      if (action === 'confirm-add-worker') {
        const picked = [...document.querySelectorAll('#requestMatchCrew .match-worker-check:checked')].map((box) => box.value);
        if (!picked.length) {
          Swal.fire('Select a worker', 'Check the worker to add to this job.', 'info');
          return;
        }
        state.activeDeployFlowId = id;
        state.workerPickMode = 'add';
        confirmDeployWorkers(picked);
      }
      if (action === 'chat-request') { openChatForFlow(id || state.activeDetailFlowId); closeRequestDetailModal(); return; }
      if (action === 'upload-contract-request') {
        e.stopPropagation();
        promptUploadContract(id || state.activeDetailFlowId);
        return;
      }
      if (action === 'confirm-deploy') {
        e.stopPropagation();
        closeRequestDetailModal();
        const targetId = id || state.activeDetailFlowId;
        state.reviewFlowId = targetId;
        openDeployModal(targetId);
        return;
      }
      if (action === 'mark-in-progress') {
        const flow = resolveRequestFlow(id || state.activeDetailFlowId, true);
        if (!flow || !flowApi()) {
          Swal.fire('Not found', 'This job posting could not be opened. Refresh and try again.', 'warning');
          return;
        }
        try {
          flowApi().updateJobStatus(flow, 'job_in_progress');
          syncRequestsFromFlow();
          renderAll();
          if (state.activeDetailFlowId) openRequestDetailModal(state.activeDetailFlowId);
          successPopup('Active', 'This job is now active.');
        } catch (err) {
          Swal.fire('Not yet', err.message || 'Deploy workers before marking this job active.', 'warning');
        }
        return;
      }
      if (action === 'mark-completed') {
        const flow = resolveRequestFlow(id || state.activeDetailFlowId, true);
        if (!flow || !flowApi()) {
          Swal.fire('Not found', 'This job posting could not be opened. Refresh and try again.', 'warning');
          return;
        }
        try {
          flowApi().updateJobStatus(flow, 'job_completed');
          (flow.deployment?.workerIds || []).forEach((wid) => {
            const w = findWorkerById(wid);
            if (w && w.status !== 'Inactive') {
              w.status = w.status === 'Unavailable' ? 'Unavailable' : 'Available';
              if (w.status === 'Unavailable') w.statusBeforeLeave = 'Available';
              else w.deployment = null;
            }
          });
          syncRequestsFromFlow();
          renderAll();
          if (state.activeDetailFlowId) openRequestDetailModal(state.activeDetailFlowId);
          successPopup('Completed', 'This job is completed. The farm owner can confirm it and pay from the contract.');
        } catch (err) {
          Swal.fire('Not yet', err.message || 'This job cannot be completed yet.', 'warning');
        }
        return;
      }
      if (action === 'confirm-payment' || action === 'issue-receipt') {
        openVerifyPayment(id);
        return;
      }
      if (action === 'view-receipt') {
        const flow = resolveRequestFlow(id, true);
        if (!flow?.settlement?.receipt) return;
        Swal.fire({ title: 'Receipt', html: receiptHtml(flow), confirmButtonColor: '#1f7b3e' });
        return;
      }
      if (action === 'save-job-dates') {
        const flow = resolveRequestFlow(id, true);
        if (!flow) return;
        const start = document.getElementById('progressStartDate')?.value || flow.startDate;
        const end = document.getElementById('progressEndDate')?.value || flow.endDate;
        if (start && end && end < start) return Swal.fire('Check the dates', 'The end date has to be on or after the start date.', 'warning');
        flow.startDate = start || flow.startDate;
        flow.endDate = end || flow.endDate;
        flow.dateNeeded = flow.startDate || flow.dateNeeded;
        if (flow.deployment) {
          flow.deployment.startDate = flow.startDate;
          flow.deployment.endDate = flow.endDate;
        }
        (flow.deployment?.workerIds || []).forEach((wid) => {
          const worker = findWorkerById(wid);
          if (!worker?.deployment) return;
          worker.deployment.startDate = flow.startDate;
          worker.deployment.endDate = flow.endDate;
        });
        flowApi()?.upsertFlow(flow);
        syncRequestsFromFlow();
        persistAll();
        renderAll();
        openRequestDetailModal(flow.id);
        successPopup('Date changed', 'The job dates are updated for this crew.');
        return;
      }
      if (action === 'mark-worker-unavailable') {
        const worker = findWorkerById(id);
        const flow = resolveRequestFlow(btn.dataset.flow, true);
        if (!worker) return;
        Swal.fire({
          title: `Unavailable: ${worker.fullName || 'Worker'}`,
          input: 'text',
          inputValue: 'Sickness',
          inputPlaceholder: 'Sickness, injury, or another reason',
          showCancelButton: true,
          confirmButtonText: 'Save',
          confirmButtonColor: '#1f7b3e',
          preConfirm: (value) => {
            const reason = String(value || '').trim();
            if (!reason) {
              Swal.showValidationMessage('Enter why this worker is unavailable.');
              return false;
            }
            return reason;
          },
        }).then((res) => {
          if (!res.isConfirmed || !res.value) return;
          if (worker.deployment) worker.statusBeforeLeave = 'Deployed';
          worker.status = 'Unavailable';
          worker.unavailableReason = res.value;
          if (flow) {
            const tracks = ensureWorkerTracks(flow).map((row) => (
              String(row.workerId) === String(worker.id)
                ? { ...row, status: 'Delayed', note: res.value, unavailableReason: res.value }
                : row
            ));
            flow.deployment.workerTracks = tracks;
            flowApi()?.upsertFlow(flow);
          }
          persistAll();
          renderAll();
          if (flow) openRequestDetailModal(flow.id);
          successPopup('Unavailable', `${worker.fullName || 'This worker'} is unavailable. The other workers stay on the job.`);
        });
        return;
      }
      if (action === 'archive-request') {
        closeRequestDetailModal();
        Swal.fire('Archived', 'Record archived for your history.', 'info');
      }
      if (action === 'esign-contract') {
        promptAgencyEsign();
      }
      if (action === 'extend-contract') promptAgencyExtension(id);
      if (action === 'end-arrangement') {
        promptAgencyEndArrangement(id);
      }
      if (action === 'propose-workers') {
        promptProposeWorkerCount(id);
      }
      if (action === 'request-extension') {
        promptAgencyExtension(id);
      }
      if (action === 'confirm-extension') {
        applyAgencyExtensionDecision(id, true);
      }
      if (action === 'decline-extension') {
        applyAgencyExtensionDecision(id, false);
      }
      if (action === 'message-client' && client) {
        const req = state.requests.find((r) => r.clientName === client);
        if (req?.flowId) openChatForFlow(req.flowId);
      }
      if (action === 'go-match') {
        closeRequestDetailModal();
        openMatchWorkersModal(id);
      }
      if (action === 'open-agency-match') {
        openAgencyMatchResultsModal(btn.dataset.requestId || null);
      }
      if (action === 'deploy-matched') {
        deployFromMatchPane();
        return;
      }
      if (action === 'edit-worker') openWorkerModal(id);
      if (action === 'set-worker-status') promptWorkerStatus(id);
      if (action === 'set-attendance') {
        setTodayAttendance(id, btn.dataset.mark);
        return;
      }
      if (action === 'set-schedule') {
        promptScheduleMark(id);
        return;
      }
      if (action === 'track-worker') {
        const worker = state.workers.find((item) => item.id === id);
        const flow = worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, true) : null;
        if (!flow) return Swal.fire('Not deployed', 'This worker is not on a client job yet.', 'info');
        openWorkerTracking(flow, worker.fullName);
      }
      if (action === 'report-user') {
        const flow = resolveRequestFlow(id, false);
        window.FarmEZSupportTickets?.openReportUserModal({
          reporterType: 'agency',
          reportedParty: btn.dataset.client || flow?.clientName || 'Client',
          relatedJobId: flow?.jobId || id,
          subject: `Report regarding ${btn.dataset.client || flow?.clientName || 'client'}`,
        });
      }
      if (action === 'delete-conversation') {
        askDeleteMessage(id);
        return;
      }
      if (action === 'upload-contract-row') promptUploadContract(id);
      if (action === 'resend-contract') {
        const c = state.contracts.find((x) => x.id === id);
        const flow = c ? resolveRequestFlow(c.flowId || c.jobId, false) : null;
        if (!flow?.contract) {
          Swal.fire('No file', 'Upload the agreement before resending it.', 'info');
        } else {
          const N = notifyApi();
          const clientId = resolveClientRecipientId(flow);
          if (N) N.notifyMatch('client', clientId, 'Contract uploaded', `${getAgencyDisplayName()} resent the agreement for "${flow.jobTitle}". Review it in Contract Vault.`, flow.jobId);
          successPopup('Resent', 'The client was notified to review this agreement.');
        }
      }
      if (action === 'view-contract') {
        const c = state.contracts.find((x) => x.id === id);
        const flow = c ? resolveRequestFlow(c.flowId || c.jobId, false) : null;
        const file = flow?.contract || c;
        if (c && file) {
          const Flow = flowApi();
          Swal.fire({
            title: 'Signed contract scan',
            html: `<p style="text-align:left;">${escapeHtml(c.jobTitle)} — ${escapeHtml(c.clientName)}</p>
              <p style="text-align:left;font-size:13px;">Status: ${escapeHtml(c.status)}<br>Source: ${escapeHtml(contractUploadPartyLabel(file || c))}<br>
              File: ${escapeHtml(file.fileName || c.fileName || '—')}</p>
              ${file.notes || c.notes ? `<p style="text-align:left;font-size:13px;">Notes: ${escapeHtml(file.notes || c.notes)}</p>` : ''}
              ${Flow?.contractFileHtml ? Flow.contractFileHtml(file) : ''}`,
            showCancelButton: !!file.fileData,
            cancelButtonText: 'Download',
            confirmButtonText: 'Close',
            confirmButtonColor: '#1f7b3e',
          }).then((res) => {
            if (res.dismiss === Swal.DismissReason.cancel) Flow?.downloadContractFile?.(file);
          });
        }
      }
      if (action === 'view-assignment') {
        const a = state.assignments.find((x) => x.id === id);
        if (!a) return;
        const flow = resolveRequestFlow(a.requestId, true);
        if (flow) {
          state.workerPickMode = null;
          return openRequestDetailModal(flow.id);
        }
        Swal.fire(a.jobTitle, `Client: ${a.clientName}\nWorkers assigned: ${(a.workerIds || []).length}\nStatus: ${a.status}\nLocation: ${a.location}`, 'info');
      }
      if (action === 'update-assignment') {
        const a = state.assignments.find((x) => x.id === id);
        if (!a || !isAgencyVerified()) return;
        Swal.fire({
          title: 'Update Assignment Status',
          input: 'select',
          inputOptions: { 'Pending Assignment': 'Pending Assignment', Deployed: 'Deployed', 'In Progress': 'In Progress', Completed: 'Completed', Cancelled: 'Cancelled' },
          inputValue: a.status,
          showCancelButton: true,
        }).then((res) => {
          if (res.isConfirmed && res.value) {
            a.status = res.value;
            if (res.value === 'Completed') {
              const flow = getFlowRecord(a.requestId);
              if (flow) flowApi().updateJobStatus(flow, 'job_completed');
            }
            syncRequestsFromFlow();
            persistAll();
            renderAll();
          }
        });
      }
    });

    document.getElementById('workerSkillPicker')?.addEventListener('change', (e) => {
      if (e.target.id !== 'workerSkillSelect') return;
      const skill = e.target.value;
      if (!skill || state.workerFormSkills.includes(skill)) return;
      state.workerFormSkills.push(skill);
      renderWorkerSkillTags(state.workerFormSkills);
    });
    document.getElementById('workerStatusFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-worker-status]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      state.workerStatusFilter = btn.dataset.workerStatus || 'all';
      document.querySelectorAll('#workerStatusFilters .status-filter').forEach((b) => b.classList.toggle('active', b === btn));
      renderWorkerPool();
    });
    document.getElementById('workerProfileReminderDone')?.addEventListener('click', markWorkerProfilesReviewed);
    document.getElementById('workerProfileReminderLater')?.addEventListener('click', snoozeWorkerProfileReminder);
    document.getElementById('contractClientFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-contract-scope]');
      if (!btn) return;
      state.contractScope = btn.dataset.contractScope || 'active';
      document.querySelectorAll('#contractClientFilters .status-filter').forEach((b) => b.classList.toggle('active', b === btn));
      renderContracts();
    });
    document.getElementById('requestStatusFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.status-filter');
      if (!btn) return;
      state.activeRequestFilter = btn.dataset.filter || 'all';
      state.requestsPage = 1;
      document.querySelectorAll('#requestStatusFilters .status-filter').forEach((b) => b.classList.toggle('active', b === btn));
      renderClientRequests();
    });

    document.getElementById('closeScaleDetailsBtn')?.addEventListener('click', closeScaleDetails);
    document.getElementById('scaleDetailsModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'scaleDetailsModal') closeScaleDetails();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const modal = document.getElementById('scaleDetailsModal');
      if (modal && modal.style.display === 'flex') closeScaleDetails();
    });
    document.getElementById('closeRequestDetailModal')?.addEventListener('click', closeRequestDetailModal);
    document.getElementById('closeSubmitOfferModal')?.addEventListener('click', () => {
      const modal = document.getElementById('submitOfferModal');
      if (modal) modal.style.display = 'none';
    });
    document.getElementById('submitOfferForm')?.addEventListener('submit', submitOfferForm);
    ['offerWorkers', 'offerSalary'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', refreshOfferTotal);
    });
    document.getElementById('confirmationBackBtn')?.addEventListener('click', () => {
      const back = state.confirmationReturn || 'myConfirmation';
      state.reviewFlowId = null;
      state.confirmationReturn = 'myConfirmation';
      try {
        sessionStorage.removeItem('farmez_agency_confirm_id');
        sessionStorage.removeItem('farmez_agency_confirm_back');
      } catch (e) { /* ignore */ }
      closeConfirmationScreen();
      if (back !== 'myConfirmation') window.agencyPortalShowView?.(back);
    });
    document.body.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest?.('tr.confirm-row');
      if (!row || e.target !== row) return;
      e.preventDefault();
      row.click();
    });
    document.getElementById('confirmationFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-confirmation]');
      if (!btn) return;
      state.confirmationFilter = btn.dataset.confirmation;
      document.querySelectorAll('#confirmationFilters .status-filter').forEach((el) => el.classList.remove('active'));
      btn.classList.add('active');
      renderMyConfirmation();
    });
    document.getElementById('closeDeployModal')?.addEventListener('click', closeDeployModal);
    document.getElementById('confirmDeployBtn')?.addEventListener('click', confirmDeployWorkers);

    document.getElementById('requestDetailModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'requestDetailModal') closeRequestDetailModal();
    });
    document.getElementById('deployWorkersModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'deployWorkersModal') closeDeployModal();
    });
    document.getElementById('addCustomSkillBtn')?.addEventListener('click', addCustomWorkerSkill);
    document.getElementById('workerCustomSkill')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addCustomWorkerSkill(); }
    });
    document.body.addEventListener('click', (e) => {
      const rm = e.target.closest('.remove-custom-skill');
      if (rm) {
        const s = rm.dataset.skill;
        state.workerFormSkills = state.workerFormSkills.filter((x) => x !== s);
        renderWorkerSkillTags(state.workerFormSkills);
      }
    });
    document.body.addEventListener('change', (e) => {
      if (e.target.classList.contains('deploy-worker-check') || e.target.classList.contains('match-worker-check')) {
        const box = e.target;
        const scope = box.closest('[data-worker-cap]');
        const cap = Number(scope?.dataset.workerCap || 0);
        if (box.classList.contains('deploy-worker-check')) {
          state.selectedWorkerIds = [...document.querySelectorAll('#deployWorkersList .deploy-worker-check:checked, .deploy-worker-check:checked')].map((c) => c.value);
          updateDeploySelectionCounter(cap || document.getElementById('deployWorkersList')?.dataset.workerCap, state.selectedWorkerIds.length);
        }
        if (cap && box.checked && scope) {
          const checked = [...scope.querySelectorAll('.deploy-worker-check:checked, .match-worker-check:checked')];
          if (checked.length > cap) {
            box.checked = false;
            if (box.classList.contains('deploy-worker-check')) {
              state.selectedWorkerIds = state.selectedWorkerIds.filter((id) => id !== box.value);
              updateDeploySelectionCounter(cap, state.selectedWorkerIds.length);
            }
            Swal.fire('Worker limit', `You can only select ${cap} ${cap === 1 ? 'worker' : 'workers'} for this request.`, 'info');
          }
        }
      }
      const harvestInput = e.target.closest('[data-harvest-role]');
      if (!harvestInput) return;
      const workerId = harvestInput.dataset.workerId;
      if (!workerId) return;
      if (!state.harvestRanges) state.harvestRanges = {};
      const current = state.harvestRanges[workerId] || {};
      state.harvestRanges[workerId] = { ...current, [harvestInput.dataset.harvestRole]: harvestInput.value };
      renderWorkerPool();
    });
    document.getElementById('conversationList')?.addEventListener('click', (e) => {
      const item = e.target.closest('.conv-item');
      if (!item) return;
      state.activeChatFlowId = item.dataset.flowId;
      renderMessages();
    });
    document.getElementById('chatSendBtn')?.addEventListener('click', () => {
      const input = document.getElementById('chatMessageInput');
      const text = input?.value?.trim();
      if (!text || !state.activeChatFlowId) return;
      const flow = getFlowRecord(state.activeChatFlowId);
      if (flow) {
        const saved = flowApi().addMessage(flow, 'agency', text);
        const N = notifyApi();
        if (N && saved?.clientId) {
          if (typeof N.notifyMessage === 'function') N.notifyMessage('client', saved.clientId, `Message from ${getAgencyDisplayName()}`, text.slice(0, 140), saved.id);
          else N.notifyJob('client', saved.clientId, `Message from ${getAgencyDisplayName()}`, text.slice(0, 140), saved.id);
        }
      }
      input.value = '';
      renderMessages();
    });
    document.getElementById('chatMessageInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('chatSendBtn')?.click();
      }
    });
    ['workerContact', 'workerCommunityPhone'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        const next = phLocalDigits(e.target.value);
        if (e.target.value !== next) e.target.value = next;
      });
    });
    document.getElementById('addWorkerNameBtn')?.addEventListener('click', queueWorkerName);
    document.body.addEventListener('click', (e) => {
      const remove = e.target.closest('.remove-worker-name');
      if (!remove) return;
      const index = Number(remove.dataset.index);
      if (!Number.isNaN(index)) pendingWorkerNames.splice(index, 1);
      renderWorkerNameChips();
    });
    document.getElementById('addWorkerForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!isAgencyVerified()) return Swal.fire('Limited', 'Add worker profiles after verification.', 'info');
      const fullName = document.getElementById('workerName')?.value?.trim() || '';
      const editId = document.getElementById('editingWorkerId')?.value;
      if (!fullName) return Swal.fire('Required', 'Enter this worker’s full name.', 'warning');
      const street = document.getElementById('workerStreet')?.value?.trim() || '';
      const city = document.getElementById('workerCity')?.value?.trim() || '';
      const province = document.getElementById('workerProvince')?.value?.trim() || '';
      if (!street || !city || !province) return Swal.fire('Required', 'Enter street, city, and province.', 'warning');
      const dailyRate = Number(document.getElementById('workerDailyRate')?.value);
      if (!Number.isFinite(dailyRate) || dailyRate <= 0) return Swal.fire('Daily rate', 'Enter this worker’s daily rate.', 'warning');
      const shared = {
        contact: phStoredNumber(document.getElementById('workerContact')?.value),
        street,
        city,
        province,
        location: [street, city, province].join(', '),
        skills: [...state.workerFormSkills],
        dailyRate,
        experience: parseInt(document.getElementById('workerExperience')?.value, 10) || 0,
        notes: document.getElementById('workerNotes')?.value?.trim() || '',
      };
      if (editId) {
        const w = state.workers.find((x) => String(x.id) === String(editId));
        if (!w) return Swal.fire('Not found', 'This worker is no longer in the list.', 'warning');
        Object.assign(w, shared, { fullName, location: shared.location });
        publishEditedWorker(w);
        successPopup('Saved', 'Worker profile updated.');
      } else {
        state.workers.push({
          id: nextWorkerId(),
          createdAt: new Date().toISOString(),
          ...shared,
          skills: [...shared.skills],
          fullName,
          status: 'Available',
          unavailableReason: '',
          deployment: null,
        });
        revealWorkerPool();
        successPopup('Created', 'Worker profile added to Worker Management.');
      }
      document.getElementById('addWorkerModal').style.display = 'none';
      e.target.reset();
      pendingWorkerNames = [];
      state.workerFormSkills = [];
      state.editingWorkerId = null;
      renderWorkerSkillTags([]);
      renderAll();
    });
    document.getElementById('agencyProfileForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
    });
    document.getElementById('editAgencyProfileBtn')?.addEventListener('click', () => {
      if (!state.profileEditing) {
        setAgencyProfileEditing(true);
        document.getElementById('agencyName')?.focus();
        return;
      }
      saveAgencyProfile();
    });
    document.getElementById('locationPicker')?.addEventListener('change', (e) => {
      if (!state.profileEditing) return;
      const v = e.target.value;
      if (v && !state.profileServiceAreas.includes(v)) { state.profileServiceAreas.push(v); renderProfileTags(); renderLocationPicker(); }
      e.target.value = '';
    });
    document.body.addEventListener('click', (e) => {
      if (e.target.classList.contains('remove-area')) {
        if (!state.profileEditing) return;
        const tag = e.target.closest('[data-area]');
        if (tag) { state.profileServiceAreas = state.profileServiceAreas.filter((a) => a !== tag.dataset.area); renderProfileTags(); renderLocationPicker(); }
      }
      const svc = e.target.closest('[data-service]');
      if (svc) {
        if (!state.profileEditing) return;
        const s = svc.dataset.service;
        if (state.profileServices.includes(s)) state.profileServices = state.profileServices.filter((x) => x !== s);
        else state.profileServices.push(s);
        renderProfileTags();
      }
      const sk = e.target.closest('[data-skill]');
      if (sk) {
        const s = sk.dataset.skill;
        if (state.workerFormSkills.includes(s)) state.workerFormSkills = state.workerFormSkills.filter((x) => x !== s);
        else state.workerFormSkills.push(s);
        renderWorkerSkillTags(state.workerFormSkills);
      }
    });
    document.getElementById('uploadContractBtn')?.addEventListener('click', () => {
      openUploadContractPicker();
    });
  }

  function getMonthlyRequestCounts(months = 12) {
    const labels = [];
    const data = [];
    const now = new Date();
    let span = Number(months);
    if (!Number.isFinite(span) || span <= 0 || String(months).toLowerCase() === 'all') {
      const earliest = (state.requests || []).reduce((min, r) => {
        const dt = new Date(r.dateNeeded || r.startDate || r.updatedAt || '');
        if (Number.isNaN(dt.getTime())) return min;
        return !min || dt < min ? dt : min;
      }, null);
      if (!earliest) span = 12;
      else {
        span = Math.max(1, (now.getFullYear() - earliest.getFullYear()) * 12 + (now.getMonth() - earliest.getMonth()) + 1);
        span = Math.min(span, 60);
      }
    }
    for (let i = span - 1; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(span > 12
        ? d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
        : d.toLocaleDateString(undefined, { month: 'short' }));
      const y = d.getFullYear();
      const m = d.getMonth();
      data.push(state.requests.filter((r) => {
        const raw = r.dateNeeded || r.startDate || r.updatedAt;
        if (!raw) return false;
        const dt = new Date(raw);
        return !Number.isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === m;
      }).length);
    }
    return { labels, data, months: span };
  }

  function applyRequestLookback(preset) {
    const key = 'clientRequests';
    const f = getTabFilter(key);
    const today = new Date();
    const toYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let from = '';
    let to = '';
    if (preset === '6m') {
      const start = new Date(today.getFullYear(), today.getMonth() - 5, 1);
      from = toYmd(start);
      to = toYmd(today);
    } else if (preset === '12m') {
      const start = new Date(today.getFullYear(), today.getMonth() - 11, 1);
      from = toYmd(start);
      to = toYmd(today);
    } else if (preset === '24m') {
      const start = new Date(today.getFullYear(), today.getMonth() - 23, 1);
      from = toYmd(start);
      to = toYmd(today);
    } else {
      from = '';
      to = '';
    }
    f.from = from;
    f.to = to;
    const fromEl = document.getElementById('clientRequestsFilterDateFrom');
    const toEl = document.getElementById('clientRequestsFilterDateTo');
    if (fromEl) fromEl.value = from;
    if (toEl) toEl.value = to;
    renderClientRequests();
  }

  window.AgencyVerifiedPortal = {
    getMonthlyRequestCounts,
    applyRequestLookback,
    notificationVisible: agencyNotificationVisible,
    async init() {
      const hideIdle = () => {
        const el = document.getElementById('pageIdleLoader');
        if (el) el.hidden = true;
      };
      try {
      const Flow = window.JobRequestFlow;
      const agencyId = getAgencyId();
      if (Flow?.hydrate && agencyId) await Flow.hydrate({ agencyId, agencyName: getAgencyDisplayName() });
      initStorage();
      window.addEventListener('farmez:job-flows', () => {
        releaseWorkersNotYetDeployed();
        if (typeof syncRequestsFromFlow === 'function') syncRequestsFromFlow();
        syncRosterFromFlows();
        publishDeployedCrew();
        persistAll();
        renderAll();
      });
      renderWorkerSkillTags([]);
      bindActions();
      window.FarmEZSupportTickets?.mountHelpTicketSection('agencyHelpTicketMount', 'agency');
      notifyApi()?.mountBell({
        recipientType: 'agency',
        getRecipientId: () => resolveAgencyRecipientId(),
        includeNote: agencyNotificationVisible,
        onOpen: (note) => openAgencyNotification(note),
      });
      renderAll();
      window.agencyPortalRefresh = renderAll;
      restoreConfirmationDetail();
      const syncRegistration = () => {
        if (window.farmezAPI?.getAgency) {
          hydrateProfileFromRegistration();
          return;
        }
        let tries = 0;
        const timer = setInterval(() => {
          tries += 1;
          if (window.farmezAPI?.getAgency || tries > 30) {
            clearInterval(timer);
            hydrateProfileFromRegistration();
          }
        }, 150);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncRegistration);
      else syncRegistration();
      } finally {
        hideIdle();
      }
    },
    renderAll,
    refreshJobRequests,
    renderAgencyRequestScreen,
    renderAgencyDeployScreen,
    openAgencyRequestScreen,
    openAgencyDeployScreen,
    closeConfirmationDetail: closeConfirmationScreen,
    isAgencyVerified,
    openAddWorkerModal() {
      if (!isAgencyVerified()) return Swal.fire('Limited', 'Add worker profiles after verification.', 'info');
      openWorkerModal(null);
    },
    openMatchResultsPopup: openAgencyMatchResultsModal,
    openEditWorkerModal: openWorkerModal,
    openNotification: openAgencyNotification,
    setGlobalSearch(q) {
      state.globalSearchQuery = q;
      renderAll();
    },
  };
})();
