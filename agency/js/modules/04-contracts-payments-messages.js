/**
 * FarmEZ Agency Portal — Worker Reminders, Contracts, Payment Verification & Chat
 * Modular slice extracted from agency/js/portal.js
 */

import { applyTabFilters, chatStamp, contractUploadPartyLabel, escapeHtml, flowApi, formatDate, formatDateTime, genderBadgeHtml, getAgencyDisplayName, getAgencyId, getFlowRecord, getTabFilter, isAgencyVerified, isInactiveContract, mountTabFilters, nameInitials, normalizeWorkerRecord, notifyApi, persistAll, previewText, releaseWorkersNotYetDeployed, resolveAgencyRecipientId, resolveRequestFlow, shortRequestCode, state, statusClass, syncRequestsFromFlow, syncRosterFromFlows, workerIsOnDeployedJob, workerStatusBucket } from './01-state-sync.js?v=20261217s';
import { deploymentWindow, promptUploadContract, successPopup, workStatusPanel, workerMatchesWorkDates, yearCountLabel } from './03-matching-deployment.js?v=20261217s';
import { phDisplayNumber } from './05-analytics-workers.js?v=20261217s';
import { renderAll } from './06-offers-track-progress.js?v=20261217s';
import { openRequestDetailModal } from './02-overview-requests.js?v=20261217s';

export const WORKER_PROFILE_REVIEW_DAYS = 14;

export const WORKER_PROFILE_SNOOZE_DAYS = 3;


export function workerProfileReviewKey() {
  return `farmez_worker_profile_review_${getAgencyId() || 'agency'}`;
}


export function readWorkerProfileReviewState() {
  try {
    return JSON.parse(localStorage.getItem(workerProfileReviewKey()) || '{}') || {};
  } catch (e) {
    return {};
  }
}


export function writeWorkerProfileReviewState(next) {
  try {
    localStorage.setItem(workerProfileReviewKey(), JSON.stringify(next || {}));
  } catch (e) { /* ignore */ }
}


