/**
 * FarmEZ Client Portal — Assigned Workers MVVM Mount, Attendance & Event Wiring
 * Modular slice extracted from client/js/portal.js
 */

import { applyRequestPane, escapeHtml, flowApi, formatClock, formatDate, formatDateRange, formatPeso, getAgency, getClientInfo, getJobForRecommendations, inclusiveDayCount, persistAll, showRequestPane, state, syncJobsFromFlow } from './01-state-sync.js?v=20261217s';
import { askDeleteClientMessage, cityLabel, closeJobDetail, farmProgressBoardHtml, fillCityLabels, handleJobAction, openAgreementRecord, openChatWithAgency, openJobDetail, promptClientExtension, promptEndArrangement, renderAgreementsInPlace, renderAnalytics, renderMessagesView, sendChatMessage, showAgencyProfile, showDeploymentDetails, submitRequestToAgency } from './04-messages-details.js?v=20261217s';
import { addFarmSiteRow, openMatchResultsModal, refreshFromDatabase, renderMatchedAgenciesScreen, submitSelectedAgenciesForJob, toggleAgencySelection, updateFarmStepUI, viewRequestDraft } from './06-post-job-matches.js?v=20261217s';
import { closeScaleDetails, closeSettlement, contractUploadPartyLabel, crewPayButton, jobStubForPayment, openClientUploadContractPicker, openJobScaleDetails, openSettlement, promptClientUploadContract, renderContractsView, renderMatchedView, renderRecentActivity, renderRequestsView, renderSettlement, settleDraft, showSettlePayError, submitSettlementPayment } from './03-requests-contracts.js?v=20261217s';
import { matchAgenciesForJob, openMatchScaleDetails, renderActiveJobsTable, renderRecommendedAgencies } from './02-matching.js?v=20261217s';
import { addOtherWorkType, applySkillsForWorkType, closeAgencyComparison, closeClientPayment, closeCompareAgencies, closeMatchResultsModal, closeRateAgency, confirmClientOfferForJob, openAgencyComparison, openCompareAgencies, openRateAgency, paintRateStars, payDraft, rateDraft, renderClientPayment, renderDashboardTrendChart, renderPayMethods, renderSkillTags, submitClientPayment, submitRateAgency, updateKpis } from './05-analytics-ratings.js?v=20261217s';

export function readAgencyRoster(agencyId) {
  try {
    const raw = JSON.parse(localStorage.getItem(`farmez_agency_${agencyId}_workers`) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}


export function findAgencyWorker(agencyId, workerId) {
  let best = null;
  let bestAt = '';
  let bestDirect = false;
  const consider = (worker, direct) => {
    if (!worker || String(worker.id) !== String(workerId)) return;
    const at = String(worker.statusUpdatedAt || '');
    const unavailable = /unavailable|inactive/i.test(String(worker.status || ''));
    const bestUnavailable = /unavailable|inactive/i.test(String(best?.status || ''));
    const newer = !best || at > bestAt || (at === bestAt && unavailable && !bestUnavailable) || (at === bestAt && unavailable === bestUnavailable && direct && !bestDirect);
    if (newer) {
      best = worker;
      bestAt = at;
      bestDirect = !!direct;
    }
  };
  readAgencyRoster(agencyId).forEach((worker) => consider(worker, true));
  const catalog = getAgency(agencyId);
  (Array.isArray(catalog?.crew) ? catalog.crew : []).forEach((worker) => consider(worker, false));
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !/^farmez_agency_.+_workers$/.test(key)) continue;
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(list)) list.forEach((worker) => consider(worker, key === `farmez_agency_${agencyId}_workers`));
    } catch (e) { /* ignore a bad roster */ }
  }
  return best;
}


export function impliedRoleSkills(title) {
  const text = String(title || '').toLowerCase();
  if (!text) return [];
  const tags = (window.FarmEZLaborTypes && window.FarmEZLaborTypes.SKILL_TAGS) || [
    'Planting', 'Harvesting', 'Cropping', 'Weeding', 'Fertilizing',
  ];
  const hits = tags.filter((tag) => {
    const word = String(tag).toLowerCase();
    const stem = word.replace(/ing$/, '');
    return text.includes(word) || (stem.length > 4 && text.includes(stem));
  });
  return hits.filter((tag) => !hits.some((other) => other !== tag && other.toLowerCase().includes(String(tag).toLowerCase().replace(/ing$/, ''))));
}


export function formatDay(value) {
  if (!value) return '—';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return formatDate(value);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}


export function readAvailabilityBoard() {
  try {
    const board = JSON.parse(localStorage.getItem('farmez_worker_availability') || '{}');
    return board && typeof board === 'object' && !Array.isArray(board) ? board : {};
  } catch (e) {
    return {};
  }
}


export function availabilityFromMap(map, workerId, name) {
  if (!map || typeof map !== 'object') return null;
  const direct = map[String(workerId)];
  if (direct?.status) return direct;
  const wantedId = String(workerId || '');
  const wantedName = String(name || '').trim().toLowerCase();
  return Object.values(map).find((row) => {
    if (!row || !row.status) return false;
    if (wantedId && String(row.workerId || '') === wantedId) return true;
    return wantedName && String(row.name || '').trim().toLowerCase() === wantedName;
  }) || null;
}


export function latestAvailability(workerId, name, flow, track, worker) {
  const posted = availabilityFromMap(flow?.workerAvailability, workerId, name || worker?.fullName);
  const board = availabilityFromMap(readAvailabilityBoard(), workerId, name || worker?.fullName);
  const options = [];
  if (worker?.status) options.push({ status: worker.status, reason: worker.unavailableReason || '', at: String(worker.statusUpdatedAt || ''), explicit: 0 });
  if (track?.availability) options.push({ status: track.availability, reason: track.unavailableReason || '', at: String(track.availabilityUpdatedAt || ''), explicit: 1 });
  if (board?.status) options.push({ status: board.status, reason: board.reason || '', at: String(board.at || ''), explicit: 1 });
  if (posted?.status) options.push({ status: posted.status, reason: posted.reason || '', at: String(posted.at || ''), explicit: 1 });
  if (!options.length) return { status: '', reason: '' };
  const off = (status) => (/unavailable|inactive/i.test(String(status || '')) ? 1 : 0);
  options.sort((a, b) => {
    if (a.at !== b.at) return a.at < b.at ? -1 : 1;
    if (off(a.status) !== off(b.status)) return off(a.status) - off(b.status);
    return a.explicit - b.explicit;
  });
  return options[options.length - 1];
}


export function workerPlace(worker, flow, job) {
  const siteNamed = String(worker?.siteName || worker?.place || '').trim();
  if (siteNamed) return siteNamed;
  const farm = cityLabel(job?.location) || cityLabel(flow?.location) || cityLabel(job?.city) || cityLabel(flow?.city);
  if (farm) return farm;
  return cityLabel(worker?.city) || cityLabel(worker?.location) || cityLabel([worker?.street, worker?.city, worker?.province].filter(Boolean).join(', '));
}


export function placeCell(worker, flow, job) {
  const named = workerPlace(worker, flow, job);
  if (named) return escapeHtml(named);
  const Places = flowApi();
  const coords = Places?.coordsFromRecord?.(job)
    || Places?.coordsFromRecord?.(flow)
    || Places?.coordsFromRecord?.(worker)
    || Places?.coordsFromRecord?.({ location: worker?.location || flow?.location || job?.location });
  if (!coords) return '—';
  const cached = Places.peekCity?.(coords.lat, coords.lng);
  if (cached) return escapeHtml(cached);
  return `<span data-place-lat="${coords.lat}" data-place-lng="${coords.lng}">Looking up the city…</span>`;
}


