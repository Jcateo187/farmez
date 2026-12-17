/**
 * FarmEZ application support: status labels, rejection UI, admin chat
 */
function normalizeAccountStatus(status, isVerified) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'verified' || Number(isVerified) === 1 || isVerified === true) return 'approved';
  if (s === 'application_failed') return 'application_failed';
  if (s === 'needs_resubmission' || s === 'rejected') return 'needs_resubmission';
  return 'pending';
}

function accountStatusLabel(status) {
  const s = normalizeAccountStatus(status, 0);
  const labels = {
    pending: 'Pending Verification',
    approved: 'Approved',
    needs_resubmission: 'Needs Re-submission',
    application_failed: 'Application Failed',
  };
  return labels[s] || 'Pending Verification';
}

function canResubmitStatus(status) {
  return normalizeAccountStatus(status, 0) === 'needs_resubmission';
}

function canChatWithAdmin(status) {
  const s = normalizeAccountStatus(status, 0);
  return s === 'pending' || s === 'needs_resubmission' || s === 'application_failed';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatChatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function renderApplicationChatMessages(messages, viewerRole) {
  const box = document.getElementById('applicationChatMessages');
  if (!box) return;

  if (!messages || messages.length === 0) {
    box.innerHTML = '<div class="chat-empty">No messages yet. Ask the admin why your application was declined.</div>';
    return;
  }

  box.innerHTML = messages.map((m) => {
    const isSelf = m.sender_role === viewerRole;
    const sender = m.sender_role === 'admin' ? 'Admin' : (viewerRole === 'agency' ? 'You (Agency)' : 'You (Client)');
    return `
      <div class="chat-bubble ${isSelf ? 'self' : 'other'}">
        <div class="chat-meta">${escapeHtml(isSelf ? 'You' : sender)} · ${escapeHtml(formatChatTime(m.created_at))}</div>
        <div class="chat-text">${escapeHtml(m.message)}</div>
      </div>`;
  }).join('');
  box.scrollTop = box.scrollHeight;
}

function loadApplicationChat(role, userId) {
  return farmezAPI.getMessages(userId, role)
    .then((messages) => {
      renderApplicationChatMessages(messages, role);
    })
    .catch(() => {});
}

function initApplicationChat(role, userId) {
  const panel = document.getElementById('applicationChatPanel');
  const form = document.getElementById('applicationChatForm');
  if (!panel || !form || form.dataset.chatReady === '1') return;
  form.dataset.chatReady = '1';

  loadApplicationChat(role, userId);
  const poll = setInterval(() => loadApplicationChat(role, userId), 15000);
  window.addEventListener('beforeunload', () => clearInterval(poll));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('applicationChatInput');
    const btn = document.getElementById('applicationChatSendBtn');
    const text = (input?.value || '').trim();
    if (!text) return;

    if (btn) btn.disabled = true;

    farmezAPI.sendMessage({ userId, userRole: role, senderRole: role, message: text })
      .then(() => {
        input.value = '';
        return loadApplicationChat(role, userId);
      })
      .catch((err) => {
        if (typeof Swal !== 'undefined') {
          Swal.fire({ icon: 'error', title: 'Could not send', text: err.message || 'Try again.', confirmButtonColor: '#1f7b3e' });
        } else {
          alert(err.message || 'Could not send message');
        }
      })
      .finally(() => {
        if (btn) btn.disabled = false;
      });
  });
}

