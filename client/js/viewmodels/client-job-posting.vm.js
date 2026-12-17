/**
 * FarmEZ ViewModel — ClientJobPostingViewModel
 *
 * Pure ViewModel (ZERO DOM calls):
 *   - Orchestrates JobPost validation & persistence (Supabase)
 *   - Runs DSS agency matching (Firebase DSS rules -> results stored in Supabase)
 *   - Delivers selected job requests to agencies via JobFlow (Supabase + Realtime)
 *   - Exposes reactive observable state for ClientJobPostingView & portal UI
 */
(function (root, factory) {
  let deps;
  if (typeof module === 'object' && module.exports) {
    deps = {
      ObservableViewModel: require('../../../shared/js/mvvm/observable.js').ObservableViewModel,
      JobPost: require('../../../shared/js/models/job-post.model.js'),
      JobFlow: require('../../../shared/js/models/job-flow.model.js'),
      MatchResult: require('../../../shared/js/models/match-result.model.js'),
      Notification: require('../../../shared/js/models/notification.model.js'),
    };
  } else {
    const mvvm = root.FarmEZMVVM || {};
    deps = {
      ObservableViewModel: mvvm.ObservableViewModel,
      JobPost: mvvm.Models && mvvm.Models.JobPost,
      JobFlow: mvvm.Models && mvvm.Models.JobFlow,
      MatchResult: mvvm.Models && mvvm.Models.MatchResult,
      Notification: mvvm.Models && mvvm.Models.Notification,
    };
  }
  const api = factory(root, deps);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.ViewModels = root.FarmEZMVVM.ViewModels || {};
  root.FarmEZMVVM.ViewModels.ClientJobPostingViewModel = api.ClientJobPostingViewModel;
})(typeof window !== 'undefined' ? window : globalThis, function (root, deps) {
  'use strict';

  const { ObservableViewModel, JobPost, JobFlow, MatchResult, Notification } = deps;

  class ClientJobPostingViewModel extends ObservableViewModel {
    constructor(options = {}) {
      super({
        clientId: options.clientId || '',
        jobs: [],
        matchesByJobId: {},
        flows: [],
        activeJobId: null,
        loadingJobs: false,
        postingJob: false,
        matchingJobId: null,
        sendingRequest: false,
        syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
        error: null,
        lastSyncedAt: null,
      });

      this._apiProvider = options.apiProvider || (() => root.farmezAPI);
      this.jobPosts = options.jobPostRepo || new JobPost.Repository(this._apiProvider);
      this.jobFlows = options.jobFlowRepo || new JobFlow.Repository(this._apiProvider);
      this.matches = options.matchRepo || new MatchResult.Repository(this._apiProvider, options.configProvider);
      this.notifications = options.notificationRepo || new Notification.Repository(this._apiProvider);
      this._stopFlowSync = null;
    }

    /** Load all job postings & DSS matches for a client from Supabase. */
    async loadClientJobs(clientId, options = {}) {
      const cid = String(clientId || this.get('clientId') || '').trim();
      if (!cid) return { jobs: [], matchesByJobId: {} };

      this.setState({ clientId: cid, loadingJobs: true, syncStatus: 'syncing', error: null });
      try {
        const jobs = await this.jobPosts.listByClient(cid);
        // Publish jobs immediately so KPIs & job lists render before matches finish loading
        this.setState({
          jobs,
          loadingJobs: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        if (options && typeof options.onJobs === 'function') {
          try { options.onJobs(jobs); } catch (e) { /* non-blocking UI callback */ }
        }
        let matchesByJobId = {};
        if (options && options.skipMatches) {
          return { jobs, matchesByJobId };
        }
        if (typeof this.matches.listForClient === 'function') {
          try {
            const grouped = await this.matches.listForClient(cid);
            if (grouped && typeof grouped === 'object') {
              matchesByJobId = grouped;
            }
          } catch (e) {
            // Do not trigger an N+1 query storm when the single client-matches query fails or times out
            matchesByJobId = {};
          }
        } else {
          // Sequential fallback capped to 4 most recent jobs (strictly 1-by-1, no burst)
          const sample = jobs.slice(0, 4);
          for (let i = 0; i < sample.length; i += 1) {
            const job = sample[i];
            if (!job || !job.id) continue;
            try {
              const list = await this.matches.listForRequest(job.id);
              if (list.length) matchesByJobId[job.id] = list;
            } catch (e) { break; }
          }
        }
        this.setState({
          jobs,
          matchesByJobId,
          loadingJobs: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        return { jobs, matchesByJobId };
      } catch (err) {
        const msg = (err && err.message) || 'Could not load jobs from Supabase.';
        this.setState({ loadingJobs: false, syncStatus: 'error', error: msg });
        throw err;
      }
    }

    /**
     * Validate & persist a new client job post to Supabase, then trigger
     * Firebase DSS matching rules and save ranked matches to Supabase.
     */
    async createJobPost(draft, { onDssMatches } = {}) {
      if (this.get('postingJob')) return null;
      const check = JobPost.validate(draft);
      if (!check.valid) {
        const msg = check.errors[0];
        this.setState({ error: msg });
        throw new Error(msg);
      }

      this.setState({ postingJob: true, syncStatus: 'syncing', error: null });
      let createdJob;
      try {
        createdJob = await this.jobPosts.create(draft);
        const nextJobs = [createdJob, ...this.get('jobs').filter((j) => j.id !== createdJob.id)];
        this.setState({
          jobs: nextJobs,
          activeJobId: createdJob.id,
          postingJob: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
      } catch (err) {
        const msg = (err && err.message) || 'Could not save job post.';
        this.setState({ postingJob: false, syncStatus: 'error', error: msg });
        throw err;
      }

      // Run Firebase DSS matching asynchronously and store ranked matches in Supabase
      this.runDssMatching(createdJob.id, onDssMatches).catch((matchErr) => {
        console.warn('[MVVM] DSS matching fallback:', matchErr && matchErr.message ? matchErr.message : matchErr);
      });

      // Record any custom skill names into Firebase DSS unrecognized_services catalog (non-blocking)
      try {
        const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
        if (api && typeof api.recordUnrecognizedServices === 'function' && createdJob.skills.length) {
          api.recordUnrecognizedServices(createdJob.skills).catch(() => {});
        }
      } catch (e) { /* non-blocking */ }

      return createdJob;
    }

    /** Execute Firebase DSS rules for a job post and update reactive match state. */
    async runDssMatching(jobId, onDssMatches) {
      if (!jobId) return [];
      this.setState({ matchingJobId: String(jobId) });
      try {
        const ranked = await this.matches.computeForRequest(String(jobId));
        if (ranked.length) {
          const nextMatches = { ...this.get('matchesByJobId'), [jobId]: ranked };
          const nextJobs = this.get('jobs').map((j) =>
            j.id === jobId ? { ...j, status: 'Matched Agencies Found' } : j
          );
          this.setState({ matchesByJobId: nextMatches, jobs: nextJobs });
        }
        if (typeof onDssMatches === 'function') onDssMatches(ranked);
        return ranked;
      } finally {
        if (this.get('matchingJobId') === String(jobId)) {
          this.setState({ matchingJobId: null });
        }
      }
    }

    /**
     * Persist a client -> agency job flow to Supabase and update the parent labor_request
     * so delivery failures are surfaced immediately through ViewModel error state.
     */
    async sendRequestToAgency(job, flow, agency) {
      if (!job || !flow) throw new Error('Job and request flow are required.');
      this.setState({ sendingRequest: true, syncStatus: 'syncing', error: null });
      try {
        const savedFlow = await this.jobFlows.save(flow);
        if (job.id && agency && agency.id) {
          await this.jobPosts.update(job.id, {
            selected_agency_id: String(agency.id),
            status: 'Request Sent to Agency',
            deployment_status: 'Awaiting agency response',
          }).catch((e) => console.warn('[MVVM] labor_requests status update skipped:', e));
        }
        const nextFlows = [savedFlow, ...this.get('flows').filter((f) => f.id !== savedFlow.id)];
        const nextJobs = this.get('jobs').map((j) =>
          j.id === job.id
            ? { ...j, agencyId: agency?.id || j.agencyId, agencyName: agency?.name || j.agencyName, status: 'Request Sent to Agency' }
            : j
        );
        this.setState({
          flows: nextFlows,
          jobs: nextJobs,
          sendingRequest: false,
          syncStatus: 'synced',
          lastSyncedAt: new Date().toISOString(),
        });
        return savedFlow;
      } catch (err) {
        const msg = (err && err.message) || 'Could not deliver job request to agency.';
        this.setState({ sendingRequest: false, syncStatus: 'error', error: msg });
        throw err;
      }
    }

    /** Subscribe to live Supabase Realtime updates for this client's job flows. */
    startSync(clientId, clientName) {
      if (typeof this._stopFlowSync === 'function') this._stopFlowSync();
      const cid = String(clientId || this.get('clientId') || '').trim();
      if (!cid && !clientName) return () => {};
      this.setState({ clientId: cid });
      this._stopFlowSync = this.track(
        this.jobFlows.subscribe({ clientId: cid, clientName }, (flows) => {
          this.setState({
            flows,
            syncStatus: 'synced',
            lastSyncedAt: new Date().toISOString(),
          });
        })
      );
      return this._stopFlowSync;
    }

    clearError() {
      this.setState({ error: null });
    }
  }

  return { ClientJobPostingViewModel };
});