export function workersForFlow(flow) {
  const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
  const ids = Array.isArray(flow?.deployment?.workerIds) ? flow.deployment.workerIds : [];
  const job = state.jobs.find((item) => item.id === flow.jobId);
  const postedSkills = [...new Set([].concat(
    flow.skills || [],
    job?.skills || [],
    job?.workType ? [job.workType] : [],
    impliedRoleSkills(flow.jobTitle || job?.title)
  ).map((skill) => String(skill || '').trim()).filter(Boolean))];
  const fromDate = flow.deployment?.startDate || flow.startDate || job?.startDate || '';
  const dueDate = flow.deployment?.endDate || flow.endDate || job?.endDate || '';
  const source = tracks.length ? tracks.slice() : ids.map((id) => ({ workerId: id, name: '' }));
  readAgencyRoster(flow.agencyId).forEach((person) => {
    if (String(person?.deployment?.flowId || '') !== String(flow.id)) return;
    if (source.some((row) => String(row.workerId) === String(person.id))) return;
    source.push({
      workerId: person.id,
      name: person.fullName || person.id,
      status: person.deployment?.fieldStatus || 'Scheduled',
      note: person.deployment?.fieldNote || '',
      place: person.deployment?.place || '',
      siteId: person.deployment?.siteId || null,
      siteName: person.deployment?.siteName || '',
      progress: person.deployment?.progress,
      scheduleMark: person.deployment?.scheduleMark || '',
      dailyLog: person.deployment?.dailyLog || [],
    });
  });
  return source.map((row) => {
    const worker = findAgencyWorker(flow.agencyId, row.workerId);
    const ownSkills = [...new Set((Array.isArray(worker?.skills) ? worker.skills : []).map((skill) => String(skill).trim()).filter(Boolean))];
    const skillKey = (skill) => String(skill).trim().toLowerCase();
    const neededKeys = new Set(postedSkills.map(skillKey));
    const forJob = ownSkills.filter((skill) => neededKeys.has(skillKey(skill)));
    const otherSkills = ownSkills.filter((skill) => !neededKeys.has(skillKey(skill)));
    const skills = forJob.length ? forJob : (ownSkills.length ? ownSkills : postedSkills);
    const chosen = latestAvailability(row.workerId, row.name || worker?.fullName, flow, row, worker);
    const agencyStatus = String(chosen.status || '').toLowerCase();
    const unavailable = agencyStatus === 'unavailable' || agencyStatus === 'inactive';
    const logProgress = []
      .concat(Array.isArray(row.dailyLog) ? row.dailyLog : [], Array.isArray(worker?.deployment?.dailyLog) ? worker.deployment.dailyLog : [])
      .reduce((sum, item) => sum + (item && item.dayShare != null && item.dayShare !== '' ? Number(item.dayShare) || 0 : 0), 0);
    const directProgress = row.progress != null && row.progress !== ''
      ? row.progress
      : worker?.deployment?.progress;
    const savedProgress = Number(directProgress) > 0 ? directProgress : (logProgress > 0 ? logProgress : directProgress);
    const completed = ['job_completed', 'rated_archived'].includes(String(flow.flowStatus || ''))
      || String(flow.deployment?.status || '') === 'completed';
    const siteId = row.siteId || worker?.deployment?.siteId || '';
    const siteName = row.siteName || worker?.deployment?.siteName || '';
    const mapped = {
      id: row.workerId || worker?.id || '',
      name: row.name || worker?.fullName || row.workerId || 'Worker',
      gender: worker?.gender || row.gender || '',
      contact: worker?.contact || worker?.phone || row.contact || row.phone || '',
      skills: skills.join(', '),
      otherSkills,
      siteId,
      siteName,
      place: row.place || worker?.deployment?.place || '',
      fromDate: worker?.deployment?.startDate || fromDate,
      dueDate: worker?.deployment?.endDate || dueDate,
      availability: unavailable ? 'Unavailable' : 'Active',
      reason: unavailable ? (chosen.reason || (agencyStatus === 'inactive' ? 'Marked inactive by the agency.' : '')) : '',
      progress: completed ? 100 : clampProgress(savedProgress),
      jobCompleted: completed,
      schedule: ['On time', 'Delayed', 'Late'].includes(row.scheduleMark) ? row.scheduleMark : (['On time', 'Delayed', 'Late'].includes(worker?.deployment?.scheduleMark) ? worker.deployment.scheduleMark : ''),
      note: row.note || worker?.deployment?.fieldNote || '',
      fieldStatus: row.status || worker?.deployment?.fieldStatus || '',
      dailyLog: (Array.isArray(row.dailyLog) && row.dailyLog.length) ? row.dailyLog : (Array.isArray(worker?.deployment?.dailyLog) ? worker.deployment.dailyLog : []),
      trackAttendance: row.attendance || '',
      trackAttendanceDate: row.attendanceDate || '',
      clockIn: row.clockIn || '',
      clockOut: row.clockOut || '',
      agencyStatus,
      workAttendance: worker?.workAttendance || worker?.deployment?.attendance || null,
    };
    mapped.location = workerPlace(mapped, flow, job);
    return mapped;
  });
}


export function clampProgress(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, number));
}


export function localDateKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}


export function normalizeAttendance(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'present' || raw === 'absent' || raw === 'late') return raw;
  return '';
}


export function attendanceLabel(mark) {
  if (mark === 'present') return 'Present';
  if (mark === 'absent') return 'Absent';
  if (mark === 'late') return 'Late';
  return '—';
}


export function clientWorkStatus(flow, person) {
  const agencyStatus = String(person?.agencyStatus || '').toLowerCase();
  const trackBlob = `${person?.availability || ''} ${person?.fieldStatus || ''} ${person?.reason || ''}`.toLowerCase();
  if (agencyStatus === 'inactive') return 'Inactive';
  if (agencyStatus === 'unavailable' || /unavailable|called away|called-away/.test(trackBlob)) return 'Unavailable';
  const flowStatus = String(flow?.flowStatus || '');
  const trackDone = String(person?.fieldStatus || '').toLowerCase() === 'finished'
    || String(person?.availability || '').toLowerCase() === 'completed';
  if (['job_completed', 'rated_archived'].includes(flowStatus) || String(flow?.deployment?.status || '') === 'completed' || trackDone || person?.jobCompleted) return 'Completed';
  if (flowStatus === 'job_in_progress' || flowStatus === 'extension_pending') return 'In progress';
  const ids = flow?.deployment?.workerIds || [];
  const tracks = flow?.deployment?.workerTracks || [];
  const hasCrew = ids.length > 0 || tracks.length > 0;
  if (hasCrew && (flowStatus === 'workers_deployed' || ['deployed', 'in_progress'].includes(String(flow?.deployment?.status || '')))) return 'Deployed';
  return 'Pending';
}


export function clientAttendance(person, status) {
  const today = localDateKey();
  const logs = Array.isArray(person?.dailyLog) ? person.dailyLog : [];
  const entry = logs.find((item) => item && item.date === today);
  const fromLog = normalizeAttendance(entry?.attendance);
  if (fromLog) return fromLog;
  if (person?.trackAttendanceDate === today) {
    const mark = normalizeAttendance(person.trackAttendance);
    if (mark) return mark;
  }
  const savedStamp = person?.workAttendance;
  if (savedStamp && savedStamp.date === today) {
    const mark = normalizeAttendance(savedStamp.mark);
    if (mark) return mark;
  }
  if (status === 'Deployed' || status === 'In progress') return 'present';
  return '';
}


export function workPill(label) {
  const key = String(label || 'pending').toLowerCase().replace(/\s+/g, '-');
  return `<span class="work-pill work-pill-${key}">${escapeHtml(label)}</span>`;
}


export function attendancePill(mark) {
  if (!mark) return '<span class="work-note">—</span>';
  return `<span class="work-pill attend-${mark}">${escapeHtml(attendanceLabel(mark))}</span>`;
}


export function matchingContractForFlow(flow) {
  if (!flow) return null;
  if (flow.contract?.fileName) return flow.contract;
  return (state.contracts || []).find((row) => (
    String(row.jobId) === String(flow.jobId) && String(row.agencyId) === String(flow.agencyId)
  )) || flow.contract || null;
}


export function flowHasSignedContract(flow) {
  const Flow = flowApi();
  if (!flow || !Flow) return false;
  if (flow.contract?.fileName) return true;
  const matched = (state.contracts || []).find((row) => (
    String(row.jobId) === String(flow.jobId) && String(row.agencyId) === String(flow.agencyId)
  ));
  if (matched && (matched.fileName || /signed|notarized|agreement confirmed|contract on file/i.test(String(matched.status || '')))) {
    return true;
  }
  return [
    Flow.FLOW.CONTRACT_PENDING,
    Flow.FLOW.REVISION_REQUESTED,
    Flow.FLOW.AGREEMENT_CONFIRMED,
  ].includes(flow.flowStatus);
}


export function flowIsApprovedOrSigned(flow) {
  const Flow = flowApi();
  if (!flow?.agencyId || !Flow) return false;
  const st = String(flow.flowStatus || '');
  if (st === Flow.FLOW.REJECTED || st === Flow.FLOW.TERMINATED) return false;
  if (flowHasSignedContract(flow)) return true;
  const approvedStatuses = [
    Flow.FLOW.AGENCY_APPROVED,
    Flow.FLOW.OFFER_CONFIRMED,
    Flow.FLOW.WORKERS_CONFIRMED,
    Flow.FLOW.CONTRACT_PENDING,
    Flow.FLOW.REVISION_REQUESTED,
    Flow.FLOW.AGREEMENT_CONFIRMED,
    Flow.FLOW.WORKERS_DEPLOYED,
    Flow.FLOW.JOB_IN_PROGRESS,
    Flow.FLOW.JOB_COMPLETED,
    Flow.FLOW.RATED_ARCHIVED,
    Flow.FLOW.EXTENSION_PENDING,
    'workers-deployed',
  ];
  if (approvedStatuses.includes(st)) return true;
  const ids = Array.isArray(flow?.deployment?.workerIds) ? flow.deployment.workerIds : [];
  const tracks = Array.isArray(flow?.deployment?.workerTracks) ? flow.deployment.workerTracks : [];
  return ids.length > 0 || tracks.length > 0;
}


