/**
 * FarmEZ Client Portal — Modular Entry Point
 * Feature modules live in ./modules/
 */

import {
  SKILL_TAGS,
  buildRequestsOverTimeSeries,
  flowApi,
  getClientInfo,
  hydrateCachedAgencies,
  initStorage,
  loadAgenciesFromDatabase,
  loadJobsFromDatabase,
  loadMatchesFromDatabase,
  setIdleLoader,
  state,
  syncJobsFromFlow,
} from './modules/01-state-sync.js?v=20261217s';
import './modules/02-matching.js?v=20261217s';
import {
  revertPreviewPayment,
} from './modules/03-requests-contracts.js?v=20261217s';
import {
  openChatWithAgency,
  showAgencyProfile,
} from './modules/04-messages-details.js?v=20261217s';
import {
  renderDashboardTrendChart,
  renderSkillTags,
} from './modules/05-analytics-ratings.js?v=20261217s';
import {
  applyPinToActiveFarm,
  handleJobFormSubmit,
  openMatchedAgenciesScreen,
  refreshFromDatabase,
  renderFarmSites,
  renderMatchedAgenciesScreen,
  syncFarmSitesLegacyFields,
} from './modules/06-post-job-matches.js?v=20261217s';
import {
  bindGlobalActions,
  openLatestMatches,
  openNotification,
  renderAll,
  renderMatchedCrew,
  syncAdminJobOverrides,
} from './modules/07-assigned-workers.js?v=20261217s';