export function workerStatusCounts(workers) {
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


export function paintWorkerPoolStats(workers) {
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


export function workerProfileReviewDue(stateData) {
  const now = Date.now();
  const snoozeUntil = Date.parse(stateData?.snoozeUntil || '');
  if (Number.isFinite(snoozeUntil) && snoozeUntil > now) return false;
  const lastReviewed = Date.parse(stateData?.lastReviewedAt || '');
  if (!Number.isFinite(lastReviewed)) return true;
  const elapsedDays = (now - lastReviewed) / 86400000;
  return elapsedDays >= WORKER_PROFILE_REVIEW_DAYS;
}


export function paintWorkerProfileReminder() {
  const banner = document.getElementById('workerProfileReminder');
  if (!banner) return;
  const due = workerProfileReviewDue(readWorkerProfileReviewState());
  banner.hidden = !due || !(state.workers || []).length;
}


export function pushWorkerProfileReviewNotification(force) {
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


export function markWorkerProfilesReviewed() {
  const review = readWorkerProfileReviewState();
  writeWorkerProfileReviewState({
    ...review,
    lastReviewedAt: new Date().toISOString(),
    snoozeUntil: null,
  });
  paintWorkerProfileReminder();
  successPopup('Profiles marked reviewed', 'Thanks. FarmEZ will remind you again in about two weeks so matching stays accurate.');
}


export function snoozeWorkerProfileReminder() {
  const review = readWorkerProfileReviewState();
  const until = new Date(Date.now() + WORKER_PROFILE_SNOOZE_DAYS * 86400000).toISOString();
  writeWorkerProfileReviewState({
    ...review,
    snoozeUntil: until,
  });
  paintWorkerProfileReminder();
}


export function renderWorkerPool() {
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
      <td>${genderBadgeHtml(w.gender)}</td>
      <td class="worker-phone">${escapeHtml(phDisplayNumber(w.contact))}</td>
      <td>${escapeHtml((w.skills || []).slice(0, 3).join(', '))}${(w.skills || []).length > 3 ? '…' : ''}</td>
      <td>${yearCountLabel(w.experience)}</td>
      <td class="pool-status"><span class="pool-status-stack"><span class="status-badge ${statusClass(w.status)}">${escapeHtml(w.status)}</span>${(w.status === 'Unavailable' || w.status === 'Inactive') && w.unavailableReason ? `<span class="pool-status-reason">${escapeHtml(w.unavailableReason)}</span>` : ''}</span></td>
      <td>${depHtml}</td>
    </tr>
    <tr class="worker-status-space">
      <td colspan="8">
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
  }).join('') || `<tr><td colspan="8" class="empty-cell">${emptyMsg}</td></tr>`;
}


export function renderAssignments() {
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


export function pendingContractRows() {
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


export function contractUploadTargets() {
  const Flow = flowApi();
  if (!Flow) return [];
  return state.requests.filter((r) => {
    const flow = resolveRequestFlow(r.flowId || r.id, false);
    if (!flow || !Flow.contractUploadAllowed(flow)) return false;
    return !flow.contract || flow.contract.status === 'Revision Requested' || flow.flowStatus === Flow.FLOW.REVISION_REQUESTED;
  });
}


export function openUploadContractPicker() {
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


export function contractIcon(action, icon, label, attrs, extraClass) {
  return `<button type="button" class="btn-outline-sm btn-icon${extraClass ? ' ' + extraClass : ''}" data-action="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${attrs || ''}><i class="fas ${icon}" aria-hidden="true"></i></button>`;
}


export function renderContracts() {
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


export function paymentStatusLabel(status) {
  if (status === 'paid') return 'Verified & released';
  if (status === 'confirmed') return 'Verified';
  if (status === 'awaiting_agency') return 'Proof submitted — verify';
  if (status === 'summary') return 'Awaiting client payment';
  return 'Awaiting farm owner';
}


export function renderPaymentHistory() {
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


export function renderProofAttachment(proofObj, maxHeight = 180) {
  const src = String(proofObj?.fileData || '').trim();
  const mime = String(proofObj?.mimeType || '').toLowerCase();
  const name = String(proofObj?.fileName || '').trim();
  const isImg = src.startsWith('data:image/')
    || (/^https?:\/\//i.test(src) && (mime.startsWith('image/') || /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(src) || /\.(jpe?g|png|webp|gif)$/i.test(name)));
  if (isImg) {
    return `<img src="${src}" alt="Proof" style="max-width:100%;max-height:${maxHeight}px;border-radius:8px;margin-top:8px;">`;
  }
  if (/^https?:\/\//i.test(src)) {
    return `<p style="margin:8px 0 0;font-size:13px;"><a href="${src}" target="_blank" rel="noopener noreferrer">Open proof file (${escapeHtml(name || 'attachment')})</a></p>`;
  }
  if (name) {
    return `<p style="margin:8px 0 0;font-size:13px;">Proof: ${escapeHtml(name)}</p>`;
  }
  return '';
}


export function receiptHtml(flow) {
  const settlement = flow?.settlement || {};
  const receipt = settlement.receipt || {};
  const agencyNet = settlement.agencyNet ?? settlement.wages ?? 0;
  const platformShare = settlement.platformShare ?? settlement.fee ?? 0;
  const proof = renderProofAttachment(settlement.proof, 180);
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


export function openVerifyPayment(flowId) {
  const Flow = flowApi();
  const flow = resolveRequestFlow(flowId, true);
  if (!flow || !Flow) return Swal.fire('Error', 'Could not find this request.', 'warning');
  const settlement = flow.settlement;
  if (!settlement || settlement.status !== 'awaiting_agency') {
    return Swal.fire('Not ready', 'The farm owner has not submitted payment proof yet.', 'info');
  }
  const agencyNet = settlement.agencyNet ?? settlement.wages ?? 0;
  const platformShare = settlement.platformShare ?? settlement.fee ?? 0;
  const proof = renderProofAttachment(settlement.proof, 220)
    || '<p style="text-align:left;color:#b45309;">No image attached — check the reference number carefully.</p>';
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


export function askDeleteMessage(flowId) {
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


export function messageReadKey() {
  return `farmez_agency_${getAgencyId() || 'session'}_message_reads`;
}


export function loadMessageReads() {
  try { return JSON.parse(localStorage.getItem(messageReadKey()) || '{}'); } catch (e) { return {}; }
}


export function latestIncomingTime(messages, selfSender) {
  let latest = 0;
  (messages || []).forEach((message) => {
    if (!message || message.sender === selfSender || message.sender === 'system') return;
    const time = Date.parse(message.time || '') || 0;
    if (time > latest) latest = time;
  });
  return latest;
}


export function conversationUnread(id, messages, selfSender) {
  const latest = latestIncomingTime(messages, selfSender);
  if (!latest) return false;
  return latest > Number(loadMessageReads()[id] || 0);
}


export function ensureReadBaseline(entries) {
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


export function markConversationRead(id, messages) {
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


export function messagesPaneOpen() {
  const view = document.getElementById('messagesView');
  return !!view && view.style.display !== 'none';
}


export function latestMessageTime(flow) {
  let latest = Date.parse(flow?.updatedAt || '') || 0;
  (flow?.messages || []).forEach((message) => {
    const time = Date.parse(message && message.time) || 0;
    if (time > latest) latest = time;
  });
  return latest;
}


export function renderMessages() {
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


export function clientSentJobPosting(flow) {
  if (!flow || flow.offerSource === 'conversation') return false;
  if (flow.offer?.fromJobPosting) return true;
  const text = (flow.messages || []).map((message) => String(message?.text || '')).join('\n');
  if (/job request submitted/i.test(text)) return true;
  return !!(flow.jobId && flow.jobTitle && (Number(flow.workersNeeded) > 0 || Number(flow.hourlyRate) > 0));
}


export function canSubmitOfferFromChat(flow) {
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


export function collectWorkerLogEntries(worker) {
  const logs = []
    .concat(Array.isArray(worker?.deployment?.dailyLog) ? worker.deployment.dailyLog : [])
    .concat(Array.isArray(worker?.dailyLog) ? worker.dailyLog : []);
  return logs.filter((entry) => entry && entry.date);
}


export function agencyStoredRatings() {
  try {
    const raw = JSON.parse(localStorage.getItem('farmez_agency_ratings') || '[]');
    const id = String(getAgencyId() || '');
    const displayName = String(getAgencyDisplayName() || '');
    let merged = [];
    if (Array.isArray(raw)) {
      merged = raw.filter((row) => row && (
        (id && String(row.agencyId || '') === id)
        || (displayName && String(row.agencyName || '') === displayName)
      ));
    } else if (raw && typeof raw === 'object') {
      const byId = Array.isArray(raw[id]) ? raw[id] : [];
      const byName = Object.values(raw).flat().filter((row) => row && displayName && String(row.agencyName || '') === displayName);
      merged = byId.concat(byName);
    }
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


export function computeWorkforceAnalytics(range) {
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