export function flowIsUnderContract(flow) {
  return flowIsApprovedOrSigned(flow);
}


export function getClientAssignedWorkerFlows() {
  const Flow = flowApi();
  if (!Flow) return [];
  const client = getClientInfo();
  const byId = new Map();
  const add = (flow) => {
    if (!flow || !flow.id || byId.has(String(flow.id))) return;
    if (flowIsApprovedOrSigned(flow)) byId.set(String(flow.id), flow);
  };
  (Flow.getFlowsForClient ? Flow.getFlowsForClient(client.id, client.name) : []).forEach(add);
  const myJobIds = new Set((state.jobs || []).map((j) => String(j?.id || '')).filter(Boolean));
  if (myJobIds.size && typeof Flow.load === 'function') {
    Flow.load().forEach((flow) => {
      if (flow && myJobIds.has(String(flow.jobId || ''))) add(flow);
    });
  }
  return [...byId.values()];
}


export function clientDeploymentSummary() {
  const flows = getClientAssignedWorkerFlows();
  const deployedIds = new Set();
  let active = 0;
  let completed = 0;
  (flows || []).forEach((flow) => {
    const status = String(flow?.flowStatus || '');
    if (['workers_deployed', 'job_in_progress', 'extension_pending'].includes(status)) active += 1;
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
  return { deployed: deployedIds.size, active, completed, approvedJobs: flows.length };
}


export function paintDeploymentSummary() {
  const counts = clientDeploymentSummary();
  document.querySelectorAll('[data-deploy-count="deployed"]').forEach((el) => { el.textContent = String(counts.deployed); });
  document.querySelectorAll('[data-deploy-count="active"]').forEach((el) => { el.textContent = String(counts.active); });
  document.querySelectorAll('[data-deploy-count="completed"]').forEach((el) => { el.textContent = String(counts.completed); });
  document.querySelectorAll('[data-deploy-count="approvedJobs"]').forEach((el) => { el.textContent = String(counts.approvedJobs); });
}


export function displayContact(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length !== 10) return '—';
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}


export let _assignedWorkersVM = null;

export let _assignedWorkersView = null;


export async function saveClientWorkerDailyLog(payload) {
  const Flow = flowApi();
  const VMClass = window.FarmEZMVVM?.ViewModels?.ClientAssignedWorkersViewModel;
  if (!Flow || !payload?.flowId || !payload?.workerId) return;

  const flow = Flow.getFlowById ? Flow.getFlowById(payload.flowId) : null;
  if (!flow) {
    Swal.fire('Not found', 'Could not locate this job deployment record.', 'warning');
    return;
  }

  if (!flow.deployment || typeof flow.deployment !== 'object') {
    flow.deployment = { workerIds: [], workerTracks: [], status: 'deployed' };
  }
  const existingTracks = Array.isArray(flow.deployment.workerTracks)
    ? flow.deployment.workerTracks.map((t) => ({ ...t }))
    : [];
  const wid = String(payload.workerId);
  const idx = existingTracks.findIndex((t) => String(t?.workerId || t?.id || '') === wid);
  const existing = idx >= 0
    ? existingTracks[idx]
    : {
        workerId: wid,
        name: payload.workerName || wid,
        status: 'Working',
        progress: 0,
        dailyLog: [],
      };

  const totalDays = inclusiveDayCount(
    flow.deployment?.startDate || flow.startDate,
    flow.deployment?.endDate || flow.endDate
  );

  const built = VMClass && typeof VMClass.buildWorkerDayPatch === 'function'
    ? VMClass.buildWorkerDayPatch(existing, { ...payload, totalDays, updatedBy: 'client' })
    : { track: { ...existing, ...payload }, dayEntry: payload };

  if (idx >= 0) existingTracks[idx] = built.track;
  else existingTracks.push(built.track);

  flow.deployment.workerTracks = existingTracks;
  if (!Array.isArray(flow.deployment.workerIds)) flow.deployment.workerIds = [];
  if (!flow.deployment.workerIds.some((id) => String(id) === wid)) {
    flow.deployment.workerIds.push(wid);
  }

  if (
    flow.flowStatus === Flow.FLOW.WORKERS_DEPLOYED
    && (built.dayEntry.attendance === 'present' || built.dayEntry.attendance === 'late' || built.dayEntry.clockIn || Number(built.track.progress) > 0)
  ) {
    flow.flowStatus = Flow.FLOW.JOB_IN_PROGRESS;
    flow.deployment.status = 'in_progress';
  }

  flow.updatedAt = new Date().toISOString();
  Flow.upsertFlow(flow);
  renderAll();

  try {
    if (typeof Flow.persistFlowNow === 'function') {
      await Flow.persistFlowNow(flow);
    }
    const summaryParts = [];
    if (built.dayEntry.attendance) summaryParts.push(built.dayEntry.attendance.toUpperCase());
    if (built.dayEntry.clockIn) summaryParts.push(`In ${formatClock(built.dayEntry.clockIn) || built.dayEntry.clockIn}`);
    if (built.dayEntry.clockOut) summaryParts.push(`Out ${formatClock(built.dayEntry.clockOut) || built.dayEntry.clockOut}`);
    if (built.dayEntry.confirmed) summaryParts.push(`Track Progress ${built.track.progress}%`);
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: `${built.track.name || 'Worker'} (${built.dayEntry.date})`,
      text: summaryParts.join(' · ') || 'Daily log saved',
      showConfirmButton: false,
      timer: 2600,
    });
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Could not save daily log',
      text: (err && err.message) || 'Check your connection and try again.',
      confirmButtonColor: '#1f7b3e',
    });
  }
}


