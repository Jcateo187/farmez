/**

 * FarmEZ admin — shared filters, tickets, contract preview, profile modals, refresh UI.

 */

(function () {

  const REG = () => window.FarmEZMockRegistry;

  const NOTIF = () => window.FarmEZNotifications;

  function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }



  function slugStatus(s) {

    return String(s || '').toLowerCase().replace(/\s+/g, '-').replace(/_/g, '-');

  }



  function pillStatus(label) {

    return `<span class="status-pill status-${slugStatus(label)}">${escapeHtml(label)}</span>`;

  }



  function ticketTypePill(type) {

    const cls = type === 'Help Ticket' ? 'status-help-ticket' : 'status-complaint';

    return `<span class="status-pill ${cls}">${escapeHtml(type)}</span>`;

  }



  function filterToolbarHtml(options) {

    const id = options.id || 'adminFilterBar';

    const fields = options.fields || [

      { value: 'all', label: 'All fields' },

      { value: 'id', label: 'ID' },

      { value: 'name', label: 'Name' },

      { value: 'email', label: 'Email' },

      { value: 'phone', label: 'Phone' },

      { value: 'status', label: 'Status' },

      { value: 'declined', label: 'Decline reason' },

      { value: 'registered', label: 'Registered date' },

    ];

    const fieldOptions = fields.map((f) => `<option value="${escapeHtml(f.value)}">${escapeHtml(f.label)}</option>`).join('');

    return `

      <div class="filter-toolbar" id="${id}">

        <input type="search" class="search-box filter-search" id="${id}Search" placeholder="Search by keyword, name, email, ID…" aria-label="Search">

        <select class="filter-select" id="${id}Field" aria-label="Filter field">${fieldOptions}</select>

        <select class="filter-select" id="${id}Sort" aria-label="Sort">

          <option value="recent">Most recent</option>

          <option value="oldest">Oldest first</option>

          <option value="name">Name A–Z</option>

        </select>

        <div class="filter-date-range" aria-label="Date range filter">

          <label class="filter-date-label" for="${id}DateFrom">From</label>

          <input type="date" class="filter-date" id="${id}DateFrom" aria-label="From date" title="From date">

          <label class="filter-date-label" for="${id}DateTo">To</label>

          <input type="date" class="filter-date" id="${id}DateTo" aria-label="To date" title="To date">

        </div>

        <button type="button" class="btn btn-secondary btn-small filter-clear" data-filter-clear="${id}"><i class="fas fa-times"></i> Clear</button>

      </div>`;

  }



  function parseDate(val) {

    if (!val) return null;

    const d = new Date(val);

    return Number.isNaN(d.getTime()) ? null : d;

  }



  function recordField(record, field) {

    switch (field) {

      case 'id': return String(record.id ?? '');

      case 'name': return String(record.name ?? record.client ?? record.reportedBy ?? '');

      case 'email': return String(record.email ?? '');

      case 'phone': return String(record.phone ?? '');

      case 'status': return String(record.status ?? listStatusLabel(record));

      case 'declined': return String(record.rejection_reason ?? '');

      case 'registered': return String(record.created_at ?? record.posted ?? record.submitted ?? '');

      default: return '';

    }

  }



  function listStatusLabel(record) {

    if (typeof window.accountStatus === 'function') {

      const st = window.accountStatus(record);

      if (st === 'needs_resubmission') return 'needs resubmission';

      if (st === 'application_failed') return 'application failed';

      return st;

    }

    return String(record.status || '');

  }



  function filterRecords(records, barId, extraSearchText) {

    const search = (document.getElementById(`${barId}Search`)?.value || '').trim().toLowerCase();

    const field = document.getElementById(`${barId}Field`)?.value || 'all';

    const sort = document.getElementById(`${barId}Sort`)?.value || 'recent';

    const from = document.getElementById(`${barId}DateFrom`)?.value || '';

    const to = document.getElementById(`${barId}DateTo`)?.value || '';

    const fromDate = parseDate(from);

    const toDate = parseDate(to);

    if (toDate) toDate.setHours(23, 59, 59, 999);



    let rows = records.slice();



    if (search) {

      rows = rows.filter((r) => {

        const hay = extraSearchText ? extraSearchText(r) : [

          r.id, r.name, r.email, r.phone, r.status, r.rejection_reason, r.created_at,

          r.client, r.matchedAgency, r.title, r.reportedBy, r.issueType, r.subject,

        ].join(' ');

        return String(hay).toLowerCase().includes(search);

      });

    }



    if (field !== 'all' && (from || to)) {

      rows = rows.filter((r) => {

        const raw = recordField(r, field === 'registered' ? 'registered' : field);

        const d = parseDate(raw);

        if (!d) return !from && !to;

        if (fromDate && d < fromDate) return false;

        if (toDate && d > toDate) return false;

        return true;

      });

    } else if (from || to) {

      rows = rows.filter((r) => {

        const d = parseDate(r.created_at || r.posted || r.submitted);

        if (!d) return false;

        if (fromDate && d < fromDate) return false;

        if (toDate && d > toDate) return false;

        return true;

      });

    }



    rows.sort((a, b) => {

      if (sort === 'name') return String(a.name || a.client || a.title || '').localeCompare(String(b.name || b.client || b.title || ''));

      const da = parseDate(a.created_at || a.posted || a.submitted)?.getTime() || 0;

      const db = parseDate(b.created_at || b.posted || b.submitted)?.getTime() || 0;

      return sort === 'oldest' ? da - db : db - da;

    });



    return rows;

  }



  function bindFilterBar(barId, onChange) {

    const bar = document.getElementById(barId);

    if (!bar) return;

    const handler = () => { if (onChange) onChange(); };

    bar.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', handler));

    bar.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', handler));

    bar.querySelector(`[data-filter-clear="${barId}"]`)?.addEventListener('click', () => {

      document.getElementById(`${barId}Search`).value = '';

      document.getElementById(`${barId}Field`).value = 'all';

      document.getElementById(`${barId}Sort`).value = 'recent';

      document.getElementById(`${barId}DateFrom`).value = '';

      document.getElementById(`${barId}DateTo`).value = '';

      handler();

    });

  }



  function profileLinkById(type, recordId, displayName) {

    const name = displayName || '—';

    if (!recordId || name === '—') return '—';

    const safe = escapeHtml(name);

    return `<button type="button" class="profile-link-btn" onclick="AdminPlatform.openPlatformProfile('${type}', '${escapeHtml(recordId)}')">${safe} <i class="fas fa-user"></i></button>`;

  }



  function profileLink(type, name, users) {

    const reg = REG();

    if (reg) {

      const mock = type === 'client' ? reg.getClientByName(name) : reg.getAgencyByName(name);

      if (mock) return profileLinkById(type, mock.id, mock.name);

    }

    if (!name || name === '—') return '—';

    const user = (users || []).find((u) => u.type === type && String(u.name).toLowerCase() === String(name).toLowerCase());

    const safeName = escapeHtml(name);

    if (user) {

      return `<button type="button" class="profile-link-btn" onclick="openReview(${user.id}, '${type}')">${safeName} <i class="fas fa-external-link-alt"></i></button>`;

    }

    return `<button type="button" class="profile-link-btn" onclick="AdminPlatform.openPlatformProfile('${type}', null, '${safeName.replace(/'/g, "\\'")}')">${safeName} <i class="fas fa-user"></i></button>`;

  }



  function ensureProfileModal() {

    let modal = document.getElementById('platformProfileModal');

    if (modal) return modal;

    modal = document.createElement('div');

    modal.id = 'platformProfileModal';

    modal.className = 'review-overlay';

    modal.innerHTML = `

      <div class="review-dialog" style="max-width:760px;">

        <div class="review-header">

          <div><span class="section-label" id="platformProfileLabel">Profile</span><h2 id="platformProfileTitle">Profile</h2></div>

          <button type="button" class="review-close-btn" onclick="AdminPlatform.closePlatformProfile()" aria-label="Close"><i class="fas fa-times"></i></button>

        </div>

        <div class="review-body" id="platformProfileBody"></div>

      </div>`;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) AdminPlatform.closePlatformProfile(); });

    return modal;

  }



  function buildProfileHtml(type, record, relatedJobs) {

    const info = (label, val) => `<div class="info-card"><strong>${escapeHtml(label)}</strong><p>${escapeHtml(val || '—')}</p></div>`;

    const jobRows = relatedJobs.length

      ? relatedJobs.map((j) => `<tr><td>${escapeHtml(j.id)}</td><td>${escapeHtml(j.title)}</td><td>${pillStatus(j.status)}</td><td>${escapeHtml(j.posted)}</td></tr>`).join('')

      : '<tr><td colspan="4" class="empty-cell">No related job requests.</td></tr>';



    return `

      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;">

        <p style="color:#6f9a7c;font-size:0.9rem;margin:0;">${escapeHtml(record.description || '')}</p>

        ${pillStatus(record.status || 'Unknown')}

      </div>

      <div class="info-grid">

        ${info('Full name', record.name)}

        ${info('Role', record.role)}

        ${info('Location', record.location)}

        ${info('Email', record.email)}

        ${info('Phone', record.phone)}

        ${info('Registered', record.registered || record.created_at)}

        ${type === 'agency' ? info('Service area', record.serviceArea) : ''}

        ${type === 'agency' ? info('Rating', record.rating ? `${record.rating} / 5` : '—') : ''}

      </div>

      <h3 style="color:#0f4b2b;font-size:1rem;margin:20px 0 10px;">Related job requests</h3>

      <table class="laborer-table"><thead><tr><th>Request ID</th><th>Title</th><th>Status</th><th>Posted</th></tr></thead><tbody>${jobRows}</tbody></table>`;

  }



  function openPlatformProfile(type, id, fallbackName) {

    const reg = REG();

    ensureProfileModal();

    const modal = document.getElementById('platformProfileModal');

    const body = document.getElementById('platformProfileBody');

    const title = document.getElementById('platformProfileTitle');

    const label = document.getElementById('platformProfileLabel');



    let record = null;

    if (reg && id) {

      record = type === 'client' ? reg.getClient(id) : reg.getAgency(id);

    }



    label.textContent = type === 'client' ? 'Client profile' : 'Agency profile';



    if (!record) {

      title.textContent = fallbackName || 'Profile unavailable';

      body.innerHTML = `<div class="empty-cell" style="padding:24px;text-align:center;"><i class="fas fa-user-slash"></i><p>Profile data not available yet for <strong>${escapeHtml(fallbackName || 'this record')}</strong>.</p></div>`;

      modal.classList.add('open');

      return;

    }



    title.textContent = record.name;

    const relatedJobs = reg.getJobsForProfile(type, record.id);

    body.innerHTML = buildProfileHtml(type, record, relatedJobs);

    modal.classList.add('open');

  }



  function closePlatformProfile() {

    document.getElementById('platformProfileModal')?.classList.remove('open');

  }



  function ensureTicketReviewModal() {

    let modal = document.getElementById('ticketReviewModal');

    if (modal) return modal;

    modal = document.createElement('div');

    modal.id = 'ticketReviewModal';

    modal.className = 'review-overlay';

    modal.innerHTML = `

      <div class="review-dialog" style="max-width:720px;">

        <div class="review-header">

          <div><span class="section-label">Support ticket</span><h2 id="ticketReviewTitle">Ticket review</h2></div>

          <button type="button" class="review-close-btn" onclick="AdminPlatform.closeTicketReview()" aria-label="Close"><i class="fas fa-times"></i></button>

        </div>

        <div class="review-body" id="ticketReviewBody"></div>

        <div class="review-footer" id="ticketReviewFooter"></div>

      </div>`;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) AdminPlatform.closeTicketReview(); });

    return modal;

  }



  function openTicketReview(ticketId) {

    const reg = REG();

    const ticket = reg?.getTicket(ticketId);

    ensureTicketReviewModal();

    const modal = document.getElementById('ticketReviewModal');

    const body = document.getElementById('ticketReviewBody');

    const footer = document.getElementById('ticketReviewFooter');

    const title = document.getElementById('ticketReviewTitle');



    if (!ticket) {

      body.innerHTML = '<p style="color:#e74c3c;">Ticket not found.</p>';

      footer.innerHTML = '';
      footer.style.display = 'none';

      modal.classList.add('open');

      return;

    }



    title.textContent = `${ticket.id} — ${ticket.subject || ticket.issueType}`;

    const relatedJob = ticket.relatedJobId ? reg.getJobRequest(ticket.relatedJobId) : null;

    const info = (label, val) => `<div class="info-card"><strong>${escapeHtml(label)}</strong><p>${escapeHtml(val || '—')}</p></div>`;



    body.innerHTML = `

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">${ticketTypePill(ticket.ticketType)} ${pillStatus(ticket.status)}</div>

      <div class="info-grid">

        ${info('Submitted by', ticket.reportedBy)}

        ${info('Against / About', ticket.reportedParty)}

        ${info('Issue category', ticket.issueType)}

        ${info('Subject', ticket.subject)}

        ${info('Submitted date', ticket.submitted)}

        ${info('Related job', relatedJob ? `${relatedJob.id} — ${relatedJob.title}` : '—')}

      </div>

      <div class="doc-block" style="margin-top:16px;background:#f4fbf6;">

        <h4>Description / details from form</h4>

        <p style="color:#1c3a2b;line-height:1.6;margin-top:8px;white-space:pre-wrap;">${escapeHtml(ticket.description || 'No description provided.')}</p>

      </div>`;



    footer.style.display = 'flex';
    footer.innerHTML = `

      <button type="button" class="btn btn-secondary" onclick="AdminPlatform.updateTicket('${escapeHtml(ticket.id)}', 'under review')"><i class="fas fa-eye"></i> Mark under review</button>

      <button type="button" class="btn btn-primary" onclick="AdminPlatform.updateTicket('${escapeHtml(ticket.id)}', 'resolved')"><i class="fas fa-check"></i> Resolve</button>

      <button type="button" class="btn btn-danger" onclick="AdminPlatform.updateTicket('${escapeHtml(ticket.id)}', 'dismissed')"><i class="fas fa-ban"></i> Dismiss</button>`;



    modal.classList.add('open');

  }



  function closeTicketReview() {

    document.getElementById('ticketReviewModal')?.classList.remove('open');

  }



  function updateTicket(id, status) {

    const reg = REG();

    if (!reg) return;

    const ticket = reg.updateTicketStatus(id, status);

    if (ticket) NOTIF()?.notifyTicketStatus(ticket);

    closeTicketReview();

    if (typeof window.refreshAdminExtendedView === 'function') window.refreshAdminExtendedView();

  }



  const TERMINATE_REASONS = [
    { value: 'Request violates platform labor policy', label: 'Violates platform labor policy', hint: 'Job details break FarmEZ labor or safety rules.' },
    { value: 'Incomplete or misleading job details', label: 'Incomplete or misleading details', hint: 'Missing scope, location, or rate information.' },
    { value: 'Unsafe working conditions described', label: 'Unsafe working conditions', hint: 'Conditions pose risk to workers or compliance.' },
    { value: 'Duplicate or spam request', label: 'Duplicate or spam request', hint: 'Repeated or fraudulent posting.' },
    { value: 'Other', label: 'Other reason', hint: 'Provide a clear explanation below.' },
  ];



  function buildTerminateJobCard(job) {

    if (!job) return '<p style="color:#c0392b;">Job request not found.</p>';

    const meta = (icon, label, value) => `

      <div class="terminate-meta-item">

        <i class="fas ${icon}"></i>

        <div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>

      </div>`;

    return `

      <div class="terminate-job-head">

        <div>

          <span class="terminate-job-id">${escapeHtml(job.id)}</span>

          <h3 class="terminate-job-title">${escapeHtml(job.title)}</h3>

        </div>

        ${pillStatus(job.status)}

      </div>

      <div class="terminate-job-meta">

        ${meta('fa-user', 'Client', job.client)}

        ${meta('fa-building', 'Agency', job.matchedAgency)}

        ${meta('fa-map-marker-alt', 'Location', job.location)}

        ${meta('fa-users', 'Workers needed', job.workersNeeded)}

      </div>`;

  }



  function terminateReasonOptionsHtml() {

    return TERMINATE_REASONS.map((item, i) => `

      <label class="terminate-option">

        <input type="radio" name="terminateReasonPreset" value="${escapeHtml(item.value)}" ${i === 0 ? 'checked' : ''}>

        <span class="terminate-option-body">

          <strong>${escapeHtml(item.label)}</strong>

          <span>${escapeHtml(item.hint)}</span>

        </span>

      </label>`).join('');

  }



  function syncTerminateModalUI() {

    const action = document.querySelector('input[name="terminateAction"]:checked')?.value || 'terminate';

    const reason = document.querySelector('input[name="terminateReasonPreset"]:checked')?.value || '';

    const ack = document.getElementById('terminateAcknowledge')?.checked;

    const customWrap = document.getElementById('terminateCustomWrap');

    const customInput = document.getElementById('terminateReasonCustom');

    const confirmBtn = document.getElementById('terminateConfirmBtn');

    const isOther = reason === 'Other';

    const customValid = !isOther || Boolean(customInput?.value.trim());

    customWrap?.classList.toggle('is-required', isOther);

    if (confirmBtn) {

      confirmBtn.disabled = !ack || !customValid;

      confirmBtn.innerHTML = action === 'cancel'

        ? '<i class="fas fa-times-circle"></i> Confirm cancellation'

        : '<i class="fas fa-ban"></i> Confirm termination';

      confirmBtn.className = `btn terminate-confirm-btn ${action === 'cancel' ? 'btn-warning' : 'btn-danger'}`;

    }

  }



  function resetTerminateForm() {

    const actionTerminate = document.querySelector('input[name="terminateAction"][value="terminate"]');

    if (actionTerminate) actionTerminate.checked = true;

    document.querySelectorAll('input[name="terminateReasonPreset"]').forEach((el, i) => {

      el.checked = i === 0;

    });

    const custom = document.getElementById('terminateReasonCustom');

    if (custom) custom.value = '';

    const ack = document.getElementById('terminateAcknowledge');

    if (ack) ack.checked = false;

    const err = document.getElementById('terminateFormError');

    if (err) err.textContent = '';

    syncTerminateModalUI();

  }



  function bindTerminateModalEvents() {

    const modal = document.getElementById('adminTerminateModal');

    if (!modal || modal.dataset.bound) return;

    modal.dataset.bound = '1';

    modal.querySelectorAll('input[name="terminateAction"], input[name="terminateReasonPreset"]').forEach((el) => {

      el.addEventListener('change', syncTerminateModalUI);

    });

    document.getElementById('terminateAcknowledge')?.addEventListener('change', syncTerminateModalUI);

    document.getElementById('terminateReasonCustom')?.addEventListener('input', syncTerminateModalUI);

  }



  function ensureTerminateModal() {

    let modal = document.getElementById('adminTerminateModal');

    if (modal) return modal;

    modal = document.createElement('div');

    modal.id = 'adminTerminateModal';

    modal.className = 'review-overlay';

    modal.setAttribute('role', 'dialog');

    modal.setAttribute('aria-modal', 'true');

    modal.setAttribute('aria-labelledby', 'terminateModalTitle');

    modal.innerHTML = `

      <div class="review-dialog terminate-dialog">

        <div class="review-header">

          <div>

            <span class="section-label">Admin action</span>

            <h2 id="terminateModalTitle">End job request</h2>

            <p style="color:#6f9a7c;font-size:0.88rem;margin-top:6px;line-height:1.45;">Remove an active or pending job from the platform when it violates policy or must be cancelled.</p>

          </div>

          <button type="button" class="review-close-btn" onclick="AdminPlatform.closeTerminateModal()" aria-label="Close"><i class="fas fa-times"></i></button>

        </div>

        <div class="review-body">

          <div class="terminate-warning">

            <i class="fas fa-exclamation-triangle" aria-hidden="true"></i>

            <div>

              <strong>Platform policy action only</strong>

              <p>Use this for job requests that violate FarmEZ rules. Do not use it to decide Client–Agency partnership disputes. Those parties end arrangements themselves.</p>

            </div>

          </div>

          <div class="terminate-job-card" id="terminateJobCard"></div>

          <div class="terminate-section">

            <span class="terminate-section-label">Choose action</span>

            <div class="terminate-option-list">

              <label class="terminate-option is-danger">

                <input type="radio" name="terminateAction" value="terminate" checked>

                <span class="terminate-option-body">

                  <strong>Terminate for policy violation</strong>

                  <span>Marks the job as terminated and flags it as a platform enforcement action.</span>

                </span>

              </label>

              <label class="terminate-option">

                <input type="radio" name="terminateAction" value="cancel">

                <span class="terminate-option-body">

                  <strong>Cancel request</strong>

                  <span>Closes the job administratively without a policy violation record.</span>

                </span>

              </label>

            </div>

          </div>

          <div class="terminate-section">

            <span class="terminate-section-label">Reason for client &amp; agency</span>

            <p class="terminate-section-hint">Select the primary reason. It appears on both dashboards and in notification messages.</p>

            <div class="terminate-option-list" id="terminateReasonList">${terminateReasonOptionsHtml()}</div>

            <div class="terminate-custom-wrap" id="terminateCustomWrap">

              <label class="terminate-section-label terminate-custom-label" for="terminateReasonCustom" style="margin-top:12px;">Additional details</label>

              <textarea id="terminateReasonCustom" rows="3" placeholder="Optional context for the client and agency — required when choosing Other."></textarea>

            </div>

            <p class="terminate-form-error" id="terminateFormError" role="alert"></p>

          </div>

        </div>

        <div class="review-footer" style="flex-direction:column;align-items:stretch;gap:14px;">

          <label class="terminate-ack">

            <input type="checkbox" id="terminateAcknowledge">

            <span>I understand this will notify the client and matched agency, and the job status will be updated immediately.</span>

          </label>

          <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">

            <button type="button" class="btn btn-danger terminate-confirm-btn" id="terminateConfirmBtn" disabled onclick="AdminPlatform.confirmTerminateJob()"><i class="fas fa-ban"></i> Confirm termination</button>

          </div>

        </div>

      </div>`;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) AdminPlatform.closeTerminateModal(); });

    bindTerminateModalEvents();

    syncTerminateModalUI();

    return modal;

  }



  let pendingTerminateJobId = null;



  function openTerminateModal(jobId) {

    const reg = REG();

    const job = reg?.getJobRequest(jobId);

    pendingTerminateJobId = jobId;

    ensureTerminateModal();

    document.getElementById('terminateJobCard').innerHTML = buildTerminateJobCard(job);

    resetTerminateForm();

    document.getElementById('adminTerminateModal').classList.add('open');

  }



  function closeTerminateModal() {

    document.getElementById('adminTerminateModal')?.classList.remove('open');

    pendingTerminateJobId = null;

  }



  function confirmTerminateJob() {

    const reg = REG();

    if (!reg || !pendingTerminateJobId) return;

    const preset = document.querySelector('input[name="terminateReasonPreset"]:checked')?.value || '';

    const custom = document.getElementById('terminateReasonCustom')?.value?.trim() || '';

    const action = document.querySelector('input[name="terminateAction"]:checked')?.value || 'terminate';

    const ack = document.getElementById('terminateAcknowledge')?.checked;

    const err = document.getElementById('terminateFormError');

    if (!ack) {

      if (err) err.textContent = 'Please confirm that you understand this action notifies both parties.';

      return;

    }

    if (preset === 'Other' && !custom) {

      if (err) err.textContent = 'Please provide details when selecting Other.';

      document.getElementById('terminateReasonCustom')?.focus();

      return;

    }

    if (err) err.textContent = '';

    const reason = preset === 'Other' ? custom : (custom ? `${preset}. ${custom}` : preset);

    reg.adminTerminateJob(pendingTerminateJobId, reason, action);

    closeTerminateModal();

    if (typeof window.refreshAdminExtendedView === 'function') window.refreshAdminExtendedView();

    alert(`Job request ${action === 'cancel' ? 'cancelled' : 'terminated'}. Client and agency have been notified.`);

  }



  function contractPreviewHtml(record) {
    const client = record?.client || record?.clientName || '—';
    const agency = record?.agency || record?.agencyName || '—';
    const job = record?.job || record?.jobTitle || '—';
    const status = record?.status || record?.agreementStatus || 'On file';
    const uploaded = record?.uploaded || record?.uploadedDate || '—';
    const endedBy = record?.terminatedBy ? String(record.terminatedBy) : '';
    return `
      <div class="contract-status-card" style="padding:8px 4px;">
        <p style="font-size:13px;color:#5a7f6a;margin:0 0 16px;">Admin may see partnership <strong>status</strong> only. The full agreement is a private document between the client and the agency.</p>
        <dl style="display:grid;grid-template-columns:160px 1fr;gap:10px 16px;font-size:14px;color:#1c3a2b;">
          <dt style="color:#6f9a7c;">Client</dt><dd>${escapeHtml(client)}</dd>
          <dt style="color:#6f9a7c;">Agency</dt><dd>${escapeHtml(agency)}</dd>
          <dt style="color:#6f9a7c;">Job title</dt><dd>${escapeHtml(job)}</dd>
          <dt style="color:#6f9a7c;">Agreement status</dt><dd><strong>${escapeHtml(String(status))}</strong></dd>
          <dt style="color:#6f9a7c;">Uploaded</dt><dd>${escapeHtml(String(uploaded))}</dd>
          ${endedBy ? `<dt style="color:#6f9a7c;">Ended by</dt><dd>${escapeHtml(endedBy)} (parties ended this themselves)</dd>` : ''}
        </dl>
        <p class="contract-doc-note" style="margin-top:18px;font-size:13px;color:#6f9a7c;"><em>FarmEZ does not store or display contract clauses, rates, or signatures for admin review. Admin does not decide whether a partnership should end.</em></p>
      </div>`;
  }



  function openContractPreview(record) {

    let modal = document.getElementById('contractPreviewModal');

    if (!modal) {

      modal = document.createElement('div');

      modal.id = 'contractPreviewModal';

      modal.className = 'review-overlay';

      modal.innerHTML = `

        <div class="review-dialog" style="max-width:760px;">

          <div class="review-header">

            <div><span class="section-label">Partnership status</span><h2>Agreement status only</h2></div>

            <button type="button" class="review-close-btn" onclick="AdminPlatform.closeContractPreview()" aria-label="Close"><i class="fas fa-times"></i></button>

          </div>

          <div class="review-body" id="contractPreviewBody"></div>

        </div>`;

      document.body.appendChild(modal);

      modal.addEventListener('click', (e) => { if (e.target === modal) AdminPlatform.closeContractPreview(); });

    }

    document.getElementById('contractPreviewBody').innerHTML = contractPreviewHtml(record);

    modal.classList.add('open');

  }



  function closeContractPreview() {

    document.getElementById('contractPreviewModal')?.classList.remove('open');

  }



  function spinRefreshBtn(active) {

    const btn = document.getElementById('adminRefreshBtn');

    if (!btn) return;

    btn.classList.toggle('is-refreshing', !!active);

    btn.disabled = !!active;

  }



  function getAgencyTickets() {

    return REG()?.getTickets('agency') || [];

  }



  function getClientTickets() {

    return REG()?.getTickets('client') || [];

  }



  window.AdminPlatform = {

    getAgencyTickets,

    getClientTickets,

    getAnnouncements: () => NOTIF()?.getAnnouncements() || [],

    setAnnouncements: (list) => { NOTIF()?.saveAnnouncements(list); },

    filterToolbarHtml,

    filterRecords,

    bindFilterBar,

    profileLink,

    profileLinkById,

    pillStatus,

    ticketTypePill,

    escapeHtml,

    openPlatformProfile,

    closePlatformProfile,

    openTicketReview,

    closeTicketReview,

    updateTicket,

    openTerminateModal,

    closeTerminateModal,

    confirmTerminateJob,

    openContractPreview,

    closeContractPreview,

    contractPreviewHtml,

    spinRefreshBtn,

  };

})();