window.ClientVerifiedPortal = {
  async init() {
    let hasWarmCache = false;
    try {
      // 1. Instant paint from local cache, or render shimmer skeletons on cold load (no blocking spinner)
      const hasCachedAgencies = hydrateCachedAgencies();
      initStorage();
      hasWarmCache = (state.jobs && state.jobs.length > 0);
      state.initialLoading = !hasWarmCache;
      state.flowsLoading = !hasWarmCache;
      setIdleLoader(false);

      window.addEventListener('farmez:job-flows', () => {
        syncJobsFromFlow();
        renderAll();
      });
      const refreshCrewFromAgency = () => {
        if (document.getElementById('crewView')?.style.display !== 'block') return;
        window.JobRequestFlow?.absorbLocalStorage?.();
        renderMatchedCrew();
      };
      window.addEventListener('storage', (event) => {
        if (!event.key) return;
        if (/_workers$/.test(event.key) || event.key === 'farmez_job_flow' || event.key === 'farmez_worker_availability') refreshCrewFromAgency();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshCrewFromAgency();
      });
      window.addEventListener('focus', refreshCrewFromAgency);
      try {
        const crewChannel = new BroadcastChannel('farmez-worker-availability');
        crewChannel.onmessage = () => refreshCrewFromAgency();
      } catch (e) { /* this browser has no broadcast channel */ }
      setInterval(refreshCrewFromAgency, 2000);

      syncAdminJobOverrides();
      renderSkillTags();
      bindGlobalActions();
      revertPreviewPayment();
      window.FarmEZSupportTickets?.mountHelpTicketSection('clientHelpTicketMount', 'client');
      renderAll();

      window.clientPortalRefresh = async (opts) => {
        if (state.skipRefreshOnce) {
          state.skipRefreshOnce = false;
          renderAll();
          return;
        }
        // Fast render from in-memory state on tab switches (matches Agency portal); only hit DB when forced
        if (opts && opts.force) {
          await refreshFromDatabase();
        }
        renderAll();
      };
    } catch (err) {
      console.error('ClientVerifiedPortal startup error:', err);
      setIdleLoader(false);
    }

    // Hide blocking loader immediately when cached data is present
    if (hasWarmCache) {
      setIdleLoader(false);
    }

    // 2. Strict 1-by-1 Sequential Panel Queue — loads 1 panel/row at a time while others calmly wait
    const paintFresh = () => {
      try {
        syncJobsFromFlow();
        syncAdminJobOverrides();
        renderAll();
        window.FarmEZDashboardRail?.refresh?.();
      } catch (err) {
        console.warn('ClientVerifiedPortal render warning:', err);
      }
    };

    let syncRunning = false;
    const runCloudSync = () => {
      if (syncRunning) return Promise.resolve();
      syncRunning = true;
      const Flow = flowApi();
      const client = getClientInfo();
      const Q = window.FarmEZLoadQueue;

      // Hard failsafe so skeletons NEVER stay frozen even if a cloud request stalls unexpectedly
      const hardGuard = setTimeout(() => {
        if (state.initialLoading || state.flowsLoading) {
          state.initialLoading = false;
          state.flowsLoading = false;
          paintFresh();
          setIdleLoader(false);
        }
      }, 10500);

      const steps = [
        {
          name: 'jobs',
          panels: ['clientKpiPanel', 'clientActiveJobsCard'],
          loadingLabel: 'Loading jobs…',
          run: () => loadJobsFromDatabase(() => {
            state.initialLoading = false;
            paintFresh();
          }, { skipMatches: true }),
          onDone: () => {
            state.initialLoading = false;
            paintFresh();
          },
          onError: (err) => {
            state.initialLoading = false;
            console.warn('ClientVerifiedPortal jobs sync warning:', err?.message || err);
            paintFresh();
          },
        },
        {
          name: 'flows',
          panels: ['agreementsInPlaceCard', 'clientActivityCard'],
          loadingLabel: 'Loading agreements…',
          run: () => (Flow?.hydrate && (client.id || client.name))
            ? Flow.hydrate({ clientId: client.id, clientName: client.name, limit: 25, skipSubscribe: true })
            : Promise.resolve([]),
          onDone: () => {
            state.flowsLoading = false;
            paintFresh();
          },
          onError: (err) => {
            state.flowsLoading = false;
            console.warn('ClientVerifiedPortal flow sync warning:', err?.message || err);
            paintFresh();
          },
        },
        {
          name: 'agencies',
          panels: ['recommendedAgenciesSection'],
          loadingLabel: 'Loading matches…',
          run: async () => {
            await loadMatchesFromDatabase();
            return loadAgenciesFromDatabase(() => paintFresh());
          },
          onDone: () => {
            paintFresh();
          },
          onError: () => {
            paintFresh();
          },
        },
      ];

      const finishSync = () => {
        clearTimeout(hardGuard);
        syncRunning = false;
        state.initialLoading = false;
        state.flowsLoading = false;
        paintFresh();
        setIdleLoader(false);
      };

      if (Q && typeof Q.runSequential === 'function') {
        return Q.runSequential(steps, { gapMs: 70 }).finally(finishSync);
      }

      // Fallback sequential runner if queue script is absent
      return (async () => {
        for (const step of steps) {
          try {
            const val = await step.run();
            step.onDone?.(val);
          } catch (err) {
            step.onError?.(err);
          }
        }
        finishSync();
      })();
    };

    // Start cleanly once firebase-api-bridge is ready (matches Agency portal!)
    if (window.farmezAPI && !window.farmezAPI.__isShim && typeof window.farmezAPI.getLaborRequestsByClient === 'function') {
      runCloudSync();
    } else {
      let kicked = false;
      const kick = () => {
        if (kicked) return;
        kicked = true;
        clearInterval(waitTimer);
        runCloudSync();
      };
      window.addEventListener('farmezAPIReady', kick, { once: true });
      let tries = 0;
      const waitTimer = setInterval(() => {
        tries += 1;
        if ((window.farmezAPI && !window.farmezAPI.__isShim) || tries > 45) kick();
      }, 100);
    }

    // Retry once after Firebase Auth finishes resuming if initial load had no data yet
    window.addEventListener('farmez-auth-resume', () => {
      if (!state.jobs.length && !syncRunning) runCloudSync();
    }, { once: true });

    setIdleLoader(false);
  },
  handleJobSubmit: handleJobFormSubmit,
  applyPinToActiveFarm,
  syncFarmSitesLegacyFields,
  renderFarmSites,
  renderAll,
  refreshFromDatabase,
  openLatestMatches,
  openMatchedAgenciesScreen,
  renderMatchedAgenciesScreen,
  openNotification,
  openChatWithAgency,
  showAgencyProfile,
  renderDashboardTrendChart,
  getRequestsOverTimeSeries: () => buildRequestsOverTimeSeries(state.jobs || [], 6),
  SKILL_TAGS,
};
try { window.dispatchEvent(new Event('farmez:client-portal-ready')); } catch (e) { /* ignore */ }
