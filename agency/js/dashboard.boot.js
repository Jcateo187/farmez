/**
 * Agency Verified Dashboard boot — auth guard, sidebar routing, quick actions
 */
(function () {
  'use strict';

  function agencySessionReady() {
    if (typeof isAgencyLoggedIn === 'function' && isAgencyLoggedIn()) return true;
    try {
      if (sessionStorage.getItem('farmez_just_logged_in_agency') === '1') {
        sessionStorage.removeItem('farmez_just_logged_in_agency');
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  if (!agencySessionReady()) {
    try { sessionStorage.setItem('farmez_resume_reload', '1'); } catch (e) { /* ignore */ }
    var agencyBootLeft = false;
    function leaveOrReloadAgency() {
      if (agencyBootLeft) return;
      agencyBootLeft = true;
      if (agencySessionReady()) {
        window.location.reload();
        return;
      }
      try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }
      let invalidToken = false;
      try { invalidToken = Boolean(sessionStorage.getItem('farmez_token_invalid_reason')); } catch (e) { /* ignore */ }
      window.location.replace(invalidToken ? 'login.html?ended=token_expired' : 'login.html');
    }
    window.addEventListener('farmez-auth-resume', leaveOrReloadAgency);
    window.setTimeout(leaveOrReloadAgency, 4500);
    return;
  }
  try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }

  const isApproved = typeof isAgencyApprovedInStorage === 'function' && isAgencyApprovedInStorage();
  if (!isApproved) {
    window.location.replace('pending.html');
    return;
  }

  if (!window.FarmEZShell) {
    document.getElementById('sidebar')?.classList.remove('close');
  }

  const VIEW_TITLES = {
    dashboard: 'Dashboard',
    profile: 'Agency Profile',
    clientRequests: 'Job Requests',
    myConfirmation: 'My Confirmation',
    workerPool: 'Worker Management',
    trackProgress: 'Track Progress',
    assignments: 'Assignments',
    contracts: 'Contracts',
    messages: 'Messages',
    analytics: 'Analytics',
    help: 'Help Center',
    requestWorkspace: 'Request Details',
    deployWorkspace: 'Deploy Workers',
  };

  const homeSection = document.querySelector('.home-section');
  const agencyRequestView = document.getElementById('agencyRequestView');
  const agencyDeployWorkerView = document.getElementById('agencyDeployWorkerView');

  const views = {
    dashboard: document.getElementById('dashboardView'),
    profile: document.getElementById('profileView'),
    clientRequests: document.getElementById('clientRequestsView'),
    myConfirmation: document.getElementById('myConfirmationView'),
    workerPool: document.getElementById('workerPoolView'),
    trackProgress: document.getElementById('trackProgressView'),
    assignments: document.getElementById('assignmentsView'),
    contracts: document.getElementById('contractsView'),
    messages: document.getElementById('messagesView'),
    analytics: document.getElementById('analyticsView'),
    help: document.getElementById('helpView'),
    requestWorkspace: agencyRequestView,
    deployWorkspace: agencyDeployWorkerView,
  };

  function setAgencyWorkspaceState(activeView) {
    const isReq = activeView === 'requestWorkspace';
    const isDep = activeView === 'deployWorkspace';
    const isWorkspace = isReq || isDep;
    if (agencyRequestView) {
      agencyRequestView.classList.toggle('is-active', isReq);
      agencyRequestView.style.display = isReq ? 'block' : 'none';
    }
    if (agencyDeployWorkerView) {
      agencyDeployWorkerView.classList.toggle('is-active', isDep);
      agencyDeployWorkerView.style.display = isDep ? 'block' : 'none';
    }
    if (homeSection) {
      homeSection.classList.toggle('is-workspace-open', isWorkspace);
    }
    document.body.classList.toggle('post-job-screen-active', isWorkspace);
  }

  let analyticsChart = null;

  function selectedTrendMonths() {
    const raw = document.getElementById('agencyTrendPreset')?.value || '12';
    if (raw === 'all') return 'all';
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 12;
  }

  function trendCaptionFor(months) {
    if (months === 'all' || !Number.isFinite(Number(months))) return 'Incoming requests — all time';
    return `Incoming requests over the last ${months} months`;
  }

  function getAgencyTrendData() {
    const months = selectedTrendMonths();
    if (window.AgencyVerifiedPortal?.getMonthlyRequestCounts) {
      return AgencyVerifiedPortal.getMonthlyRequestCounts(months);
    }
    return { labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'], data: [0, 0, 0, 0, 0, 0], months: 6 };
  }

  function refreshAgencyTrendCharts() {
    const chartData = getAgencyTrendData();
    const caption = document.getElementById('agencyTrendCaption');
    if (caption) caption.textContent = trendCaptionFor(selectedTrendMonths());
    initDashboardChart();
    initAnalyticsChart();
    return chartData;
  }

  function syncAgencyVerificationDisplay() {
    const el = document.getElementById('verifStatusDisplay');
    if (!el) return;
    let label = 'Pending Approval';
    if (typeof parseStoredAgency === 'function') {
      const agency = parseStoredAgency();
      if (agency?.status === 'approved') label = 'Verified Agency';
      else if (agency?.status === 'needs_resubmission') label = 'Needs Re-submission';
      else if (agency?.status === 'application_failed') label = 'Application Failed';
    } else if (typeof isAgencyApprovedInStorage === 'function' && isAgencyApprovedInStorage()) {
      label = 'Verified Agency';
    }
    if ('value' in el) el.value = label;
    else el.textContent = label;
  }

  function initAnalyticsChart() {
    const chartData = getAgencyTrendData();
    if (analyticsChart) {
      analyticsChart.data.labels = chartData.labels;
      analyticsChart.data.datasets[0].data = chartData.data;
      analyticsChart.update();
      return;
    }
    const chartEl = document.getElementById('analyticsChart');
    if (!chartEl || typeof Chart === 'undefined') return;
    analyticsChart = new Chart(chartEl.getContext('2d'), {
      type: 'bar',
      data: {
        labels: chartData.labels,
        datasets: [{
          label: 'Client Requests Received',
          data: chartData.data,
          backgroundColor: '#1f7b3e',
          borderRadius: 8,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
      },
    });
  }

  function initDashboardChart() {
    const chartData = getAgencyTrendData();
    if (window.agencyDashboardChart) {
      window.agencyDashboardChart.data.labels = chartData.labels;
      window.agencyDashboardChart.data.datasets[0].data = chartData.data;
      window.agencyDashboardChart.update();
      return;
    }
    const chartEl = document.getElementById('agencyTrendChart');
    if (!chartEl || typeof Chart === 'undefined') return;
    window.agencyDashboardChart = new Chart(chartEl.getContext('2d'), {
      type: 'line',
      data: {
        labels: chartData.labels,
        datasets: [{
          label: 'Client Requests',
          data: chartData.data,
          borderColor: '#1f7b3e',
          backgroundColor: 'rgba(31,123,62,0.05)',
          fill: true,
          tension: 0.3,
          pointBackgroundColor: '#1f7b3e',
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
      },
    });
  }

  let restoringView = false;

  function showView(viewId) {
    const isWorkspace = viewId === 'requestWorkspace' || viewId === 'deployWorkspace';
    Object.keys(views).forEach((key) => {
      if (key === 'requestWorkspace' || key === 'deployWorkspace') return;
      if (views[key]) views[key].style.display = 'none';
    });
    const lockedView = document.getElementById('featureLockedView');
    if (lockedView) lockedView.style.display = 'none';
    setAgencyWorkspaceState(viewId);
    if (!isWorkspace && views[viewId]) views[viewId].style.display = 'block';
    document.querySelectorAll('.nav-links li[data-tab]').forEach((li) => li.classList.remove('active'));
    const navKey = isWorkspace ? 'clientRequests' : viewId;
    document.querySelector(`.nav-links li[data-tab="${navKey}"]`)?.classList.add('active');
    if (VIEW_TITLES[viewId]) {
      window.FarmEZShell?.setHeaderTitle(VIEW_TITLES[viewId]);
    }
    if (window.FarmEZShell?.isMobileViewport?.()) {
      window.FarmEZShell.closeMobileDrawer();
    }
    if (homeSection) homeSection.scrollTop = 0;
    if (viewId === 'profile') syncAgencyVerificationDisplay();
    if (viewId === 'clientRequests') window.AgencyVerifiedPortal?.refreshJobRequests?.();
    if (viewId === 'trackProgress') window.AgencyVerifiedPortal?.refreshTrackProgress?.();
    if (viewId === 'requestWorkspace') window.AgencyVerifiedPortal?.renderAgencyRequestScreen?.();
    if (viewId === 'deployWorkspace') window.AgencyVerifiedPortal?.renderAgencyDeployScreen?.();
    const keepDetail = window.__farmezKeepConfirmDetail;
    if (!restoringView && !keepDetail) {
      try {
        sessionStorage.removeItem('farmez_agency_confirm_id');
        sessionStorage.removeItem('farmez_agency_confirm_back');
      } catch (e) { /* ignore */ }
      window.AgencyVerifiedPortal?.closeConfirmationDetail?.();
    }
    try { sessionStorage.setItem('farmez_agency_active_view', isWorkspace ? 'clientRequests' : viewId); } catch (e) { /* ignore */ }
    if (window.agencyPortalRefresh && !isWorkspace) window.agencyPortalRefresh();
    if (viewId === 'analytics') setTimeout(initAnalyticsChart, 80);
    if (viewId === 'dashboard') setTimeout(initDashboardChart, 80);
  }

  const featureLock = window.FarmEZFeatureLock?.init({
    role: 'agency',
    isApproved,
    views,
    showViewFn: showView,
    lockedActionSelectors: [
      '#headerAddWorkerBtn',
      '#addWorkerBtn',
      '#quickAddWorker',
      '#growAddWorkerBtn',
      '#viewAllRequestsLink',
      '#viewAllAssignmentsLink',
      '#completeProfileLink',
      '#agencyTrendPreset',
      '#quickReviewRequests',
      '#growReviewRequestsBtn',
      '#quickViewAssignments',
      '#quickUploadContract',
      '#uploadContractBtn',
      '.btn-accept',
    ],
  }) || { isLocked: false, showView };

  const routeShowView = featureLock.showView;
  window.agencyPortalShowView = routeShowView;

  document.querySelectorAll('.nav-links li[data-tab]').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      routeShowView(tab.getAttribute('data-tab'));
    });
  });

  document.getElementById('lockedBackDashboardBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    routeShowView('dashboard');
  });
  document.getElementById('sidebarLogo')?.addEventListener('click', () => {
    routeShowView('dashboard');
  });

  const agency = typeof parseStoredAgency === 'function' ? parseStoredAgency() : null;
  const agencyName = agency?.agencyName || agency?.name || 'Agency';
  const firstName = agencyName.split(' ')[0];
  const initials = agencyName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setText('userName', firstName);
  setText('welcomeName', firstName);
  setText('userAvatar', initials);

  document.getElementById('viewAllRequestsLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Client Requests');
      return;
    }
    routeShowView('clientRequests');
  });
  document.getElementById('viewAllAssignmentsLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Worker Management');
      return;
    }
    routeShowView('workerPool');
  });
  document.getElementById('completeProfileLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Agency Profile');
      return;
    }
    routeShowView('profile');
  });
  document.getElementById('agencyTrendPreset')?.addEventListener('change', () => {
    const chartData = refreshAgencyTrendCharts();
    const months = selectedTrendMonths();
    Swal.fire('Trend updated', trendCaptionFor(months) + (chartData?.labels?.length ? ` (${chartData.labels.length} month buckets).` : '.'), 'info');
  });
  document.getElementById('quickAddWorker')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Worker Management');
    window.AgencyVerifiedPortal?.openAddWorkerModal();
  });
  document.getElementById('growAddWorkerBtn')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Worker Management');
    window.AgencyVerifiedPortal?.openAddWorkerModal();
  });
  document.getElementById('headerAddWorkerBtn')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Worker Management');
    window.AgencyVerifiedPortal?.openAddWorkerModal();
  });
  document.getElementById('addWorkerBtn')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Worker Management');
    window.AgencyVerifiedPortal?.openAddWorkerModal();
  });
  document.getElementById('quickReviewRequests')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Client Requests');
    routeShowView('clientRequests');
  });
  document.getElementById('growReviewRequestsBtn')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Client Requests');
    routeShowView('clientRequests');
  });
  document.getElementById('quickViewAssignments')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Worker Management');
    routeShowView('workerPool');
  });
  document.getElementById('quickUploadContract')?.addEventListener('click', () => {
    if (featureLock.isLocked) return featureLock.showLockToast?.('Contracts');
    routeShowView('contracts');
    document.getElementById('uploadContractBtn')?.click();
  });
  const userDropdown = document.getElementById('userDropdown');
  const userInfoBtn = document.getElementById('userInfoBtn');
  function closeUserMenu() {
    userDropdown?.classList.remove('open');
    userInfoBtn?.setAttribute('aria-expanded', 'false');
  }
  userInfoBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = userDropdown?.classList.toggle('open');
    userInfoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.getElementById('userMenuProfile')?.addEventListener('click', () => {
    closeUserMenu();
    if (featureLock.isLocked) return featureLock.showLockToast?.('Agency Profile');
    routeShowView('profile');
  });
  function logoutAgencySession(e) {
    e?.preventDefault();
    if (window.FarmEZSession) {
      FarmEZSession.end('login.html', 'logout');
      return;
    }
    window.location.replace('login.html');
  }
  document.getElementById('userMenuLogout')?.addEventListener('click', logoutAgencySession);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#userMenu')) closeUserMenu();
  });

  const addWorkerModal = document.getElementById('addWorkerModal');
  document.getElementById('closeAddWorkerModal')?.addEventListener('click', () => {
    if (addWorkerModal) addWorkerModal.style.display = 'none';
  });
  window.addEventListener('click', (e) => {
    if (e.target === addWorkerModal) addWorkerModal.style.display = 'none';
  });

  document.getElementById('globalSearch')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (featureLock.isLocked) {
      e.preventDefault();
      featureLock.showLockToast?.('Search');
      return;
    }
    const q = e.target.value.trim().toLowerCase();
    if (!q) return;
    if (q.includes('worker') || q.includes('pool') || q.includes('assign') || q.includes('deploy')) routeShowView('workerPool');
    else if (q.includes('contract') || q.includes('vault')) routeShowView('contracts');
    else if (q.includes('message') || q.includes('chat')) routeShowView('messages');
    else if (q.includes('management')) routeShowView('workerPool');
    else if (q.includes('match') || q.includes('request')) routeShowView('clientRequests');
    else if (q.includes('profile')) routeShowView('profile');
    else routeShowView('clientRequests');
  });

  function mountAgencyNotificationBell() {
    if (!isApproved) return;
    window.FarmEZNotifications?.mountBell({
      recipientType: 'agency',
      getRecipientId: () => {
        try {
          const agency = JSON.parse(localStorage.getItem('farmez_agency') || '{}');
          if (agency.id) return String(agency.id);
        } catch (e) { /* ignore */ }
        return window.FarmEZNotifications?.resolveAgencyRecipient()?.id || null;
      },
      onOpen: (note) => window.AgencyVerifiedPortal?.openNotification?.(note),
      includeNote: (note) => window.AgencyVerifiedPortal?.notificationVisible?.(note) !== false,
    });
  }

  if (window.AgencyVerifiedPortal) {
    Promise.resolve(AgencyVerifiedPortal.init())
      .catch((err) => console.error('AgencyVerifiedPortal.init error:', err))
      .finally(() => {
        const loader = document.getElementById('pageIdleLoader');
        if (loader) loader.hidden = true;
      });
    syncAgencyVerificationDisplay();
    mountAgencyNotificationBell();
  } else {
    const loader = document.getElementById('pageIdleLoader');
    if (loader) loader.hidden = true;
    syncAgencyVerificationDisplay();
    mountAgencyNotificationBell();
  }
  window.FarmEZPendingPortal?.init({ role: 'agency', isApproved });
  let savedView = 'dashboard';
  try {
    const stored = sessionStorage.getItem('farmez_agency_active_view');
    if (stored && views[stored]) savedView = stored;
  } catch (e) { /* ignore */ }
  restoringView = true;
  routeShowView(savedView);
  restoringView = false;
})();
