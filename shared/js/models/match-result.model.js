/**
 * FarmEZ Model — MatchResult Entity & Firebase DSS Matching Repository
 *
 * Preserves Firebase DSS matching rules/weights (FarmEZMatchingConfig) while
 * reading/writing the computed match records from Supabase PostgreSQL.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Models = root.FarmEZMVVM.Models || {};
  root.FarmEZMVVM.Models.MatchResult = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function toPercent(rawScore) {
    const n = Number(rawScore || 0);
    if (!Number.isFinite(n)) return 0;
    return n <= 1 ? Math.round(n * 100) : Math.round(n);
  }

  function fromRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rawScore = raw.score ?? raw.compatibility_score ?? 0;
    const agencyId = String(raw.agency_id || raw.agencyId || raw.id || '');
    return {
      id: agencyId,
      agencyId,
      laborRequestId: String(raw.labor_request_id || raw.laborRequestId || ''),
      name: String(raw.agency_name || raw.name || 'Matched Agency'),
      score: toPercent(rawScore),
      rawScore: Number(rawScore) || 0,
      matchRank: Number(raw.match_rank ?? raw.matchRank ?? 0) || 0,
      distanceKm: raw.distance_km != null ? Number(raw.distance_km) : (raw.distanceKm != null ? Number(raw.distanceKm) : null),
      qualifiedWorkers: Number(raw.qualified_workers ?? raw.qualifiedWorkers ?? 0) || 0,
      softFallback: Boolean(raw.soft_fallback ?? raw.softFallback),
      breakdown: raw.breakdown || {},
      verified: true,
      fromFirebase: true,
    };
  }

  class MatchResultRepository {
    constructor(apiProvider, configProvider) {
      this._apiProvider = apiProvider || (() => root.farmezAPI);
      this._configProvider = configProvider || (() => root.FarmEZMatchingConfig);
    }

    _api() {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api) throw new Error('FarmEZ API is not ready yet.');
      return api;
    }

    getActiveDssWeights() {
      const cfg = typeof this._configProvider === 'function' ? this._configProvider() : this._configProvider;
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (cfg && typeof cfg.getActiveWeights === 'function') return cfg.getActiveWeights();
      return (api && api.DEFAULT_WEIGHTS) || {
        skillMatch: 0.30,
        locationProximity: 0.20,
        workerCapacity: 0.15,
        rateMatch: 0.10,
        experience: 0.10,
        rating: 0.15,
      };
    }

    getTopN() {
      const cfg = typeof this._configProvider === 'function' ? this._configProvider() : this._configProvider;
      return (cfg && cfg.TOP_N) || 10;
    }

    /** Execute Firebase DSS rules for a Supabase labor request and persist ranked results to Supabase. */
    async computeForRequest(requestId) {
      const api = this._api();
      if (typeof api.matchRequestToAgencies !== 'function') return [];
      const rows = await api.matchRequestToAgencies(
        String(requestId),
        this.getActiveDssWeights(),
        this.getTopN()
      );
      return (rows || []).map(fromRecord).filter(Boolean);
    }

    async listForRequest(requestId) {
      if (!requestId) return [];
      const rows = await this._api().getMatchesForRequest(String(requestId));
      return (rows || [])
        .map(fromRecord)
        .filter(Boolean)
        .sort((a, b) => (a.matchRank || 999) - (b.matchRank || 999) || b.score - a.score);
    }

    async listForClient(clientId) {
      if (!clientId) return null;
      const api = this._api();
      if (typeof api.getMatchesForClient !== 'function') return null;
      const rows = await api.getMatchesForClient(String(clientId));
      const grouped = {};
      (rows || []).map(fromRecord).filter(Boolean).forEach((m) => {
        if (!m.laborRequestId) return;
        if (!grouped[m.laborRequestId]) grouped[m.laborRequestId] = [];
        grouped[m.laborRequestId].push(m);
      });
      Object.keys(grouped).forEach((reqId) => {
        grouped[reqId].sort((a, b) => (a.matchRank || 999) - (b.matchRank || 999) || b.score - a.score);
      });
      return grouped;
    }

    async listForAgency(agencyId) {
      if (!agencyId) return [];
      const rows = await this._api().getMatchesForAgency(String(agencyId));
      return (rows || [])
        .map(fromRecord)
        .filter(Boolean)
        .sort((a, b) => b.score - a.score);
    }

    async listAll() {
      const rows = await this._api().getAllJobMatches();
      return (rows || []).map(fromRecord).filter(Boolean);
    }
  }

  return {
    toPercent,
    fromRecord,
    Repository: MatchResultRepository,
  };
});