export function openClientWorkerDailyLogModal({ flowId, workerId, date }) {
  const Flow = flowApi();
  const VMClass = window.FarmEZMVVM?.ViewModels?.ClientAssignedWorkersViewModel;
  const flow = Flow && Flow.getFlowById ? Flow.getFlowById(flowId) : null;
  if (!flow) return Swal.fire('Not found', 'Could not load this job record.', 'warning');

  const workers = workersForFlow(flow);
  const worker = workers.find((w) => String(w.id) === String(workerId));
  if (!worker) return Swal.fire('Not found', 'Could not load this worker record.', 'warning');

  const activeDate = date || localDateKey();
  const getLog = (d) => (VMClass && typeof VMClass.getWorkerLogForDate === 'function'
    ? VMClass.getWorkerLogForDate(worker, d)
    : { date: d, attendance: '', clockIn: '', clockOut: '', progress: worker.progress || 0, note: '' });

  const initial = getLog(activeDate);
  const logs = Array.isArray(worker.dailyLog)
    ? worker.dailyLog.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    : [];

  const historyRowsHtml = logs.length
    ? logs.map((item) => {
        const att = normalizeAttendance(item.attendance);
        const attHtml = att
          ? `<span class="work-pill attend-${escapeHtml(att)}">${escapeHtml(attendanceLabel(att))}</span>`
          : '<span class="work-note">—</span>';
        const times = `${escapeHtml(formatClock(item.clockIn) || item.clockIn || '—')} – ${escapeHtml(formatClock(item.clockOut) || item.clockOut || '—')}`;
        return `<tr>
          <td><strong>${escapeHtml(item.date || '—')}</strong></td>
          <td>${attHtml}</td>
          <td>${times}</td>
          <td>${Number(item.progress) || 0}%</td>
          <td>${escapeHtml(item.note || '—')}</td>
          <td><button type="button" class="btn-outline-sm" data-pick-log-date="${escapeHtml(item.date || '')}" style="padding:3px 8px;font-size:11px;">Edit</button></td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" style="text-align:center;color:#6f9a7c;padding:14px;">No daily logs recorded yet. Save today’s attendance and clock times above.</td></tr>';

  Swal.fire({
    title: `Daily Work Progress — ${worker.name}`,
    width: 660,
    showCancelButton: true,
    confirmButtonText: 'Save Daily Log',
    confirmButtonColor: '#1f7b3e',
    html: `<div class="aw-daylog-modal">
      <p style="margin:0 0 10px;color:#547561;font-size:12.5px;">
        <strong>${escapeHtml(flow.jobTitle || 'Job')}</strong> · ${escapeHtml(flow.agencyName || 'Agency')} · Farm: <strong>${escapeHtml(worker.siteName || worker.place || 'Assigned Farm')}</strong>
      </p>
      <div class="aw-daylog-form">
        <div class="aw-daylog-field">
          <label for="awLogModalDate">Work Date</label>
          <input type="date" id="awLogModalDate" value="${escapeHtml(activeDate)}">
        </div>
        <div class="aw-daylog-field">
          <label for="awLogModalAttendance">Attendance</label>
          <select id="awLogModalAttendance">
            <option value="">Not marked</option>
            <option value="present" ${initial.attendance === 'present' ? 'selected' : ''}>Present</option>
            <option value="late" ${initial.attendance === 'late' ? 'selected' : ''}>Late</option>
            <option value="absent" ${initial.attendance === 'absent' ? 'selected' : ''}>Absent</option>
          </select>
        </div>
        <div class="aw-daylog-field">
          <label for="awLogModalIn">Clock In</label>
          <input type="time" id="awLogModalIn" value="${escapeHtml(initial.clockIn || '')}">
        </div>
        <div class="aw-daylog-field">
          <label for="awLogModalOut">Clock Out</label>
          <input type="time" id="awLogModalOut" value="${escapeHtml(initial.clockOut || '')}">
        </div>
        <div class="aw-daylog-field is-full">
          <label>Track Progress (Auto-calculated from confirmed Clock In &amp; Clock Out)</label>
          <div class="aw-auto-prog-note" id="awLogModalAutoProg">
            <strong>${Number(worker.progress) || 0}%</strong> · Updates automatically once both Clock In and Clock Out are confirmed.
          </div>
        </div>
        <div class="aw-daylog-field is-full">
          <label for="awLogModalNote">Daily Work Note (optional)</label>
          <textarea id="awLogModalNote" rows="2" placeholder="e.g. Harvested Section B, arrived 15 mins late, etc.">${escapeHtml(initial.note || '')}</textarea>
        </div>
      </div>
      <p style="margin:0 0 6px;font-weight:700;font-size:12.5px;color:#0f4b2b;"><i class="fas fa-calendar-check"></i> Recorded Work Days (${logs.length})</p>
      <div class="aw-daylog-history">
        <table>
          <thead><tr><th>Date</th><th>Attendance</th><th>Clock In / Out</th><th>Progress</th><th>Note</th><th></th></tr></thead>
          <tbody>${historyRowsHtml}</tbody>
        </table>
      </div>
    </div>`,
    didOpen: () => {
      const dateEl = document.getElementById('awLogModalDate');
      const attEl = document.getElementById('awLogModalAttendance');
      const inEl = document.getElementById('awLogModalIn');
      const outEl = document.getElementById('awLogModalOut');
      const progEl = document.getElementById('awLogModalProgress');
      const pctLabel = document.getElementById('awLogModalPctLabel');
      const noteEl = document.getElementById('awLogModalNote');

      const populateForDate = (chosenDate) => {
        const rec = getLog(chosenDate);
        if (attEl) attEl.value = rec.attendance || '';
        if (inEl) inEl.value = rec.clockIn || '';
        if (outEl) outEl.value = rec.clockOut || '';
        if (noteEl) noteEl.value = rec.note || '';
      };

      dateEl?.addEventListener('change', () => populateForDate(dateEl.value));
      document.querySelectorAll('[data-pick-log-date]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.getAttribute('data-pick-log-date');
          if (!picked) return;
          if (dateEl) dateEl.value = picked;
          populateForDate(picked);
        });
      });
    },
    preConfirm: () => {
      const d = document.getElementById('awLogModalDate')?.value || activeDate;
      const attendance = document.getElementById('awLogModalAttendance')?.value || '';
      const clockIn = document.getElementById('awLogModalIn')?.value || '';
      const clockOut = document.getElementById('awLogModalOut')?.value || '';
      const note = document.getElementById('awLogModalNote')?.value?.trim() || '';
      if (clockIn && clockOut && clockOut < clockIn) {
        Swal.showValidationMessage('Clock Out time must be after Clock In time.');
        return false;
      }
      return { flowId, workerId: worker.id, workerName: worker.name, date: d, attendance, clockIn, clockOut, note };
    },
  }).then((res) => {
    if (!res.isConfirmed || !res.value) return;
    const vm = getAssignedWorkersVM();
    if (vm && res.value.date) vm.setSelectedWorkDate(res.value.date);
    saveClientWorkerDailyLog(res.value);
  });
}


export function getAssignedWorkersVM() {
  if (_assignedWorkersVM) return _assignedWorkersVM;
  const VMClass = window.FarmEZMVVM?.ViewModels?.ClientAssignedWorkersViewModel;
  const ViewClass = window.FarmEZMVVM?.Views?.ClientAssignedWorkersView;
  if (!VMClass) return null;
  _assignedWorkersVM = new VMClass();
  if (ViewClass) {
    _assignedWorkersView = new ViewClass(_assignedWorkersVM, {
      doc: document,
      onRefresh: async () => {
        const Flow = flowApi();
        const client = getClientInfo();
        if (Flow && typeof Flow.hydrate === 'function') {
          await Flow.hydrate({ clientId: client.id, clientName: client.name }).catch(() => {});
        }
        await refreshFromDatabase().catch(() => {});
        renderAll();
      },
      onMessageAgency: (agencyId, jobId) => {
        if (agencyId) openChatWithAgency(agencyId, jobId, false);
      },
      onOpenContracts: () => {
        window.clientPortalShowView?.('contracts');
      },
      onOpenPostJob: () => {
        window.clientPortalShowView?.('postJob');
      },
      onSaveWorkerDailyLog: (payload) => {
        saveClientWorkerDailyLog(payload);
      },
      onOpenWorkerDailyLog: (payload) => {
        openClientWorkerDailyLogModal(payload);
      },
      onAfterRender: (rootEl) => {
        if (rootEl) fillCityLabels(rootEl);
      },
    }).mount();
  }
  window.farmezAssignedWorkersVM = _assignedWorkersVM;
  return _assignedWorkersVM;
}


export function renderMatchedCrew() {
  const Flow = flowApi();
  const flows = getClientAssignedWorkerFlows();

  const awVM = getAssignedWorkersVM();
  if (awVM) {
    const entries = flows.map((flow) => {
      const job = state.jobs.find((item) => item.id === flow.jobId) || {
        id: flow.jobId,
        agencyId: flow.agencyId,
        title: flow.jobTitle,
        agencyName: flow.agencyName,
        location: flow.location || '',
        workersNeeded: flow.workersNeeded || 0,
        farmSites: flow.farmSites || [],
        deploymentDetails: {
          siteAssignments: flow.deployment?.siteAssignments || [],
          workerTracks: flow.deployment?.workerTracks || [],
          farmSites: flow.farmSites || [],
        },
      };
      const people = workersForFlow(flow).map((worker) => {
        const status = clientWorkStatus(flow, worker);
        const mark = clientAttendance(worker, status);
        const farmLabel = worker.siteName || worker.place || workerPlace(worker, flow, job) || 'Assigned Farm';
        return {
          ...worker,
          workStatus: status,
          farmLabel,
          contactLabel: displayContact(worker.contact),
          placeCellHtml: placeCell(worker, flow, job),
          fromDateLabel: formatDay(worker.fromDate),
          dueDateLabel: formatDay(worker.dueDate),
          workPillHtml: workPill(status),
          attendancePillHtml: attendancePill(mark),
        };
      });
      const rawLabel = Flow?.getClientLabel ? Flow.getClientLabel(flow.flowStatus) : (flow.flowStatus || '');
      const statusLabel = rawLabel === flow.flowStatus
        ? String(flow.flowStatus || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
        : rawLabel;
      const contractRec = matchingContractForFlow(flow);
      const contractSigned = flowHasSignedContract(flow);
      const agencyApproved = true;

      return {
        flow,
        job,
        agencyId: flow.agencyId,
        agencyName: flow.agencyName || 'Agency',
        jobId: flow.jobId || job.id || flow.id,
        jobTitle: flow.jobTitle || job.title || 'Job Posting',
        workersNeeded: Number(flow.workersNeeded || job.workersNeeded || 0) || 0,
        farmSites: job.farmSites || flow.farmSites || [],
        workers: people,
        contractSigned,
        agencyApproved,
        qualification: contractSigned ? 'signed' : 'approved',
        contractFileName: String(contractRec?.fileName || ''),
        statusLabel,
        scheduleLabel: typeof formatDateRange === 'function' ? formatDateRange(flow) : '',
        clockInLabel: formatClock(flow.startTime) || '—',
        clockOutLabel: formatClock(flow.endTime) || '—',
        payButtonHtml: crewPayButton(flow, job, people.length > 0),
        progressBoardHtml: farmProgressBoardHtml(flow, job, { activityLimit: 3 }),
        updatedAt: flow.updatedAt || flow.updated_at || flow.createdAt || '',
      };
    });
    awVM.setEntries(entries);
    paintDeploymentSummary();
    return;
  }

  const mount = document.getElementById('matchedCrewList');
  if (!mount) return;
  mount.hidden = false;
  const overviewMount = document.getElementById('jobProgressOverview');
  if (overviewMount) {
    overviewMount.innerHTML = flows.length
      ? `<p class="job-progress-overview-note">Progress boards below show per-farm fill and recent agency updates for each approved or contract-signed job.</p>`
      : '';
    overviewMount.hidden = !flows.length;
  }
  const html = !flows.length
    ? '<p class="empty-note">Jobs appear here once approved by an agency or signed in Contract Vault.</p>'
    : flows.map((flow) => {
      const job = state.jobs.find((item) => item.id === flow.jobId) || {
        id: flow.jobId,
        agencyId: flow.agencyId,
        title: flow.jobTitle,
        agencyName: flow.agencyName,
        farmSites: flow.farmSites || [],
        deploymentDetails: {
          siteAssignments: flow.deployment?.siteAssignments || [],
          workerTracks: flow.deployment?.workerTracks || [],
          farmSites: flow.farmSites || [],
        },
      };
      const people = workersForFlow(flow);
      const payButton = crewPayButton(flow, job, people.length > 0);
      const rows = people.length
        ? people.map((worker) => {
          const status = clientWorkStatus(flow, worker);
          const mark = clientAttendance(worker, status);
          const note = String(worker.note || worker.reason || '').trim();
          const noteHtml = note && !/^\d+\s*%/.test(note) ? `<p class="work-note">${escapeHtml(note)}</p>` : '';
          const farmLabel = worker.siteName || worker.place || workerPlace(worker, flow, job) || '—';
          return `<tr>
          <td>${escapeHtml(worker.name)}</td>
          <td>${escapeHtml(displayContact(worker.contact))}</td>
          <td>${escapeHtml(worker.id || '—')}</td>
          <td class="crew-skills"><span class="crew-skill-line">${escapeHtml(worker.skills || '—')}</span>${worker.otherSkills.length ? `<button type="button" class="btn-outline-sm btn-icon" data-action="worker-skills" data-name="${escapeHtml(worker.name)}" data-skills="${encodeURIComponent(worker.otherSkills.join('|'))}" title="Other skills" aria-label="Other skills"><i class="fas fa-ellipsis-h" aria-hidden="true"></i></button>` : ''}</td>
          <td>${escapeHtml(farmLabel)}</td>
          <td>${placeCell(worker, flow, job)}</td>
          <td>${worker.progress}%</td>
          <td>${escapeHtml(formatDay(worker.fromDate))}</td>
          <td>${escapeHtml(formatDay(worker.dueDate))}</td>
          <td>${escapeHtml(formatClock(flow.startTime) || '—')}</td>
          <td>${escapeHtml(formatClock(flow.endTime) || '—')}</td>
          <td>${workPill(status)}</td>
          <td>${attendancePill(mark)}${noteHtml}</td>
        </tr>`;
        }).join('')
        : `<tr><td colspan="13">No workers assigned yet. They show here after ${escapeHtml(flow.agencyName || 'the agency')} assigns a crew to this job.</td></tr>`;
      const rawLabel = Flow.getClientLabel ? Flow.getClientLabel(flow.flowStatus) : (flow.flowStatus || '');
      const label = rawLabel === flow.flowStatus
        ? String(flow.flowStatus || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
        : rawLabel;
      return `<div class="chart-card" style="padding:0;overflow:hidden;margin-bottom:16px;">
      <div style="padding:16px 18px 0;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">
        <div>
          <h3 style="color:#0f4b2b;margin:0;">${escapeHtml(flow.agencyName || 'Agency')}</h3>
          <p style="font-size:13px;color:#6f9a7c;margin:4px 0 12px;">${escapeHtml(flow.jobTitle || 'Job')} · ${escapeHtml(label)}</p>
        </div>
        ${payButton ? `<div style="margin:0 0 12px;">${payButton}</div>` : ''}
      </div>
      <div style="padding:0 18px 12px;">${farmProgressBoardHtml(flow, job, { activityLimit: 3 })}</div>
      <div class="jobs-table-wrap"><table class="jobs-table crew-table"><thead><tr><th>Worker</th><th>Contact</th><th>ID</th><th>Skills</th><th>Farm</th><th>Location</th><th>Progress</th><th>From</th><th>To</th><th>Clock in</th><th>Clock out</th><th>Work status</th><th>Today</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
    }).join('');
  if (mount.getAttribute('data-crew') === html) return;
  mount.setAttribute('data-crew', html);
  mount.innerHTML = html;
  fillCityLabels(mount);
  paintDeploymentSummary();
}


