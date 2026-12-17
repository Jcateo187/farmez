/**
 * FarmEZ Job Request Flow — Contracts, Extensions, Schedule Conflicts & Deployment
 * Modular slice extracted from shared/js/core/job-request-flow.js
 */

import { CONTRACT_TYPES, FLOW, isImageFileSource, isPdfFileSource, isValidFileSource } from './01-storage-sync.js?v=20261217s';
import { addMessage, setFlowStatus, uid, upsertFlow } from './02-lifecycle.js?v=20261217s';

export function contractUploadAllowed(record) {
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


export function hasNotarizedContract(record) {
  return Boolean(record?.contract?.fileName);
}


export function canDeployWorkers(record) {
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


export function declineRequest(record, reason) {
  record.declineReason = reason;
  record.clientMessage = 'Agency declined your request. You may select another matched agency.';
  setFlowStatus(record, FLOW.REJECTED, { declineReason: reason, clientMessage: record.clientMessage });
  addMessage(record, 'system', `Agency declined request. Reason: ${reason}`);
  return record;
}


export function uploadContract(record, payload) {
  if (!contractUploadAllowed(record)) {
    throw new Error('Approve the request first, then upload the signed contract scan after face-to-face signing.');
  }
  const fileName = String(payload?.fileName || '').trim();
  const fileData = String(payload?.fileData || '');
  if (!fileName || !isValidFileSource(fileData)) {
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


export function contractFileHtml(contract) {
  const file = contract?.fileData ? contract : contract?.contract;
  if (!file?.fileData) return '';
  const src = String(file.fileData);
  if (isImageFileSource(src, file.mimeType, file.fileName)) {
    return `<img src="${src}" alt="" style="max-width:100%;max-height:280px;border-radius:8px;margin-top:8px;">`;
  }
  if (isPdfFileSource(src, file.mimeType, file.fileName)) {
    return `<iframe src="${src}" title="Agreement" style="width:100%;height:280px;border:1px solid #d7ebda;border-radius:8px;margin-top:8px;"></iframe>`;
  }
  if (/^https?:\/\//i.test(src)) {
    return `<p style="margin-top:8px;"><a href="${src}" target="_blank" rel="noopener noreferrer">Open uploaded contract</a></p>`;
  }
  return '';
}


export function downloadContractFile(contract) {
  const file = contract?.fileData ? contract : contract?.contract;
  if (!file?.fileData || typeof document === 'undefined') return false;
  const src = String(file.fileData);
  if (/^https?:\/\//i.test(src)) {
    window.open(src, '_blank', 'noopener,noreferrer');
    return true;
  }
  const link = document.createElement('a');
  link.href = src;
  link.download = file.fileName || 'agreement';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}


export function requestRevision(record) {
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


export function signContract() {
  throw new Error('E-sign is disabled. Sign the contract face to face, then upload a photo or scan in Contract Vault.');
}


export function bothPartiesSigned(record) {
  return !!(record?.contract?.fileName);
}


export function finalizeIfFullySigned(record) {
  if (record?.contract?.fileName) record.contract.status = 'Signed scan on file';
  return upsertFlow(record);
}


export function confirmAgreement() {
  throw new Error('E-sign is disabled. Sign face to face with the agency, then upload the signed scan in Contract Vault.');
}


export function canTerminateArrangement(record) {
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


export function adminContractStatus(record) {
  if (!record) return 'No partnership record';
  if (record.flowStatus === FLOW.TERMINATED) return record.contract?.status || 'Ended';
  if (!record.contract) return 'No agreement on file';
  return record.contract.status || 'On file';
}


export function terminateArrangement(record, payload) {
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


export function proposeWorkerCount(record, payload) {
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


export function acceptProposedWorkerCount(record) {
  if (!record.proposedWorkersNeeded) return record;
  record.workersNeeded = record.proposedWorkersNeeded;
  addMessage(record, 'client', `Accepted proposed worker count: ${record.workersNeeded}.`);
  record.clientMessage = `Worker count updated to ${record.workersNeeded}.`;
  return upsertFlow(record);
}


export function datesOverlap(startA, endA, startB, endB) {
  if (!startA || !endA || !startB || !endB) return false;
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();
  if (Number.isNaN(a1) || Number.isNaN(a2) || Number.isNaN(b1) || Number.isNaN(b2)) return false;
  return a1 <= b2 && b1 <= a2;
}


export function findWorkerScheduleConflicts(allFlows, workerIds, startDate, endDate, exceptFlowId) {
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


export function requestExtension(record, payload) {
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


export function confirmExtension(record, payload) {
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


export function declineExtension(record) {
  if (record.extension) record.extension.status = 'declined';
  const back = record.preExtensionStatus || FLOW.JOB_IN_PROGRESS;
  setFlowStatus(record, back);
  addMessage(record, 'system', 'Extension was declined. Original end date still applies.');
  return record;
}


export function deployWorkers(record, payload) {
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


export function updateJobStatus(record, status) {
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
