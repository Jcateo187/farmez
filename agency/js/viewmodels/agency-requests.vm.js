/**
 * FarmEZ ViewModel — AgencyRequestsViewModel
 *
 * Pure ViewModel (ZERO DOM calls):
 *   - Subscribes to incoming client job requests (Supabase Realtime job_flows)
 *   - Loads DSS-ranked client job matches for this agency (Supabase job_matches + labor_requests)
 *   - Computes live status counts (incoming, inProgress, completed, rejected)
 *   - Persists agency responses (accept, decline, offer, contract, deploy) with error tracking
 */
(function (root, factory) {
  let deps;
  if (typeof module === 'object' && module.exports) {
    deps = {
      ObservableViewModel: require('../../../shared/js/mvvm/observable.js').ObservableViewModel,
      JobPost: require('../../../shared/js/models/job-post.model.js'),
      JobFlow: require('../../../shared/js/models/job-flow.model.js'),
      MatchResult: require('../../../shared/js/models/match-result.model.js'),
    };
  } else {
    const mvvm = root.FarmEZMVVM || {};
    deps = {
      ObservableViewModel: mvvm.ObservableViewModel,
      JobPost: mvvm.Models && mvvm.Models.JobPost,
      JobFlow: mvvm.Models && mvvm.Models.JobFlow,
      MatchResult: mvvm.Models && mvvm.Models.MatchResult,
    };
  }
  const api = factory(root, deps);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.ViewModels = root.FarmEZMVVM.ViewModels || {};
  root.FarmEZMVVM.ViewModels.AgencyRequestsViewModel = api.AgencyRequestsViewModel;
})(typeof window !== 'undefined' ? window : globalThis, function (root, deps) {
  'use strict';

  const { ObservableViewModel, JobPost, JobFlow, MatchResult } = deps;

  class AgencyRequestsViewModel extends ObservableViewModel {
    constructor(options = {}) {
      super({
        agencyId: options.agencyId || '',
        agencyName: options.agencyName || '',
        flows: [],
        counts: { total: 0, incoming: 0, inProgress: 0, completed: 0, rejected: 0 },
        matches: [],
        loadingMatches: false,
        loadingFlows: false,
        savingAction: false,
        syncStatus: 'idle',
        error: null,
        lastSyncedAt: null,
      });

      this._apiProvider = options.apiProvider || (() => root.farmezAPI);
      this.jobPosts = options.jobPostRepo || new JobPost.Repository(this._apiProvider);
      this.jobFlows = options.jobFlowRepo || new JobFlow.Repository(this._apiProvider);
      this.matchRepo = options.matchRepo || new MatchResult.Repository(this._apiProvider, options.configProvider);
      this._stopFlowSync = null;
    }

    /** Load ranked DSS matches for this agency and enrich each with its JobPost details. */
    async loadMatches(agencyId, maxTop = 5) {
      const aid = String(agencyId || this.get('agencyId') || '').trim();
      if (!aid) return [];

      this.setState({ agencyId: aid, loadingMatches: true, error: null });
      try {
        const rawMatches = await this.matchRepo.listForAgency(aid);
        const top = rawMatches.slice(0, Math.max(1, maxTop));
        const enriched = await Promise.all(
          top.map(async (m) => {
            let req = null;
            try {
              if (m.laborRequestId) req = await this.jobPosts.getById(m.laborRequestId);
            } catch (e) { /* ignore missing request */ }
            return {
              match: {
                ...m,
                labor_request_id: m.laborRequestId,
                agency_id: m.agencyId,
                compatibility_score: m.rawScore,
              },
              req,
              score: m.score,
              title: req?.title || m.laborRequestId || 'Matched Job',
            };
          })
        );
        this.setState({
          matches: enriched,
          loadingMatches: false,
          lastSyncedAt: new Date().toISOString(),
        });
        return enriched;
      } catch (err) {
        const msg = (err && err.message) || 'Could not load agency matches.';
        this.setState({ loadingMatches: false, error: msg });
        throw err;
      }
    }

    /** Load incoming & active job flows once from Supabase. */
    async loadFlows(agencyId, agencyName) {
      const aid = String(agencyId || this.get('agencyId') || '').trim();
      const name = String(agencyName || this.get('agencyName') || '').trim();
      if (!aid && !name) return [];

      this.setState({ agencyId: aid, agencyName: name, loadingFlows: true, syncStatus: 'syncing', error: null });
      try {
        const flows = await this.jobFlows.list({ agencyId: aid, agencyName: name });
        this.setState({
          flows,
          counts: JobFlow.summarizeCounts(flows),
          loadingFlows: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        return flows;
      } catch (err) {
        const msg = (err && err.message) || 'Could not load job requests.';
        this.setState({ loadingFlows: false, syncStatus: 'error', error: msg });
        throw err;
      }
    }

    /** Subscribe to live Supabase Realtime updates for incoming client job posts. */
    startSync(agencyId, agencyName) {
      if (typeof this._stopFlowSync === 'function') this._stopFlowSync();
      const aid = String(agencyId || this.get('agencyId') || '').trim();
      const name = String(agencyName || this.get('agencyName') || '').trim();
      if (!aid && !name) return () => {};

      this.setState({ agencyId: aid, agencyName: name, syncStatus: 'syncing' });
      this._stopFlowSync = this.track(
        this.jobFlows.subscribe({ agencyId: aid, agencyName: name }, (flows) => {
          this.setState({
            flows,
            counts: JobFlow.summarizeCounts(flows),
            syncStatus: 'synced',
            lastSyncedAt: new Date().toISOString(),
          });
        })
      );
      return this._stopFlowSync;
    }

    /** Persist an agency workflow transition (accept/offer/contract/deploy/decline) to Supabase. */
    async saveFlowUpdate(flow) {
      if (!flow || !flow.id) throw new Error('Job flow is missing an id.');
      this.setState({ savingAction: true, syncStatus: 'syncing', error: null });
      try {
        const saved = await this.jobFlows.save(flow);
        const nextFlows = [saved, ...this.get('flows').filter((f) => f.id !== saved.id)];
        this.setState({
          flows: nextFlows,
          counts: JobFlow.summarizeCounts(nextFlows),
          savingAction: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        return saved;
      } catch (err) {
        const msg = (err && err.message) || 'Could not save job update.';
        this.setState({ savingAction: false, syncStatus: 'error', error: msg });
        throw err;
      }
    }
  }

  return { AgencyRequestsViewModel };
});
