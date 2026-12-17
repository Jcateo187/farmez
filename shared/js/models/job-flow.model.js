/**
 * FarmEZ Model — JobFlow Entity & Supabase Repository
 *
 * Manages the Client <-> Agency job lifecycle (request_sent -> offer_pending ->
 * agreement_confirmed -> workers_deployed -> job_completed -> rated_archived)
 * backed by Supabase PostgreSQL + Supabase Storage for uploaded contracts/proofs.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Models = root.FarmEZMVVM.Models || {};
  root.FarmEZMVVM.Models.JobFlow = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const ACTIVE_STATUSES = new Set([
    'request_sent',
    'waiting',
    'offer_pending',
    'offer_confirmed',
    'workers_confirmed',
    'agency_approved',
    'contract_pending_review',
    'revision_requested',
    'agreement_confirmed',
    'workers_deployed',
    'job_in_progress',
    'extension_pending',
  ]);

  const COMPLETED_STATUSES = new Set([
    'job_completed',
    'rated_archived',
    'terminated_by_parties',
  ]);

  function fromRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      ...raw,
      id: String(raw.id || ''),
      jobId: String(raw.jobId || raw.job_id || ''),
      clientId: String(raw.clientId || raw.client_id || ''),
      clientName: String(raw.clientName || raw.client_name || ''),
      agencyId: String(raw.agencyId || raw.agency_id || ''),
      agencyName: String(raw.agencyName || raw.agency_name || ''),
      jobTitle: String(raw.jobTitle || raw.title || raw.job_title || ''),
      flowStatus: String(raw.flowStatus || raw.flow_status || 'request_sent'),
      updatedAt: raw.updatedAt || raw.updated_at || raw.createdAt || raw.created_at || '',
    };
  }

  function summarizeCounts(flows) {
    const list = Array.isArray(flows) ? flows : [];
    const summary = {
      total: list.length,
      incoming: 0,
      inProgress: 0,
      completed: 0,
      rejected: 0,
    };
    list.forEach((f) => {
      const st = String(f?.flowStatus || '').toLowerCase();
      if (st === 'request_sent') summary.incoming += 1;
      else if (st === 'rejected') summary.rejected += 1;
      else if (COMPLETED_STATUSES.has(st)) summary.completed += 1;
      else if (ACTIVE_STATUSES.has(st)) summary.inProgress += 1;
    });
    return summary;
  }

  class JobFlowRepository {
    constructor(apiProvider) {
      this._apiProvider = apiProvider || (() => root.farmezAPI);
    }

    _api() {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api) throw new Error('FarmEZ API is not ready yet.');
      return api;
    }

    async save(flow) {
      if (!flow || !flow.id) throw new Error('Job flow is missing an id.');
      await this._api().saveJobFlow(String(flow.id), flow);
      return fromRecord(flow);
    }

    async list(scope = {}) {
      const rows = await this._api().listJobFlows(scope);
      return (rows || [])
        .map(fromRecord)
        .filter(Boolean)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    }

    subscribe(scope, callback) {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api || typeof api.subscribeJobFlows !== 'function') return () => {};
      return api.subscribeJobFlows(scope || {}, (rows) => {
        const list = (rows || [])
          .map(fromRecord)
          .filter(Boolean)
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        callback(list);
      });
    }

    async patchWorkerAvailability(flowId, workerKey, record) {
      await this._api().patchWorkerAvailability(String(flowId), String(workerKey), record);
    }
  }

  return {
    ACTIVE_STATUSES,
    COMPLETED_STATUSES,
    fromRecord,
    summarizeCounts,
    Repository: JobFlowRepository,
  };
});
