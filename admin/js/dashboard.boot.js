/**
 * FarmEZ Admin Dashboard — verification workflow, dashboard lookup, extended views routing.
 */
(function () {
  'use strict';

  const DECLINE_REASONS = [
    'The photo is blurry',
    'The document is expired',
    'The document does not match the requirements',
  ];

  let users = [];
  let usersLoading = true;
  let agenciesLoading = true;
  let clientsLoading = true;
  let currentView = 'dashboard';
  let selectedReview = null;
  let pendingReject = null;
  let tableFilterMounted = false;
  let dashboardFilterMounted = false;

  window.adminSession = window.adminSession || { name: 'FarmEZ Admin', email: 'admin@gmail.com' };

  const viewMeta = {
    dashboard: { title: 'Admin Dashboard', subtitle: 'Overview of agency and client management on FarmEZ', label: 'Overview', panel: 'Account lookup' },
    'agency-pending': { title: 'Agency — Pending', subtitle: '', label: 'Agency', panel: 'Pending agencies' },
    'agency-approved': { title: 'Agency — Approved', subtitle: '', label: 'Agency', panel: 'Approved agencies' },
    'agency-declined': { title: 'Agency — Declined', subtitle: '', label: 'Agency', panel: 'Declined agencies' },
    'client-pending': { title: 'Client — Pending Review', subtitle: '', label: 'Client Background Check', panel: 'Pending client applications' },
    'client-approved': { title: 'Client — Approved', subtitle: '', label: 'Client', panel: 'Approved clients' },
    'client-declined': { title: 'Client — Declined', subtitle: '', label: 'Client', panel: 'Declined clients' },
    'agency-complaints': { title: 'Agency — Complaints & Help Tickets', subtitle: '', label: 'Agency', panel: 'Agency-submitted tickets' },
    'client-complaints': { title: 'Client — Complaints & Help Tickets', subtitle: '', label: 'Client', panel: 'Client-submitted tickets' },
    'job-requests': { title: 'Job Request Monitoring', subtitle: '', label: 'Platform', panel: 'All client job requests' },
    contracts: { title: 'Reports and Analytics', subtitle: '', label: 'Platform', panel: 'Platform reports' },
    reports: { title: 'Reports and Analytics', subtitle: '', label: 'Platform', panel: 'Platform reports' },
    'audit-logs': { title: 'Audit Logs / Activity Logs', subtitle: '', label: 'Platform', panel: 'Activity log' },
    notifications: { title: 'Notifications and Announcements', subtitle: '', label: 'Platform', panel: 'Announcements' },
    settings: { title: 'Settings', subtitle: '', label: 'Platform', panel: 'Admin settings' },
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shortAccountCode(record) {
    const name = String(record?.name || '').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    const fallback = record?.type === 'agency' ? 'AG' : 'CL';
    let initials = fallback;
    if (parts.length === 1) {
      initials = parts[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || fallback;
    } else if (parts.length) {
      initials = parts.slice(0, 3).map((part) => (part.replace(/[^a-zA-Z0-9]/g, '')[0] || '')).join('').toUpperCase() || fallback;
    }
    const seed = String(record?.id || '');
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 3; i += 1) {
      suffix = alphabet[hash % alphabet.length] + suffix;
      hash = Math.floor(hash / alphabet.length);
    }
    return `${initials}-${suffix}`;
  }

  function accountStatus(record) {
    const s = String(record.status || '').toLowerCase();
    if (s === 'approved' || s === 'verified' || Number(record.is_verified) === 1 || record.is_verified === true) {
      return 'approved';
    }
    if (s === 'application_failed') return 'application_failed';
    if (s === 'needs_resubmission' || s === 'rejected') return 'needs_resubmission';
    return 'pending';
  }
  window.accountStatus = accountStatus;

  function syncUsersGlobal() {
    window.users = users;
  }

  function isExtendedView(view) {
    return window.AdminExtendedViews?.isExtendedView(view);
  }

  function getViewMeta(view) {
    return viewMeta[view] || { title: view, label: 'Platform', panel: view };
  }

  function showLoadStatus(message, isError) {
    const el = document.getElementById('loadStatus');
    if (!el) return;
    el.style.display = 'block';
    el.classList.toggle('error', !!isError);
    el.textContent = message;
  }

  function statusBadge(st) {
    const labels = {
      pending: 'Pending',
      approved: 'Approved',
      needs_resubmission: 'Needs Re-submission',
      application_failed: 'Application Failed',
      rejected: 'Declined',
    };
    const key = labels[st] ? st : 'pending';
    return `<span class="status ${key}">${labels[key] || st}</span>`;
  }

  function documentStatus(value) {
    if (value && String(value).trim() !== '') {
      return '<span class="doc-ok">Submitted</span>';
    }
    return '<span class="doc-missing">Not submitted</span>';
  }

  function normalizeDocumentPath(path) {
    const raw = String(path || '').trim().replace(/\\/g, '/');
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^data:/i.test(raw)) return raw;
    if (/^localdoc:\/\//i.test(raw) || /^pending:\/\//i.test(raw)) return raw;
    return 'localdoc://' + encodeURIComponent(raw);
  }

  function documentViewUrl(path) {
    const normalized = normalizeDocumentPath(path);
    if (!normalized) return '';
    if (/^localdoc:\/\//i.test(normalized) || /^pending:\/\//i.test(normalized)) return '';
    return normalized;
  }

  function isImageDocument(path) {
    const p = String(path || '');
    if (/^data:image\//i.test(p)) return true;
    return /\.(jpe?g|png|gif|webp)(\?|#|$)/i.test(p);
  }

  function documentPreview(path, label) {
    const normalized = normalizeDocumentPath(path);
    if (!normalized || /^localdoc:\/\//i.test(normalized) || /^pending:\/\//i.test(normalized)) {
      const note = normalized
        ? 'Legacy local file not in cloud storage — ask the applicant to re-upload.'
        : 'Not submitted';
      return `<div class="doc-block"><strong>${escapeHtml(label)}</strong><p><span class="doc-missing">${escapeHtml(note)}</span></p></div>`;
    }

    const viewUrl = documentViewUrl(normalized);
    const fileName = /^data:/i.test(normalized) ? (label + ' (embedded)') : (normalized.split('/').pop() || label);

    if (isImageDocument(normalized)) {
      return `<div class="doc-block">
        <strong>${escapeHtml(label)}</strong>
        <div class="doc-preview-wrap">
          <a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" title="Open full size">
            <img src="${escapeHtml(viewUrl)}" alt="${escapeHtml(label)}" class="doc-preview-img" loading="lazy"
              onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
            <p class="doc-load-error" style="display:none;">Could not load image. <a class="doc-link" href="${escapeHtml(viewUrl)}" target="_blank">Open file</a></p>
          </a>
          <p class="doc-file-name"><a class="doc-link" href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fileName)}</a></p>
        </div>
      </div>`;
    }

    return `<div class="doc-block">
      <strong>${escapeHtml(label)}</strong>
      <p style="margin-top:8px;"><a class="doc-link" href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer"><i class="fas fa-file"></i> View ${escapeHtml(fileName)}</a></p>
    </div>`;
  }

  function declineReasonBanner(reason, notes) {
    if (!reason && !notes) return '';
    const reasonText = String(reason || '');
    // Avoid duplicating notes when rejection_reason already includes the appended explanation.
    const notesText = String(notes || '').trim();
    const alreadyIncluded = notesText && reasonText.includes(notesText);
    const extra = notesText && !alreadyIncluded
      ? `<br><span style="font-weight:500;">Additional explanation:</span> ${escapeHtml(notesText)}`
      : '';
    return `<div class="decline-reason-banner"><strong><i class="fas fa-exclamation-triangle"></i> Decline reason:</strong> ${escapeHtml(reasonText || '—')}${extra}</div>`;
  }

  function filterUsers(type, statusKey) {
    return users.filter((u) => {
      if (u.type !== type) return false;
      const st = accountStatus(u);
      if (statusKey === 'pending') {
        return st === 'pending' || st === 'needs_resubmission';
      }
      if (statusKey === 'approved') return st === 'approved';
      if (statusKey === 'declined') {
        return st === 'needs_resubmission' || st === 'application_failed';
      }
      return false;
    });
  }

  function countOpenTickets(tickets) {
    return (tickets || []).filter((t) => {
      const status = String(t.status || '').toLowerCase();
      return status === 'open' || status === 'under review';
    }).length;
  }

  function mountTableFilter() {
    const mount = document.getElementById('tableFilterMount');
    const P = window.AdminPlatform;
    if (!mount || !P || tableFilterMounted) return;
    mount.innerHTML = P.filterToolbarHtml({ id: 'tableFilter' });
    P.bindFilterBar('tableFilter', () => renderCurrentView());
    tableFilterMounted = true;
  }

  function mountDashboardFilter() {
    const mount = document.getElementById('dashboardFilterMount');
    const P = window.AdminPlatform;
    if (!mount || !P || dashboardFilterMounted) return;
    mount.innerHTML = P.filterToolbarHtml({ id: 'dashboardFilter' });
    P.bindFilterBar('dashboardFilter', () => renderDashboardLookup());
    dashboardFilterMounted = true;
  }

  function renderDashboardLookup() {
    const tbody = document.getElementById('dashboardLookupBody');
    const P = window.AdminPlatform;
    if (!tbody) return;
    if ((usersLoading || agenciesLoading) && !users.length) {
      tbody.innerHTML = window.FarmEZSkeleton?.tableRowsHtml(8, 5) || '';
      return;
    }
    const source = users.slice();
    const filtered = P?.filterRecords(source, 'dashboardFilter', (r) =>
      [r.id, shortAccountCode(r), r.name, r.email, r.phone, r.type, r.status].join(' ')
    ) || source;

    const emptyHtml = '<tr><td colspan="8" class="empty-cell"><i class="fas fa-inbox"></i><p>No accounts found</p></td></tr>';
    if (!filtered.length) {
      tbody.innerHTML = emptyHtml;
      return;
    }

    const rowsHtml = filtered.map((u) => {
      const st = accountStatus(u);
      const typeLabel = u.type === 'agency' ? 'Agency' : 'Client';
      return `<tr class="clickable-row" data-review-id="${u.id}" data-review-type="${escapeHtml(u.type)}">
        <td>${escapeHtml(typeLabel)}</td>
        <td>${escapeHtml(shortAccountCode(u))}</td>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.phone || '—')}</td>
        <td>${statusBadge(st)}</td>
        <td>${escapeHtml(u.created_at || '—')}</td>
        <td><button type="button" class="btn btn-secondary btn-small" onclick="event.stopPropagation(); openReview('${escapeHtml(u.id)}', '${escapeHtml(u.type)}')"><i class="fas fa-eye"></i> View</button></td>
      </tr>`;
    });

    const isFiltering = Boolean(document.activeElement && document.activeElement.closest('#dashboardFilterMount'));
    if (!isFiltering && window.FarmEZLoadQueue?.renderRowsOneByOne) {
      window.FarmEZLoadQueue.renderRowsOneByOne(tbody, rowsHtml, {
        cols: 8,
        stepMs: 36,
        maxStagger: 10,
        emptyHtml,
        onComplete: bindReviewRowClicks,
      });
    } else {
      tbody.innerHTML = rowsHtml.join('');
      bindReviewRowClicks();
    }
  }

  function renderDashboardView() {
    mountDashboardFilter();
    const skel = window.FarmEZSkeleton;
    const hasAg = users.some((u) => u.type === 'agency');
    const hasCl = users.some((u) => u.type === 'client');
    const set = (id, val) => {
      if (skel?.setValue) skel.setValue(id, val);
      else { const el = document.getElementById(id); if (el) el.textContent = val; }
    };
    if (agenciesLoading && !hasAg) {
      skel?.setKpiLoading(['dash-agency-pending', 'dash-agency-approved', 'dash-agency-declined'], 'inline');
    } else {
      set('dash-agency-pending', filterUsers('agency', 'pending').length);
      set('dash-agency-approved', filterUsers('agency', 'approved').length);
      set('dash-agency-declined', filterUsers('agency', 'declined').length);
    }
    if (clientsLoading && !hasCl) {
      skel?.setKpiLoading(['dash-client-pending', 'dash-client-approved', 'dash-client-declined'], 'inline');
    } else {
      set('dash-client-pending', filterUsers('client', 'pending').length);
      set('dash-client-approved', filterUsers('client', 'approved').length);
      set('dash-client-declined', filterUsers('client', 'declined').length);
    }
    renderDashboardLookup();
  }

  function renderExtendedView(view) {
    const platformView = document.getElementById('platformView');
    if (!platformView || !window.AdminExtendedViews) return;
    platformView.innerHTML = window.AdminExtendedViews.render(view, users, window.adminSession);
    window.AdminExtendedViews.afterRender(view);
  }

  function setActiveViewContainers(view) {
    const dashboardView = document.getElementById('dashboardView');
    const tableView = document.getElementById('tableView');
    const platformView = document.getElementById('platformView');

    if (view === 'dashboard') {
      if (dashboardView) dashboardView.style.display = 'block';
      if (tableView) tableView.style.display = 'none';
      if (platformView) platformView.style.display = 'none';
      renderDashboardView();
      return;
    }
    if (isExtendedView(view)) {
      if (dashboardView) dashboardView.style.display = 'none';
      if (tableView) tableView.style.display = 'none';
      if (platformView) platformView.style.display = 'block';
      renderExtendedView(view);
      return;
    }
    if (dashboardView) dashboardView.style.display = 'none';
    if (tableView) tableView.style.display = 'block';
    if (platformView) platformView.style.display = 'none';
    const meta = getViewMeta(view);
    const label = document.getElementById('panelLabel');
    const title = document.getElementById('panelTitle');
    if (label) label.textContent = meta.label;
    if (title) title.textContent = meta.panel;
    mountTableFilter();
    renderCurrentView();
  }

  function showView(view, linkEl) {
    // Contract Vault removed — admin does not mediate client–agency agreements
    if (view === 'contracts') view = 'job-requests';
    currentView = view;
    document.querySelectorAll('.nav-link').forEach((a) => a.classList.remove('active'));
    if (linkEl) linkEl.classList.add('active');
    else document.querySelector(`.nav-link[data-view="${view}"]`)?.classList.add('active');

    const meta = getViewMeta(view);
    const pageTitle = document.getElementById('pageTitle');
    const pageSubtitle = document.getElementById('pageSubtitle');
    if (pageTitle) pageTitle.textContent = meta.title;
    if (pageSubtitle) pageSubtitle.textContent = meta.subtitle || '';
    setActiveViewContainers(view);

    if (window.FarmEZShell?.isMobileViewport?.()) {
      window.FarmEZShell.closeMobileDrawer();
    } else if (window.innerWidth <= 1024) {
      document.getElementById('sidebar')?.classList.remove('open', 'mobile-open');
    }
  }
  window.showView = showView;

  function toggleSidebar() {
    if (window.FarmEZShell?.toggleSidebar) {
      window.FarmEZShell.toggleSidebar();
      return;
    }
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    if (window.innerWidth <= 1024) sidebar.classList.toggle('open');
    else sidebar.classList.toggle('close');
  }
  window.toggleSidebar = toggleSidebar;

  function toggleNavGroup(name) {
    document.querySelector(`[data-group="${name}"]`)?.classList.toggle('open');
  }
  window.toggleNavGroup = toggleNavGroup;

  function bindReviewRowClicks() {
    document.querySelectorAll('.clickable-row[data-review-id]').forEach((row) => {
      row.onclick = () => openReview(row.dataset.reviewId, row.dataset.reviewType);
    });
  }

  function renderCurrentView() {
    const searchInput = document.getElementById('searchInput');
    const searchTerm = (searchInput?.value || '').toLowerCase().trim();
    const thead = document.getElementById('tableHead');
    const tbody = document.getElementById('tableBody');
    if (!thead || !tbody) return;

    const type = currentView.startsWith('agency') ? 'agency' : 'client';
    const statusKey = currentView.split('-')[1];
    const P = window.AdminPlatform;
    let rows = filterUsers(type, statusKey).filter((u) =>
      !searchTerm || [u.name, u.email, u.phone, u.id, shortAccountCode(u)].join(' ').toLowerCase().includes(searchTerm)
    );
    if (P) {
      rows = P.filterRecords(rows, 'tableFilter', (r) =>
        [r.id, shortAccountCode(r), r.name, r.email, r.phone, r.status, r.rejection_reason, r.created_at].join(' ')
      );
    }

    thead.innerHTML = statusKey === 'declined'
      ? `<tr>
      <th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Status</th><th>Decline reason</th><th>Registered</th><th>Actions</th>
    </tr>`
      : `<tr>
      <th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Status</th><th>Registered</th><th>Actions</th>
    </tr>`;

    if (!rows.length) {
      const colSpan = statusKey === 'declined' ? 8 : 7;
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="empty-cell"><i class="fas fa-inbox"></i><p>No ${statusKey} ${type === 'agency' ? 'agencies' : 'clients'}</p></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((u) => {
      const st = accountStatus(u);
      const isPendingQueue = statusKey === 'pending';
      const isDeclinedQueue = statusKey === 'declined';
      const canReview = st === 'pending' || st === 'needs_resubmission';
      let actions = '';
      if ((isPendingQueue || isDeclinedQueue) && canReview) {
        actions = `<button type="button" class="btn btn-secondary btn-small" onclick="event.stopPropagation(); openReview('${escapeHtml(u.id)}', '${escapeHtml(u.type)}')"><i class="fas fa-search"></i> Review</button>`;
      } else {
        actions = `<button type="button" class="btn btn-secondary btn-small" onclick="event.stopPropagation(); openReview('${escapeHtml(u.id)}', '${escapeHtml(u.type)}')"><i class="fas fa-eye"></i> View</button>`;
      }
      const reasonCell = statusKey === 'declined'
        ? `<td>${escapeHtml(u.rejection_reason || '—')}</td>`
        : '';
      return `<tr class="clickable-row" data-review-id="${u.id}" data-review-type="${escapeHtml(u.type)}">
        <td>${escapeHtml(shortAccountCode(u))}</td>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.phone)}</td>
        <td>${statusBadge(st)}</td>
        ${reasonCell}
        <td>${escapeHtml(u.created_at || '—')}</td>
        <td><div class="action-buttons">${actions}</div></td>
      </tr>`;
    }).join('');
    bindReviewRowClicks();
  }
  window.renderCurrentView = renderCurrentView;

  function updateBadges() {
    const skel = window.FarmEZSkeleton;
    const hasAg = users.some((u) => u.type === 'agency');
    const hasCl = users.some((u) => u.type === 'client');
    const set = (id, val) => {
      if (skel?.setValue) skel.setValue(id, val);
      else { const el = document.getElementById(id); if (el) el.textContent = val; }
    };
    if (agenciesLoading && !hasAg) {
      skel?.setKpiLoading(['badge-agency-pending', 'badge-agency-approved', 'badge-agency-declined'], 'badge');
    } else {
      set('badge-agency-pending', filterUsers('agency', 'pending').length);
      set('badge-agency-approved', filterUsers('agency', 'approved').length);
      set('badge-agency-declined', filterUsers('agency', 'declined').length);
    }
    if (clientsLoading && !hasCl) {
      skel?.setKpiLoading(['badge-client-pending', 'badge-client-approved', 'badge-client-declined'], 'badge');
    } else {
      set('badge-client-pending', filterUsers('client', 'pending').length);
      set('badge-client-approved', filterUsers('client', 'approved').length);
      set('badge-client-declined', filterUsers('client', 'declined').length);
    }
    const agencyBadge = document.getElementById('badge-agency-tickets');
    const clientBadge = document.getElementById('badge-client-tickets');
    if (agencyBadge && window.AdminPlatform) set('badge-agency-tickets', countOpenTickets(AdminPlatform.getAgencyTickets()));
    if (clientBadge && window.AdminPlatform) set('badge-client-tickets', countOpenTickets(AdminPlatform.getClientTickets()));
  }

  function updateStats() {
    const skel = window.FarmEZSkeleton;
    const hasAg = users.some((u) => u.type === 'agency');
    const hasCl = users.some((u) => u.type === 'client');
    const set = (id, val) => {
      if (skel?.setValue) skel.setValue(id, val);
      else { const el = document.getElementById(id); if (el) el.textContent = val; }
    };
    if (agenciesLoading && !hasAg) skel?.setKpiLoading(['statAgencies']);
    else set('statAgencies', users.filter((u) => u.type === 'agency').length);
    if (clientsLoading && !hasCl) skel?.setKpiLoading(['statClients']);
    else set('statClients', users.filter((u) => u.type === 'client').length);
    if ((agenciesLoading || clientsLoading) && (!hasAg || !hasCl)) skel?.setKpiLoading(['statPendingTotal']);
    else set('statPendingTotal', filterUsers('agency', 'pending').length + filterUsers('client', 'pending').length);
    if (users.length) showLoadStatus(`Loaded ${users.length} account(s).`, false);
  }

  async function fetchUsers() {
    try {
      const data = await farmezAPI.adminGetUsers();
      users = data || [];
      agenciesLoading = false;
      clientsLoading = false;
      usersLoading = false;
      syncUsersGlobal();
    } catch (err) {
      agenciesLoading = false;
      clientsLoading = false;
      usersLoading = false;
      showLoadStatus('Failed to load users. ' + (err.message || ''), true);
    }
  }

  async function refreshAll() {
    await fetchUsers();
    updateBadges();
    updateStats();
    setActiveViewContainers(currentView);
  }
  window.refreshAll = refreshAll;

  function formatListField(val) {
    if (Array.isArray(val)) return val.length ? val.join(', ') : '—';
    if (typeof val === 'string' && val.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) && parsed.length ? parsed.join(', ') : '—';
      } catch (e) {
        return val || '—';
      }
    }
    return val || '—';
  }

  function reviewPhone(d) {
    return d.phone || d.contact_number || d.contact || '—';
  }

  function listedServiceAreas(d) {
    const listed = formatListField(d.service_areas || d.serviceAreas);
    return listed && listed !== '—' ? listed : '';
  }

  function buildAgencyReviewHtml(d) {
    const area = listedServiceAreas(d) || d.office_address || '';
    const areaText = area || (d.latitude && d.longitude ? 'Looking up the pinned office…' : '—');

    return `
      ${declineReasonBanner(d.rejection_reason, d.rejection_notes)}
      <div class="review-summary-head">
        <div><span class="section-label">Agency Review</span><h2>${escapeHtml(d.name || d.agency_name || '')}</h2></div>
        ${statusBadge(accountStatus(d))}
      </div>
      <div class="info-grid">
        <div class="info-card"><strong>Email</strong><p>${escapeHtml(d.email || '—')}</p></div>
        <div class="info-card"><strong>Phone</strong><p>${escapeHtml(reviewPhone(d))}</p></div>
        <div class="info-card"><strong>Service areas</strong><p id="reviewServiceArea">${escapeHtml(areaText)}</p></div>
        <div class="info-card"><strong>Job types</strong><p>${escapeHtml(formatListField(d.job_types))}</p></div>
      </div>
      <h4 class="review-subhead">Submitted documents</h4>
      <div class="doc-preview-grid">
        ${documentPreview(d.id_document, 'Business permit')}
      </div>
      ${renderAdminChatBlock(d, 'agency')}`;
  }

  async function showPinnedServiceArea(d) {
    const el = document.getElementById('reviewServiceArea');
    if (!el || listedServiceAreas(d) || d.office_address) return;
    const lat = Number(d.latitude);
    const lng = Number(d.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      el.textContent = '—';
      return;
    }
    try {
      const res = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lng));
      const data = await res.json();
      if (el.isConnected) el.textContent = (data && data.display_name) || '—';
    } catch (e) {
      if (el.isConnected) el.textContent = '—';
    }
  }

  function buildClientReviewHtml(d) {
    const residential = d.residential_address || d.residentialAddress || '';
    return `
      ${declineReasonBanner(d.rejection_reason, d.rejection_notes)}
      <div class="review-summary-head">
        <div><span class="section-label">Client Background Check</span><h2>${escapeHtml(d.name)}</h2></div>
        ${statusBadge(accountStatus(d))}
      </div>
      <div class="info-grid">
        <div class="info-card"><strong>Email</strong><p>${escapeHtml(d.email || '—')}</p></div>
        <div class="info-card"><strong>Phone</strong><p>${escapeHtml(reviewPhone(d))}</p></div>
        <div class="info-card"><strong>Residential address</strong><p>${escapeHtml(residential || '—')}</p><p style="font-size:12px;color:#6f9a7c;margin-top:4px;">Contact address only — not a verified farm location</p></div>
        <div class="info-card"><strong>Registered</strong><p>${escapeHtml(d.created_at || '—')}</p></div>
      </div>
      <p style="font-size:13px;color:#1c3a2b;margin:8px 0 12px;">Confirm the name on the government ID matches this client, that the selfie shows the same person holding that ID, and review the land/farm title or supporting document.</p>
      <h4 class="review-subhead">Submitted documents</h4>
      <div class="doc-preview-grid">
        ${documentPreview(d.id_document, 'Government ID')}
        ${documentPreview(d.selfie_document, 'Selfie holding the ID')}
        ${documentPreview(d.title_document, 'Land / farm title or supporting document')}
      </div>
      ${renderAdminChatBlock(d, 'client')}`;
  }

  function renderAdminChatBlock(d, type) {
    if (accountStatus(d) !== 'application_failed') return '';
    return `
      <div class="admin-chat-block" id="adminChatBlock">
        <strong><i class="fas fa-comments"></i> Application support chat</strong>
        <p class="admin-chat-note">This applicant has exhausted re-submission attempts. You may reply here.</p>
        <div class="admin-chat-messages" id="adminChatMessages"></div>
        <form class="admin-chat-form" onsubmit="event.preventDefault(); sendAdminChatReply('${type}', ${d.id});">
          <input type="text" id="adminChatInput" placeholder="Type a reply to the applicant…" maxlength="2000" autocomplete="off">
          <button type="submit" class="btn btn-primary btn-small"><i class="fas fa-paper-plane"></i> Send</button>
        </form>
      </div>`;
  }

  async function loadAdminChat(role, userId) {
    try {
      const messages = await farmezAPI.getMessages(userId, role);
      const box = document.getElementById('adminChatMessages');
      if (!box) return;
      if (!messages || !messages.length) {
        box.innerHTML = '<p class="admin-chat-empty">No messages yet.</p>';
        return;
      }
      box.innerHTML = messages.map((m) => {
        const cls = m.sender_role === 'admin' ? 'admin' : 'user';
        return `<div class="admin-chat-bubble ${cls}"><div class="admin-chat-meta">${escapeHtml(m.sender_role)} · ${escapeHtml(m.created_at || '')}</div>${escapeHtml(m.message)}</div>`;
      }).join('');
      box.scrollTop = box.scrollHeight;
    } catch (e) { /* ignore */ }
  }

  async function sendAdminChatReply(role, userId) {
    const input = document.getElementById('adminChatInput');
    const text = input?.value?.trim();
    if (!text) return;
    try {
      await farmezAPI.sendMessage({ userId, userRole: role, senderRole: 'admin', message: text });
      input.value = '';
      loadAdminChat(role, userId);
    } catch (e) {
      alert(e.message || 'Network error while sending message');
    }
  }
  window.sendAdminChatReply = sendAdminChatReply;

  async function openReview(id, type) {
    try {
      const detail = await farmezAPI.adminGetUserDetail(id, type);
      if (!detail || !detail.user) {
        alert('Could not load profile');
        return;
      }
      const userData = detail.user;
      if (detail.workers) userData.laborer_profiles = detail.workers;
      selectedReview = { ...userData, type };
      const body = document.getElementById('reviewModalBody');
      const footer = document.getElementById('reviewModalFooter');
      if (!body) return;
      body.innerHTML = type === 'agency' ? buildAgencyReviewHtml(userData) : buildClientReviewHtml(userData);
      if (type === 'agency') showPinnedServiceArea(userData);
      const st = accountStatus(userData);
      const isAccountView = currentView === 'agency-pending' || currentView === 'client-pending'
        || currentView === 'agency-declined' || currentView === 'client-declined';
      const canAct = isAccountView && (st === 'pending' || st === 'needs_resubmission');
      if (footer) {
        footer.style.display = canAct ? 'flex' : 'none';
      }
      if (st === 'application_failed') {
        loadAdminChat(type, id);
      }
      document.getElementById('reviewModal')?.classList.add('open');
    } catch (e) {
      alert('Failed to load application details');
    }
  }
  window.openReview = openReview;
  window.openClientReview = openReview;

  function closeReview() {
    document.getElementById('reviewModal')?.classList.remove('open');
    selectedReview = null;
  }
  window.closeReview = closeReview;

  function approveFromReview() {
    if (!selectedReview) return;
    reviewUser(selectedReview.id, selectedReview.type, 'approve', true);
  }
  window.approveFromReview = approveFromReview;

  function rejectFromReview() {
    if (!selectedReview) return;
    reviewUser(selectedReview.id, selectedReview.type, 'reject', true);
  }
  window.rejectFromReview = rejectFromReview;

  function openDeclineModal(id, type) {
    pendingReject = { id, type };
    const list = document.getElementById('declineReasonList');
    if (list) {
      list.innerHTML = DECLINE_REASONS.map((reason, i) =>
        `<label class="decline-option"><input type="radio" name="declineReason" value="${escapeHtml(reason)}" ${i === 0 ? 'checked' : ''}><span>${escapeHtml(reason)}</span></label>`
      ).join('');
    }
    const notesEl = document.getElementById('declineReasonNotes');
    if (notesEl) notesEl.value = '';
    document.getElementById('declineReasonModal')?.classList.add('open');
  }

  function closeDeclineModal() {
    document.getElementById('declineReasonModal')?.classList.remove('open');
    pendingReject = null;
  }
  window.closeDeclineModal = closeDeclineModal;

  function confirmDeclineReason() {
    if (!pendingReject) return;
    const reason = document.querySelector('input[name="declineReason"]:checked')?.value;
    if (!reason) {
      alert('Select a decline reason');
      return;
    }
    const notes = document.getElementById('declineReasonNotes')?.value?.trim() || '';
    submitReject(pendingReject.id, pendingReject.type, reason, notes);
    closeDeclineModal();
  }
  window.confirmDeclineReason = confirmDeclineReason;

  async function submitReject(id, type, reason, notes) {
    try {
      await farmezAPI.adminRejectUser(id, type, reason, notes);
      closeReview();
      await fetchUsers();
      updateBadges();
      updateStats();
      setActiveViewContainers(currentView);
    } catch (e) {
      alert('Error processing decline: ' + (e.message || ''));
    }
  }

  async function reviewUser(id, type, action, skipConfirm) {
    const approve = action === 'approve';
    if (!approve) {
      openDeclineModal(id, type);
      return;
    }
    if (!skipConfirm && !confirm('Approve this account?')) return;

    try {
      await farmezAPI.adminVerifyUser(id, type);
      closeReview();
      const next = type === 'agency' ? 'agency-approved' : 'client-approved';
      await fetchUsers();
      updateBadges();
      updateStats();
      showView(next, document.querySelector(`.nav-link[data-view="${next}"]`));
    } catch (e) {
      alert('Error processing request: ' + (e.message || ''));
    }
  }
  window.reviewUser = reviewUser;

  function init() {
    const session = typeof requireAdminAuth === 'function' ? requireAdminAuth(['admin', 'super_admin']) : null;
    if (session) {
      window.adminSession = { name: session.name, email: session.email, role: session.role };
      if (typeof fillAdminHeader === 'function') fillAdminHeader(session);
    }

    if (typeof bindAdminLogout === 'function') {
      bindAdminLogout('#adminLogoutBtn');
      bindAdminLogout('#adminUserMenuLogout');
    }

    const userDropdown = document.getElementById('userDropdown');
    const userAvatarBtn = document.getElementById('adminUserAvatar');
    function closeUserMenu() {
      userDropdown?.classList.remove('open');
      userAvatarBtn?.setAttribute('aria-expanded', 'false');
    }
    userAvatarBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = userDropdown?.classList.toggle('open');
      userAvatarBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.getElementById('adminUserMenuLogout')?.addEventListener('click', closeUserMenu);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#userMenu')) closeUserMenu();
    });

    document.getElementById('reviewModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'reviewModal') closeReview();
    });
    document.getElementById('declineReasonModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'declineReasonModal') closeDeclineModal();
    });

    const ADMIN_USERS_CACHE_KEY = 'farmez_admin_users_cache_v1';
    const saveAdminCache = (list) => {
      try {
        const slim = (list || []).map((u) => ({
          id: u.id, type: u.type, role: u.role, name: u.name,
          email: u.email, phone: u.phone, status: u.status,
          is_verified: u.is_verified, created_at: u.created_at,
          decline_count: u.decline_count || 0,
        }));
        localStorage.setItem(ADMIN_USERS_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: slim }));
      } catch (e) { /* quota */ }
    };
    let hasFreshAdminCache = false;
    try {
      const cached = JSON.parse(localStorage.getItem(ADMIN_USERS_CACHE_KEY) || 'null');
      if (cached && Array.isArray(cached.items) && cached.items.length) {
        users = cached.items;
        agenciesLoading = false;
        clientsLoading = false;
        usersLoading = false;
        hasFreshAdminCache = (Date.now() - Number(cached.ts || 0)) < 90000;
        syncUsersGlobal();
        updateBadges();
        updateStats();
      }
    } catch (e) { /* ignore malformed cache */ }

    const dashLink = document.querySelector('.nav-link[data-view="dashboard"]');
    showView('dashboard', dashLink);

    const applyLiveUsers = (list, isFinal = true) => {
      users = list || [];
      if (isFinal) {
        agenciesLoading = false;
        clientsLoading = false;
        usersLoading = false;
      }
      syncUsersGlobal();
      if (users.length && isFinal) {
        saveAdminCache(users);
        window.dispatchEvent(new Event('farmez:admin-users-loaded'));
      }
      updateBadges();
      updateStats();
      if (currentView === 'dashboard') renderDashboardView();
      else if (!isExtendedView(currentView)) renderCurrentView();
      window.FarmEZDashboardRail?.refresh?.();
    };

    const normalizeRoleRows = (rows, type) => (Array.isArray(rows) ? rows : []).map((u) => {
      let createdAt = u.created_at || '';
      if (createdAt && typeof createdAt.toDate === 'function') {
        try { createdAt = createdAt.toDate().toISOString().slice(0, 10); } catch (e) { createdAt = ''; }
      } else if (createdAt && typeof createdAt.seconds === 'number') {
        createdAt = new Date(createdAt.seconds * 1000).toISOString().slice(0, 10);
      }
      return {
        ...u,
        type,
        role: type,
        name: u.agency_name || u.full_name || u.name || u.email || (type === 'agency' ? 'Agency' : 'Client'),
        created_at: createdAt,
      };
    });

    const startAdminSync = () => {
      // Skip redundant full re-download if we already have fresh (<90s) cached accounts
      if (hasFreshAdminCache && users.length) {
        window.dispatchEvent(new Event('farmez:admin-users-loaded'));
        return;
      }

      const Q = window.FarmEZLoadQueue;
      let loadedAgencies = users.filter((u) => u.type === 'agency');
      let loadedClients = users.filter((u) => u.type === 'client');
      const handleStepErr = (err) => {
        const msg = /quota|resource_exhausted|timed out/i.test(String(err?.message || ''))
          ? 'Firebase free-tier quota reached — showing cached data. Click Retry once quota resets.'
          : ('Failed to load accounts. ' + (err?.message || ''));
        showLoadStatus(msg, true);
      };

      // Strict 1-by-1 Sequential Queue: Step 1 Agencies -> Step 2 Clients (other card stays calmly "Waiting")
      const steps = [
        {
          name: 'agencies',
          panels: ['adminAgencyMgmtCard', 'adminLookupPanel'],
          loadingLabel: 'Loading agencies…',
          run: () => (typeof farmezAPI?.getAllAgencies === 'function')
            ? farmezAPI.getAllAgencies(35)
            : Promise.resolve([]),
          onDone: (rows) => {
            loadedAgencies = normalizeRoleRows(rows, 'agency');
            agenciesLoading = false;
            applyLiveUsers([...loadedAgencies, ...loadedClients], false);
          },
          onError: (err) => {
            agenciesLoading = false;
            handleStepErr(err);
            applyLiveUsers([...loadedAgencies, ...loadedClients], false);
          },
        },
        {
          name: 'clients',
          panels: ['adminClientMgmtCard', 'adminLookupPanel'],
          loadingLabel: 'Loading clients…',
          run: () => (typeof farmezAPI?.getAllClients === 'function')
            ? farmezAPI.getAllClients(35)
            : Promise.resolve([]),
          onDone: (rows) => {
            loadedClients = normalizeRoleRows(rows, 'client');
            clientsLoading = false;
            usersLoading = false;
            applyLiveUsers([...loadedAgencies, ...loadedClients], true);
          },
          onError: (err) => {
            clientsLoading = false;
            usersLoading = false;
            handleStepErr(err);
            applyLiveUsers([...loadedAgencies, ...loadedClients], true);
          },
        },
      ];

      if (Q && typeof Q.runSequential === 'function') {
        Q.runSequential(steps, { gapMs: 90 });
      } else {
        (async () => {
          for (const step of steps) {
            try { const res = await step.run(); step.onDone?.(res); } catch (e) { step.onError?.(e); }
          }
        })();
      }
    };

    if (window.farmezAPI && !window.farmezAPI.__isShim) {
      startAdminSync();
    } else {
      let started = false;
      const kick = () => {
        if (started) return;
        started = true;
        startAdminSync();
      };
      window.addEventListener('farmezAPIReady', kick, { once: true });
      setTimeout(kick, 4500);
    }
    window.addEventListener('farmez-auth-resume', () => {
      if (!users.length) refreshAll();
    }, { once: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
