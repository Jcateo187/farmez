/**
 * FarmEZ Admin Extended Views — Service Catalog Management & Reports
 * Modular slice extracted from admin/js/extended-views.js
 */

import { esc, pill, platformPanel } from './01-jobs-contracts.js';

export function renderServiceManagement() {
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


export async function loadServiceManagementData() {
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


export function bindServiceManagement() {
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


export function renderReports(users) {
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
