/**
 * FarmEZ — client/agency complaint & help ticket submission (localStorage → admin).
 */
(function (global) {
  'use strict';

  const ISSUE_TYPES_CLIENT = [
    'Job completion issue',
    'Contract issue',
    'Agency/client behavior concern',
    'Payment/agreement concern',
    'Platform guidance',
    'Other',
  ];

  const ISSUE_TYPES_AGENCY = [
    'Payment/agreement concern',
    'Agency/client behavior concern',
    'Contract vault upload issue',
    'Worker deployment issue',
    'Platform guidance',
    'Other',
  ];

  function registry() {
    return global.FarmEZMockRegistry;
  }

  function resolveClientReporter() {
    const reg = registry();
    let name = 'Ethan Clarke';
    let userId = null;
    try {
      const raw = localStorage.getItem('farmez_user');
      if (raw) {
        const u = JSON.parse(raw);
        name = u.name || u.fullName || name;
        userId = u.id || null;
      }
    } catch (e) { /* ignore */ }
    const client = reg?.getClientByName(name) || reg?.getClient('cl1');
    return { id: userId || client?.id || 'cl1', name: client?.name || name };
  }

  function resolveAgencyReporter() {
    const reg = registry();
    let name = 'GreenHarvest Labor Solutions';
    let userId = null;
    try {
      const raw = localStorage.getItem('farmez_agency_user') || localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_user');
      if (raw) {
        const u = JSON.parse(raw);
        name = u.agencyName || u.name || name;
        userId = u.id || null;
      }
    } catch (e) { /* ignore */ }
    return { id: userId || null, name: name || 'Agency' };
  }

  function ensureTicketModal() {
    let modal = document.getElementById('supportTicketModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'supportTicketModal';
    modal.className = 'modal';
    modal.style.display = 'none';
    modal.innerHTML = `
      <div class="modal-content" style="max-width:560px;">
        <h2 style="margin-bottom:16px;color:#0f4b2b;" id="supportTicketModalTitle"><i class="fas fa-life-ring"></i> Submit ticket</h2>
        <form id="supportTicketForm">
          <input type="hidden" id="ticketReporterType">
          <div class="form-group"><label>Ticket type</label>
            <select id="ticketTypeSelect"><option value="Help Ticket">Help Ticket</option><option value="Complaint">Complaint</option></select>
          </div>
          <div class="form-group"><label>Issue category</label><select id="ticketIssueType"></select></div>
          <div class="form-group"><label>Subject</label><input type="text" id="ticketSubject" required placeholder="Brief summary"></div>
          <div class="form-group"><label>Against / About</label><input type="text" id="ticketReportedParty" placeholder="Agency name, client name, or Platform support"></div>
          <div class="form-group"><label>Related job (optional)</label><input type="text" id="ticketRelatedJob" placeholder="e.g. JR-1042 or job title"></div>
          <div class="form-group"><label>Description</label><textarea id="ticketDescription" rows="4" required placeholder="Describe the platform issue…"></textarea></div>
          <p style="font-size:12px;color:#6f9a7c;margin:0 0 12px;">This ticket does not terminate a partnership. Client and Agency end arrangements themselves.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn-outline-profile" id="closeSupportTicketModal">Cancel</button>
            <button type="submit" class="btn-primary-modal"><i class="fas fa-paper-plane"></i> Submit</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeTicketModal(); });
    document.getElementById('closeSupportTicketModal')?.addEventListener('click', closeTicketModal);
    document.getElementById('supportTicketForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      submitTicketForm();
    });
    return modal;
  }

  function openTicketModal(options) {
    const opts = options || {};
    const reporterType = opts.reporterType || 'client';
    ensureTicketModal();
    const modal = document.getElementById('supportTicketModal');
    const issueSel = document.getElementById('ticketIssueType');
    const types = reporterType === 'agency' ? ISSUE_TYPES_AGENCY : ISSUE_TYPES_CLIENT;
    issueSel.innerHTML = types.map((t) => `<option value="${t}">${t}</option>`).join('');

    document.getElementById('ticketReporterType').value = reporterType;
    document.getElementById('ticketTypeSelect').value = opts.ticketType || (opts.issueType ? 'Complaint' : 'Help Ticket');
    document.getElementById('ticketIssueType').value = opts.issueType || types[0];
    document.getElementById('ticketSubject').value = opts.subject || '';
    document.getElementById('ticketReportedParty').value = opts.reportedParty || (opts.complaint ? '' : 'Platform support');
    document.getElementById('ticketRelatedJob').value = opts.relatedJobId || opts.jobTitle || '';
    document.getElementById('ticketDescription').value = opts.description || '';
    document.getElementById('supportTicketModalTitle').innerHTML = opts.titleHtml || '<i class="fas fa-life-ring"></i> Submit ticket';

    modal.style.display = 'flex';
  }

  function closeTicketModal() {
    const modal = document.getElementById('supportTicketModal');
    if (modal) modal.style.display = 'none';
  }

  function submitTicketForm() {
    const reg = registry();
    if (!reg) return;
    const reporterType = document.getElementById('ticketReporterType')?.value || 'client';
    const reporter = reporterType === 'agency' ? resolveAgencyReporter() : resolveClientReporter();
    const reportedParty = document.getElementById('ticketReportedParty')?.value?.trim() || 'Platform support';
    let reportedPartyId = null;
    if (reporterType === 'client') {
      reportedPartyId = reg.getAgencyByName(reportedParty)?.id || null;
    } else {
      reportedPartyId = reg.getClientByName(reportedParty)?.id || null;
    }

    const relatedRaw = document.getElementById('ticketRelatedJob')?.value?.trim() || '';
    let relatedJobId = null;
    if (relatedRaw) {
      const job = reg.getJobRequest(relatedRaw) || reg.getJobRequests().find((j) => j.title.toLowerCase().includes(relatedRaw.toLowerCase()));
      relatedJobId = job?.id || relatedRaw;
    }

    const ticket = reg.submitTicket({
      ticketType: document.getElementById('ticketTypeSelect')?.value,
      reporterType,
      reporterId: reporter.id,
      reportedBy: reporter.name,
      reportedParty,
      reportedPartyId,
      issueType: document.getElementById('ticketIssueType')?.value,
      subject: document.getElementById('ticketSubject')?.value?.trim(),
      description: document.getElementById('ticketDescription')?.value?.trim(),
      relatedJobId,
    });

    closeTicketModal();
    if (global.Swal) {
      Swal.fire('Submitted', `Your ${ticket.ticketType} (${ticket.id}) was sent to FarmEZ admin.`, 'success');
    } else {
      alert(`Ticket ${ticket.id} submitted.`);
    }
  }

  function mountHelpTicketSection(containerId, reporterType) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const label = reporterType === 'agency' ? 'agency' : 'client';
    el.innerHTML = `
      <div class="help-ticket-section">
        <div class="help-ticket-copy">
          <strong><i class="fas fa-ticket-alt"></i> Submit a complaint or help ticket</strong>
          <p>Use tickets for platform problems only. To end a Client–Agency arrangement, open Contract Vault and choose End Arrangement — Admin will not investigate who is at fault.</p>
        </div>
        <button type="button" class="help-ticket-btn" id="openHelpTicketBtn"><i class="fas fa-plus"></i> New ticket</button>
      </div>`;
    document.getElementById('openHelpTicketBtn')?.addEventListener('click', () => {
      openTicketModal({ reporterType, titleHtml: `<i class="fas fa-ticket-alt"></i> New ${label} ticket` });
    });
  }

  function showPlatformAlerts(reporterType, reporterId) {
    const reg = registry();
    if (!reg || !reporterId) return;
    const alerts = reg.getAlertsFor(reporterType, reporterId);
    if (!alerts.length || !global.Swal) return;
    const html = alerts.map((a) => `<p style="text-align:left;margin:8px 0;">${a.message}</p>`).join('');
    Swal.fire({
      title: 'FarmEZ notice',
      html,
      icon: 'info',
      confirmButtonText: 'Acknowledge',
    }).then(() => reg.markAlertsRead(reporterType, reporterId));
  }

  function openReportUserModal(options) {
    openTicketModal({
      ...options,
      ticketType: 'Complaint',
      issueType: options.issueType || 'Agency/client behavior concern',
      titleHtml: '<i class="fas fa-flag"></i> Report user',
      description: options.description || '',
    });
  }

  global.FarmEZSupportTickets = {
    openTicketModal,
    closeTicketModal,
    openReportUserModal,
    mountHelpTicketSection,
    showPlatformAlerts,
    resolveClientReporter,
    resolveAgencyReporter,
  };
})(typeof window !== 'undefined' ? window : globalThis);
