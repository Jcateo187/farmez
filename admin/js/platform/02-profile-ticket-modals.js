/**
 * FarmEZ Admin Platform UI — Profile Inspection & Support Ticket Modals
 * Modular slice extracted from admin/js/platform.js
 */

import { NOTIF, REG, escapeHtml, pillStatus, ticketTypePill } from './01-filters-helpers.js';

export function profileLinkById(type, recordId, displayName) {

  const name = displayName || '—';

  if (!recordId || name === '—') return '—';

  const safe = escapeHtml(name);

  return `<button type="button" class="profile-link-btn" onclick="AdminPlatform.openPlatformProfile('${type}', '${escapeHtml(recordId)}')">${safe} <i class="fas fa-user"></i></button>`;

}




export function profileLink(type, name, users) {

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




export function ensureProfileModal() {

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




export function buildProfileHtml(type, record, relatedJobs) {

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




export function openPlatformProfile(type, id, fallbackName) {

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




export function closePlatformProfile() {

  document.getElementById('platformProfileModal')?.classList.remove('open');

}




export function ensureTicketReviewModal() {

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




export function openTicketReview(ticketId) {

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




export function closeTicketReview() {

  document.getElementById('ticketReviewModal')?.classList.remove('open');

}




export function updateTicket(id, status) {

  const reg = REG();

  if (!reg) return;

  const ticket = reg.updateTicketStatus(id, status);

  if (ticket) NOTIF()?.notifyTicketStatus(ticket);

  closeTicketReview();

  if (typeof window.refreshAdminExtendedView === 'function') window.refreshAdminExtendedView();

}
