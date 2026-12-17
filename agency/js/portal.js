/**
 * FarmEZ Agency Portal — Modular Entry Point
 * Feature modules live in ./modules/
 */

import {
  agencyNotificationVisible,
  getAgencyDisplayName,
  getAgencyId,
  hydrateProfileFromRegistration,
  initStorage,
  isAgencyVerified,
  notifyApi,
  openAgencyNotification,
  persistAll,
  publishDeployedCrew,
  releaseWorkersNotYetDeployed,
  resolveAgencyRecipientId,
  state,
  syncRequestsFromFlow,
  syncRosterFromFlows,
} from './modules/01-state-sync.js?v=20261217s';
import {
  openAgencyDeployScreen,
  openAgencyMatchResultsModal,
  openAgencyRequestScreen,
  refreshJobRequests,
  renderAgencyDeployScreen,
  renderAgencyRequestScreen,
} from './modules/02-overview-requests.js?v=20261217s';
import './modules/03-matching-deployment.js?v=20261217s';
import './modules/04-contracts-payments-messages.js?v=20261217s';
import {
  openWorkerModal,
  renderWorkerSkillTags,
} from './modules/05-analytics-workers.js?v=20261217s';
import {
  applyRequestLookback,
  bindActions,
  closeConfirmationScreen,
  getMonthlyRequestCounts,
  refreshTrackProgress,
  renderAll,
  restoreConfirmationDetail,
} from './modules/06-offers-track-progress.js?v=20261217s';

window.AgencyVerifiedPortal = {
  getMonthlyRequestCounts,
  applyRequestLookback,
  notificationVisible: agencyNotificationVisible,
  async init() {
    const hideIdle = () => {
      const el = document.getElementById('pageIdleLoader');
      if (el) el.hidden = true;
    };
    try {
      // 1. Instant paint from local cache, or shimmer skeletons while cloud data loads
      initStorage();
      state.initialLoading = !state.workers.length;
      state.flowsLoading = !state.requests.length;
      window.addEventListener('farmez:job-flows', () => {
        state.flowsLoading = false;
        releaseWorkersNotYetDeployed();
        if (typeof syncRequestsFromFlow === 'function') syncRequestsFromFlow();
        syncRosterFromFlows();
        publishDeployedCrew();
        persistAll();
        renderAll();
      });
      renderWorkerSkillTags([]);
      bindActions();
      window.FarmEZSupportTickets?.mountHelpTicketSection('agencyHelpTicketMount', 'agency');
      notifyApi()?.mountBell({
        recipientType: 'agency',
        getRecipientId: () => resolveAgencyRecipientId(),
        includeNote: agencyNotificationVisible,
        onOpen: (note) => openAgencyNotification(note),
      });
      renderAll();
      window.agencyPortalRefresh = renderAll;
      restoreConfirmationDetail();
      hideIdle();

      // 2. Strict 1-by-1 Sequential Panel Queue (roster first -> flows second -> rail third)
      const startLiveSync = () => {
        const Flow = window.JobRequestFlow;
        const agencyId = getAgencyId();
        const Q = window.FarmEZLoadQueue;

        const steps = [
          {
            name: 'roster',
            panels: ['agencyKpiPanel'],
            loadingLabel: 'Loading workers…',
            run: () => hydrateProfileFromRegistration(),
            onDone: () => {
              state.initialLoading = false;
              renderAll();
              window.FarmEZDashboardRail?.refresh?.();
            },
            onError: () => {
              state.initialLoading = false;
              renderAll();
            },
          },
          {
            name: 'flows',
            panels: ['agencyContractsPreviewCard', 'agencyActivityCard', 'agencyRequestsPreviewCard', 'agencyAssignmentsPreviewCard'],
            loadingLabel: 'Loading requests…',
            run: () => (Flow?.hydrate && agencyId)
              ? Flow.hydrate({ agencyId, agencyName: getAgencyDisplayName(), limit: 35 })
              : Promise.resolve([]),
            onDone: () => {
              state.flowsLoading = false;
              releaseWorkersNotYetDeployed();
              if (typeof syncRequestsFromFlow === 'function') syncRequestsFromFlow();
              syncRosterFromFlows();
              publishDeployedCrew();
              persistAll();
              renderAll();
              window.FarmEZDashboardRail?.refresh?.();
            },
            onError: (err) => {
              state.flowsLoading = false;
              console.warn('Agency flow hydration warning:', err?.message || err);
              renderAll();
            },
          },
        ];

        if (Q && typeof Q.runSequential === 'function') {
          Q.runSequential(steps, { gapMs: 80 });
        } else {
          (async () => {
            for (const step of steps) {
              try { const v = await step.run(); step.onDone?.(v); } catch (e) { step.onError?.(e); }
            }
          })();
        }
      };

      if (window.farmezAPI && !window.farmezAPI.__isShim && typeof window.farmezAPI.getAgency === 'function') {
        startLiveSync();
      } else {
        let started = false;
        const kick = () => {
          if (started) return;
          started = true;
          clearInterval(timer);
          startLiveSync();
        };
        window.addEventListener('farmezAPIReady', kick, { once: true });
        let tries = 0;
        const timer = setInterval(() => {
          tries += 1;
          if ((window.farmezAPI && !window.farmezAPI.__isShim && typeof window.farmezAPI.getAgency === 'function') || tries > 50) {
            kick();
          }
        }, 120);
      }

      window.addEventListener('farmez-auth-resume', () => {
        if (!state.workers.length || !state.requests.length) startLiveSync();
      }, { once: true });
    } finally {
      hideIdle();
    }
  },
  renderAll,
  refreshJobRequests,
  refreshTrackProgress,
  renderAgencyRequestScreen,
  renderAgencyDeployScreen,
  openAgencyRequestScreen,
  openAgencyDeployScreen,
  closeConfirmationDetail: closeConfirmationScreen,
  isAgencyVerified,
  openAddWorkerModal() {
    if (!isAgencyVerified()) return Swal.fire('Limited', 'Add worker profiles after verification.', 'info');
    openWorkerModal(null);
  },
  openMatchResultsPopup: openAgencyMatchResultsModal,
  openEditWorkerModal: openWorkerModal,
  openNotification: openAgencyNotification,
  setGlobalSearch(q) {
    state.globalSearchQuery = q;
    renderAll();
  },
};
