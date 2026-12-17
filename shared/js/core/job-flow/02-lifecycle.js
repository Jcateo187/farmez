/**
 * FarmEZ Job Request Flow — Flow Lifecycle, Messages & Agency/Client Queries
 * Modular slice extracted from shared/js/core/job-request-flow.js
 */

import { AGENCY_CATALOG, AGENCY_LABELS, CLIENT_LABELS, DAILY_RATE_MIN, FLOW, clampDailyRate, computeOfferTotal, formatDailyPeso, load, mergeMessageLists, messageKey, save } from './01-storage-sync.js?v=20261217s';

export function chatKey(jobId, agencyId) {
  return `${jobId}::${agencyId}`;
}


export function flowId(jobId, agencyId) {
  return `flow_${jobId}_${agencyId}`;
}


export function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}


export function getClientLabel(flowStatus) {
  return CLIENT_LABELS[flowStatus] || flowStatus;
}


export function getAgencyLabel(flowStatus, underReview) {
  if (flowStatus === FLOW.REQUEST_SENT && underReview) return 'Under Review';
  if (flowStatus === FLOW.CONTRACT_PENDING) return 'Ready to Deploy';
  if (flowStatus === FLOW.AGREEMENT_CONFIRMED) return 'Ready to Deploy';
  return AGENCY_LABELS[flowStatus] || flowStatus;
}


export function resolveAgencyCatalogId(agencyName, sessionId) {
  if (sessionId && AGENCY_CATALOG.some((a) => a.id === String(sessionId))) return String(sessionId);
  const name = String(agencyName || '').trim().toLowerCase();
  const hit = AGENCY_CATALOG.find((a) => a.name.toLowerCase() === name);
  if (hit) return hit.id;
  return sessionId ? String(sessionId) : null;
}


export function sameId(a, b) {
  return String(a == null ? '' : a) === String(b == null ? '' : b);
}


export const placeCityCache = Object.create(null);


export function locationLooksLikeCoords(text) {
  return /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(String(text || '').trim());
}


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


export function peekCity(lat, lng) {
  return placeCityCache[`${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`] || '';
}


export async function cityForCoordinates(lat, lng) {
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


export function getFlow(jobId, agencyId) {
  return load().find((f) => sameId(f.jobId, jobId) && sameId(f.agencyId, agencyId)) || null;
}


export function getFlowById(id) {
  return load().find((f) => sameId(f.id, id) || sameId(f.jobId, id)) || null;
}


export function legacyAgencyStatusToFlow(status) {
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


export function createFlowFromLegacyRequest(legacy, agencyId, agencyName) {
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


export function upsertFlow(record) {
  const flows = load();
  const idx = flows.findIndex((f) => f.id === record.id);
  record.updatedAt = new Date().toISOString();
  if (idx >= 0) flows[idx] = record;
  else flows.unshift(record);
  save(flows);
  return record;
}


export function createFlowFromJob(job, agency, clientInfo) {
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


export function setFlowStatus(record, status, extra) {
  record.flowStatus = status;
  if (extra) Object.assign(record, extra);
  return upsertFlow(record);
}


export function addMessage(record, sender, text) {
  const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
  if (!latest) return record;
  if (!latest.messages) latest.messages = [];
  latest.messages = mergeMessageLists(latest.messages, record && record.messages);
  latest.messages.push({ id: uid('msg'), sender, text, time: new Date().toISOString() });
  return upsertFlow(latest);
}


export function removeMessage(record, key) {
  const id = String(key || '');
  const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
  if (!latest || !id) return latest;
  latest.deletedMessageIds = [...new Set([...(latest.deletedMessageIds || []).map(String), id])];
  latest.messages = (latest.messages || []).filter((message) => messageKey(message) !== id);
  return upsertFlow(latest);
}


export function clearMessages(record) {
  const latest = (record && record.id && load().find((flow) => flow.id === record.id)) || record;
  if (!latest) return latest;
  const removed = (latest.messages || []).map((message) => messageKey(message)).filter(Boolean);
  latest.deletedMessageIds = [...new Set([...(latest.deletedMessageIds || []).map(String), ...removed])];
  latest.messages = [];
  return upsertFlow(latest);
}


export function syncClientJob(job, flow) {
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


export function flowToAgencyRequest(flow) {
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


export function unifyClientIdsByName(flows) {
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


export function getFlowsForAgency(agencyName, sessionId) {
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


export function getFlowsForClient(clientId, clientName) {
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


export function approveRequest(record) {
  setFlowStatus(record, FLOW.AGENCY_APPROVED, {
    acceptedAt: new Date().toISOString(),
    clientMessage: 'Agency accepted your request. Visit the agency office (walk-in) to sign the contract if you agree with the deal.',
  });
  addMessage(record, 'system', 'Agency accepted this job request. Client notified to walk in and sign the contract; agency will upload the notarized contract next.');
  return record;
}


export function confirmClientApproval(record) {
  if (!record || record.flowStatus !== FLOW.AGENCY_APPROVED) {
    throw new Error('The agency has not approved this request yet.');
  }
  setFlowStatus(record, FLOW.OFFER_CONFIRMED, {
    clientMessage: 'You confirmed this agency. They can deploy workers. Sign the paperwork face to face, then upload the signed scan in Contract Vault.',
  });
  addMessage(record, 'system', 'Client confirmed the agency. The agency can deploy workers. Upload the signed contract scan in Contract Vault after in-person signing.');
  return record;
}


export function markWaiting(record) {
  record.underReview = true;
  setFlowStatus(record, FLOW.WAITING, { underReview: true });
  record.clientMessage = 'The agency is still deciding on this request.';
  addMessage(record, 'system', 'Agency marked this request as waiting.');
  return record;
}


export function submitOffer(record, payload) {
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


export function confirmClientOffer(record) {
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


export function confirmWorkersAvailable(record) {
  if (!record || (record.flowStatus !== FLOW.OFFER_CONFIRMED && record.flowStatus !== FLOW.WORKERS_CONFIRMED)) {
    throw new Error('The client must confirm the offer before workers can be confirmed.');
  }
  setFlowStatus(record, FLOW.WORKERS_CONFIRMED);
  addMessage(record, 'system', 'Agency confirmed workers are available for this job.');
  record.clientMessage = 'The agency confirmed workers are available and will assign them next.';
  return record;
}