export function pendingWalkinContractFlows() {
  const Flow = flowApi();
  if (!Flow) return [];
  const client = getClientInfo();
  const F = Flow.FLOW;
  const waitStatuses = [F.AGENCY_APPROVED, F.OFFER_CONFIRMED, F.WORKERS_CONFIRMED, F.CONTRACT_PENDING, F.REVISION_REQUESTED];
  return Flow.getFlowsForClient(client.id, client.name).filter((flow) => (
    waitStatuses.includes(flow.flowStatus) && !flow.contract?.fileName
  ));
}


export function renderClientWalkinContractBanner() {
  const pending = pendingWalkinContractFlows();
  const badgeEl = document.getElementById('clientContractsRedBadge');

  if (badgeEl) {
    badgeEl.hidden = pending.length === 0;
    badgeEl.textContent = String(pending.length);
  }
  window.FarmEZClientWalkin = {
    pending: pendingWalkinContractFlows,
    open: openWalkinContractBannerDetails,
  };
  window.FarmEZDashboardRail?.refresh?.();
}


export function openWalkinContractBannerDetails() {
  const pending = pendingWalkinContractFlows();
  if (!pending.length) {
    window.clientPortalShowView?.('contracts');
    return;
  }
  const flow = pending[0];
  const agency = getAgency(flow.agencyId);
  const days = inclusiveDayCount(flow.startDate, flow.endDate);
  const estTotal = Math.round((Number(flow.workersNeeded) || 1) * (Number(flow.hourlyRate) || 450) * days);
  const office = agency?.officeAddress || agency?.serviceArea || 'Contact agency via Messages for exact office address';

  Swal.fire({
    title: 'Walk-in Contract Signing',
    width: 620,
    showCancelButton: true,
    showCloseButton: true,
    confirmButtonText: 'Open Messages',
    cancelButtonText: 'Go to Contracts',
    customClass: { popup: 'fz-walkin-modal' },
    html: `<div class="jp-draft-summary fz-walkin-summary">
      <div class="fz-walkin-badge-row">
        <span class="fz-walkin-pill"><i class="fas fa-file-signature" aria-hidden="true"></i> Action Required</span>
        <span class="fz-walkin-count">${pending.length === 1 ? '1 pending contract' : `${pending.length} pending contracts`}</span>
      </div>
      <div class="jp-draft-grid">
        <div class="jp-draft-cell is-full"><span>Agency</span><strong>${escapeHtml(flow.agencyName || 'Agency')}</strong></div>
        <div class="jp-draft-cell is-full"><span>Job title</span><strong>${escapeHtml(flow.jobTitle || 'Job posting')}</strong></div>
        <div class="jp-draft-cell is-full"><span>Office / location</span><strong>${escapeHtml(office)}</strong></div>
        <div class="jp-draft-cell"><span>Workers</span><strong>${escapeHtml(String(flow.workersNeeded || 1))} worker${Number(flow.workersNeeded) === 1 ? '' : 's'}</strong></div>
        <div class="jp-draft-cell"><span>Daily rate</span><strong>${escapeHtml(formatPeso(flow.hourlyRate))}</strong></div>
        <div class="jp-draft-cell"><span>Schedule</span><strong>${escapeHtml(formatDateRange(flow))} (${days} day${days === 1 ? '' : 's'})</strong></div>
        <div class="jp-draft-cell"><span>Estimated total</span><strong class="is-accent">₱${estTotal.toLocaleString('en-PH')}</strong></div>
      </div>
      <div class="fz-walkin-callout">
        <i class="fas fa-info-circle" aria-hidden="true"></i>
        <div><strong>Next step:</strong> Visit the agency office to review and sign the physical contract if you agree with the deal. Once signed, the agency will upload the notarized copy and proceed to worker deployment.</div>
      </div>
    </div>`,
  }).then((res) => {
    if (res.isConfirmed) {
      openChatWithAgency(flow.agencyId, flow.jobId, false);
    } else if (res.dismiss === Swal.DismissReason.cancel) {
      window.clientPortalShowView?.('contracts');
    }
  });
}


export function renderAll() {
  syncJobsFromFlow();
  renderClientWalkinContractBanner();
  renderRecommendedAgencies();
  renderActiveJobsTable();
  renderRequestsView();
  renderMatchedView();
  renderMatchedCrew();
  renderContractsView();
  renderAgreementsInPlace();
  renderRecentActivity();
  renderMessagesView();
  renderAnalytics();
  renderDashboardTrendChart();
  updateKpis();
  applyRequestPane();
  if (document.getElementById('matchedAgenciesView')?.classList.contains('is-active')) {
    renderMatchedAgenciesScreen();
  }
}