function applyApplicationStatusUI(options) {
  const {
    status,
    rejectionReason,
    roleLabel,
    badgeEl,
    welcomeBanner,
    welcomeSubtitle,
    resubmitPanel,
    failedPanel,
    chatPanel,
    resubmitForm,
  } = options;

  const normalized = normalizeAccountStatus(status, 0);
  const reasonHtml = rejectionReason
    ? `<div class="rejection-reason-box"><strong><i class="fas fa-info-circle"></i> Reason for decline:</strong> ${escapeHtml(rejectionReason)}</div>`
    : '';

  if (badgeEl) {
    badgeEl.className = 'pending-badge-large';
    if (normalized === 'needs_resubmission') badgeEl.classList.add('rejected');
    if (normalized === 'application_failed') badgeEl.classList.add('failed');
    if (normalized === 'approved') badgeEl.classList.add('approved');

    const icons = {
      pending: '<i class="fas fa-clock"></i> Pending Verification',
      needs_resubmission: '<i class="fas fa-redo"></i> Needs Re-submission',
      application_failed: '<i class="fas fa-ban"></i> Application Failed',
      approved: '<i class="fas fa-check-circle"></i> Approved',
    };
    badgeEl.innerHTML = icons[normalized] || icons.pending;
  }

  if (welcomeBanner) {
    welcomeBanner.classList.toggle('rejected-banner', normalized === 'needs_resubmission');
    welcomeBanner.classList.toggle('failed-banner', normalized === 'application_failed');
  }

  if (welcomeSubtitle) {
    welcomeSubtitle.classList.remove('rejected-text', 'failed-text');
    if (normalized === 'needs_resubmission') {
      welcomeSubtitle.textContent = `Your ${roleLabel} application needs updated documents. See the decline reason below and re-submit.`;
      welcomeSubtitle.classList.add('rejected-text');
    } else if (normalized === 'application_failed') {
      welcomeSubtitle.textContent = `Your ${roleLabel} application could not be approved after the final review. Contact admin below if you need clarification.`;
      welcomeSubtitle.classList.add('failed-text');
    } else if (normalized === 'pending') {
      welcomeSubtitle.textContent = roleLabel === 'agency'
        ? 'Your agency verification is under review'
        : 'Your client verification is under review';
    }
  }

  if (resubmitPanel) {
    resubmitPanel.classList.toggle('visible', normalized === 'needs_resubmission');
    const reasonSlot = resubmitPanel.querySelector('.rejection-reason-slot');
    if (reasonSlot) reasonSlot.innerHTML = reasonHtml;
  }

  if (failedPanel) {
    failedPanel.classList.toggle('visible', normalized === 'application_failed');
    const reasonSlot = failedPanel.querySelector('.rejection-reason-slot');
    if (reasonSlot) reasonSlot.innerHTML = reasonHtml;
  }

  if (chatPanel) {
    chatPanel.classList.toggle('visible', canChatWithAdmin(normalized));
  }

  if (resubmitForm) {
    resubmitForm.style.display = normalized === 'needs_resubmission' ? '' : 'none';
  }
}

function notifyApplicationDeclined(role, rejectionReason, status) {
  const normalized = normalizeAccountStatus(status, 0);
  const key = `farmez_${role}_decline_notice_${normalized}_${rejectionReason || 'none'}`;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');

  const label = role === 'agency' ? 'agency' : 'client';
  let title = 'Application Update';
  let html = '';

  if (normalized === 'needs_resubmission') {
    title = 'Application Needs Re-submission';
    html = `<p>Your ${label} application was <strong>declined</strong>.</p>`;
    if (rejectionReason) {
      html += `<p><strong>Reason:</strong> ${escapeHtml(rejectionReason)}</p>`;
    }
    html += '<p>Please update your documents and re-submit from your dashboard.</p>';
  } else if (normalized === 'application_failed') {
    title = 'Application Failed';
    html = `<p>Your ${label} application was <strong>declined on the final attempt</strong> and cannot be re-submitted automatically.</p>`;
    if (rejectionReason) {
      html += `<p><strong>Reason:</strong> ${escapeHtml(rejectionReason)}</p>`;
    }
    html += '<p>Use the chat box on your dashboard to ask the admin for more details.</p>';
  } else {
    return;
  }

  if (typeof Swal !== 'undefined') {
    Swal.fire({
      icon: normalized === 'application_failed' ? 'error' : 'warning',
      title,
      html,
      confirmButtonColor: '#1f7b3e',
      confirmButtonText: 'View Dashboard',
    });
  }
}
