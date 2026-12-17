/**
 * FarmEZ Job Request Flow — Off-App Settlement, Receipts, Ratings & Filters
 * Modular slice extracted from shared/js/core/job-request-flow.js
 */

import { AGENCY_FILTER_MAP, DAILY_RATE_DEFAULT, FLOW, isValidFileSource } from './01-storage-sync.js?v=20261217s';
import { setFlowStatus, upsertFlow } from './02-lifecycle.js?v=20261217s';

export const SERVICE_FEE_RATE = 0.10;

export const PAY_METHOD_LABELS = {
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
export const FARMEZ_PAYMENT_DETAILS = {
  accountName: 'FarmEZ Platform',
  gcashName: 'FarmEZ Payments',
  gcashNumber: '0917 000 0000',
  bankName: 'BDO',
  bankAccountName: 'FarmEZ Inc.',
  bankAccountNumber: '0012 3456 7890',
  instructions: 'Pay the full amount to FarmEZ using your own GCash, Maya, or bank app. Do not use in-app checkout — copy these details in your external app. After you pay, upload a photo or screenshot of the receipt with the transaction reference.',
};


export function settlementDayCount(record) {
  const start = new Date(record?.deployment?.startDate || record?.startDate || record?.dateNeeded || '');
  const end = new Date(record?.deployment?.endDate || record?.endDate || '');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
}


export function settlementQuote(record) {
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


export function settlementNote(record, note) {
  const settlement = record.settlement;
  if (!settlement) return;
  if (!Array.isArray(settlement.history)) settlement.history = [];
  settlement.history.push({ at: new Date().toISOString(), note });
}


export function confirmOwnerCompletion(record) {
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


export function recordOwnerPayment(record, payload) {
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
  if (!isValidFileSource(proofData) || !proofName) {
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


export function confirmAgencyPayment(record) {
  return verifyAndReleasePayment(record);
}


export function issueReceipt(record) {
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


export function buildSettlementReceipt(record, settlement) {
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
export function verifyAndReleasePayment(record) {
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


export function rateAgency(record, rating, comment) {
  record.rating = { score: rating, comment: comment || '', ratedAt: new Date().toISOString() };
  setFlowStatus(record, FLOW.RATED_ARCHIVED);
  return record;
}


export function cancelClientRequest(record) {
  record.clientMessage = 'Request cancelled by client.';
  setFlowStatus(record, FLOW.REJECTED, { declineReason: 'Cancelled by client', clientMessage: record.clientMessage });
  return record;
}


export function matchesAgencyFilter(flow, filterKey) {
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
