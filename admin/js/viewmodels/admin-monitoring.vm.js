/**
 * FarmEZ ViewModel — AdminMonitoringViewModel
 *
 * Pure ViewModel (ZERO DOM calls):
 *   - Aggregates live job postings, job flows, and DSS match outputs from Supabase
 *   - Computes reactive KPI counts for Admin monitoring & analytics views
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
  root.FarmEZMVVM.ViewModels.AdminMonitoringViewModel = api.AdminMonitoringViewModel;
})(typeof window !== 'undefined' ? window : globalThis, function (root, deps) {
  'use strict';

  const { ObservableViewModel, JobPost, JobFlow, MatchResult } = deps;

  class AdminMonitoringViewModel extends ObservableViewModel {
    constructor(options = {}) {
      super({
        jobs: [],
        flows: [],
        matches: [],
        counts: {
          totalJobs: 0,
          matchedJobs: 0,
          totalFlows: 0,
          incoming: 0,
          inProgress: 0,
          completed: 0,
          rejected: 0,
        },
        loading: false,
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

    _computeCounts(jobs, flows, matches) {
      const flowCounts = JobFlow.summarizeCounts(flows);
      const matchedIds = new Set((matches || []).map((m) => m.laborRequestId).filter(Boolean));
      return {
        totalJobs: (jobs || []).length,
        matchedJobs: matchedIds.size,
        totalFlows: flowCounts.total,
        incoming: flowCounts.incoming,
        inProgress: flowCounts.inProgress,
        completed: flowCounts.completed,
        rejected: flowCounts.rejected,
      };
    }

    async loadAll() {
      this.setState({ loading: true, syncStatus: 'syncing', error: null });
      try {
        const [jobs, flows, matches] = await Promise.all([
          this.jobPosts.listAll(),
          this.jobFlows.list({ admin: true }),
          this.matchRepo.listAll(),
        ]);
        this.setState({
          jobs,
          flows,
          matches,
          counts: this._computeCounts(jobs, flows, matches),
          loading: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        return { jobs, flows, matches };
      } catch (err) {
        const msg = (err && err.message) || 'Could not load admin job monitoring data.';
        this.setState({ loading: false, syncStatus: 'error', error: msg });
        throw err;
      }
    }

    startSync() {
      if (typeof this._stopFlowSync === 'function') this._stopFlowSync();
      this._stopFlowSync = this.track(
        this.jobFlows.subscribe({ admin: true }, (flows) => {
          this.setState({
            flows,
            counts: this._computeCounts(this.get('jobs'), flows, this.get('matches')),
            syncStatus: 'synced',
            lastSyncedAt: new Date().toISOString(),
          });
        })
      );
      return this._stopFlowSync;
    }
  }

  return { AdminMonitoringViewModel };
});
