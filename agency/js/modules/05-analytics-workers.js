/**
 * FarmEZ Agency Portal — Analytics, Profile Tags, Worker Pool CRUD & CSV Import
 * Modular slice extracted from agency/js/portal.js
 */

import { NEGROS_LOCATIONS, SAMPLE_WORKER_IDS, SERVICE_TAGS, SKILL_TAGS, clampPesoRate, escapeHtml, flowApi, getAgencyId, getStorageKeys, getVerificationLabel, isAgencyVerified, normalizeGender, persistAll, refreshAdminProfileNotice, state, workerStatusBucket } from './01-state-sync.js?v=20261217s';
import { agencyStoredRatings, computeWorkforceAnalytics } from './04-contracts-payments-messages.js?v=20261217s';
import { clampProgress, normalizeAttendance, successPopup } from './03-matching-deployment.js?v=20261217s';
import { renderAll } from './06-offers-track-progress.js?v=20261217s';

export function renderAnalytics() {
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


export function renderProfileForm() {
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


export function setAgencyProfileEditing(editing) {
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


export function saveAgencyProfile() {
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


export function renderProfileTags() {
  const sa = document.getElementById('serviceAreaTags');
  const sv = document.getElementById('servicesTags');
  const remove = state.profileEditing ? ' <i class="fas fa-times remove-area"></i>' : '';
  if (sa) sa.innerHTML = state.profileServiceAreas.map((t) => `<span class="skill-tag selected" data-area="${escapeHtml(t)}">${escapeHtml(t)}${remove}</span>`).join('');
  const serviceTags = SERVICE_TAGS.concat(state.profileServices.filter((service) => !SERVICE_TAGS.includes(service)));
  if (sv) sv.innerHTML = serviceTags.map((t) => `<button type="button" class="skill-tag pick-tag ${state.profileServices.includes(t) ? 'selected' : ''}" data-service="${escapeHtml(t)}" ${state.profileEditing ? '' : 'disabled'}>${escapeHtml(t)}</button>`).join('');
}


export function renderLocationPicker() {
  const sel = document.getElementById('locationPicker');
  if (!sel) return;
  sel.innerHTML = '<option value="">Add service area…</option>' + NEGROS_LOCATIONS.filter((l) => !state.profileServiceAreas.includes(l)).map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
}


export function workTypeCatalog() {
  const groups = window.FarmEZLaborTypes?.SKILL_GROUPS || [];
  return groups.flatMap((group) => (group.options || []).map((name) => ({ name, group: group.label })));
}


export function renderWorkerSkillTags(selected) {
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


export function addCustomWorkerSkill() {
  const input = document.getElementById('workerCustomSkill');
  const val = input?.value?.trim();
  if (!val) return;
  if (!state.workerFormSkills.includes(val)) state.workerFormSkills.push(val);
  if (input) input.value = '';
  renderWorkerSkillTags(state.workerFormSkills);
}


export function promptWorkerStatus(workerId) {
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


export function mirrorWorkerAvailability(worker) {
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


export function availabilityRecord(worker) {
  return {
    status: worker.status,
    reason: worker.unavailableReason || '',
    at: worker.statusUpdatedAt || new Date().toISOString(),
    agencyId: String(getAgencyId() || ''),
    name: worker.fullName || '',
  };
}


export function writeAvailabilityBoard(worker) {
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


export function publishWorkerAvailability(worker) {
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


export function promptAgencyEsign() {
  return Swal.fire('Face-to-face only', 'E-sign is disabled. Sign with the client in person, then upload a photo or PDF of the signed contract in Contract Vault.', 'info');
}


export const WORKER_IMPORT_FIELDS = [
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


export let workerImportReady = [];

export let pendingWorkerNames = [];


export function nextWorkerId() {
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


export function revealWorkerPool() {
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


export function workerTemplateCsv() {
  return `${WORKER_IMPORT_FIELDS.map((field) => field.label).join(',')}\n`;
}


export function downloadWorkerTemplate() {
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


export function parseWorkerSheet(text) {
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


export function workerImportHeaderIndex(headers) {
  const index = {};
  headers.forEach((header, position) => {
    const name = String(header || '').trim().toLowerCase();
    WORKER_IMPORT_FIELDS.forEach((field) => {
      if (field.aliases.includes(name) || field.label.toLowerCase() === name) index[field.key] = position;
    });
  });
  return index;
}


export function normalizeImportedSkills(value) {
  return String(value || '').split(/[;,]/).map((skill) => skill.trim()).filter(Boolean).map((skill) => {
    const known = SKILL_TAGS.find((tag) => tag.toLowerCase() === skill.toLowerCase());
    return known || skill;
  });
}


export function buildWorkerImport(text) {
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


export function renderWorkerImportPreview(result) {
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


export function openWorkerImportModal() {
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


export function commitWorkerImport() {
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


export function renderWorkerNameChips() {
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


export function queueWorkerName() {
  const input = document.getElementById('workerName');
  const name = input?.value?.trim();
  if (!name || state.editingWorkerId) return;
  if (!pendingWorkerNames.some((item) => item.toLowerCase() === name.toLowerCase())) pendingWorkerNames.push(name);
  if (input) input.value = '';
  renderWorkerNameChips();
}


export function phLocalDigits(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}


export function phStoredNumber(value) {
  const digits = phLocalDigits(value);
  return digits ? `+63${digits}` : '';
}


export function phDisplayNumber(value) {
  const digits = phLocalDigits(value);
  if (!digits) return '—';
  if (digits.length === 10) return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return `+63 ${digits}`;
}


export function crewSnapshot(worker) {
  return {
    id: String(worker.id || ''),
    firestoreId: String(worker.firestoreId || ''),
    fullName: String(worker.fullName || ''),
    gender: normalizeGender(worker.gender || ''),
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


export function publishEditedWorker(worker) {
  const api = window.farmezAPI;
  const docId = String(worker?.firestoreId || worker?.id || '');
  if (!api?.updateWorker || !docId) return;
  const snap = crewSnapshot(worker);
  delete snap.firestoreId;
  api.updateWorker(docId, snap).catch((err) => {
    console.warn('Worker profile cloud save skipped', err);
  });
}


export function openWorkerModal(workerId) {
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
    const genderEl = document.getElementById('workerGender');
    if (genderEl) genderEl.value = normalizeGender(w.gender || '');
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


export function availablePoolCount() {
  return state.workers.filter((w) => w.status === 'Available').length;
}


export function refreshOfferTotal() {
  const Flow = flowApi();
  const workers = Number(document.getElementById('offerWorkers')?.value) || 0;
  const salary = Number(document.getElementById('offerSalary')?.value) || 0;
  const totalEl = document.getElementById('offerTotal');
  if (!totalEl || !Flow?.computeOfferTotal) return;
  const total = Flow.computeOfferTotal(workers, salary, 0);
  totalEl.value = `₱${total.toLocaleString('en-PH')}/day`;
}

export function _set_pendingWorkerNames(value) {
  pendingWorkerNames = value;
  return pendingWorkerNames;
}

