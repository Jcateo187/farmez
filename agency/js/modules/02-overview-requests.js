/**
 * FarmEZ Agency Portal — Overview Dashboard, Incoming Requests & Request Workspace
 * Modular slice extracted from agency/js/portal.js
 */

import { agencyCanDeployFlow, applyTabFilters, escapeHtml, findWorkerById, flowApi, flowHasCrew, flowHasNotarizedContract, formatClock, formatDate, formatDateTime, formatPesoRate, getAgencyDisplayName, getAgencyId, getVerificationLabel, isAgencyVerified, mountTabFilters, notifyApi, persistAll, remainingFarmsToDeploy, resolveClientRecipientId, resolveRequestFlow, shortRequestCode, siteAssignedWorkerIds, state, statusClass, syncRequestsFromFlow, workerStatusBucket } from './01-state-sync.js?v=20261217s';
import { clampProgress, closeRequestDetailModal, collectWorkerConflicts, formatConflictList, openDeployModal, paintDeploymentSummary, parseDayKey, requestedCrewCap, scoreWorkerCloseness, successPopup, workerBusyHint } from './03-matching-deployment.js?v=20261217s';
import { contractIcon } from './04-contracts-payments-messages.js?v=20261217s';
import { confirmWorkersFromReview, farmSitesOf, fillCityLabels, locationHtml, openSubmitOffer, renderAll } from './06-offers-track-progress.js?v=20261217s';
import { publishEditedWorker } from './05-analytics-workers.js?v=20261217s';

export let _agencyRequestsVM = null;

export let _agencyRequestsView = null;


export function getAgencyRequestsVM() {
  if (_agencyRequestsVM) return _agencyRequestsVM;
  const VMClass = window.FarmEZMVVM?.ViewModels?.AgencyRequestsViewModel;
  const ViewClass = window.FarmEZMVVM?.Views?.AgencyRequestsView;
  if (!VMClass) return null;
  _agencyRequestsVM = new VMClass({
    agencyId: getAgencyId() || '',
    agencyName: getAgencyDisplayName() || '',
  });
  if (ViewClass) {
    _agencyRequestsView = new ViewClass(_agencyRequestsVM, document).mount();
  }
  window.farmezAgencyRequestsVM = _agencyRequestsVM;
  return _agencyRequestsVM;
}