export function openCustomizeMatchWeightsModal() {
  const cfg = window.FarmEZMatchingConfig;
  if (!cfg) return;
  const active = cfg.getActiveWeights();
  const keys = Object.keys(cfg.DEFAULT_WEIGHTS);
  const rowsHtml = keys.map((key) => {
    const label = cfg.WEIGHT_LABELS[key] || key;
    const pct = Math.round((Number(active[key]) || 0) * 100);
    const defPct = Math.round((Number(cfg.DEFAULT_WEIGHTS[key]) || 0) * 100);
    return `<div class="aw-daylog-field is-full" style="margin-bottom:8px;">
      <label for="mw_${key}" style="display:flex;justify-content:space-between;align-items:center;">
        <span>${escapeHtml(label)} <small style="opacity:0.7;">(default ${defPct}%)</small></span>
        <strong id="mwVal_${key}" style="color:#4ade80;">${pct}%</strong>
      </label>
      <input type="range" id="mw_${key}" data-mw-key="${key}" min="0" max="60" step="5" value="${pct}" style="padding:0;accent-color:#1ed760;">
    </div>`;
  }).join('');

  Swal.fire({
    title: 'Customize Rule-Based Match Weights',
    width: 540,
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonText: 'Apply Weights',
    denyButtonText: 'Reset Defaults',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#1f7b3e',
    denyButtonColor: '#475569',
    html: `<div class="aw-daylog-modal">
      <p style="margin:0 0 12px;font-size:12.5px;opacity:0.85;">Adjust how FarmEZ prioritizes each of the 6 matching criteria. Values are automatically normalized to <strong>100%</strong> so rankings stay fair and deterministic.</p>
      <div class="aw-daylog-form" style="display:block;">${rowsHtml}</div>
      <div class="aw-auto-prog-note" id="mwNormPreview">Active mix: <strong>${escapeHtml(cfg.weightsSummary(active))}</strong></div>
    </div>`,
    didOpen: () => {
      const updatePreview = () => {
        const raw = {};
        keys.forEach((k) => {
          const el = document.getElementById(`mw_${k}`);
          raw[k] = Number(el?.value || 0);
        });
        const norm = cfg.normalizeWeights(raw);
        keys.forEach((k) => {
          const out = document.getElementById(`mwVal_${k}`);
          if (out) out.textContent = `${Math.round((norm[k] || 0) * 100)}%`;
        });
        const preview = document.getElementById('mwNormPreview');
        if (preview) preview.innerHTML = `Normalized (100%): <strong>${escapeHtml(cfg.weightsSummary(norm))}</strong>`;
      };
      keys.forEach((k) => document.getElementById(`mw_${k}`)?.addEventListener('input', updatePreview));
    },
    preConfirm: () => {
      const raw = {};
      keys.forEach((k) => {
        raw[k] = Number(document.getElementById(`mw_${k}`)?.value || 0);
      });
      return cfg.saveClientWeights(raw);
    },
  }).then((res) => {
    if (res.isDenied) {
      cfg.resetClientWeights();
    } else if (!res.isConfirmed) {
      return;
    }
    (state.jobs || []).forEach((j) => matchAgenciesForJob(j));
    renderAll();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: res.isDenied ? 'Reset to platform default weights' : 'Match weights updated',
      text: cfg.weightsSummary(),
      showConfirmButton: false,
      timer: 2600,
    });
  });
}


