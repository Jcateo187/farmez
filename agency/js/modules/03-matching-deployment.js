/**
 * FarmEZ Agency Portal — Worker Matching, Schedule Conflicts, Deployment & Tracking
 * Modular slice extracted from agency/js/portal.js
 */

import { escapeHtml, findWorkerById, flowApi, flowCrewIsActive, flowHasCrew, flowHasNotarizedContract, flowIsCompleted, flowIsDeployed, formatClock, formatDate, formatPesoRate, getAgencyDisplayName, getAgencyId, isAgencyVerified, notifyApi, persistAll, remainingFarmsToDeploy, resolveAgencyRecipientId, resolveClientRecipientId, resolveRequestFlow, shortRequestCode, state, syncContractsFromRequests, syncRequestsFromFlow, workerStatusBucket } from './01-state-sync.js?v=20261217s';
import { openAgencyDeployScreen, openAgencyRequestScreen, openRequestDetailModal, requestSkillNames, workerMeetsSkillRequest, workerSkillNames } from './02-overview-requests.js?v=20261217s';
import { farmSitesOf, farmsLocationHtml, renderAll } from './06-offers-track-progress.js?v=20261217s';
import { publishEditedWorker } from './05-analytics-workers.js?v=20261217s';

export function workerMatchesRequest(worker, record) {
  if (workerStatusBucket(worker) !== 'Available') return false;
  const otherJob = worker?.deployment?.flowId && String(worker.deployment.flowId) !== String(record?.flowId || record?.id || '');
  if (otherJob) return false;
  return workerMeetsSkillRequest(worker, record);
}


export function scaleLabelClass(label) {
  const text = String(label || '').toLowerCase();
  if (/none|not listed|not set|not enough|no minimum/.test(text)) return 'is-none';
  if (text === 'low') return 'is-low';
  return '';
}


export function scaleOpenButton(action, attrs, title, summary, aside) {
  return `<button type="button" class="scale-open" data-action="${action}" ${attrs}>
    <span class="scale-open-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(summary)}</small></span>
    <em>${escapeHtml(aside)}</em>
  </button>`;
}


export function openScaleDetails(kicker, title, lead, cards) {
  const modal = document.getElementById('scaleDetailsModal');
  const kickerEl = document.getElementById('scaleDetailsKicker');
  const titleEl = document.getElementById('scaleDetailsTitle');
  const leadEl = document.getElementById('scaleDetailsLead');
  const body = document.getElementById('scaleDetailsBody');
  const pillEl = document.getElementById('scaleOverallPill');
  const trackEl = document.getElementById('scaleOverallTrack');
  const fillEl = document.getElementById('scaleOverallFill');
  if (!modal || !body) return;
  if (kickerEl) kickerEl.textContent = kicker;
  if (titleEl) titleEl.textContent = title;
  if (leadEl) leadEl.textContent = lead;
  if (pillEl) pillEl.hidden = true;
  if (trackEl && fillEl) trackEl.hidden = true;

  body.innerHTML = (cards || []).map((card) => {
    const pctMatch = String(card.value || '').match(/(\d{1,3})%/);
    const pctVal = pctMatch ? Math.max(0, Math.min(100, Number(pctMatch[1]))) : null;
    const toneClass = scaleLabelClass(card.label);
    return `
    <article class="scale-detail-card">
      <div class="scale-detail-top">
        <h3>${escapeHtml(card.name)}</h3>
        <span class="scale-detail-label ${toneClass}">${escapeHtml(card.label)}</span>
      </div>
      <div class="scale-detail-score-row">
        <p class="scale-detail-value">${escapeHtml(card.value)}</p>
        ${card.meta ? `<span class="scale-detail-meta">${escapeHtml(card.meta)}</span>` : ''}
      </div>
      ${pctVal != null ? `<div class="scale-factor-track" aria-hidden="true"><span class="scale-factor-fill ${toneClass}" style="width:${pctVal}%"></span></div>` : ''}
      ${card.note ? `<p class="scale-detail-note">${escapeHtml(card.note)}</p>` : ''}
    </article>`;
  }).join('');
  modal.style.display = 'flex';
  document.getElementById('closeScaleDetailsBtn')?.focus?.();
}


export function closeScaleDetails() {
  const modal = document.getElementById('scaleDetailsModal');
  if (modal) modal.style.display = 'none';
}


