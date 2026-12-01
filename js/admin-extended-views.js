/**

 * FarmEZ admin — extended platform views. Job status comes from Firestore job_flows.

 */

(function () {

  const P = () => window.AdminPlatform;

  const REG = () => window.FarmEZMockRegistry;

  const NOTIF = () => window.FarmEZNotifications;



  const EXTENDED_VIEW_META = {

    'job-requests': { title: 'Job Request Monitoring', subtitle: 'Monitor request statuses. Admin may act on platform-policy violations only — not Client–Agency partnership disputes.' },

    contracts: { title: 'Partnership status', subtitle: 'Status of client–agency arrangements only. Full contract text is private and is not shown to admin.' },

    reports: { title: 'Reports and Analytics', subtitle: 'Descriptive platform KPIs from Firestore — demand, fulfillment, and agency activity.' },

    'service-management': { title: 'Service Management', subtitle: 'Manage the official labor-service catalog and review unrecognized client entries.' },

    'agency-complaints': { title: 'Agency — Complaints & Help Tickets', subtitle: 'Complaints and help tickets submitted by agencies. Click Review to see the full form submission.' },

    'client-complaints': { title: 'Client — Complaints & Help Tickets', subtitle: 'Complaints and help tickets submitted by clients. Click Review to see the full form submission.' },

    'audit-logs': { title: 'Audit Logs / Activity Logs', subtitle: 'Track important user and system actions for monitoring and accountability.' },

    notifications: { title: 'Notifications and Announcements', subtitle: 'Send system updates, reminders, or announcements to clients and agencies.' },

    settings: { title: 'Settings', subtitle: 'Manage admin account settings and system preferences.' },

  };



  const SAMPLE_CONTRACTS = [

    { id: 'CV-501', client: 'Ethan Clarke', agency: 'GreenHarvest Labor Solutions', job: 'Sugarcane Harvest — Block A', type: 'Client-Agency Agreement', uploaded: '2026-05-21', status: 'accepted' },

    { id: 'CV-500', client: 'Pedro Reyes', agency: 'AgriForce Staffing Co.', job: 'Irrigation System Maintenance', type: 'Client-Agency Agreement', uploaded: '2026-05-20', status: 'pending review' },

    { id: 'CV-499', client: 'Ethan Clarke', agency: 'GreenHarvest Labor Solutions', job: 'Sugarcane Harvest — Block A', type: 'Agency-Worker Agreement Record', uploaded: '2026-05-21', status: 'accepted' },

    { id: 'CV-498', client: 'Ana Villanueva', agency: 'GreenHarvest Labor Solutions', job: 'Rice Processing Support', type: 'Client-Agency Agreement', uploaded: '—', status: 'pending upload' },

    { id: 'CV-497', client: 'Luis Fernandez', agency: 'FarmLink Workforce Agency', job: 'Corn Logistics & Hauling', type: 'Client-Agency Agreement', uploaded: '2026-05-18', status: 'revision requested' },

    { id: 'CV-496', client: 'Maria Santos', agency: 'AgriForce Staffing Co.', job: 'Rice Transplanting — Sector 2', type: 'Client-Agency Agreement', uploaded: '2026-05-10', status: 'archived' },

  ];



  const SAMPLE_AUDIT_LOGS = [

    { datetime: '2026-05-22 09:14', user: 'Ethan Clarke', userType: 'client', action: 'Submitted job request', record: 'JR-1042', status: 'Success' },

    { datetime: '2026-05-22 08:42', user: 'GreenHarvest Labor Solutions', userType: 'agency', action: 'Uploaded contract', record: 'CV-499', status: 'Success' },

    { datetime: '2026-05-21 16:30', user: 'FarmEZ Admin', userType: 'admin', action: 'Approved agency application', record: 'Agency #12', status: 'Success' },

    { datetime: '2026-05-21 14:05', user: 'Pedro Reyes', userType: 'client', action: 'Sent request to agency', record: 'JR-1041', status: 'Success' },

    { datetime: '2026-05-21 11:20', user: 'AgriForce Staffing Co.', userType: 'agency', action: 'Accepted job request', record: 'JR-1038', status: 'Success' },

    { datetime: '2026-05-20 10:55', user: 'Ana Villanueva', userType: 'client', action: 'Submitted help ticket', record: 'TKT-C299', status: 'Success' },

  ];



  let notifTab = 'published';

  let liveFlows = null;

  function flowJobs() {
    return (liveFlows || []).map((f) => ({
      id: f.id,
      title: f.jobTitle || 'Job request',
      client: f.clientName || 'Client',
      clientId: f.clientId || '',
      category: f.farmCategory || f.workType || '',
      location: f.location || '',
      skills: Array.isArray(f.skills) ? f.skills.join(', ') : (f.skills || ''),
      posted: String(f.updatedAt || '').slice(0, 10),
      matchedAgency: f.agencyName || '',
      status: f.flowStatus || '',
      agencyId: f.agencyId || '',
      jobId: f.jobId || '',
    }));
  }

  function flowContracts() {
    return (liveFlows || []).map((f) => ({
      id: (f.contract && f.contract.id) || f.id,
      client: f.clientName || 'Client',
      agency: f.agencyName || 'Agency',
      job: f.jobTitle || 'Job',
      type: (f.contract && f.contract.contractType) || 'Client-Agency Agreement',
      uploaded: f.contract && f.contract.uploadedDate ? String(f.contract.uploadedDate).slice(0, 10) : '—',
      status: (f.contract && f.contract.status) || f.flowStatus || '',
    }));
  }

  function refreshLiveFlows() {
    const api = window.farmezAPI;
    if (!api || typeof api.listJobFlows !== 'function') return;
    api.listJobFlows({ admin: true }).then((rows) => {
      liveFlows = Array.isArray(rows) ? rows : [];
    }).catch(() => {
      if (liveFlows == null) liveFlows = [];
    });
  }

  refreshLiveFlows();
  setInterval(refreshLiveFlows, 20000);



  const JOB_FILTER_FIELDS = [

    { value: 'all', label: 'All fields' },

    { value: 'id', label: 'Request ID' },

    { value: 'status', label: 'Status' },

    { value: 'registered', label: 'Posted date' },

  ];



  const TICKET_FILTER_FIELDS = [

    { value: 'all', label: 'All fields' },

    { value: 'id', label: 'Ticket ID' },

    { value: 'status', label: 'Status' },

    { value: 'registered', label: 'Submitted date' },

  ];



  function esc(s) { return P()?.escapeHtml(s) ?? String(s ?? ''); }

  function pill(s) { return P()?.pillStatus(s) ?? esc(s); }



  function platformPanel(inner) {

    return `<section class="panel">${inner}</section>`;

  }



  function skillChips(skills) {
    const list = String(skills || '').split(',').map((item) => item.trim()).filter(Boolean);
    if (!list.length) return '—';
    const shown = list.slice(0, 2);
    const extra = list.length - shown.length;
    const full = esc(list.join(', '));
    const chips = shown.map((item) => `<span class="skill-chip">${esc(item)}</span>`).join('');
    const more = extra > 0 ? `<span class="skill-chip skill-chip-more">+${extra}</span>` : '';
    return `<div class="skill-chip-row" title="${full}">${chips}${more}</div>`;
  }

  function jobRowHtml(r) {

    const link = (type, id, name) => P()?.profileLinkById(type, id, name) ?? esc(name);

    const canTerminate = !['completed', 'cancelled', 'terminated'].includes(String(r.status).toLowerCase());

    const terminateBtn = canTerminate

      ? `<button type="button" class="btn btn-danger btn-small" data-terminate-job="${esc(r.id)}"><i class="fas fa-ban"></i> Terminate</button>`

      : '<span style="color:#6f9a7c;font-size:0.78rem;">—</span>';

    const reasonNote = r.terminatedReason

      ? `<br><span style="font-size:0.75rem;color:#c0392b;" title="${esc(r.terminatedReason)}"><i class="fas fa-info-circle"></i> ${esc(r.terminatedReason.slice(0, 48))}${r.terminatedReason.length > 48 ? '…' : ''}</span>`

      : '';



    return `<tr>

      <td><strong>${esc(r.title)}</strong></td>

      <td>${link('client', r.clientId, r.client)}</td>

      <td>${esc(r.category)}</td>

      <td>${esc(r.location)}</td>

      <td>${skillChips(r.skills)}</td>

      <td>${esc(r.posted)}</td>

      <td>${r.agencyId ? link('agency', r.agencyId, r.matchedAgency) : '—'}</td>

      <td>${pill(r.status)}${reasonNote}</td>

      <td>${terminateBtn}</td>

    </tr>`;

  }



  function renderJobRequests() {

    const jobs = flowJobs();

    const rows = jobs.map(jobRowHtml).join('');



    return platformPanel(`

      <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">All client job requests</h2></div>

      ${P()?.filterToolbarHtml({ id: 'jobReqFilter', fields: JOB_FILTER_FIELDS }) || ''}

      <div class="table-wrap"><table><thead><tr>

        <th>Job title</th><th>Client</th><th>Category</th><th>Location</th><th>Skills</th><th>Posted</th><th>Matched agency</th><th>Status</th><th>Admin action</th>

      </tr></thead><tbody id="jobReqTableBody">${rows || '<tr><td colspan="9" class="empty-cell">No requests yet.</td></tr>'}</tbody></table></div>

      `);

  }



  function bindJobRequestFilter() {

    P()?.bindFilterBar('jobReqFilter', () => {

      const tbody = document.getElementById('jobReqTableBody');

      if (!tbody) return;

      const jobs = flowJobs();

      const filtered = P()?.filterRecords(jobs, 'jobReqFilter', (r) => [r.id, r.title, r.client, r.matchedAgency, r.location, r.status, r.skills].join(' ')) || jobs;

      tbody.innerHTML = filtered.map(jobRowHtml).join('') || '<tr><td colspan="9" class="empty-cell">No matching job requests.</td></tr>';

      bindTerminateButtons();

    });

    bindTerminateButtons();

  }



  function bindTerminateButtons() {

    document.querySelectorAll('[data-terminate-job]').forEach((btn) => {

      btn.onclick = () => P()?.openTerminateModal(btn.dataset.terminateJob);

    });

  }



  function renderContracts() {

    const contractRows = flowContracts();
    const rows = contractRows.map((c, i) => contractRowHtml(c, i)).join('');



    return platformPanel(`

      <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Partnership status (no full contract)</h2></div>
      <p style="font-size:13px;color:#5a7f6a;margin:0 0 12px;">Admin sees status only. Parties end arrangements themselves from Contract Vault.</p>

      ${P()?.filterToolbarHtml({ id: 'contractFilter', fields: [{ value: 'all', label: 'All fields' }, { value: 'status', label: 'Status' }, { value: 'registered', label: 'Uploaded date' }] }) || ''}

      <div class="table-wrap"><table><thead><tr>

        <th>Client</th><th>Agency</th><th>Job</th><th>Type</th><th>Uploaded</th><th>Status</th><th>Action</th>

      </tr></thead><tbody id="contractTableBody">${rows || '<tr><td colspan="7" class="empty-cell">No agreements yet.</td></tr>'}</tbody></table></div>`);

  }



  function contractRowHtml(c, i) {
    return `
      <tr>
        <td>${esc(c.client)}</td><td>${esc(c.agency)}</td><td>${esc(c.job)}</td><td>${esc(c.type)}</td><td>${esc(c.uploaded)}</td><td>${pill(c.status)}</td>
        <td><button type="button" class="btn btn-secondary btn-small" data-contract-idx="${i}"><i class="fas fa-info-circle"></i> View status</button></td>
      </tr>`;
  }

  function bindContractActions() {
    document.querySelectorAll('[data-contract-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = flowContracts()[Number(btn.dataset.contractIdx)];
        P()?.openContractPreview(rec);
      });
    });
  }

  function bindContractFilter() {
    P()?.bindFilterBar('contractFilter', () => {
      const tbody = document.getElementById('contractTableBody');
      if (!tbody) return;
      const contracts = flowContracts();
      const filtered = P()?.filterRecords(contracts, 'contractFilter', (r) =>
        [r.id, r.client, r.agency, r.job, r.type, r.status, r.uploaded].join(' ')
      ) || contracts;
      tbody.innerHTML = filtered.map((c) => {
        const idx = contracts.findIndex((x) => x.id === c.id);
        return contractRowHtml(c, idx >= 0 ? idx : 0);
      }).join('') || '<tr><td colspan="7" class="empty-cell">No matching records.</td></tr>';
      bindContractActions();
    });
  }



  function renderServiceManagement() {
    return platformPanel(`
      <div class="svc-mgmt-toolbar">
        <button type="button" class="btn btn-primary btn-small" id="svcAddRegisteredBtn"><i class="fas fa-plus"></i> Add registered service</button>
        <button type="button" class="btn btn-secondary btn-small" id="svcRefreshBtn"><i class="fas fa-sync-alt"></i> Refresh</button>
      </div>

      <div class="reports-grid svc-mgmt-grid">
        <div class="panel" style="margin:0;">
          <h4 style="color:var(--pine);margin-bottom:8px;"><i class="fas fa-check-circle"></i> Registered Services</h4>
          <p class="rpt-hint">Official catalog used for client Post Job autocomplete.</p>
          <div class="table-scroll">
            <table class="compact-table">
              <thead><tr><th>Service</th><th>Search keywords</th><th>Status</th><th>Action</th></tr></thead>
              <tbody id="svcRegisteredBody"><tr><td colspan="4" class="empty-cell">Loading…</td></tr></tbody>
            </table>
          </div>
        </div>
        <div class="panel" style="margin:0;">
          <h4 style="color:var(--pine);margin-bottom:8px;"><i class="fas fa-question-circle"></i> Unrecognized Services</h4>
          <p class="rpt-hint">Custom values from successfully submitted job requests. Sorted by times used. Never auto-approved.</p>
          <div class="table-scroll">
            <table class="compact-table">
              <thead><tr><th>Service</th><th>Times Used</th><th>Action</th></tr></thead>
              <tbody id="svcUnrecognizedBody"><tr><td colspan="3" class="empty-cell">Loading…</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>
    `);
  }

  async function loadServiceManagementData() {
    const regBody = document.getElementById('svcRegisteredBody');
    const unBody = document.getElementById('svcUnrecognizedBody');
    if (!regBody || !unBody) return;

    try {
      const api = window.farmezAPI;
      if (!api?.getLaborServices) {
        regBody.innerHTML = '<tr><td colspan="4" class="empty-cell">Firebase API not ready.</td></tr>';
        unBody.innerHTML = '<tr><td colspan="3" class="empty-cell">Firebase API not ready.</td></tr>';
        return;
      }

      const [registered, unrecognized] = await Promise.all([
        api.getLaborServices(true),
        api.getUnrecognizedServices('unreviewed'),
      ]);

      if (!registered.length) {
        regBody.innerHTML = '<tr><td colspan="4" class="empty-cell">No registered services yet.</td></tr>';
      } else {
        regBody.innerHTML = registered.map((s) => `
          <tr>
            <td><strong>${esc(s.name)}</strong></td>
            <td style="font-size:12px;color:#5a7f6a;">${esc((s.aliases || []).join(', ') || '—')}</td>
            <td>${s.active === false ? pill('inactive') : pill('active')}</td>
            <td>
              ${s.active === false
                ? `<button type="button" class="btn btn-primary btn-small" data-svc-reactivate="${esc(s.id)}">Reactivate</button>`
                : `<button type="button" class="btn btn-secondary btn-small" data-svc-deactivate="${esc(s.id)}">Deactivate</button>`}
            </td>
          </tr>`).join('');
      }

      if (!unrecognized.length) {
        unBody.innerHTML = '<tr><td colspan="3" class="empty-cell">No unrecognized services awaiting review.</td></tr>';
      } else {
        unBody.innerHTML = unrecognized.map((u) => `
          <tr>
            <td><strong>${esc(u.display_name)}</strong></td>
            <td>${esc(u.usage_count || 0)}</td>
            <td class="action-buttons">
              <button type="button" class="btn btn-primary btn-small" data-svc-approve="${esc(u.id)}" data-svc-name="${esc(u.display_name)}"><i class="fas fa-plus"></i> Add to Services</button>
              <button type="button" class="btn btn-secondary btn-small" data-svc-dismiss="${esc(u.id)}">Dismiss</button>
            </td>
          </tr>`).join('');
      }
    } catch (e) {
      console.error(e);
      regBody.innerHTML = `<tr><td colspan="4" class="empty-cell">Error: ${esc(e.message || e)}</td></tr>`;
      unBody.innerHTML = `<tr><td colspan="3" class="empty-cell">Could not load unrecognized services.</td></tr>`;
    }
  }

  function bindServiceManagement() {
    const root = document.getElementById('platformView');
    if (!root || root.dataset.svcMgmtBound === '1') {
      // re-bind after HTML replace: always refresh data; use delegation once
    }
    if (root && root.dataset.svcMgmtDelegated !== '1') {
      root.dataset.svcMgmtDelegated = '1';
      root.addEventListener('click', async (e) => {
        if (!document.getElementById('svcRegisteredBody')) return;

        if (e.target.closest('#svcRefreshBtn')) {
          e.preventDefault();
          loadServiceManagementData();
          return;
        }

        if (e.target.closest('#svcAddRegisteredBtn')) {
          e.preventDefault();
          const { value: formValues } = await Swal.fire({
            title: 'Add Service',
            html: `
              <input id="swalSvcName" class="swal2-input" placeholder="Service name">
              <input id="swalSvcAliases" class="swal2-input" placeholder="Optional search keywords (comma-separated)">
            `,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Add Service',
            confirmButtonColor: '#1f7b3e',
            preConfirm: () => {
              const name = document.getElementById('swalSvcName')?.value?.trim();
              if (!name) {
                Swal.showValidationMessage('Service name is required');
                return false;
              }
              return {
                name,
                aliases: document.getElementById('swalSvcAliases')?.value || '',
              };
            },
          });
          if (!formValues) return;
          try {
            await window.farmezAPI.addLaborService(formValues);
            Swal.fire({ icon: 'success', title: 'Added', text: `"${formValues.name}" is now in the catalog.`, confirmButtonColor: '#1f7b3e' });
            loadServiceManagementData();
          } catch (err) {
            Swal.fire('Error', err.message || 'Could not add service', 'error');
          }
          return;
        }

        const approveBtn = e.target.closest('[data-svc-approve]');
        if (approveBtn) {
          e.preventDefault();
          const id = approveBtn.getAttribute('data-svc-approve');
          const defaultName = approveBtn.getAttribute('data-svc-name') || '';
          const { value: formValues } = await Swal.fire({
            title: 'Add Service',
            html: `
              <input id="swalSvcName" class="swal2-input" value="${defaultName.replace(/"/g, '&quot;')}" placeholder="Service name">
              <input id="swalSvcAliases" class="swal2-input" placeholder="Optional search keywords (comma-separated)">
            `,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Add Service',
            confirmButtonColor: '#1f7b3e',
            preConfirm: () => {
              const name = document.getElementById('swalSvcName')?.value?.trim();
              if (!name) {
                Swal.showValidationMessage('Service name is required');
                return false;
              }
              return {
                name,
                aliases: document.getElementById('swalSvcAliases')?.value || '',
              };
            },
          });
          if (!formValues) return;
          try {
            await window.farmezAPI.approveUnrecognizedService(id, formValues);
            Swal.fire({ icon: 'success', title: 'Added to catalog', confirmButtonColor: '#1f7b3e' });
            loadServiceManagementData();
          } catch (err) {
            Swal.fire('Error', err.message || 'Could not approve service', 'error');
          }
          return;
        }

        const dismissBtn = e.target.closest('[data-svc-dismiss]');
        if (dismissBtn) {
          e.preventDefault();
          const id = dismissBtn.getAttribute('data-svc-dismiss');
          const conf = await Swal.fire({
            title: 'Dismiss this entry?',
            text: 'It will leave the review queue. Job request history is kept.',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#1f7b3e',
          });
          if (!conf.isConfirmed) return;
          try {
            await window.farmezAPI.dismissUnrecognizedService(id);
            loadServiceManagementData();
          } catch (err) {
            Swal.fire('Error', err.message || 'Could not dismiss', 'error');
          }
          return;
        }

        const deact = e.target.closest('[data-svc-deactivate]');
        if (deact) {
          e.preventDefault();
          try {
            await window.farmezAPI.deactivateLaborService(deact.getAttribute('data-svc-deactivate'));
            loadServiceManagementData();
          } catch (err) {
            Swal.fire('Error', err.message || 'Could not deactivate', 'error');
          }
          return;
        }

        const react = e.target.closest('[data-svc-reactivate]');
        if (react) {
          e.preventDefault();
          try {
            await window.farmezAPI.updateLaborService(react.getAttribute('data-svc-reactivate'), { active: true });
            loadServiceManagementData();
          } catch (err) {
            Swal.fire('Error', err.message || 'Could not reactivate', 'error');
          }
        }
      });
    }

    loadServiceManagementData();
  }

  function renderReports(users) {
    const agencyCount = (users || []).filter((u) => u.type === 'agency').length;
    const clientCount = (users || []).filter((u) => u.type === 'client').length;
    return platformPanel(`
      <p id="rptLoading" class="rpt-loading" style="display:none;">Loading analytics from Firestore…</p>
      <p id="rptEmptyNote" class="rpt-empty-note" style="display:none;">No job requests match the selected filters.</p>

      <div class="rpt-filter-bar">
        <div class="rpt-filter-group">
          <label for="rptFilterRange">Date range</label>
          <select id="rptFilterRange">
            <option value="month">This Month</option>
            <option value="3months">Last 3 Months</option>
            <option value="year">This Year</option>
            <option value="all" selected>All Time</option>
            <option value="custom">Custom</option>
          </select>
        </div>
        <div class="rpt-filter-group" id="rptCustomDateWrap" style="display:none;">
          <label for="rptFilterFrom">From</label>
          <input type="date" id="rptFilterFrom">
          <label for="rptFilterTo">To</label>
          <input type="date" id="rptFilterTo">
        </div>
        <div class="rpt-filter-group">
          <label for="rptFilterAgency">Agency</label>
          <select id="rptFilterAgency"><option value="">All agencies</option></select>
        </div>
        <div class="rpt-filter-group">
          <label for="rptFilterService">Service</label>
          <select id="rptFilterService"><option value="">All services</option></select>
        </div>
        <div class="rpt-filter-group">
          <label for="rptFilterLocation">Location</label>
          <select id="rptFilterLocation"><option value="">All locations</option></select>
        </div>
        <div class="rpt-filter-actions">
          <button type="button" class="btn btn-secondary btn-small" id="rptRefreshBtn"><i class="fas fa-sync-alt"></i> Refresh</button>
          <button type="button" class="btn btn-primary btn-small" id="rptExportCsvBtn"><i class="fas fa-file-csv"></i> Export Report</button>
        </div>
      </div>

      <div class="stats-grid rpt-kpi-grid" style="margin-bottom:24px;">
        <div class="stat-card">
          <div class="stat-value" id="rptKpiClients" style="font-size:1.5rem;">${esc(clientCount)}</div>
          <div class="stat-label">Total Clients</div>
          <div class="rpt-kpi-sub" id="rptKpiClientsSub">—</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" id="rptKpiAgencies" style="font-size:1.5rem;">${esc(agencyCount)}</div>
          <div class="stat-label">Total Agencies</div>
          <div class="rpt-kpi-sub" id="rptKpiAgenciesSub">—</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" id="rptKpiWorkers" style="font-size:1.5rem;">0</div>
          <div class="stat-label">Total Workers</div>
          <div class="rpt-kpi-sub" id="rptKpiWorkersSub">—</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" id="rptKpiRequests" style="font-size:1.5rem;">0</div>
          <div class="stat-label">Total Job Requests</div>
          <div class="rpt-kpi-sub" id="rptKpiRequestsSub">—</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" id="rptKpiCompleted" style="font-size:1.5rem;">0</div>
          <div class="stat-label">Completed Jobs</div>
          <div class="rpt-kpi-sub" id="rptKpiCompletedSub">—</div>
        </div>
      </div>

      <div class="reports-grid rpt-charts-row">
        <div class="chart-placeholder chart-placeholder-spaced">
          <div class="rpt-chart-head">
            <h4><i class="fas fa-chart-line"></i> Job Requests Over Time</h4>
            <span class="rpt-chip" id="rptOverTimeMode">Monthly</span>
          </div>
          <canvas id="rptRequestsOverTimeChart" height="140"></canvas>
        </div>
        <div class="chart-placeholder chart-placeholder-spaced">
          <div class="rpt-chart-head">
            <h4><i class="fas fa-chart-pie"></i> Requests by Service</h4>
            <span class="rpt-chip">Top: <strong id="rptTopService">—</strong></span>
          </div>
          <canvas id="rptByServiceChart" height="140"></canvas>
        </div>
      </div>

      <div class="reports-grid rpt-charts-row" style="margin-top:20px;">
        <div class="chart-placeholder chart-placeholder-spaced">
          <h4><i class="fas fa-tasks"></i> Job Requests by Status</h4>
          <p class="rpt-hint">Uses actual Firestore status values (e.g. Matching Agencies, Agencies Matched).</p>
          <canvas id="rptByStatusChart" height="140"></canvas>
        </div>
        <div class="chart-placeholder chart-placeholder-spaced">
          <h4><i class="fas fa-users"></i> Labor Fulfillment</h4>
          <p class="rpt-hint">Assigned / requested from labor_requests.workers_assigned and workers_needed.</p>
          <div class="rpt-fulfillment-grid">
            <div class="rpt-ful-card"><label>Workers Requested</label><strong id="rptWorkersRequested">0</strong></div>
            <div class="rpt-ful-card"><label>Workers Assigned</label><strong id="rptWorkersAssigned">0</strong></div>
            <div class="rpt-ful-card rpt-ful-rate"><label>Fulfillment Rate</label><strong id="rptFulfillmentRate">0%</strong></div>
          </div>
        </div>
      </div>

      <div class="panel" style="margin-top:20px;">
        <h4 style="color:var(--pine);margin-bottom:8px;"><i class="fas fa-building"></i> Agency Performance</h4>
        <p class="rpt-hint" style="margin-bottom:12px;">Jobs Matched from job_matches. Jobs Selected / Completed use selected_agency_id when set. Contracts are not in Firestore (shown as N/A).</p>
        <div class="table-scroll">
          <table class="compact-table">
            <thead>
              <tr>
                <th>Agency</th>
                <th>Jobs Matched</th>
                <th>Jobs Selected</th>
                <th>Completed Jobs</th>
                <th>Completion Rate</th>
              </tr>
            </thead>
            <tbody id="rptAgencyPerfBody">
              <tr><td colspan="5" class="empty-cell">Loading…</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="chart-placeholder chart-placeholder-spaced" style="margin-top:20px;">
        <h4><i class="fas fa-map-marker-alt"></i> Requests by Location</h4>
        <p class="rpt-hint">Grouped by city/municipality (first segment of location).</p>
        <canvas id="rptByLocationChart" height="160"></canvas>
      </div>
    `);
  }



  function ticketRowHtml(c) {

    return `<tr>

      <td>${esc(c.id)}</td><td>${P()?.ticketTypePill(c.ticketType) ?? esc(c.ticketType)}</td><td>${esc(c.reportedBy)}</td><td>${esc(c.reportedParty)}</td>

      <td>${esc(c.issueType)}</td><td>${esc(c.submitted)}</td><td>${pill(c.status)}</td>

      <td><button type="button" class="btn btn-secondary btn-small" data-ticket-review="${esc(c.id)}"><i class="fas fa-search"></i> Review</button></td>

    </tr>`;

  }



  function renderTicketsTable(tickets, barId) {

    const rows = tickets.map(ticketRowHtml).join('');

    return `${P()?.filterToolbarHtml({ id: barId, fields: TICKET_FILTER_FIELDS }) || ''}

      <div class="table-wrap"><table><thead><tr>

        <th>ID</th><th>Type</th><th>Reported by</th><th>Against / About</th><th>Issue</th><th>Submitted</th><th>Status</th><th>Action</th>

      </tr></thead><tbody id="${barId}Body">${rows}</tbody></table></div>`;

  }



  function renderAgencyComplaints() {

    const tickets = P()?.getAgencyTickets() || [];

    return platformPanel(`

      <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Agency-submitted tickets</h2></div>

      ${renderTicketsTable(tickets, 'agencyTicketFilter')}`);

  }



  function renderClientComplaints() {

    const tickets = P()?.getClientTickets() || [];

    return platformPanel(`

      <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Client-submitted tickets</h2></div>

      ${renderTicketsTable(tickets, 'clientTicketFilter')}`);

  }



  function bindTicketFilter(barId, getSource) {

    P()?.bindFilterBar(barId, () => {

      const tbody = document.getElementById(`${barId}Body`);

      if (!tbody) return;

      const source = typeof getSource === 'function' ? getSource() : getSource;

      const filtered = P()?.filterRecords(source, barId, (r) => [r.id, r.ticketType, r.reportedBy, r.reportedParty, r.issueType, r.subject, r.status].join(' ')) || source;

      tbody.innerHTML = filtered.map(ticketRowHtml).join('');

      bindTicketReviewButtons();

    });

    bindTicketReviewButtons();

  }



  function bindTicketReviewButtons() {

    document.querySelectorAll('[data-ticket-review]').forEach((btn) => {

      btn.onclick = () => P()?.openTicketReview(btn.dataset.ticketReview);

    });

  }



  function renderAuditLogs() {

    const rows = '';

    return platformPanel(`

      <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Activity log</h2></div>

      ${P()?.filterToolbarHtml({ id: 'auditFilter', fields: [{ value: 'all', label: 'All fields' }, { value: 'registered', label: 'Date' }] }) || ''}

      <div class="table-wrap"><table><thead><tr><th>Date/time</th><th>User</th><th>Type</th><th>Action</th><th>Record</th><th>Status</th></tr></thead><tbody id="auditTableBody">${rows || '<tr><td colspan="6" class="empty-cell">No activity has been recorded yet.</td></tr>'}</tbody></table></div>`);

  }

  function bindAuditFilter() {
    P()?.bindFilterBar('auditFilter', () => {
      const tbody = document.getElementById('auditTableBody');
      if (!tbody) return;
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No activity has been recorded yet.</td></tr>';
    });
  }



  function renderNotificationsList() {

    const list = P()?.getAnnouncements?.() || [];

    const shown = list.filter((a) => a.status === notifTab);

    const rows = shown.map((a) => `

      <tr data-ann-id="${esc(a.id)}">

        <td><strong>${esc(a.title)}</strong></td><td>${esc(a.message)}</td><td>${esc(a.target)}</td><td>${esc(a.posted)}</td><td>${pill(a.status)}</td>

        <td class="action-buttons">${notifTab === 'published' ? `<button type="button" class="btn btn-secondary btn-small" data-ann-archive="${esc(a.id)}"><i class="fas fa-archive"></i> Archive</button>` : ''}${notifTab === 'archived' ? `<button type="button" class="btn btn-primary btn-small" data-ann-republish="${esc(a.id)}"><i class="fas fa-upload"></i> Republish</button>` : ''}</td>

      </tr>`).join('');



    return platformPanel(`

      <div class="panel-header notif-header">

        <div class="notif-tabs">

          <button type="button" class="notif-tab ${notifTab === 'published' ? 'active' : ''}" data-notif-tab="published">Published</button>

          <button type="button" class="notif-tab ${notifTab === 'archived' ? 'active' : ''}" data-notif-tab="archived">Archived</button>

        </div>

        <div class="notif-actions">

          <button type="button" class="btn btn-secondary" id="draftsAnnouncementBtn"><i class="fas fa-file-alt"></i> Drafts</button>

          <button type="button" class="btn btn-primary" id="createAnnouncementBtn"><i class="fas fa-bullhorn"></i> Create announcement</button>

        </div>

      </div>

      <div class="table-wrap"><table><thead><tr><th>Title</th><th>Message</th><th>Target</th><th>Posted</th><th>Status</th><th>Actions</th></tr></thead>

      <tbody>${rows || '<tr><td colspan="6" class="empty-cell">No announcements in this tab.</td></tr>'}</tbody></table></div>

      <div id="draftsPopover" class="drafts-popover" style="display:none;"><div class="drafts-popover-head"><strong>Draft announcements</strong><button type="button" id="closeDraftsPopover" class="review-close-btn" style="width:32px;height:32px;font-size:14px;">&times;</button></div><ul id="draftsList"></ul></div>`);

  }



  function ensureCreateAnnouncementModal() {

    if (document.getElementById('createAnnouncementModal')) return;

    const modal = document.createElement('div');

    modal.id = 'createAnnouncementModal';

    modal.className = 'review-overlay';

    modal.innerHTML = `

      <div class="review-dialog" style="max-width:560px;">

        <div class="review-header">

          <div><span class="section-label">Announcements</span><h2>Create announcement</h2></div>

          <button type="button" class="review-close-btn" onclick="AdminExtendedViews.closeCreateAnnouncementModal()" aria-label="Close"><i class="fas fa-times"></i></button>

        </div>

        <div class="review-body">

          <div class="form-group"><label>Title</label><input type="text" id="annTitle" placeholder="Announcement title" style="width:100%;padding:10px;border-radius:12px;border:1px solid #e8f0e4;"></div>

          <div class="form-group"><label>Message</label><textarea id="annMessage" rows="4" placeholder="Write the announcement message…" style="width:100%;padding:10px;border-radius:12px;border:1px solid #e8f0e4;font-family:inherit;"></textarea></div>

          <div class="form-group"><label>Target audience</label>

            <select id="annTarget" class="filter-select" style="width:100%;border-radius:12px;">

              <option value="All users">All users</option>

              <option value="Clients only">Clients only</option>

              <option value="Agencies only">Agencies only</option>

            </select>

          </div>

        </div>

        <div class="review-footer">

          <button type="button" class="btn btn-secondary" onclick="AdminExtendedViews.submitCreateAnnouncement(false)"><i class="fas fa-file-alt"></i> Save draft</button>

          <button type="button" class="btn btn-primary" onclick="AdminExtendedViews.submitCreateAnnouncement(true)"><i class="fas fa-bullhorn"></i> Publish</button>

        </div>

      </div>`;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeCreateAnnouncementModal();
    });

  }



  function openCreateAnnouncementModal() {

    ensureCreateAnnouncementModal();

    const title = document.getElementById('annTitle');

    const message = document.getElementById('annMessage');

    const target = document.getElementById('annTarget');

    if (title) title.value = '';

    if (message) message.value = '';

    if (target) target.value = 'All users';

    document.getElementById('createAnnouncementModal')?.classList.add('open');

  }



  function closeCreateAnnouncementModal() {

    document.getElementById('createAnnouncementModal')?.classList.remove('open');

  }



  function submitCreateAnnouncement(publish) {

    const title = document.getElementById('annTitle')?.value?.trim();

    const message = document.getElementById('annMessage')?.value?.trim();

    const target = document.getElementById('annTarget')?.value || 'All users';

    if (!title || !message) {

      if (window.Swal) Swal.fire('Required fields', 'Please enter a title and message.', 'warning');

      else alert('Please enter a title and message.');

      return;

    }

    NOTIF()?.createAnnouncementDraft({ title, message, target, publish: !!publish });

    closeCreateAnnouncementModal();

    notifTab = publish ? 'published' : 'draft';

    refreshCurrentExtendedView();

    if (window.Swal) Swal.fire(publish ? 'Published' : 'Saved', publish ? 'Announcement published to client and agency notification bells.' : 'Draft saved.', 'success');

  }



  function bindNotificationsActions() {

    document.querySelectorAll('[data-notif-tab]').forEach((btn) => {

      btn.addEventListener('click', () => {

        notifTab = btn.dataset.notifTab;

        refreshCurrentExtendedView();

      });

    });



    document.getElementById('createAnnouncementBtn')?.addEventListener('click', openCreateAnnouncementModal);



    document.getElementById('draftsAnnouncementBtn')?.addEventListener('click', () => {

      const pop = document.getElementById('draftsPopover');

      const list = document.getElementById('draftsList');

      if (!pop || !list) return;

      const drafts = (P()?.getAnnouncements?.() || []).filter((a) => a.status === 'draft');

      list.innerHTML = drafts.length

        ? drafts.map((d) => `<li><strong>${esc(d.title)}</strong><span>${esc(d.message)}</span><button type="button" class="btn btn-primary btn-small" data-publish-draft="${esc(d.id)}">Publish</button></li>`).join('')

        : '<li class="empty-note">No drafts yet.</li>';

      pop.style.display = 'block';

      list.querySelectorAll('[data-publish-draft]').forEach((b) => {

        b.addEventListener('click', () => {

          const ann = P()?.getAnnouncements().find((x) => x.id === b.dataset.publishDraft);

          if (ann) {

            NOTIF()?.publishAnnouncement(ann);

            notifTab = 'published';

            refreshCurrentExtendedView();

          }

        });

      });

    });



    document.getElementById('closeDraftsPopover')?.addEventListener('click', () => {

      document.getElementById('draftsPopover').style.display = 'none';

    });



    document.querySelectorAll('[data-ann-archive]').forEach((btn) => {

      btn.addEventListener('click', () => {

        const list = NOTIF()?.getAnnouncements() || P()?.getAnnouncements() || [];

        const idx = list.findIndex((x) => x.id === btn.dataset.annArchive);

        if (idx >= 0) {

          list[idx] = { ...list[idx], status: 'archived' };

          NOTIF()?.saveAnnouncements(list);

          refreshCurrentExtendedView();

        }

      });

    });



    document.querySelectorAll('[data-ann-republish]').forEach((btn) => {

      btn.addEventListener('click', () => {

        const ann = P()?.getAnnouncements().find((x) => x.id === btn.dataset.annRepublish);

        if (ann) {

          NOTIF()?.publishAnnouncement({ ...ann, status: 'published' });

          notifTab = 'published';

          refreshCurrentExtendedView();

        }

      });

    });

  }



  function renderSettings(session) {

    const name = session?.name || 'FarmEZ Admin';

    const email = session?.email || 'admin@gmail.com';

    return platformPanel(`

      <div class="settings-grid">

        <div class="settings-card"><h4><i class="fas fa-user-shield"></i> Admin profile</h4>

          <div class="settings-field"><label>Full name</label><input type="text" value="${esc(name)}" readonly></div>

          <div class="settings-field"><label>Email</label><input type="email" value="${esc(email)}" readonly></div>

          <div class="settings-field"><label>Role</label><input type="text" value="Administrator" readonly></div>

        </div>

        <div class="settings-card"><h4><i class="fas fa-lock"></i> Password settings</h4>

          <div class="settings-field"><label>Current password</label><input type="password" placeholder="••••••••"></div>

          <div class="settings-field"><label>New password</label><input type="password" placeholder="Min. 6 characters"></div>

          <div class="settings-field"><label>Confirm password</label><input type="password" placeholder="Repeat new password"></div>

          <button type="button" class="btn btn-secondary btn-small" onclick="alert('Password update will connect to admin API.')">Update password</button>

        </div>

        <div class="settings-card"><h4><i class="fas fa-envelope"></i> Email notification preferences</h4>

          <label class="settings-check"><input type="checkbox" checked> Email alerts for new applications</label>

          <label class="settings-check"><input type="checkbox" checked> Email alerts on new complaints and help tickets</label>

          <label class="settings-check"><input type="checkbox"> Email notifications for weekly platform summary</label>

          <button type="button" class="btn btn-secondary btn-small" style="margin-top:12px;" onclick="alert('Email preferences saved (sample).')">Save email preferences</button>

        </div>

      </div>`);

  }



  let currentExtendedView = null;



  function refreshCurrentExtendedView() {

    const platformEl = document.getElementById('platformView');

    if (!platformEl || !currentExtendedView) return;

    platformEl.innerHTML = window.AdminExtendedViews.render(currentExtendedView, window.users || [], window.adminSession);

    window.AdminExtendedViews.afterRender(currentExtendedView);

  }



  window.refreshAdminExtendedView = refreshCurrentExtendedView;



  window.AdminExtendedViews = {

    meta: EXTENDED_VIEW_META,

    isExtendedView(view) {

      return Object.prototype.hasOwnProperty.call(EXTENDED_VIEW_META, view);

    },

    isTicketView(view) {

      return view === 'agency-complaints' || view === 'client-complaints';

    },

    render(view, users, session) {

      currentExtendedView = view;

      switch (view) {

        case 'job-requests': return renderJobRequests();

        case 'contracts': return renderJobRequests();

        case 'reports': return renderReports(users);

        case 'service-management': return renderServiceManagement();

        case 'agency-complaints': return renderAgencyComplaints();

        case 'client-complaints': return renderClientComplaints();

        case 'audit-logs': return renderAuditLogs();

        case 'notifications': return renderNotificationsList();

        case 'settings': return renderSettings(session);

        default: return '';

      }

    },

    afterRender(view) {

      if (view === 'job-requests') bindJobRequestFilter();

      if (view === 'contracts') {
        bindContractFilter();
        bindContractActions();
      }

      if (view === 'audit-logs') bindAuditFilter();

      if (view === 'agency-complaints') bindTicketFilter('agencyTicketFilter', () => P()?.getAgencyTickets() || []);

      if (view === 'client-complaints') bindTicketFilter('clientTicketFilter', () => P()?.getClientTickets() || []);

      if (view === 'notifications') bindNotificationsActions();

      if (view === 'reports') {
        const platformEl = document.getElementById('platformView');
        const users = window.users || [];
        if (window.AdminAnalytics?.mount) {
          window.AdminAnalytics.mount(platformEl, users);
        }
      }

      if (view === 'service-management') {
        bindServiceManagement();
      }

    },

    closeCreateAnnouncementModal,

    submitCreateAnnouncement,

  };

})();