export function bindGlobalActions() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-action="customize-match-weights"]')) {
      e.preventDefault();
      openCustomizeMatchWeightsModal();
    }
  });

  document.getElementById('workTypePicker')?.addEventListener('change', (e) => {
    if (e.target.id !== 'workTypeSelect') return;
    const job = e.target.value;
    if (!job || state.selectedSkills.includes(job)) return;
    state.selectedSkills.push(job);
    renderSkillTags();
  });
  document.getElementById('workTypePicker')?.addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-work]');
    if (!button) return;
    state.selectedSkills = state.selectedSkills.filter((skill) => skill !== button.dataset.removeWork);
    renderSkillTags();
  });
  document.getElementById('clientWorkType')?.addEventListener('change', (e) => {
    applySkillsForWorkType(e.target.value || '', { prefill: true });
  });
  document.getElementById('addWorkTypeOther')?.addEventListener('click', addOtherWorkType);
  document.getElementById('workTypeOther')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    addOtherWorkType();
  });
  document.getElementById('addFarmSiteBtn')?.addEventListener('click', addFarmSiteRow);
  document.getElementById('viewRequestDraftBtn')?.addEventListener('click', viewRequestDraft);
  document.getElementById('clientWalkinContractBanner')?.addEventListener('click', openWalkinContractBannerDetails);
  updateFarmStepUI();

  const toggleFindMoreAgencies = () => {
    state.matchedShowMore = !state.matchedShowMore;
    state.matchedPage = 1;
    if (!state.matchedShowMore) {
      state.matchedSearchQuery = '';
      const input = document.getElementById('matchedAgencySearchInput');
      if (input) input.value = '';
    }
    renderMatchedAgenciesScreen();
    if (state.matchedShowMore) {
      document.getElementById('matchedAgencySearchInput')?.focus();
    }
  };
  document.getElementById('matchedFindMoreBtn')?.addEventListener('click', toggleFindMoreAgencies);
  document.getElementById('matchedInlineFindMoreBtn')?.addEventListener('click', toggleFindMoreAgencies);
  document.getElementById('matchedAgencySearchInput')?.addEventListener('input', (e) => {
    state.matchedSearchQuery = e.target.value || '';
    state.matchedPage = 1;
    renderMatchedAgenciesScreen();
  });
  document.getElementById('matchedClearSelectBtn')?.addEventListener('click', () => {
    state.selectedAgencyIds = [];
    renderMatchedAgenciesScreen();
  });
  document.getElementById('matchedSendRequestBtn')?.addEventListener('click', submitSelectedAgenciesForJob);
  document.getElementById('matchedAgencyRows')?.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-agency-toggle]');
    if (!box) return;
    toggleAgencySelection(box.getAttribute('data-agency-toggle'));
  });
  document.getElementById('matchedAgencyRows')?.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-action="toggle-agency-select"]');
    if (!toggleBtn) return;
    e.stopPropagation();
    toggleAgencySelection(toggleBtn.dataset.agencyId);
  });
  document.getElementById('payBackBtn')?.addEventListener('click', () => {
    if (!payDraft || payDraft.step <= 1 || payDraft.step === 3) {
      closeClientPayment();
      return;
    }
    payDraft.step = 1;
    renderClientPayment();
  });
  document.getElementById('payContinueBtn')?.addEventListener('click', () => {
    if (!payDraft) return;
    if (payDraft.step === 1) submitClientPayment();
  });
  document.getElementById('payCancelBtn')?.addEventListener('click', closeClientPayment);
  document.getElementById('paySubmitBtn')?.addEventListener('click', submitClientPayment);
  document.getElementById('payDoneBtn')?.addEventListener('click', closeClientPayment);
  document.getElementById('settleLater')?.addEventListener('click', closeSettlement);
  document.getElementById('settleClose')?.addEventListener('click', closeSettlement);
  document.getElementById('settleDone')?.addEventListener('click', closeSettlement);
  document.getElementById('settleContinue')?.addEventListener('click', () => {
    if (!settleDraft) return;
    settleDraft.step = 2;
    showSettlePayError('');
    renderSettlement();
  });
  document.getElementById('settleBack')?.addEventListener('click', () => {
    if (!settleDraft) return;
    settleDraft.step = 1;
    showSettlePayError('');
    renderSettlement();
  });
  document.getElementById('settlePay')?.addEventListener('click', () => {
    submitSettlementPayment();
  });
  document.getElementById('settleProofFile')?.addEventListener('change', (e) => {
    const name = document.getElementById('settleProofFileName');
    const file = e.target?.files?.[0];
    if (name) name.textContent = file?.name || 'No file chosen';
    showSettlePayError('');
  });
  document.getElementById('settleReceiptBtn')?.addEventListener('click', () => {
    if (!settleDraft) return;
    if (!settleDraft.flow?.settlement?.receipt) return;
    settleDraft.step = 4;
    renderSettlement();
  });
  document.getElementById('settleInvoiceBack')?.addEventListener('click', () => {
    if (!settleDraft) return;
    settleDraft.step = 3;
    renderSettlement();
  });
  document.getElementById('settleInvoiceDone')?.addEventListener('click', closeSettlement);
  document.getElementById('settleMethods')?.addEventListener('click', (e) => {
    const button = e.target.closest('[data-settle-method]');
    if (!button || !settleDraft) return;
    settleDraft.method = button.dataset.settleMethod;
    showSettlePayError('');
    renderSettlement();
  });
  document.getElementById('settlePayModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'settlePayModal') closeSettlement();
  });
  document.getElementById('payMethodList')?.addEventListener('click', (e) => {
    const button = e.target.closest('[data-pay-method]');
    if (!button || !payDraft) return;
    payDraft.method = button.dataset.payMethod;
    renderPayMethods();
  });
  document.getElementById('clientPayModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'clientPayModal') closeClientPayment();
  });
  document.getElementById('closeJobDetailModal')?.addEventListener('click', closeJobDetail);
  document.getElementById('jobDetailModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'jobDetailModal') closeJobDetail();
  });
  document.getElementById('closeMatchResultsBtn')?.addEventListener('click', closeMatchResultsModal);
  document.getElementById('matchResultsDoneBtn')?.addEventListener('click', closeMatchResultsModal);
  document.getElementById('matchViewAllBtn')?.addEventListener('click', () => {
    const job = state.jobs.find((j) => j.id === state.viewingMatchJobId);
    if (job) openCompareAgencies(job);
  });
  document.getElementById('closeCompareAgenciesBtn')?.addEventListener('click', closeCompareAgencies);
  document.getElementById('compareAgenciesModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'compareAgenciesModal') closeCompareAgencies();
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
  document.getElementById('closeAgencyComparisonBtn')?.addEventListener('click', closeAgencyComparison);
  document.getElementById('agencyComparisonModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'agencyComparisonModal') closeAgencyComparison();
  });
  document.getElementById('closeRateAgencyBtn')?.addEventListener('click', closeRateAgency);
  document.getElementById('rateCancelBtn')?.addEventListener('click', closeRateAgency);
  document.getElementById('rateSubmitBtn')?.addEventListener('click', () => { submitRateAgency(); });
  document.getElementById('rateAgencyModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'rateAgencyModal') closeRateAgency();
  });
  document.getElementById('rateStars')?.addEventListener('click', (e) => {
    if (rateDraft?.locked) return;
    const star = e.target.closest('[data-star]');
    if (!star) return;
    paintRateStars(Number(star.getAttribute('data-star')));
    const error = document.getElementById('rateError');
    if (error) error.hidden = true;
  });
  document.getElementById('matchResultsGoMatchedBtn')?.addEventListener('click', () => {
    closeMatchResultsModal();
    const job = state.jobs.find((j) => j.id === state.viewingMatchJobId);
    if (window.clientPortalShowView) window.clientPortalShowView('requests');
    if (job) openMatchResultsModal(job, state.matches[job.id] || []);
  });
  document.getElementById('matchResultsModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'matchResultsModal') closeMatchResultsModal();
  });

  document.getElementById('anRangePreset')?.addEventListener('change', () => {
    const custom = document.getElementById('anRangeCustomWrap');
    if (custom) custom.style.display = document.getElementById('anRangePreset').value === 'custom' ? 'flex' : 'none';
    renderAnalytics();
  });
  document.getElementById('dashTrendPreset')?.addEventListener('change', () => {
    const custom = document.getElementById('dashTrendCustomWrap');
    if (custom) custom.style.display = document.getElementById('dashTrendPreset').value === 'custom' ? 'flex' : 'none';
    renderDashboardTrendChart();
  });
  document.getElementById('dashTrendFrom')?.addEventListener('change', renderDashboardTrendChart);
  document.getElementById('dashTrendTo')?.addEventListener('change', renderDashboardTrendChart);
  document.getElementById('anRangeFrom')?.addEventListener('change', renderAnalytics);
  document.getElementById('anRangeTo')?.addEventListener('change', renderAnalytics);
  const readJobPostingFilter = () => {
    state.jobPostingFilter = {
      search: document.getElementById('jobFilterSearch')?.value || '',
      status: document.getElementById('jobFilterStatus')?.value || '',
      from: document.getElementById('jobFilterFrom')?.value || '',
      to: document.getElementById('jobFilterTo')?.value || '',
    };
    renderRequestsView();
  };
  ['jobFilterSearch', 'jobFilterFrom', 'jobFilterTo'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', readJobPostingFilter);
    document.getElementById(id)?.addEventListener('change', readJobPostingFilter);
  });
  document.getElementById('requestSectionTabs')?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-request-pane]');
    if (!btn) return;
    showRequestPane(btn.dataset.requestPane);
  });
  document.getElementById('postingStatusTabs')?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-posting-tab]');
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    state.postingStatusTab = btn.dataset.postingTab || 'all';
    applyRequestPane();
    renderRequestsView();
  });
  document.getElementById('requestsCostCompareBtn')?.addEventListener('click', () => {
    const job = state.jobs.find((item) => item.id === (state.viewingMatchJobId || state.activeJobId)) || getJobForRecommendations();
    if (job) openCompareAgencies(job);
    else Swal.fire('No posting', 'Post a job before comparing agencies.', 'info');
  });
  document.getElementById('matchOtherSearch')?.addEventListener('input', () => {
    const job = state.jobs.find((j) => j.id === state.viewingMatchJobId);
    openMatchResultsModal(job, state.matches[job?.id]);
  });
  document.getElementById('matchedOtherSearch')?.addEventListener('input', renderMatchedView);
  const startInput = document.getElementById('startDate');
  const endInput = document.getElementById('endDate');
  startInput?.addEventListener('change', () => {
    if (!endInput || !startInput.value) return;
    endInput.min = startInput.value;
    if (endInput.value && endInput.value < startInput.value) endInput.value = startInput.value;
  });
  endInput?.addEventListener('change', () => {
    if (!startInput || !endInput.value) return;
    if (startInput.value && endInput.value < startInput.value) {
      Swal.fire('Invalid dates', 'End date must be on or after the start date.', 'warning');
      endInput.value = startInput.value;
    }
  });

  document.body.addEventListener('click', (e) => {
    const reportBtn = e.target.closest('#reportAgencyUserBtn');
    if (reportBtn) {
      window.FarmEZSupportTickets?.openReportUserModal({
        reporterType: 'client',
        reportedParty: reportBtn.dataset.agencyName || 'Agency',
        reportedPartyId: reportBtn.dataset.agencyId || null,
        relatedJobId: reportBtn.dataset.jobId || reportBtn.dataset.flowId || null,
        subject: `Report regarding ${reportBtn.dataset.agencyName || 'agency'}`,
      });
    }
  });

  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const agencyId = btn.dataset.agencyId;
    const jobId = btn.dataset.jobId;
    if (e.target.closest('.action-menu-btn')) return;
    if (action === 'delete-conversation') {
      askDeleteClientMessage(btn.dataset.flowId, btn.dataset.chatKey);
      return;
    }
    if (action === 'open-job' && jobId) {
      if (e.target.closest('button, a, input, select, textarea')) return;
      openJobDetail(jobId);
    }
    if (action === 'open-agreement') openAgreementRecord(jobId, agencyId);
    if (action === 'view-profile') showAgencyProfile(agencyId);
    if (action === 'rate-agency') {
      const rateJob = state.jobs.find((j) => j.id === (jobId || state.activeJobId || state.viewingMatchJobId));
      openRateAgency(agencyId, btn.dataset.agencyName, rateJob);
    }
    if (action === 'worker-skills') {
      const name = btn.dataset.name || 'Worker';
      const list = decodeURIComponent(btn.dataset.skills || '').split('|').filter(Boolean);
      Swal.fire({
        title: `${name}'s other skills`,
        html: list.length ? `<ul style="text-align:left;line-height:1.8;margin:0;">${list.map((skill) => `<li>${escapeHtml(skill)}</li>`).join('')}</ul>` : '<p>No other skills listed.</p>',
        confirmButtonColor: '#1f7b3e',
      });
      return;
    }
    if (action === 'view-job-scales') {
      const scaleJob = state.jobs.find((item) => item.id === (jobId || state.viewingMatchJobId || state.activeJobId));
      if (scaleJob) openJobScaleDetails(scaleJob);
      return;
    }
    if (action === 'view-match-scales') {
      openMatchScaleDetails(agencyId, jobId);
      return;
    }
    if (action === 'view-comparison') openAgencyComparison(agencyId, jobId);
    if (action === 'chat-now') openChatWithAgency(agencyId, jobId || state.viewingMatchJobId, true);
    if (action === 'confirm-selected') closeCompareAgencies();
    if (action === 'send-request') {
      if (jobId) state.activeJobId = jobId;
      else if (state.viewingMatchJobId) state.activeJobId = state.viewingMatchJobId;
      closeAgencyComparison();
      closeCompareAgencies();
      submitRequestToAgency(agencyId);
    }
    if (action === 'confirm-completion' && jobId) {
      const settleJob = state.jobs.find((j) => j.id === jobId) || jobStubForPayment(jobId);
      if (settleJob) openSettlement(settleJob);
      return;
    }
    if (action === 'confirm-offer' && jobId) {
      const offerJob = state.jobs.find((j) => j.id === jobId);
      if (offerJob) confirmClientOfferForJob(offerJob);
    }
    if (action === 'confirm-agency' && jobId) {
      const approvedJob = state.jobs.find((j) => j.id === jobId);
      if (approvedJob) handleJobAction(approvedJob, 'Confirm Agency');
    }
    if ((action === 'accept-agreement' || action === 'upload-signed-scan') && jobId) {
      const agreeJob = state.jobs.find((j) => j.id === jobId);
      if (agreeJob) handleJobAction(agreeJob, 'Upload Signed Scan');
    }
    if (action === 'compare-costs' && jobId) {
      const compareJob = state.jobs.find((j) => j.id === jobId);
      if (compareJob) {
        matchAgenciesForJob(compareJob);
        openCompareAgencies(compareJob);
      }
    }
    if (action === 'view-matches' && jobId) {
      state.viewingMatchJobId = jobId;
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) matchAgenciesForJob(job);
      persistAll();
      openMatchResultsModal(job, state.matches[jobId] || []);
    }
    if (action === 'chat-job' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job?.agencyId) openChatWithAgency(job.agencyId, jobId);
      else Swal.fire('No agency selected', 'Match and select an agency first.', 'info');
    }
    if (action === 'review-contract' && jobId) {
      if (window.clientPortalShowView) window.clientPortalShowView('contracts');
    }
    if ((action === 'view-deployment' || action === 'job-progress') && jobId) {
      let job = state.jobs.find((j) => j.id === jobId);
      if (!job) {
        const Flow = flowApi();
        const client = getClientInfo();
        const flow = Flow?.getFlowsForClient?.(client.id, client.name)?.find((item) => String(item.jobId) === String(jobId));
        if (flow) {
          job = {
            id: flow.jobId,
            title: flow.jobTitle,
            agencyId: flow.agencyId,
            agencyName: flow.agencyName,
            status: Flow.getClientLabel ? Flow.getClientLabel(flow.flowStatus) : flow.flowStatus,
            farmSites: flow.farmSites || [],
            workersAssigned: flow.deployment?.workersAssigned || 0,
            deploymentStatus: flow.deployment?.status || '',
            deploymentDetails: {
              workersAssigned: flow.deployment?.workersAssigned || 0,
              deploymentStatus: flow.deployment?.status || '',
              agencyContactPerson: flow.deployment?.agencyContactPerson || flow.agencyName,
              agencyContactPhone: flow.deployment?.agencyContactPhone || '',
              workerTracks: flow.deployment?.workerTracks || [],
              siteAssignments: flow.deployment?.siteAssignments || [],
              farmSites: flow.farmSites || [],
            },
            startDate: flow.startDate,
            endDate: flow.endDate,
            startTime: flow.startTime,
            endTime: flow.endTime,
          };
        }
      }
      if (job) showDeploymentDetails(job);
    }
    if (action === 'end-arrangement' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) promptEndArrangement(job);
    }
    if (action === 'request-extension' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) promptClientExtension(job);
    }
    if (action === 'accept-workers' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) handleJobAction(job, 'Accept Proposed Workers');
    }
    if (action === 'confirm-extension' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) handleJobAction(job, 'Confirm Extension');
    }
    if (action === 'decline-extension' && jobId) {
      const job = state.jobs.find((j) => j.id === jobId);
      if (job) handleJobAction(job, 'Decline Extension');
    }
  });

  document.getElementById('conversationList')?.addEventListener('click', (e) => {
    const item = e.target.closest('.conv-item');
    if (!item) return;
    state.activeChatFlowId = item.dataset.flowId || null;
    state.activeChatAgencyId = item.dataset.agencyId;
    if (item.dataset.jobId) state.activeJobId = item.dataset.jobId;
    renderMessagesView();
  });

  document.getElementById('chatSendBtn')?.addEventListener('click', () => {
    const input = document.getElementById('chatMessageInput');
    if (input?.value.trim()) {
      sendChatMessage(input.value);
      input.value = '';
    }
  });

  document.getElementById('chatMessageInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      document.getElementById('chatSendBtn')?.click();
    }
  });

  document.getElementById('chatSubmitRequestBtn')?.addEventListener('click', () => {
    if (state.activeChatAgencyId) submitRequestToAgency(state.activeChatAgencyId);
  });

  document.body.addEventListener('click', (e) => {
    if (e.target.closest('#backToMatchesBtn')) {
      const job = state.jobs.find((j) => j.id === (state.viewingMatchJobId || state.activeJobId));
      if (window.clientPortalShowView) window.clientPortalShowView('requests');
      if (job) openMatchResultsModal(job, state.matches[job.id] || []);
    }
  });

  ['filterLocation', 'filterService', 'filterRate', 'filterRating', 'filterVerification'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => {
      state.filterMatched = {
        location: document.getElementById('filterLocation')?.value || '',
        service: document.getElementById('filterService')?.value || '',
        rate: document.getElementById('filterRate')?.value || '',
        rating: document.getElementById('filterRating')?.value || '',
        verification: document.getElementById('filterVerification')?.value || '',
      };
      renderMatchedView();
    });
    document.getElementById(id)?.addEventListener('change', () => {
      state.filterMatched.verification = document.getElementById('filterVerification')?.value || '';
      renderMatchedView();
    });
  });

  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-contract-action]');
    if (!btn) return;
    const con = state.contracts.find((c) => c.id === btn.dataset.contractId);
    if (!con) return;
    const act = btn.dataset.contractAction;
    const job = state.jobs.find((j) => j.id === con.jobId);
    if (act === 'view') {
      const Flow = flowApi();
      const file = (con.flowId && Flow?.getFlowById(con.flowId)?.contract) || Flow?.getFlow(con.jobId, con.agencyId)?.contract || con;
      Swal.fire({
        title: 'Signed contract scan',
        html: `<p style="text-align:left;">${escapeHtml(con.jobTitle || 'Job')} with <strong>${escapeHtml(con.agencyName || 'Agency')}</strong>.</p>
          ${file.fileName ? `<p style="text-align:left;font-size:13px;"><i class="fas fa-file-pdf"></i> ${escapeHtml(file.fileName)}</p>` : ''}
          <p style="text-align:left;font-size:13px;">Source: ${escapeHtml(contractUploadPartyLabel(file.uploadedBy ? file : con))}</p>
          ${file.fileOmitted ? `<p style="text-align:left;font-size:13px;">${escapeHtml(file.omitReason || 'This file was too large to open. Ask the agency to upload a smaller PDF.')}</p>` : ''}
          ${file.notes ? `<p style="text-align:left;font-size:13px;">Notes: ${escapeHtml(file.notes)}</p>` : ''}
          ${Flow?.contractFileHtml ? Flow.contractFileHtml(file) : ''}`,
        showCancelButton: !!file.fileData,
        cancelButtonText: 'Download',
        confirmButtonText: 'Close',
        confirmButtonColor: '#1f7b3e',
      }).then((res) => {
        if (res.dismiss === Swal.DismissReason.cancel) Flow?.downloadContractFile?.(file);
      });
    }
    if (act === 'download') {
      const Flow = flowApi();
      const file = (con.flowId && Flow?.getFlowById(con.flowId)?.contract) || Flow?.getFlow(con.jobId, con.agencyId)?.contract || con;
      if (!Flow?.downloadContractFile?.(file)) {
        Swal.fire('No file', 'No signed contract file is attached yet.', 'info');
      }
    }
    if (act === 'upload' && job) promptClientUploadContract(job);
    if (act === 'confirm' && job) promptClientUploadContract(job);
    if (act === 'revision' && job) handleJobAction(job, 'Request Revision');
    if (act === 'extend' && job) promptClientExtension(job);
    if (act === 'end' && job) handleJobAction(job, 'End Arrangement');
  });

  document.getElementById('clientUploadContractBtn')?.addEventListener('click', () => {
    openClientUploadContractPicker();
  });
}