export function jobScaleCards(record) {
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


export function openJobScaleDetails(record) {
  if (!record) return;
  openScaleDetails(
    'Job scales',
    record.jobTitle || 'This request',
    'Each part of the request is listed on its own so you can read the work, skills, pay, and experience.',
    jobScaleCards(record)
  );
}


export function matchingWorkersHtml(record) {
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


export function requestedCrewCap(flow) {
  const count = Number(flow?.workersNeeded);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
}


export function activeAssignedCount(flow) {
  const ids = (flow?.deployment?.workerIds || []).map(String).filter(Boolean);
  const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
  return ids.filter((id) => {
    const track = tracks.find((row) => String(row.workerId) === String(id));
    return String(track?.status || '').toLowerCase() !== 'unavailable';
  }).length;
}


export function jobOnCrew(flow, record) {
  if (!flowHasCrew(flow)) return false;
  const status = String(flow?.flowStatus || record?.flowStatus || '');
  if (['workers_deployed', 'job_in_progress', 'extension_pending', 'job_completed'].includes(status)) return true;
  return /workers deployed|job in progress|completed/i.test(String(record?.status || ''));
}


export function dateInputValue(value) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}


export function jobProgressHtml(flow, record) {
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


export function addWorkerPickerHtml(flow) {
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


export function closeRequestDetailModal(opts) {
  const modal = document.getElementById('requestDetailModal');
  if (modal) modal.style.display = 'none';
  if (opts?.clearActive) state.activeDetailFlowId = null;
  state.workerPickMode = null;
}


export function workerLabel(id) {
  const w = state.workers.find((x) => x.id === id);
  return w ? w.fullName : id;
}


export function assignmentScheduleConflicts(workerIds, startDate, endDate, exceptRequestId) {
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


export function collectWorkerConflicts(workerIds, startDate, endDate, exceptFlow) {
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


export function formatConflictList(hits) {
  return hits.map((h) => `${workerLabel(h.workerId)} is already booked for “${h.otherJobTitle}” (${h.otherClient})`).join('\n');
}


export function jobWindowForFlow(flow) {
  const start = flow.deployment?.startDate || flow.startDate || flow.dateNeeded;
  let end = flow.deployment?.endDate || flow.endDate;
  if (!end && start) {
    const d = new Date(start);
    d.setDate(d.getDate() + (flow.durationWeeks || 1) * 7);
    end = d.toISOString().slice(0, 10);
  }
  return { start, end: end || start };
}


export function workerBusyHint(worker, flow) {
  const { start, end } = jobWindowForFlow(flow);
  const hits = collectWorkerConflicts([worker.id], start, end, flow);
  if (!hits.length) return '';
  return `Busy: ${hits[0].otherJobTitle} for ${hits[0].otherClient}`;
}


export function promptProposeWorkerCount(flowId) {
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


export function sendAgencyExtension(flow, payload) {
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


export function promptAgencyExtension(flowId) {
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


export function applyAgencyExtensionDecision(flowId, accept) {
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


export function openDeployModal(flowId, siteId) {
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


export function openMatchWorkersModal(requestId) {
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


export function updateDeploySelectionCounter(required, selected) {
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


export function scoreWorkerCloseness(flow, worker) {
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


export function deployWorkerChoicesHtml(flow) {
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


export function closeDeployModal() {
  const modal = document.getElementById('deployWorkersModal');
  if (modal) modal.style.display = 'none';
  state.activeDeployFlowId = null;
  state.workerPickMode = null;
  state.selectedWorkerIds = [];
}


export const FIELD_TRACK_STATUSES = ['Scheduled', 'On site', 'Delayed', 'Finished'];


export function successPopup(title, text) {
  return Swal.fire({
    title,
    text,
    iconHtml: '<i class="fas fa-check"></i>',
    customClass: { icon: 'worker-created-mark' },
    confirmButtonText: 'OK',
    confirmButtonColor: '#1f7b3e',
  });
}


export function parseDayKey(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}


export function harvestPace(start, end, onDate) {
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


export function datesBetween(from, to) {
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


export function dailyLogForWorker(worker) {
  const own = worker?.deployment?.dailyLog;
  if (Array.isArray(own) && own.length) return own;
  const flow = worker?.deployment?.flowId ? resolveRequestFlow(worker.deployment.flowId, false) : null;
  const row = (flow?.deployment?.workerTracks || []).find((item) => String(item.workerId) === String(worker.id));
  return Array.isArray(row?.dailyLog) ? row.dailyLog : [];
}


export function deploymentWindow(worker) {
  const dep = worker?.deployment || {};
  const flow = dep.flowId ? resolveRequestFlow(dep.flowId, false) : null;
  const request = (state.requests || []).find((row) => String(row.flowId || row.id) === String(dep.flowId || ''));
  const assignment = (state.assignments || []).find((row) => String(row.requestId) === String(dep.flowId || '') || (row.workerIds || []).some((id) => String(id) === String(worker?.id || '')));
  return {
    startDate: dep.startDate || flow?.deployment?.startDate || flow?.startDate || flow?.dateNeeded || request?.startDate || request?.dateNeeded || assignment?.startDate || '',
    endDate: dep.endDate || flow?.deployment?.endDate || flow?.endDate || request?.endDate || assignment?.endDate || '',
  };
}


export function dayKey(value) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}


export function harvestLookupBlock(worker) {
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


export function localDateKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}


export function formatDayKey(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return formatDate(value);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}


export function clampProgress(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, number));
}


export function latestDaily(row) {
  const log = Array.isArray(row?.dailyLog) ? row.dailyLog : [];
  return log.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
}


export function upsertDailyLog(existing, entry) {
  const list = Array.isArray(existing) ? existing.map((item) => ({ ...item })) : [];
  const index = list.findIndex((item) => item.date === entry.date);
  if (index >= 0) list[index] = { ...list[index], ...entry };
  else list.push(entry);
  return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}


export function round1(value) {
  const number = Math.round(Number(value) * 10) / 10;
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}


export function normalizeAttendance(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'present') return 'present';
  if (raw === 'absent') return 'absent';
  if (raw === 'late') return 'late';
  return '';
}


export function attendanceLabel(mark) {
  if (mark === 'present') return 'Present';
  if (mark === 'absent') return 'Absent';
  if (mark === 'late') return 'Late';
  return '';
}


export function trackLooksUnavailable(track) {
  const blob = `${track?.availability || ''} ${track?.status || ''} ${track?.unavailableReason || ''}`.toLowerCase();
  return /unavailable|called away|called-away/.test(blob);
}


export function trackLooksCompleted(track) {
  const status = String(track?.status || '').toLowerCase();
  const availability = String(track?.availability || '').toLowerCase();
  return status === 'finished' || status === 'completed' || availability === 'completed';
}


export function workerTrack(worker, flow) {
  const tracks = flow?.deployment?.workerTracks || [];
  return tracks.find((row) => String(row?.workerId) === String(worker?.id || '')) || null;
}


export function workMonitorStatus(worker, flow, track) {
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


export function attendanceFromLog(log, today) {
  const entry = (Array.isArray(log) ? log : []).find((item) => item && item.date === today);
  return normalizeAttendance(entry?.attendance);
}


export function storedAttendance(worker, track) {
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


export function shownAttendance(worker, track, status) {
  const saved = storedAttendance(worker, track);
  if (saved) return saved;
  if (status === 'Deployed' || status === 'In progress') return 'present';
  return '';
}


export function workPill(label) {
  const key = String(label || 'pending').toLowerCase().replace(/\s+/g, '-');
  return `<span class="work-pill work-pill-${key}">${escapeHtml(label)}</span>`;
}


export function attendanceSwitch(workerId, mark, name) {
  const id = escapeHtml(workerId);
  const who = escapeHtml(name || 'this worker');
  return `<div class="attendance-switch" role="group" aria-label="Today's attendance for ${who}">${['present', 'absent', 'late'].map((value) => `<button type="button" class="attendance-choice${mark === value ? ' is-on' : ''}" data-action="set-attendance" data-id="${id}" data-mark="${value}">${attendanceLabel(value)}</button>`).join('')}</div>`;
}


export function monitorNote(worker, track) {
  const note = String(track?.note || worker?.deployment?.fieldNote || worker?.unavailableReason || '').trim();
  if (!note || /^\d+\s*%/.test(note)) return '';
  return note;
}


export function workStatusPanel(worker) {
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


export function deploymentSummaryCounts() {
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


export function paintDeploymentSummary() {
  const counts = deploymentSummaryCounts();
  document.querySelectorAll('[data-deploy-count="deployed"]').forEach((el) => { el.textContent = String(counts.deployed); });
  document.querySelectorAll('[data-deploy-count="active"]').forEach((el) => { el.textContent = String(counts.active); });
  document.querySelectorAll('[data-deploy-count="completed"]').forEach((el) => { el.textContent = String(counts.completed); });
}


export function setTodayAttendance(workerId, mark) {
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


export function ensureWorkerTracks(flow) {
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


export function saveWorkerTracks(flow, tracks) {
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


export function promptScheduleMark(workerId) {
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


export function openWorkerTracking(flow, title) {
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


export function confirmMatchWorkers() {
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


export function confirmDeployWorkers(chosenIds) {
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


export async function readContractFile(file) {
  const maxBytes = 5 * 1024 * 1024;
  const inlineFallbackMaxBytes = 900 * 1024;
  if (!file) throw new Error('Choose a contract file to upload.');
  if (file.size > maxBytes) throw new Error('File must be 5 MB or smaller.');

  if (window.farmezAPI && typeof window.farmezAPI.uploadFile === 'function') {
    try {
      const uploadedUrl = await window.farmezAPI.uploadFile(file, 'contracts');
      if (uploadedUrl && (/^https?:\/\//i.test(uploadedUrl) || uploadedUrl.startsWith('data:'))) {
        return {
          fileName: file.name,
          fileData: String(uploadedUrl),
          mimeType: file.type || '',
        };
      }
    } catch (uploadErr) {
      console.warn('Cloud contract upload fallback:', uploadErr.message || uploadErr);
    }
  }

  if (file.size > inlineFallbackMaxBytes) {
    throw new Error('Cloud storage upload failed and file exceeds 900 KB inline fallback. Check Supabase Storage setup or choose a smaller file.');
  }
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


export function promptUploadContract(flowId) {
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


export function yearCountLabel(value) {
  const count = Number(value) || 0;
  return `${count} ${count === 1 ? 'year' : 'years'}`;
}


export function workerMatchesWorkDates(worker, from, to) {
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
