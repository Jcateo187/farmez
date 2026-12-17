/**
 * FarmEZ Agency Portal — Offer Submission, Track Progress MVVM Mount & Actions
 * Modular slice extracted from agency/js/portal.js
 */

import { agencyCanDeployFlow, contractUploadPartyLabel, escapeHtml, findWorkerById, flowApi, flowHasCrew, formatDate, formatPesoRate, getAgencyDisplayName, getAgencyId, getFlowRecord, getTabFilter, isAgencyVerified, normalizeGender, notifyApi, persistAll, renderAgencyProfilingPanels, resolveAgencyRecipientId, resolveClientRecipientId, resolveRequestFlow, siteAssignedWorkerIds, state, syncContractsFromRequests, syncRequestsFromFlow, syncRosterFromFlows, workerStatusBucket } from './01-state-sync.js?v=20261217s';
import { askDeleteMessage, clientSentJobPosting, markWorkerProfilesReviewed, openUploadContractPicker, openVerifyPayment, receiptHtml, renderAssignments, renderContracts, renderMessages, renderWorkerPool, snoozeWorkerProfileReminder } from './04-contracts-payments-messages.js?v=20261217s';
import { _set_pendingWorkerNames, addCustomWorkerSkill, availablePoolCount, nextWorkerId, openWorkerModal, pendingWorkerNames, phLocalDigits, phStoredNumber, promptAgencyEsign, promptWorkerStatus, publishEditedWorker, queueWorkerName, refreshOfferTotal, renderAnalytics, renderLocationPicker, renderProfileForm, renderProfileTags, renderWorkerNameChips, renderWorkerSkillTags, revealWorkerPool, saveAgencyProfile, setAgencyProfileEditing } from './05-analytics-workers.js?v=20261217s';
import { applyAgencyExtensionDecision, clampProgress, closeDeployModal, closeRequestDetailModal, closeScaleDetails, confirmDeployWorkers, ensureWorkerTracks, normalizeAttendance, openDeployModal, openJobScaleDetails, openMatchWorkersModal, openWorkerTracking, promptAgencyExtension, promptProposeWorkerCount, promptScheduleMark, promptUploadContract, requestedCrewCap, scoreWorkerCloseness, setTodayAttendance, successPopup, updateDeploySelectionCounter, workerBusyHint } from './03-matching-deployment.js?v=20261217s';
import { closeAgencyMatchResultsModal, confirmAgencyFarmDeployment, confirmOfferWithClient, loadFirebaseAgencyMatches, openAgencyDeployScreen, openAgencyMatchResultsModal, openAgencyRequestScreen, openRequestDetailModal, renderAgencyDeployScreen, renderAgencyNewRequestBanner, renderAgencyRequestScreen, renderClientRequests, renderDashboardContractsPreview, renderDashboardPreview, renderRecentActivity, renderVerificationBanner, switchDeployActiveFarm, toggleDeployWorkerSelection, updateKpis, workerMeetsSkillRequest } from './02-overview-requests.js?v=20261217s';