export function syncAdminJobOverrides() {
  const reg = window.FarmEZMockRegistry;
  if (!reg || !state.jobs) return;
  const adminJobs = reg.getJobRequests();
  state.jobs.forEach((job) => {
    const match = adminJobs.find((j) => j.jobId === job.id);
    if (!match) return;
    if (['terminated', 'cancelled'].includes(String(match.status).toLowerCase())) {
      job.status = match.status === 'terminated' ? 'Terminated by Admin' : 'Cancelled';
      job.adminNotice = match.terminatedReason;
    }
  });
}


export function openLatestMatches() {
  const job = getJobForRecommendations();
  if (window.clientPortalShowView) window.clientPortalShowView('requests');
  if (!job) return;
  state.viewingMatchJobId = job.id;
  state.activeJobId = job.id;
  showRequestPane('matches');
  openMatchResultsModal(job, state.matches[job.id] || matchAgenciesForJob(job));
}


export function openNotification(note) {
  const blob = `${note?.category || ''} ${note?.title || ''} ${note?.message || ''}`.toLowerCase();
  const jobId = note?.refId;
  if (blob.includes('contract') || blob.includes('agreement')) {
    window.clientPortalShowView?.('contracts');
    return;
  }
  if (blob.includes('message') || blob.includes('chat')) {
    window.clientPortalShowView?.('messages');
    return;
  }
  if (blob.includes('ticket') || blob.includes('help')) {
    window.clientPortalShowView?.('help');
    return;
  }
  const job = jobId ? state.jobs.find((item) => item.id === jobId) : null;
  if (job) {
    state.viewingMatchJobId = job.id;
    state.activeJobId = job.id;
  }
  window.clientPortalShowView?.('requests');
  if (blob.includes('match') || blob.includes('agenc')) {
    showRequestPane('matches');
    if (job) openMatchResultsModal(job, state.matches[job.id] || []);
    return;
  }
  showRequestPane('postings');
  renderAll();
}
