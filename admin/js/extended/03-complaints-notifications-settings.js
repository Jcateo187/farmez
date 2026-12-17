/**
 * FarmEZ Admin Extended Views — Tickets, Audit Logs, Announcements & Settings
 * Modular slice extracted from admin/js/extended-views.js
 */

import { NOTIF, P, TICKET_FILTER_FIELDS, _set_notifTab, esc, notifTab, pill, platformPanel } from './01-jobs-contracts.js';

export function ticketRowHtml(c) {

  return `<tr>

    <td>${esc(c.id)}</td><td>${P()?.ticketTypePill(c.ticketType) ?? esc(c.ticketType)}</td><td>${esc(c.reportedBy)}</td><td>${esc(c.reportedParty)}</td>

    <td>${esc(c.issueType)}</td><td>${esc(c.submitted)}</td><td>${pill(c.status)}</td>

    <td><button type="button" class="btn btn-secondary btn-small" data-ticket-review="${esc(c.id)}"><i class="fas fa-search"></i> Review</button></td>

  </tr>`;

}




export function renderTicketsTable(tickets, barId) {

  const rows = tickets.map(ticketRowHtml).join('');

  return `${P()?.filterToolbarHtml({ id: barId, fields: TICKET_FILTER_FIELDS }) || ''}

    <div class="table-wrap"><table><thead><tr>

      <th>ID</th><th>Type</th><th>Reported by</th><th>Against / About</th><th>Issue</th><th>Submitted</th><th>Status</th><th>Action</th>

    </tr></thead><tbody id="${barId}Body">${rows}</tbody></table></div>`;

}




export function renderAgencyComplaints() {

  const tickets = P()?.getAgencyTickets() || [];

  return platformPanel(`

    <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Agency-submitted tickets</h2></div>

    ${renderTicketsTable(tickets, 'agencyTicketFilter')}`);

}




export function renderClientComplaints() {

  const tickets = P()?.getClientTickets() || [];

  return platformPanel(`

    <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Client-submitted tickets</h2></div>

    ${renderTicketsTable(tickets, 'clientTicketFilter')}`);

}




export function bindTicketFilter(barId, getSource) {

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




export function bindTicketReviewButtons() {

  document.querySelectorAll('[data-ticket-review]').forEach((btn) => {

    btn.onclick = () => P()?.openTicketReview(btn.dataset.ticketReview);

  });

}




export function renderAuditLogs() {

  const rows = '';

  return platformPanel(`

    <div class="panel-header"><h2 style="margin:0;font-size:1.1rem;color:var(--pine);">Activity log</h2></div>

    ${P()?.filterToolbarHtml({ id: 'auditFilter', fields: [{ value: 'all', label: 'All fields' }, { value: 'registered', label: 'Date' }] }) || ''}

    <div class="table-wrap"><table><thead><tr><th>Date/time</th><th>User</th><th>Type</th><th>Action</th><th>Record</th><th>Status</th></tr></thead><tbody id="auditTableBody">${rows || '<tr><td colspan="6" class="empty-cell">No activity has been recorded yet.</td></tr>'}</tbody></table></div>`);

}


export function bindAuditFilter() {
  P()?.bindFilterBar('auditFilter', () => {
    const tbody = document.getElementById('auditTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No activity has been recorded yet.</td></tr>';
  });
}




export function renderNotificationsList() {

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




export function ensureCreateAnnouncementModal() {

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




export function openCreateAnnouncementModal() {

  ensureCreateAnnouncementModal();

  const title = document.getElementById('annTitle');

  const message = document.getElementById('annMessage');

  const target = document.getElementById('annTarget');

  if (title) title.value = '';

  if (message) message.value = '';

  if (target) target.value = 'All users';

  document.getElementById('createAnnouncementModal')?.classList.add('open');

}




export function closeCreateAnnouncementModal() {

  document.getElementById('createAnnouncementModal')?.classList.remove('open');

}




export function submitCreateAnnouncement(publish) {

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

  _set_notifTab(publish ? 'published' : 'draft');

  refreshCurrentExtendedView();

  if (window.Swal) Swal.fire(publish ? 'Published' : 'Saved', publish ? 'Announcement published to client and agency notification bells.' : 'Draft saved.', 'success');

}




export function bindNotificationsActions() {

  document.querySelectorAll('[data-notif-tab]').forEach((btn) => {

    btn.addEventListener('click', () => {

      _set_notifTab(btn.dataset.notifTab);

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

          _set_notifTab('published');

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

        _set_notifTab('published');

        refreshCurrentExtendedView();

      }

    });

  });

}




export function renderSettings(session) {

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




export let currentExtendedView = null;




export function refreshCurrentExtendedView() {

  const platformEl = document.getElementById('platformView');

  if (!platformEl || !currentExtendedView) return;

  platformEl.innerHTML = window.AdminExtendedViews.render(currentExtendedView, window.users || [], window.adminSession);

  window.AdminExtendedViews.afterRender(currentExtendedView);

}

export function _set_currentExtendedView(value) {
  currentExtendedView = value;
  return currentExtendedView;
}