export function openSubmitOffer(flowId) {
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


export function submitOfferForm(e) {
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


export function markRequestWaiting(id) {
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


export function renderMyConfirmation() {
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


export const placeNameCache = Object.create(null);


export function coordsFromRecord(record) {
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


export function placeLabelSync(record) {
  const text = String(record?.location || '').trim();
  const coords = coordsFromRecord(record);
  if (!coords) return text || '—';
  if (text && !/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(text)) return text;
  const key = `${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}`;
  return placeNameCache[key] || '';
}


export function farmSitesOf(record) {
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


export function farmsLocationHtml(record) {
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


export function locationHtml(record) {
  const text = String(record?.location || '').trim();
  const coords = coordsFromRecord(record);
  if (!coords || (text && !/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(text))) {
    return escapeHtml(text || '—');
  }
  const cached = placeLabelSync(record);
  if (cached) return escapeHtml(cached);
  return `<span data-place-lat="${coords.lat}" data-place-lng="${coords.lng}">Looking up the city…</span>`;
}


export function fillCityLabels(root) {
  (root || document).querySelectorAll('[data-place-lat]').forEach((el) => {
    const lat = el.getAttribute('data-place-lat');
    const lng = el.getAttribute('data-place-lng');
    el.removeAttribute('data-place-lat');
    resolvePlaceName({ latitude: lat, longitude: lng, location: `${lat}, ${lng}` }).then((name) => {
      if (name) el.textContent = name;
    });
  });
}


export async function resolvePlaceName(record) {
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


export function closeConfirmationScreen() {
  const pane = document.getElementById('confirmationDetailPane');
  const list = document.getElementById('confirmationListPane');
  if (pane) pane.hidden = true;
  if (list) list.hidden = false;
}


export function restoreConfirmationDetail() {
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


export function openWorkerReview(flowId) {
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


export function confirmWorkersFromReview() {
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


export function deployFromMatchPane() {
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


export let _trackProgressVM = null;

export let _trackProgressView = null;


export function formatTrackClock12(hhmm) {
  const raw = String(hhmm || '').trim();
  const m = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '—';
  let h = Number(m[1]);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${min} ${ampm}`;
}


export function openTrackProgressWorkerHistory({ flowId, workerId }) {
  const Flow = flowApi();
  const flow = Flow?.getFlowById ? Flow.getFlowById(flowId) : null;
  if (!flow) return;
  const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
  const track = tracks.find((t) => String(t?.workerId || t?.id || '') === String(workerId)) || null;
  const worker = findWorkerById(workerId);
  const name = track?.name || worker?.fullName || workerId || 'Worker';
  const logs = (Array.isArray(track?.dailyLog) ? track.dailyLog : [])
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const rowsHtml = logs.length
    ? logs.map((item) => {
      const att = normalizeAttendance(item.attendance) || 'unmarked';
      const attLabel = att === 'unmarked' ? 'Not marked' : (att.charAt(0).toUpperCase() + att.slice(1));
      const byTag = item.updatedBy === 'client' ? ' <span class="tp-client-tag">Client</span>' : '';
      return `<tr>
          <td><strong>${escapeHtml(item.date || '—')}</strong></td>
          <td><span class="tp-att-pill is-${escapeHtml(att)}">${escapeHtml(attLabel)}</span>${byTag}</td>
          <td>${escapeHtml(formatTrackClock12(item.clockIn))} – ${escapeHtml(formatTrackClock12(item.clockOut))}</td>
          <td><strong>${Number(item.progress) || 0}%</strong></td>
          <td>${escapeHtml(item.note || '—')}</td>
        </tr>`;
    }).join('')
    : '<tr><td colspan="5" style="text-align:center;padding:16px;color:#6f9a7c;">No daily attendance records logged by the client yet.</td></tr>';

  Swal.fire({
    title: `Daily Progress History — ${name}`,
    width: 650,
    confirmButtonText: 'Close',
    confirmButtonColor: '#1f7b3e',
    html: `<div style="text-align:left;font-size:13px;">
      <p style="margin:0 0 10px;color:#547561;">
        <strong>${escapeHtml(flow.jobTitle || 'Job')}</strong> · Client: <strong>${escapeHtml(flow.clientName || 'Client')}</strong>
      </p>
      <div style="max-height:280px;overflow-y:auto;border:1px solid #dcebe0;border-radius:10px;">
        <table class="jobs-table" style="margin:0;font-size:12.5px;">
          <thead>
            <tr><th>Date</th><th>Attendance</th><th>Clock In / Out</th><th>Progress</th><th>Note</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>`,
  });
}


export function getTrackProgressVM() {
  if (_trackProgressVM) return _trackProgressVM;
  const VMClass = window.FarmEZMVVM?.ViewModels?.AgencyTrackProgressViewModel;
  const ViewClass = window.FarmEZMVVM?.Views?.AgencyTrackProgressView;
  if (!VMClass) return null;
  _trackProgressVM = new VMClass();
  if (ViewClass) {
    _trackProgressView = new ViewClass(_trackProgressVM, {
      doc: document,
      onRefresh: () => refreshTrackProgress(),
      onMessageClient: (flowId) => {
        if (flowId) openChatForFlow(flowId);
      },
      onOpenWorkerHistory: (payload) => {
        openTrackProgressWorkerHistory(payload);
      },
    }).mount();
  }
  window.farmezAgencyTrackProgressVM = _trackProgressVM;
  return _trackProgressVM;
}


export function renderTrackProgress() {
  const vm = getTrackProgressVM();
  if (!vm) return;
  const Flow = flowApi();
  if (!Flow?.getFlowsForAgency) return;

  const flows = Flow.getFlowsForAgency(getAgencyDisplayName(), getAgencyId()) || [];
  const deployedFlows = flows.filter((flow) => {
    const ids = Array.isArray(flow?.deployment?.workerIds) ? flow.deployment.workerIds : [];
    const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
    const st = String(flow?.flowStatus || '');
    return ids.length > 0 || tracks.length > 0 || [
      'workers_deployed',
      'job_in_progress',
      'extension_pending',
      'job_completed',
      'rated_archived',
    ].includes(st);
  });

  const jobs = deployedFlows.map((flow) => {
    const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
    const ids = Array.isArray(flow?.deployment?.workerIds) ? flow.deployment.workerIds : [];
    const byId = new Map();

    tracks.forEach((row) => {
      const wid = String(row?.workerId || row?.id || '');
      if (!wid) return;
      const roster = findWorkerById(wid);
      byId.set(wid, {
        id: wid,
        name: row.name || roster?.fullName || wid,
        gender: roster?.gender || row.gender || '',
        farmName: row.siteName || row.place || (Array.isArray(flow.farmSites) && flow.farmSites[0]?.name) || flow.location || '',
        location: row.place || flow.location || '',
        skills: Array.isArray(roster?.skills) ? roster.skills.join(', ') : '',
        progress: clampProgress(row.progress),
        dailyLog: Array.isArray(row.dailyLog) ? row.dailyLog : [],
        trackAttendance: row.attendance || '',
        trackAttendanceDate: row.attendanceDate || '',
        clockIn: row.clockIn || '',
        clockOut: row.clockOut || '',
        note: row.note || '',
      });
    });

    ids.forEach((rawId) => {
      const wid = String(rawId || '');
      if (!wid || byId.has(wid)) return;
      const roster = findWorkerById(wid);
      byId.set(wid, {
        id: wid,
        name: roster?.fullName || wid,
        gender: roster?.gender || '',
        farmName: (Array.isArray(flow.farmSites) && flow.farmSites[0]?.name) || flow.location || '',
        location: flow.location || '',
        skills: Array.isArray(roster?.skills) ? roster.skills.join(', ') : '',
        progress: clampProgress(roster?.deployment?.progress),
        dailyLog: Array.isArray(roster?.deployment?.dailyLog) ? roster.deployment.dailyLog : [],
        trackAttendance: roster?.workAttendance?.mark || '',
        trackAttendanceDate: roster?.workAttendance?.date || '',
        clockIn: '',
        clockOut: '',
        note: '',
      });
    });

    const statusLabel = Flow.getAgencyLabel ? Flow.getAgencyLabel(flow.flowStatus) : (flow.flowStatus || '');
    return {
      flowId: String(flow.id || ''),
      jobId: String(flow.jobId || ''),
      jobTitle: flow.jobTitle || 'Deployed Job',
      clientId: String(flow.clientId || ''),
      clientName: flow.clientName || 'Client',
      location: flow.location || '',
      statusLabel,
      startDate: flow.startDate || flow.deployment?.startDate || '',
      endDate: flow.endDate || flow.deployment?.endDate || '',
      sortDate: flow.updatedAt || flow.updated_at || flow.createdAt || flow.startDate || '',
      workers: [...byId.values()],
    };
  });

  vm.setJobs(jobs);
}


export async function refreshTrackProgress() {
  const Flow = flowApi();
  if (Flow && typeof Flow.hydrate === 'function') {
    await Flow.hydrate({ agencyId: getAgencyId(), agencyName: getAgencyDisplayName() }).catch(() => { });
  }
  syncRosterFromFlows();
  renderTrackProgress();
}


export function renderAll() {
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
  renderTrackProgress();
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


export function approveRequest(id) {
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


export function promptAgencyEndArrangement(flowId) {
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


export function declineRequest(id) {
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


export function openChatForFlow(flowId) {
  const flow = resolveRequestFlow(flowId, true);
  if (!flow) return Swal.fire('No chat', 'Could not open chat for this request.', 'info');
  state.activeChatFlowId = flow.id;
  if (window.agencyPortalShowView) window.agencyPortalShowView('messages');
  renderMessages();
}


export function bindActions() {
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
    const gender = normalizeGender(document.getElementById('workerGender')?.value);
    const editId = document.getElementById('editingWorkerId')?.value;
    if (!fullName) return Swal.fire('Required', 'Enter this worker’s full name.', 'warning');
    if (!gender) return Swal.fire('Required', 'Select this worker’s gender.', 'warning');
    const street = document.getElementById('workerStreet')?.value?.trim() || '';
    const city = document.getElementById('workerCity')?.value?.trim() || '';
    const province = document.getElementById('workerProvince')?.value?.trim() || '';
    if (!street || !city || !province) return Swal.fire('Required', 'Enter street, city, and province.', 'warning');
    const dailyRate = Number(document.getElementById('workerDailyRate')?.value);
    if (!Number.isFinite(dailyRate) || dailyRate <= 0) return Swal.fire('Daily rate', 'Enter this worker’s daily rate.', 'warning');
    const shared = {
      gender,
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
    _set_pendingWorkerNames([]);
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


export function getMonthlyRequestCounts(months = 12) {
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


export function applyRequestLookback(preset) {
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
