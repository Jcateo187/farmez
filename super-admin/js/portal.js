/**
 * FarmEZ Super Admin — system governance dashboard (mock + API blend).
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'farmez_super_admin_state';

  const PERMISSION_MODULES = [
    { id: 'review_agencies', label: 'Review agencies' },
    { id: 'review_clients', label: 'Review clients' },
    { id: 'manage_reports', label: 'Manage reports' },
    { id: 'manage_disputes', label: 'Manage disputes' },
    { id: 'access_logs', label: 'Access logs' },
    { id: 'manage_announcements', label: 'Manage announcements' },
  ];

  const ROLE_TEMPLATES = [
    {
      id: 'verification_admin',
      name: 'Verification Admin',
      description: 'Reviews and approves client and agency applications.',
      modules: ['review_agencies', 'review_clients', 'manage_announcements'],
    },
    {
      id: 'monitoring_admin',
      name: 'Monitoring Admin',
      description: 'Monitors platform activity, disputes, and flagged accounts.',
      modules: ['manage_reports', 'manage_disputes', 'access_logs'],
    },
    {
      id: 'reports_admin',
      name: 'Reports Admin',
      description: 'Generates analytics and audit summaries for leadership.',
      modules: ['manage_reports', 'access_logs'],
    },
  ];

  function seedState() {
    return {
      adminAccounts: [
        {
          id: 'sa1', full_name: 'FarmEZ Super Admin', email: 'superadmin@gmail.com',
          role: 'super admin', status: 'active',
          permissions: 'full platform governance',
          lastActive: '2026-05-26T09:12:00', created_at: '2026-01-10', is_active: 1,
        },
        {
          id: 'adm1', full_name: 'Jane Admin', email: 'admin@gmail.com',
          role: 'verification admin', status: 'active',
          permissions: 'review agencies, review clients',
          lastActive: '2026-05-26T08:45:00', created_at: '2026-03-01', is_active: 1,
        },
        {
          id: 'adm2', full_name: 'Mark Santos', email: 'mark.santos@farmez.com',
          role: 'monitoring admin', status: 'active',
          permissions: 'manage reports, access logs',
          lastActive: '2026-05-25T16:20:00', created_at: '2026-03-18', is_active: 1,
        },
        {
          id: 'adm3', full_name: 'Lisa Vergara', email: 'lisa.vergara@farmez.com',
          role: 'reports admin', status: 'suspended',
          permissions: 'manage reports, manage disputes',
          lastActive: '2026-05-20T09:05:00', created_at: '2026-04-02', is_active: 0,
        },
        {
          id: 'adm4', full_name: 'Carlos Mendoza', email: 'carlos.mendoza@farmez.com',
          role: 'verification admin', status: 'inactive',
          permissions: 'review agencies',
          lastActive: '2026-05-10T11:30:00', created_at: '2026-02-14', is_active: 0,
        },
      ],
      pendingAdminRequests: 2,
      suspendedAccounts: 3,
      activeSessions: 7,
      activityLogs: [
        { id: 'log1', userName: 'Jane Admin', role: 'admin', action: 'Approved agency application', record: 'GreenHarvest Labor Solutions (ag1)', datetime: '2026-05-26T08:42:00', status: 'completed', category: 'admin' },
        { id: 'log2', userName: 'Ethan Clarke', role: 'client', action: 'Submitted job request', record: 'Sugarcane Harvest Block A (JR-1001)', datetime: '2026-05-26T08:30:00', status: 'completed', category: 'client' },
        { id: 'log3', userName: 'GreenHarvest Labor Solutions', role: 'agency', action: 'Uploaded contract record', record: 'Harvest Block A Agreement (CTR-882)', datetime: '2026-05-26T07:55:00', status: 'completed', category: 'agency' },
        { id: 'log4', userName: 'Mark Santos', role: 'admin', action: 'Password reset requested', record: 'Maria Santos (cl2) — client', datetime: '2026-05-26T07:20:00', status: 'pending', category: 'admin' },
        { id: 'log5', userName: 'FarmEZ Super Admin', role: 'super admin', action: 'Admin account created', record: 'Mark Santos (adm2)', datetime: '2026-05-25T17:10:00', status: 'completed', category: 'super_admin' },
        { id: 'log6', userName: 'Jane Admin', role: 'admin', action: 'Rejected client application', record: 'Ramon Dela Cruz (cl8)', datetime: '2026-05-25T14:05:00', status: 'completed', category: 'admin' },
        { id: 'log7', userName: 'Lisa Vergara', role: 'admin', action: 'Account suspended', record: 'Agency: FieldForce Negros (ag4)', datetime: '2026-05-24T16:40:00', status: 'completed', category: 'admin' },
        { id: 'log8', userName: 'Sunrise Sugar Co-op', role: 'client', action: 'Submitted help ticket', record: 'TKT-C48291 — contract issue', datetime: '2026-05-24T11:15:00', status: 'open', category: 'client' },
        { id: 'log9', userName: 'System', role: 'system', action: 'Failed login attempt flagged', record: 'admin@gmail.com — 3 attempts', datetime: '2026-05-24T06:02:00', status: 'flagged', category: 'admin' },
        { id: 'log10', userName: 'Pedro Reyes', role: 'client', action: 'Matched with agency', record: 'Negros Agri Workforce (ag2)', datetime: '2026-05-23T15:30:00', status: 'completed', category: 'client' },
      ],
      monitoring: {
        adminApprovalsToday: 6,
        rejectedApplications: 4,
        flaggedAccounts: 2,
        suspiciousActivity: 3,
        unresolvedDisputes: 5,
        failedLogins24h: 8,
        contractVaultUploads: 12,
        samples: [
          { type: 'approval', text: 'Jane Admin approved agency GreenHarvest Labor Solutions', time: '2026-05-26T08:42:00', severity: 'info' },
          { type: 'rejection', text: 'Jane Admin rejected client application — incomplete ID', time: '2026-05-25T14:05:00', severity: 'warn' },
          { type: 'flagged', text: 'Suspicious login pattern detected for admin@gmail.com', time: '2026-05-24T06:02:00', severity: 'danger' },
          { type: 'dispute', text: 'Unresolved dispute: client vs agency on contract CTR-882', time: '2026-05-24T09:30:00', severity: 'warn' },
          { type: 'contract', text: 'GreenHarvest uploaded agreement for Ethan Clarke job', time: '2026-05-26T07:55:00', severity: 'info' },
          { type: 'login', text: 'Failed login attempt — unknown IP for agency portal', time: '2026-05-26T05:18:00', severity: 'danger' },
        ],
      },
      passwordRecords: [
        { userId: 'cl2', userName: 'Maria Santos', type: 'client', email: 'maria.santos@farmez.com', verificationStatus: 'verified', lastReset: '2026-04-20', resetReason: 'Forgot password', resetStatus: 'completed' },
        { userId: 'ag1', userName: 'GreenHarvest Labor Solutions', type: 'agency', email: 'contact@greenharvest.ph', verificationStatus: 'verified', lastReset: '—', resetReason: '—', resetStatus: 'none' },
        { userId: 'cl1', userName: 'Ethan Clarke', type: 'client', email: 'ethan.clarke@farmez.com', verificationStatus: 'verified', lastReset: '2026-05-10', resetReason: 'Support request', resetStatus: 'completed' },
        { userId: 'ag3', userName: 'Negros Agri Workforce', type: 'agency', email: 'ops@negrosagri.ph', verificationStatus: 'pending', lastReset: '—', resetReason: 'Account recovery', resetStatus: 'pending' },
        { userId: 'adm1', userName: 'Jane Admin', type: 'admin', email: 'admin@gmail.com', verificationStatus: 'verified', lastReset: '2026-05-01', resetReason: 'Scheduled rotation', resetStatus: 'completed' },
        { userId: 'cl5', userName: 'Luis Fernandez', type: 'client', email: 'luis.fernandez@farmez.com', verificationStatus: 'verified', lastReset: '—', resetReason: 'User locked out', resetStatus: 'requested' },
      ],
      rolePermissions: ROLE_TEMPLATES.map((r) => ({ ...r, modules: r.modules.slice() })),
    };
  }

  function loadState() {
    const s = seedState();
    s.adminAccounts = [];
    s.activityLogs = [];
    s.passwordRecords = [];
    s.pendingAdminRequests = 0;
    s.suspendedAccounts = 0;
    s.activeSessions = 0;
    if (s.monitoring) {
      s.monitoring.alerts = [];
      s.monitoring.liveFeed = [];
    }
    return s;
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = loadState();
  let sessionRef = null;
  let apiUsers = [];
  let selectedPasswordUser = null;
  let adminsLoading = true;
  let agenciesLoading = true;
  let clientsLoading = true;
  let usersLoading = true;

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function formatDate(value) {
    if (!value || value === '—') return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function toast(msg, isError) {
    const el = document.getElementById('loadStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'load-status show ' + (isError ? 'error' : 'ok');
    setTimeout(() => el.classList.remove('show'), 4000);
  }

  function swal(title, text, icon) {
    if (global.Swal) global.Swal.fire({ title, text, icon: icon || 'info', confirmButtonColor: '#1b7b44' });
    else alert(`${title}\n${text}`);
  }

  function statusPill(status) {
    const s = String(status || '').toLowerCase();
    const cls = s.includes('suspend') ? 'pill-suspended' : s.includes('inactive') ? 'pill-inactive' : s.includes('pending') || s.includes('request') ? 'pill-pending' : s.includes('flag') ? 'pill-flagged' : 'pill-active';
    return `<span class="status-pill ${cls}">${escapeHtml(status)}</span>`;
  }

  function rolePill(role) {
    const r = String(role || '').toLowerCase();
    const cls = r.includes('super') ? 'type-admin' : r.includes('monitor') ? 'type-agency' : 'type-client';
    return `<span class="type-pill ${cls}">${escapeHtml(role)}</span>`;
  }

  function pushLog(entry) {
    state.activityLogs.unshift({
      id: 'log_' + Date.now(),
      datetime: new Date().toISOString(),
      status: 'completed',
      ...entry,
    });
    saveState(state);
  }

  function getCounts() {
    const clients = apiUsers.filter((u) => u.type === 'client').length;
    const agencies = apiUsers.filter((u) => u.type === 'agency').length;
    const admins = state.adminAccounts.filter((a) => !String(a.role).toLowerCase().includes('super')).length;
    const total = clients + agencies + admins + (state.adminAccounts.length || apiUsers.length ? 1 : 0);
    const suspended = state.adminAccounts.filter((a) => a.status === 'suspended').length + state.suspendedAccounts;
    return { clients, agencies, admins, total, suspended, pendingAdminRequests: state.pendingAdminRequests, activeSessions: state.activeSessions };
  }

  function mergeApiAdmins(apiRows) {
    if (!apiRows?.length) return;
    apiRows.forEach((row) => {
      const existing = state.adminAccounts.find((a) => a.email === row.email);
      if (existing) {
        existing.full_name = row.full_name || existing.full_name;
        existing.is_active = row.is_active;
        existing.status = row.is_active ? (existing.status === 'suspended' ? 'suspended' : 'active') : 'inactive';
        existing.created_at = row.created_at || existing.created_at;
        if (row.role) existing.role = row.role === 'super_admin' ? 'super admin' : (existing.role || 'verification admin');
      } else if (row.role !== 'super_admin') {
        state.adminAccounts.push({
          id: 'adm_' + row.id,
          full_name: row.full_name,
          email: row.email,
          role: 'verification admin',
          status: row.is_active ? 'active' : 'inactive',
          permissions: 'review agencies, review clients',
          lastActive: new Date().toISOString(),
          created_at: row.created_at,
          is_active: row.is_active,
        });
      }
    });
    saveState(state);
  }

  function renderDashboard() {
    const c = getCounts();
    const skel = global.FarmEZSkeleton;
    const set = (id, val) => {
      if (skel?.setValue) skel.setValue(id, val);
      else { const el = document.getElementById(id); if (el) el.textContent = val; }
    };
    const setOrSkel = (id, loading, val) => {
      if (loading && skel?.setKpiLoading) {
        skel.setKpiLoading([id]);
      } else {
        set(id, val);
      }
    };
    const waitingAdmins = adminsLoading && !state.adminAccounts.length;
    const hasClients = apiUsers.some((u) => u.type === 'client');
    const hasAgencies = apiUsers.some((u) => u.type === 'agency');
    const waitingClients = clientsLoading && !hasClients;
    const waitingAgencies = agenciesLoading && !hasAgencies;
    setOrSkel('statAdmins', waitingAdmins, c.admins);
    setOrSkel('statClients', waitingClients, c.clients);
    setOrSkel('statAgencies', waitingAgencies, c.agencies);
    setOrSkel('statTotal', waitingAdmins || waitingClients || waitingAgencies, c.total);
    setOrSkel('statPendingRequests', waitingAdmins, c.pendingAdminRequests);
    setOrSkel('statSuspended', waitingAdmins, c.suspended);
    setOrSkel('statActiveSessions', waitingAdmins, c.activeSessions);
    setOrSkel('monFlagged', waitingAdmins, state.monitoring.flaggedAccounts);

    const recent = document.getElementById('dashboardRecentActivity');
    if (recent) {
      if (waitingAdmins && !state.activityLogs.length) {
        recent.innerHTML = skel?.listItemsHtml(3, 'div') || '';
      } else if (!state.activityLogs.length) {
        recent.innerHTML = '<p class="muted-note" style="padding:12px 0;">No recent activity yet.</p>';
      } else {
        recent.innerHTML = state.activityLogs.slice(0, 6).map((l) => `
        <div class="activity-row">
          <span class="activity-icon ${escapeHtml(l.category)}"><i class="fas fa-${l.category === 'admin' ? 'user-shield' : l.category === 'client' ? 'user-tie' : l.category === 'agency' ? 'building' : 'crown'}"></i></span>
          <div class="activity-body">
            <strong>${escapeHtml(l.action)}</strong>
            <span>${escapeHtml(l.record)}</span>
            <time>${formatDateTime(l.datetime)} · ${escapeHtml(l.userName)}</time>
          </div>
          ${statusPill(l.status)}
        </div>`).join('');
      }
    }
  }

  function renderAdminsTable() {
    const tbody = document.getElementById('adminsTableBody');
    if (!tbody) return;
    if (adminsLoading && !state.adminAccounts.length) {
      tbody.innerHTML = global.FarmEZSkeleton?.tableRowsHtml(8, 4) || '';
      return;
    }
    const emptyHtml = '<tr><td colspan="8" class="empty-cell">No administrator accounts yet.</td></tr>';
    if (!state.adminAccounts.length) {
      tbody.innerHTML = emptyHtml;
      return;
    }
    const rowsHtml = state.adminAccounts.map((a) => {
      const isSuper = String(a.role).toLowerCase().includes('super');
      const actions = isSuper ? '<span class="muted-note">Protected account</span>' : `
        <div class="action-group">
          <button type="button" class="btn-action" data-admin-action="edit-role" data-id="${escapeHtml(a.id)}" title="Edit role"><i class="fas fa-user-tag"></i></button>
          <button type="button" class="btn-action" data-admin-action="permissions" data-id="${escapeHtml(a.id)}" title="Manage permissions"><i class="fas fa-sliders-h"></i></button>
          ${a.status === 'active'
            ? `<button type="button" class="btn-action warn" data-admin-action="deactivate" data-id="${escapeHtml(a.id)}" title="Deactivate"><i class="fas fa-ban"></i></button>`
            : `<button type="button" class="btn-action ok" data-admin-action="reactivate" data-id="${escapeHtml(a.id)}" title="Reactivate"><i class="fas fa-check"></i></button>`}
        </div>`;
      return `<tr>
        <td><strong>${escapeHtml(a.full_name)}</strong></td>
        <td>${escapeHtml(a.email)}</td>
        <td>${rolePill(a.role)}</td>
        <td>${statusPill(a.status)}</td>
        <td><span class="perm-preview">${escapeHtml(a.permissions)}</span></td>
        <td>${formatDateTime(a.lastActive)}</td>
        <td>${formatDate(a.created_at)}</td>
        <td>${actions}</td>
      </tr>`;
    });
    if (global.FarmEZLoadQueue?.renderRowsOneByOne) {
      global.FarmEZLoadQueue.renderRowsOneByOne(tbody, rowsHtml, { cols: 8, stepMs: 42, maxStagger: 8, emptyHtml });
    } else {
      tbody.innerHTML = rowsHtml.join('');
    }
  }

  function handleAdminAction(action, id) {
    const admin = state.adminAccounts.find((a) => a.id === id);
    if (!admin || String(admin.role).toLowerCase().includes('super')) return;

    if (action === 'edit-role') {
      const roles = ['verification admin', 'monitoring admin', 'reports admin'];
      const pick = prompt(`Set role for ${admin.full_name}:\n1. verification admin\n2. monitoring admin\n3. reports admin`, admin.role);
      if (!pick) return;
      admin.role = pick;
      pushLog({ userName: sessionRef?.name || 'Super Admin', role: 'super admin', action: 'Admin role updated', record: `${admin.full_name} → ${pick}`, category: 'super_admin' });
    }
    if (action === 'permissions') {
      swal('Permissions updated', `Module access for ${admin.full_name} saved (demo).`, 'success');
      admin.permissions = 'review agencies, review clients, access logs';
    }
    if (action === 'deactivate') {
      admin.status = admin.status === 'suspended' ? 'suspended' : 'inactive';
      admin.is_active = 0;
      pushLog({ userName: sessionRef?.name || 'Super Admin', role: 'super admin', action: 'Admin account deactivated', record: admin.full_name, category: 'super_admin' });
      swal('Account deactivated', `${admin.full_name} can no longer sign in.`, 'info');
    }
    if (action === 'reactivate') {
      admin.status = 'active';
      admin.is_active = 1;
      admin.lastActive = new Date().toISOString();
      pushLog({ userName: sessionRef?.name || 'Super Admin', role: 'super admin', action: 'Admin account reactivated', record: admin.full_name, category: 'super_admin' });
      swal('Account reactivated', `${admin.full_name} is active again.`, 'success');
    }
    saveState(state);
    renderAdminsTable();
    renderDashboard();
  }

  function getPasswordRecords() {
    const map = new Map(state.passwordRecords.map((r) => [`${r.type}:${r.userId}`, r]));
    apiUsers.forEach((u) => {
      const key = `${u.type}:${u.id}`;
      if (!map.has(key)) {
        map.set(key, {
          userId: String(u.id),
          userName: u.name,
          type: u.type,
          email: u.email,
          verificationStatus: u.status === 'approved' || u.status === 'Approved' ? 'verified' : 'pending',
          lastReset: '—',
          resetReason: '—',
          resetStatus: 'none',
        });
      }
    });
    return [...map.values()];
  }

  function renderPasswordTable() {
    const q = document.getElementById('userSearch')?.value.trim().toLowerCase() || '';
    const type = document.getElementById('userTypeFilter')?.value || 'all';
    let rows = getPasswordRecords();
    if (type !== 'all') rows = rows.filter((r) => r.type === type);
    if (q) {
      rows = rows.filter((r) =>
        String(r.userName || '').toLowerCase().includes(q) ||
        String(r.email || '').toLowerCase().includes(q));
    }
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No users match your search.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((r) => {
      const checked = selectedPasswordUser && selectedPasswordUser.userId === r.userId && selectedPasswordUser.type === r.type ? 'checked' : '';
      return `<tr>
        <td><input type="radio" name="pickUser" ${checked} data-id="${escapeHtml(r.userId)}" data-type="${escapeHtml(r.type)}"></td>
        <td>${escapeHtml(r.userName)}</td>
        <td>${escapeHtml(r.email)}</td>
        <td><span class="type-pill type-${escapeHtml(r.type)}">${escapeHtml(r.type)}</span></td>
        <td>${statusPill(r.verificationStatus)}</td>
        <td>${escapeHtml(r.lastReset)}</td>
        <td>${escapeHtml(r.resetReason)}</td>
        <td>${statusPill(r.resetStatus === 'none' ? 'no request' : r.resetStatus)}</td>
      </tr>`;
    }).join('');
    tbody.querySelectorAll('input[type=radio]').forEach((radio) => {
      radio.addEventListener('change', () => {
        selectedPasswordUser = rows.find((r) => r.userId === radio.dataset.id && r.type === radio.dataset.type) || null;
        const label = document.getElementById('selectedUserLabel');
        if (label && selectedPasswordUser) {
          label.value = `${selectedPasswordUser.userName} (${selectedPasswordUser.email})`;
          document.getElementById('selectedUserId').value = selectedPasswordUser.userId;
          document.getElementById('selectedUserType').value = selectedPasswordUser.type;
          document.getElementById('resetPasswordBtn').disabled = false;
          document.getElementById('sendResetBtn').disabled = false;
          document.getElementById('genTempBtn').disabled = false;
        }
      });
    });
  }

  function renderActivityLogs() {
    const filter = document.getElementById('activityFilter')?.value || 'all';
    let logs = state.activityLogs.slice();
    if (filter !== 'all') {
      logs = logs.filter((l) => {
        if (filter === 'super_admin') return l.category === 'super_admin' || l.role === 'super admin';
        return l.category === filter || l.role === filter;
      });
    }
    const tbody = document.getElementById('activityLogsBody');
    if (!tbody) return;
    tbody.innerHTML = logs.map((l) => `
      <tr>
        <td><strong>${escapeHtml(l.userName)}</strong></td>
        <td>${rolePill(l.role)}</td>
        <td>${escapeHtml(l.action)}</td>
        <td>${escapeHtml(l.record)}</td>
        <td><time>${formatDateTime(l.datetime)}</time></td>
        <td>${statusPill(l.status)}</td>
      </tr>`).join('') || '<tr><td colspan="6" class="empty-cell">No activity logs match this filter.</td></tr>';
  }

  function renderMonitoring() {
    const m = state.monitoring;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('monApprovals', m.adminApprovalsToday);
    set('monRejected', m.rejectedApplications);
    set('monFlaggedCard', m.flaggedAccounts);
    set('monSuspicious', m.suspiciousActivity);
    set('monDisputes', m.unresolvedDisputes);
    set('monFailedLogins', m.failedLogins24h);
    set('monContracts', m.contractVaultUploads);

    const list = document.getElementById('monitoringLogList');
    if (list) {
      list.innerHTML = m.samples.map((s) => `
        <div class="monitor-log ${escapeHtml(s.severity)}">
          <span class="monitor-log-icon"><i class="fas fa-${s.severity === 'danger' ? 'triangle-exclamation' : s.severity === 'warn' ? 'exclamation-circle' : 'info-circle'}"></i></span>
          <div><strong>${escapeHtml(s.text)}</strong><time>${formatDateTime(s.time)}</time></div>
        </div>`).join('');
    }
  }

  function renderPermissions() {
    const wrap = document.getElementById('permissionsGrid');
    if (!wrap) return;
    wrap.innerHTML = state.rolePermissions.map((role) => `
      <article class="perm-card">
        <div class="perm-card-head">
          <h4>${escapeHtml(role.name)}</h4>
          <span class="type-pill type-admin">${role.modules.length} modules</span>
        </div>
        <p>${escapeHtml(role.description)}</p>
        <div class="perm-toggles">
          ${PERMISSION_MODULES.map((mod) => {
            const on = role.modules.includes(mod.id);
            return `<label class="perm-toggle${on ? ' on' : ''}">
              <input type="checkbox" data-role="${escapeHtml(role.id)}" data-mod="${escapeHtml(mod.id)}" ${on ? 'checked' : ''}>
              <span>${escapeHtml(mod.label)}</span>
            </label>`;
          }).join('')}
        </div>
      </article>`).join('');

    wrap.querySelectorAll('.perm-toggle input').forEach((input) => {
      input.addEventListener('change', () => {
        const role = state.rolePermissions.find((r) => r.id === input.dataset.role);
        if (!role) return;
        if (input.checked) {
          if (!role.modules.includes(input.dataset.mod)) role.modules.push(input.dataset.mod);
        } else {
          role.modules = role.modules.filter((m) => m !== input.dataset.mod);
        }
        input.closest('.perm-toggle').classList.toggle('on', input.checked);
        saveState(state);
        toast('Permission template updated (demo).', false);
      });
    });
  }

  function loadAdminsFromApi() {
    if (!sessionRef?.id) return Promise.resolve();
    return farmezAPI.superAdminListAdmins()
      .then((data) => {
        if (Array.isArray(data)) mergeApiAdmins(data);
      })
      .catch((err) => { console.warn('[SuperAdmin] loadUsersFromApi error:', err?.message || err); });
  }

  function loadUsersFromApi(onPartial) {
    if (!sessionRef?.id) return Promise.resolve();
    const mapRole = (list, type) => (list || []).map((u) => ({
      ...u,
      type,
      name: u.agency_name || u.full_name || u.name || u.email || 'Unknown',
    }));
    const applyData = (data) => {
      if (!data) return;
      apiUsers = [
        ...mapRole(data.agencies, 'agency'),
        ...mapRole(data.clients, 'client'),
        ...mapRole(data.workers, 'worker'),
      ];
    };
    return farmezAPI.superAdminListUsers((partial) => {
      applyData(partial);
      if (typeof onPartial === 'function') onPartial(partial);
    })
      .then((data) => {
        applyData(data);
      })
      .catch((err) => { console.warn('[SuperAdmin] loadUsersFromApi error:', err?.message || err); });
  }

  function refreshAll() {
    renderDashboard();
    renderAdminsTable();
    renderActivityLogs();
    renderMonitoring();
    renderPermissions();
  }

  const VIEW_META = {
    dashboard: ['Super Admin Dashboard', 'Manage administrator access, monitor system activity, and oversee platform-level operations for FarmEZ.'],
    admins: ['Admin Accounts', 'Manage administrator accounts, access levels, and account statuses.'],
    logs: ['Activity Logs', 'Track important platform and user actions for monitoring and accountability.'],
    monitoring: ['System Monitoring', 'Monitor platform activity, admin operations, and system-level warnings.'],
    permissions: ['Permissions', 'Configure administrator roles and module access across the FarmEZ platform.'],
    settings: ['Settings', 'Manage super admin account settings and platform preferences.'],
  };

  function showView(name) {
    if (name === 'passwords') name = 'dashboard';
    document.querySelectorAll('[data-view-panel]').forEach((el) => {
      el.style.display = el.dataset.viewPanel === name ? 'block' : 'none';
    });
    document.querySelectorAll('.nav-links li[data-view]').forEach((li) => {
      li.classList.toggle('active', li.dataset.view === name);
    });
    const t = VIEW_META[name] || VIEW_META.dashboard;
    document.getElementById('pageTitle').textContent = t[0];
    document.getElementById('pageSubtitle').textContent = t[1];
    if (name === 'admins') renderAdminsTable();
    if (name === 'logs') renderActivityLogs();
    if (name === 'monitoring') renderMonitoring();
    if (name === 'permissions') renderPermissions();
    if (name === 'dashboard') renderDashboard();
  }

  function bindEvents(session) {
    sessionRef = session;
    const PENDING_ADMIN_LOGIN_KEY = 'farmez_pending_admin_login';
    let lastAssignedAdmin = null;

    document.querySelectorAll('.nav-links li[data-view] a').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        showView(link.closest('li').dataset.view);
      });
    });
    document.querySelectorAll('[data-go]').forEach((btn) => {
      btn.addEventListener('click', () => showView(btn.dataset.go));
    });
    const menuBtn = document.getElementById('menuToggle');
    if (menuBtn && !menuBtn.dataset.fzShellBound) {
      menuBtn.addEventListener('click', () => {
        if (window.FarmEZShell?.toggleSidebar) {
          window.FarmEZShell.toggleSidebar();
        } else {
          document.getElementById('sidebar')?.classList.toggle('close');
        }
      });
    }

    document.getElementById('adminsTableBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-admin-action]');
      if (!btn) return;
      handleAdminAction(btn.dataset.adminAction, btn.dataset.id);
    });

    document.getElementById('activityFilter')?.addEventListener('change', renderActivityLogs);
    document.getElementById('refreshAdminsBtn')?.addEventListener('click', () => {
      loadAdminsFromApi().then(() => { renderAdminsTable(); renderDashboard(); });
    });

    document.getElementById('createAdminForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const assignBtn = document.getElementById('assignAdminBtn');
      const successBox = document.getElementById('assignSuccessBox');
      const fullName = document.getElementById('newAdminName').value.trim();
      const email = document.getElementById('newAdminEmail').value.trim();
      const password = document.getElementById('newAdminPassword').value;
      const adminRole = document.getElementById('newAdminRole')?.value || 'verification admin';

      assignBtn.disabled = true;
      assignBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Creating...';
      successBox.classList.remove('show');

      const generatedId = crypto.randomUUID();
      farmezAPI.superAdminCreateAdmin(generatedId, { email, name: fullName, role: adminRole })
        .then(() => {
          lastAssignedAdmin = { full_name: fullName, email, password, role: 'admin' };
          state.adminAccounts.unshift({
            id: 'adm_' + Date.now(),
            full_name: fullName, email, role: adminRole, status: 'active',
            permissions: 'review agencies, review clients',
            lastActive: new Date().toISOString(), created_at: new Date().toISOString(), is_active: 1,
          });
          pushLog({ userName: session.name || 'Super Admin', role: 'super admin', action: 'Admin account created', record: `${fullName} (${email})`, category: 'super_admin' });
          saveState(state);
          sessionStorage.setItem(PENDING_ADMIN_LOGIN_KEY, JSON.stringify({ email, role: 'admin', full_name: fullName, password }));
          document.getElementById('assignSuccessText').innerHTML =
            `Administrator created. Admins manage client &amp; agency operations — not end-user accounts directly.<br>
             <strong>Email:</strong> ${escapeHtml(email)}<br>
             <strong>Role:</strong> ${escapeHtml(adminRole)}<br>
             <strong>Portal:</strong> Staff login → Admin`;
          successBox.classList.add('show');
          toast('Admin account created', false);
          e.target.reset();
          refreshAll();
        })
        .catch((err) => {
          state.adminAccounts.unshift({
            id: 'adm_' + Date.now(),
            full_name: fullName, email, role: adminRole, status: 'active',
            permissions: 'review agencies, review clients',
            lastActive: new Date().toISOString(), created_at: new Date().toISOString(), is_active: 1,
          });
          pushLog({ userName: session.name || 'Super Admin', role: 'super admin', action: 'Admin account created', record: `${fullName} (${email})`, category: 'super_admin' });
          saveState(state);
          document.getElementById('assignSuccessText').innerHTML = `Saved locally (demo). Email: ${escapeHtml(email)}`;
          successBox.classList.add('show');
          refreshAll();
          toast(err.message || 'Created locally for demo', false);
        })
        .finally(() => {
          assignBtn.disabled = false;
          assignBtn.innerHTML = '<i class="fas fa-user-plus"></i> Create Admin Account';
        });
    });

    document.getElementById('logoutToAdminLoginBtn')?.addEventListener('click', () => {
      if (lastAssignedAdmin) {
        sessionStorage.setItem(PENDING_ADMIN_LOGIN_KEY, JSON.stringify({
          email: lastAssignedAdmin.email, role: 'admin',
          full_name: lastAssignedAdmin.full_name, password: lastAssignedAdmin.password,
        }));
      }
      global.logoutAdmin?.({ skipConfirm: true });
    });

    document.getElementById('settingsLogoutBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      global.logoutAdmin?.();
    });

    document.getElementById('saveSettingsBtn')?.addEventListener('click', () => {
      toast('Super admin preferences saved (demo).', false);
    });
  }

  global.SuperAdminPortal = {
    init(session) {
      bindEvents(session);
      // Paint immediately with cached summary if available (or shared Admin users cache),
      // otherwise show crisp shimmer skeletons while cloud data loads
      let hasFreshCache = false;
      try {
        const cached = JSON.parse(localStorage.getItem('farmez_super_admin_users_cache_v1') || 'null');
        if (cached && Array.isArray(cached.users) && cached.users.length) {
          apiUsers = cached.users;
          agenciesLoading = false;
          clientsLoading = false;
          usersLoading = false;
          hasFreshCache = (Date.now() - Number(cached.ts || 0)) < 90000;
        } else {
          const sharedAdmin = JSON.parse(localStorage.getItem('farmez_admin_users_cache_v1') || 'null');
          if (sharedAdmin && Array.isArray(sharedAdmin.items) && sharedAdmin.items.length) {
            apiUsers = sharedAdmin.items;
            agenciesLoading = false;
            clientsLoading = false;
            usersLoading = false;
            hasFreshCache = (Date.now() - Number(sharedAdmin.ts || 0)) < 90000;
          }
        }
        if (cached && Array.isArray(cached.admins) && cached.admins.length) {
          mergeApiAdmins(cached.admins);
          adminsLoading = false;
        }
      } catch (e) { /* ignore malformed cache */ }
      refreshAll();
      showView('dashboard');

      // Strict 1-by-1 Sequential Panel Queue: Admins -> Agencies -> Clients (queued cards stay calmly "Waiting")
      const loadAll = () => {
        if (hasFreshCache && apiUsers.length && state.adminAccounts.length) {
          global.FarmEZDashboardRail?.refresh?.();
          return Promise.resolve();
        }
        const Q = global.FarmEZLoadQueue;
        const mapRole = (list, type) => (Array.isArray(list) ? list : []).map((u) => ({
          ...u,
          type,
          name: u.agency_name || u.full_name || u.name || u.email || 'Unknown',
        }));
        let loadedAgencies = apiUsers.filter((u) => u.type === 'agency');
        let loadedClients = apiUsers.filter((u) => u.type === 'client');
        const saveCache = () => {
          try {
            const slimUsers = (apiUsers || []).map((u) => ({
              id: u.id, type: u.type, name: u.name, email: u.email, status: u.status, is_verified: u.is_verified,
            }));
            localStorage.setItem('farmez_super_admin_users_cache_v1', JSON.stringify({
              ts: Date.now(),
              users: slimUsers,
              admins: state.adminAccounts,
            }));
          } catch (e) { /* quota */ }
        };

        const steps = [
          {
            name: 'admins',
            panels: ['saCardAdmins', 'saActivityPanel', 'saAdminsRegistryPanel'],
            loadingLabel: 'Loading admins…',
            run: () => loadAdminsFromApi(),
            onDone: () => {
              adminsLoading = false;
              refreshAll();
              global.FarmEZDashboardRail?.refresh?.();
            },
            onError: () => {
              adminsLoading = false;
              refreshAll();
            },
          },
          {
            name: 'agencies',
            panels: ['saCardAgencies'],
            loadingLabel: 'Loading agencies…',
            run: () => (typeof farmezAPI?.getAllAgencies === 'function')
              ? farmezAPI.getAllAgencies(35)
              : Promise.resolve([]),
            onDone: (rows) => {
              loadedAgencies = mapRole(rows, 'agency');
              apiUsers = [...loadedAgencies, ...loadedClients];
              agenciesLoading = false;
              refreshAll();
            },
            onError: () => {
              agenciesLoading = false;
              refreshAll();
            },
          },
          {
            name: 'clients',
            panels: ['saCardClients', 'saCardTotal'],
            loadingLabel: 'Loading clients…',
            run: () => (typeof farmezAPI?.getAllClients === 'function')
              ? farmezAPI.getAllClients(35)
              : Promise.resolve([]),
            onDone: (rows) => {
              loadedClients = mapRole(rows, 'client');
              apiUsers = [...loadedAgencies, ...loadedClients];
              clientsLoading = false;
              usersLoading = false;
              saveCache();
              refreshAll();
              global.FarmEZDashboardRail?.refresh?.();
            },
            onError: () => {
              clientsLoading = false;
              usersLoading = false;
              saveCache();
              refreshAll();
              global.FarmEZDashboardRail?.refresh?.();
            },
          },
        ];

        if (Q && typeof Q.runSequential === 'function') {
          return Q.runSequential(steps, { gapMs: 90 });
        }
        return (async () => {
          for (const step of steps) {
            try { const res = await step.run(); step.onDone?.(res); } catch (e) { step.onError?.(e); }
          }
        })();
      };
      if (window.farmezAPI && !window.farmezAPI.__isShim) {
        return loadAll();
      }
      return new Promise((resolve) => {
        let done = false;
        const kick = () => {
          if (done) return;
          done = true;
          loadAll().then(resolve).catch(resolve);
        };
        window.addEventListener('farmezAPIReady', kick, { once: true });
        setTimeout(kick, 4500);
      });
    },
    showView,
    refreshAll,
  };
})(typeof window !== 'undefined' ? window : globalThis);