export async function loadFirebaseAgencyMatches() {
  const list = document.getElementById('agencyFirebaseMatches');
  if (!list) return;

  const agencyId = getAgencyId();
  if (!agencyId || typeof farmezAPI === 'undefined' || typeof farmezAPI.getMatchesForAgency !== 'function') {
    list.innerHTML = '<li><span>Connect Firebase &amp; Supabase to load ranked client job matches.</span></li>';
    return;
  }

  try {
    const vm = getAgencyRequestsVM();
    let enriched = [];
    if (vm) {
      enriched = await vm.loadMatches(agencyId, 5);
    } else {
      const matches = await farmezAPI.getMatchesForAgency(agencyId);
      const top = (matches || [])
        .slice()
        .sort((a, b) => (b.compatibility_score || b.score || 0) - (a.compatibility_score || a.score || 0))
        .slice(0, 5);
      enriched = await Promise.all(top.map(async (m) => {
        let req = null;
        try {
          if (farmezAPI.getLaborRequest) req = await farmezAPI.getLaborRequest(m.labor_request_id);
        } catch (e) { /* ignore */ }
        const score = Math.round(((m.compatibility_score ?? m.score) || 0) * ((m.compatibility_score ?? m.score) <= 1 ? 100 : 1));
        return { match: m, req, score, title: req?.title || m.labor_request_id };
      }));
    }

    if (!enriched.length) {
      list.innerHTML = '<li><span>No ranked client jobs yet. Matches appear after clients post requests.</span></li>';
      return;
    }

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


export function closeAgencyMatchResultsModal() {
  const modal = document.getElementById('agencyMatchResultsModal');
  if (modal) modal.style.display = 'none';
}


export async function openAgencyMatchResultsModal(focusRequestId) {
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


export function updateKpis() {
  syncRequestsFromFlow();
  const skel = window.FarmEZSkeleton;
  const set = (id, v) => {
    if (skel?.setValue) skel.setValue(id, v);
    else {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    }
  };
  if (state.flowsLoading && !state.requests.length) {
    if (skel?.setKpiLoading) skel.setKpiLoading(['kpiPendingRequests', 'kpiActiveAssignments', 'kpiContractsAction']);
  } else {
    const pending = state.requests.filter((r) => ['New Request', 'Under Review'].includes(r.status)).length;
    const activeAsg = state.assignments.filter((a) => ['Assigned', 'In Progress', 'Pending Assignment', 'Deployed'].includes(a.status)).length;
    const contractsAction = state.contracts.filter((c) => ['Pending Upload', 'Revision Requested', 'Pending Client Review'].includes(c.status) || !c.fileName).length;
    set('kpiPendingRequests', pending);
    set('kpiActiveAssignments', activeAsg);
    set('kpiContractsAction', contractsAction);
  }
  if (state.initialLoading && !state.workers.length) {
    if (skel?.setKpiLoading) skel.setKpiLoading(['kpiAvailableWorkers']);
  } else {
    const available = state.workers.filter((w) => w.status === 'Available').length;
    set('kpiAvailableWorkers', available);
  }
  const completed = state.requests.filter((r) => r.status === 'Completed' || r.flowStatus === flowApi()?.FLOW.JOB_COMPLETED).length;
  paintDeploymentSummary();
  const extraCompleted = document.getElementById('kpiCompletedJobs');
  const extraWorkers = document.getElementById('kpiWorkerProfiles');
  if (extraCompleted) extraCompleted.textContent = completed;
  if (extraWorkers) extraWorkers.textContent = state.workers.length;
}


export function renderVerificationBanner() {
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


export function renderRecentActivity() {
  const el = document.getElementById('recentActivityList');
  if (!el) return;
  if (state.flowsLoading && !state.requests.length && !state.assignments.length) {
    el.innerHTML = window.FarmEZSkeleton?.listItemsHtml(3, 'li') || '';
    return;
  }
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


export function renderDashboardContractsPreview() {
  const tbody = document.getElementById('dashboardContractsPreview');
  if (!tbody) return;
  if (state.flowsLoading && !state.contracts.length) {
    tbody.innerHTML = window.FarmEZSkeleton?.tableRowsHtml(5, 2) || '';
    return;
  }
  const pending = state.contracts.filter((c) => !c.fileName || ['Pending Upload', 'Pending Client Review', 'Revision Requested'].includes(c.status)).slice(0, 4);
  const rowsHtml = pending.map((c) => `
      <tr>
        <td>${escapeHtml(c.jobTitle)}</td>
        <td>${escapeHtml(c.clientName)}</td>
        <td><span class="status-badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
        <td>${formatDate(c.uploadedDate)}</td>
        <td>${contractIcon('view-contract', 'fa-eye', 'View', `data-id="${c.id}"`)}</td>
      </tr>`);
  const emptyHtml = '<tr><td colspan="5" class="empty-cell">No contracts needing action.</td></tr>';
  if (window.FarmEZLoadQueue?.renderRowsOneByOne) {
    window.FarmEZLoadQueue.renderRowsOneByOne(tbody, rowsHtml, { cols: 5, stepMs: 42, maxStagger: 4, emptyHtml });
  } else {
    tbody.innerHTML = rowsHtml.length ? rowsHtml.join('') : emptyHtml;
  }
}


export function renderDashboardPreview() {
  const tbody = document.getElementById('dashboardRequestsPreview');
  if (!tbody) return;
  if (state.flowsLoading && !state.requests.length) {
    tbody.innerHTML = window.FarmEZSkeleton?.tableRowsHtml(4, 3) || '';
    return;
  }
  const rows = state.requests.slice(0, 4);
  const rowsHtml = rows.map((r) => `
    <tr class="confirm-row" role="button" tabindex="0" data-action="view-request" data-id="${escapeHtml(r.flowId || r.id)}">
    <td>${escapeHtml(r.clientName)}</td><td>${escapeHtml(r.jobTitle)}</td><td>${r.workersNeeded}</td>
    <td><span class="status-badge ${statusClass(r.status)}">${escapeHtml(r.status)}</span></td></tr>`);
  const emptyHtml = '<tr><td colspan="4" class="empty-note">No client requests yet.</td></tr>';
  if (window.FarmEZLoadQueue?.renderRowsOneByOne) {
    window.FarmEZLoadQueue.renderRowsOneByOne(tbody, rowsHtml, { cols: 4, stepMs: 45, maxStagger: 4, emptyHtml });
  } else {
    tbody.innerHTML = rowsHtml.length ? rowsHtml.join('') : emptyHtml;
  }
}


export function requestFlowStatus(record) {
  const Flow = flowApi();
  const flow = Flow?.getFlowById(record?.flowId || record?.id);
  return flow?.flowStatus || record?.flowStatus || (Flow ? Flow.legacyAgencyStatusToFlow(record?.status) : '');
}


export function jobPostingActions(record) {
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


export function confirmOfferWithClient(flowId) {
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


export const PAGE_SIZE_DEFAULT = 10;


export function renderPaginationBar(containerId, { page, pageSize, total, onPage }) {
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


export function isIncomingNewRequestRow(r) {
  const Flow = flowApi();
  const F = Flow?.FLOW;
  const flow = resolveRequestFlow(r?.flowId || r?.id, false);
  const fs = flow?.flowStatus || r?.flowStatus;
  return fs === F?.REQUEST_SENT || fs === F?.WAITING || r?.status === 'New Request';
}


export function updateRequestFilterTabCounts() {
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


export function renderClientRequests() {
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


export function renderAgencyNewRequestBanner() {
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


export function inclusiveJobDays(start, end) {
  const s = parseDayKey(start);
  const e = parseDayKey(end);
  if (!s || !e || e < s) return 1;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}


export const requestHydrationInFlight = new Set();

export let lastJobRequestsRefreshAt = 0;


export function normalizeFetchedFarmSites(rawList, fallbackLocation, fallbackWorkers) {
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


export async function waitForFarmezApi(maxWaitMs = 3000) {
  if (window.farmezAPI) return window.farmezAPI;
  const start = Date.now();
  while (!window.farmezAPI && Date.now() - start < maxWaitMs) {
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  return window.farmezAPI || null;
}


export async function hydrateRequestDetailsFromDb(flowId) {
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


export async function refreshJobRequests(opts) {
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


export function openAgencyRequestScreen(flowId, opts) {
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


export function renderAgencyRequestScreen() {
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


export function openAgencyDeployScreen(flowId, siteId, opts) {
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


export function switchDeployActiveFarm(nextSiteId) {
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


export function personInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'WK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}


export function renderAgencyDeployScreen() {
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


export function toggleDeployWorkerSelection(workerId) {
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


export function confirmAgencyFarmDeployment() {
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


export function openRequestDetailModal(flowId, opts) {
  openAgencyRequestScreen(flowId, opts);
}


export function requestSkillNames(record) {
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


export function workerSkillNames(worker) {
  const raw = [].concat(worker?.skills || [], worker?.skill_tags || [], worker?.workTypes || [], worker?.jobTypes || []);
  return window.FarmEZLaborTypes?.skillList ? window.FarmEZLaborTypes.skillList(raw) : raw.map((skill) => String(skill || '').trim()).filter(Boolean);
}


export function workerMeetsSkillRequest(worker, record) {
  const needed = requestSkillNames(record);
  if (!needed.length) return true;
  if (window.FarmEZLaborTypes?.skillsOverlap) return window.FarmEZLaborTypes.skillsOverlap(workerSkillNames(worker), needed);
  const have = workerSkillNames(worker).map((skill) => skill.toLowerCase());
  return needed.some((skill) => have.includes(String(skill).toLowerCase()));
}
