/**
 * FarmEZ Admin Platform UI — Arrangement Termination & Contract Preview Modals
 * Modular slice extracted from admin/js/platform.js
 */

import { REG, escapeHtml, pillStatus } from './01-filters-helpers.js';

export const TERMINATE_REASONS = [
  { value: 'Request violates platform labor policy', label: 'Violates platform labor policy', hint: 'Job details break FarmEZ labor or safety rules.' },
  { value: 'Incomplete or misleading job details', label: 'Incomplete or misleading details', hint: 'Missing scope, location, or rate information.' },
  { value: 'Unsafe working conditions described', label: 'Unsafe working conditions', hint: 'Conditions pose risk to workers or compliance.' },
  { value: 'Duplicate or spam request', label: 'Duplicate or spam request', hint: 'Repeated or fraudulent posting.' },
  { value: 'Other', label: 'Other reason', hint: 'Provide a clear explanation below.' },
];




export function buildTerminateJobCard(job) {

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




export function terminateReasonOptionsHtml() {

  return TERMINATE_REASONS.map((item, i) => `

    <label class="terminate-option">

      <input type="radio" name="terminateReasonPreset" value="${escapeHtml(item.value)}" ${i === 0 ? 'checked' : ''}>

      <span class="terminate-option-body">

        <strong>${escapeHtml(item.label)}</strong>

        <span>${escapeHtml(item.hint)}</span>

      </span>

    </label>`).join('');

}




export function syncTerminateModalUI() {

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




export function resetTerminateForm() {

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




export function bindTerminateModalEvents() {

  const modal = document.getElementById('adminTerminateModal');

  if (!modal || modal.dataset.bound) return;

  modal.dataset.bound = '1';

  modal.querySelectorAll('input[name="terminateAction"], input[name="terminateReasonPreset"]').forEach((el) => {

    el.addEventListener('change', syncTerminateModalUI);

  });

  document.getElementById('terminateAcknowledge')?.addEventListener('change', syncTerminateModalUI);

  document.getElementById('terminateReasonCustom')?.addEventListener('input', syncTerminateModalUI);

}




export function ensureTerminateModal() {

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




export let pendingTerminateJobId = null;




export function openTerminateModal(jobId) {

  const reg = REG();

  const job = reg?.getJobRequest(jobId);

  pendingTerminateJobId = jobId;

  ensureTerminateModal();

  document.getElementById('terminateJobCard').innerHTML = buildTerminateJobCard(job);

  resetTerminateForm();

  document.getElementById('adminTerminateModal').classList.add('open');

}




export function closeTerminateModal() {

  document.getElementById('adminTerminateModal')?.classList.remove('open');

  pendingTerminateJobId = null;

}




export function confirmTerminateJob() {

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




export function contractPreviewHtml(record) {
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




export function openContractPreview(record) {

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




export function closeContractPreview() {

  document.getElementById('contractPreviewModal')?.classList.remove('open');

}




export function spinRefreshBtn(active) {

  const btn = document.getElementById('adminRefreshBtn');

  if (!btn) return;

  btn.classList.toggle('is-refreshing', !!active);

  btn.disabled = !!active;

}




export function getAgencyTickets() {

  return REG()?.getTickets('agency') || [];

}




export function getClientTickets() {

  return REG()?.getTickets('client') || [];

}
