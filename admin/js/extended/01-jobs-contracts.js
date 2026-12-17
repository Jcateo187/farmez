/**
 * FarmEZ Admin Extended Views — Job Request Monitoring, Live Flows & Contracts
 * Modular slice extracted from admin/js/extended-views.js
 */

export const P = () => window.AdminPlatform;


export const REG = () => window.FarmEZMockRegistry;


export const NOTIF = () => window.FarmEZNotifications;




export const EXTENDED_VIEW_META = {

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




export const SAMPLE_CONTRACTS = [

  { id: 'CV-501', client: 'Ethan Clarke', agency: 'GreenHarvest Labor Solutions', job: 'Sugarcane Harvest — Block A', type: 'Client-Agency Agreement', uploaded: '2026-05-21', status: 'accepted' },

  { id: 'CV-500', client: 'Pedro Reyes', agency: 'AgriForce Staffing Co.', job: 'Irrigation System Maintenance', type: 'Client-Agency Agreement', uploaded: '2026-05-20', status: 'pending review' },

  { id: 'CV-499', client: 'Ethan Clarke', agency: 'GreenHarvest Labor Solutions', job: 'Sugarcane Harvest — Block A', type: 'Agency-Worker Agreement Record', uploaded: '2026-05-21', status: 'accepted' },

  { id: 'CV-498', client: 'Ana Villanueva', agency: 'GreenHarvest Labor Solutions', job: 'Rice Processing Support', type: 'Client-Agency Agreement', uploaded: '—', status: 'pending upload' },

  { id: 'CV-497', client: 'Luis Fernandez', agency: 'FarmLink Workforce Agency', job: 'Corn Logistics & Hauling', type: 'Client-Agency Agreement', uploaded: '2026-05-18', status: 'revision requested' },

  { id: 'CV-496', client: 'Maria Santos', agency: 'AgriForce Staffing Co.', job: 'Rice Transplanting — Sector 2', type: 'Client-Agency Agreement', uploaded: '2026-05-10', status: 'archived' },

];




export const SAMPLE_AUDIT_LOGS = [

  { datetime: '2026-05-22 09:14', user: 'Ethan Clarke', userType: 'client', action: 'Submitted job request', record: 'JR-1042', status: 'Success' },

  { datetime: '2026-05-22 08:42', user: 'GreenHarvest Labor Solutions', userType: 'agency', action: 'Uploaded contract', record: 'CV-499', status: 'Success' },

  { datetime: '2026-05-21 16:30', user: 'FarmEZ Admin', userType: 'admin', action: 'Approved agency application', record: 'Agency #12', status: 'Success' },

  { datetime: '2026-05-21 14:05', user: 'Pedro Reyes', userType: 'client', action: 'Sent request to agency', record: 'JR-1041', status: 'Success' },

  { datetime: '2026-05-21 11:20', user: 'AgriForce Staffing Co.', userType: 'agency', action: 'Accepted job request', record: 'JR-1038', status: 'Success' },

  { datetime: '2026-05-20 10:55', user: 'Ana Villanueva', userType: 'client', action: 'Submitted help ticket', record: 'TKT-C299', status: 'Success' },

];




export let notifTab = 'published';


export let liveFlows = null;


export function flowJobs() {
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


export function flowContracts() {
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


export let _adminMonitoringVM = null;

export let _adminMonitoringView = null;


export function getAdminMonitoringVM() {
  if (_adminMonitoringVM) return _adminMonitoringVM;
  const VMClass = window.FarmEZMVVM?.ViewModels?.AdminMonitoringViewModel;
  const ViewClass = window.FarmEZMVVM?.Views?.AdminMonitoringView;
  if (!VMClass) return null;
  _adminMonitoringVM = new VMClass();
  if (ViewClass) {
    _adminMonitoringView = new ViewClass(_adminMonitoringVM, document).mount();
  }
  _adminMonitoringVM.watch('flows', (rows) => {
    if (Array.isArray(rows)) liveFlows = rows;
  });
  window.farmezAdminMonitoringVM = _adminMonitoringVM;
  return _adminMonitoringVM;
}


let _flowsInFlight = false;

export function refreshLiveFlows() {
  const api = window.farmezAPI;
  if (!api || api.__isShim || typeof api.listJobFlows !== 'function' || _flowsInFlight) return;
  _flowsInFlight = true;
  const finish = (rows) => {
    _flowsInFlight = false;
    liveFlows = Array.isArray(rows) ? rows : [];
    if (typeof window.refreshAdminExtendedView === 'function') {
      try { window.refreshAdminExtendedView(); } catch (e) { /* ignore */ }
    }
  };
  const vm = getAdminMonitoringVM();
  if (vm) {
    vm.loadAll().then(({ flows }) => {
      finish(flows);
    }).catch(() => {
      _flowsInFlight = false;
      if (liveFlows == null) liveFlows = [];
    });
    return;
  }
  api.listJobFlows({ admin: true }).then((rows) => {
    finish(rows);
  }).catch(() => {
    _flowsInFlight = false;
    if (liveFlows == null) liveFlows = [];
  });
}

// Defer prefetching heavy job_flows/job_matches until after Admin accounts have loaded
// so initial dashboard stats never queue behind megabytes of contract records.
window.addEventListener('farmez:admin-users-loaded', () => {
  if (liveFlows == null) refreshLiveFlows();
}, { once: true });




export const JOB_FILTER_FIELDS = [

  { value: 'all', label: 'All fields' },

  { value: 'id', label: 'Request ID' },

  { value: 'status', label: 'Status' },

  { value: 'registered', label: 'Posted date' },

];




export const TICKET_FILTER_FIELDS = [

  { value: 'all', label: 'All fields' },

  { value: 'id', label: 'Ticket ID' },

  { value: 'status', label: 'Status' },

  { value: 'registered', label: 'Submitted date' },

];




export function esc(s) { return P()?.escapeHtml(s) ?? String(s ?? ''); }


export function pill(s) { return P()?.pillStatus(s) ?? esc(s); }




export function platformPanel(inner) {

  return `<section class="panel">${inner}</section>`;

}




export function skillChips(skills) {
  const list = String(skills || '').split(',').map((item) => item.trim()).filter(Boolean);
  if (!list.length) return '—';
  const shown = list.slice(0, 2);
  const extra = list.length - shown.length;
  const full = esc(list.join(', '));
  const chips = shown.map((item) => `<span class="skill-chip">${esc(item)}</span>`).join('');
  const more = extra > 0 ? `<span class="skill-chip skill-chip-more">+${extra}</span>` : '';
  return `<div class="skill-chip-row" title="${full}">${chips}${more}</div>`;
}


export function jobRowHtml(r) {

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




export function renderJobRequests() {
  if (liveFlows == null) refreshLiveFlows();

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




export function bindJobRequestFilter() {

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




export function bindTerminateButtons() {

  document.querySelectorAll('[data-terminate-job]').forEach((btn) => {

    btn.onclick = () => P()?.openTerminateModal(btn.dataset.terminateJob);

  });

}




export function renderContracts() {
  if (liveFlows == null) refreshLiveFlows();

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




export function contractRowHtml(c, i) {
  return `
    <tr>
      <td>${esc(c.client)}</td><td>${esc(c.agency)}</td><td>${esc(c.job)}</td><td>${esc(c.type)}</td><td>${esc(c.uploaded)}</td><td>${pill(c.status)}</td>
      <td><button type="button" class="btn btn-secondary btn-small" data-contract-idx="${i}"><i class="fas fa-info-circle"></i> View status</button></td>
    </tr>`;
}


export function bindContractActions() {
  document.querySelectorAll('[data-contract-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = flowContracts()[Number(btn.dataset.contractIdx)];
      P()?.openContractPreview(rec);
    });
  });
}


export function bindContractFilter() {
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

export function _set_notifTab(value) {
  notifTab = value;
  return notifTab;
}

