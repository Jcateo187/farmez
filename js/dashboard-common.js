/**
 * Shared FarmEZ dashboard UX: SweetAlert locked features + logout
 */
function showLockedFeatureAlert(featureName, accountStatus) {
  const normalized = typeof normalizeAccountStatus === 'function'
    ? normalizeAccountStatus(accountStatus, 0)
    : accountStatus;
  const needsResubmit = normalized === 'needs_resubmission' || accountStatus === 'rejected';
  const failed = normalized === 'application_failed';
  const pending = normalized === 'pending' || !accountStatus;
  const title = failed ? 'Application Failed' : (needsResubmit ? 'Needs Re-submission' : 'Feature Still Locked');
  const html = failed
    ? `<p>Your application has <strong>failed</strong> after the final review. Use the admin chat on your dashboard if you need help with <strong>${featureName}</strong>.</p>`
    : needsResubmit
      ? `<p>Your application was <strong>declined</strong>. Re-submit your documents on the dashboard before using <strong>${featureName}</strong>.</p>`
      : `<p><strong>${featureName}</strong> is locked until an admin verifies your account.</p>`;

  if (typeof Swal !== 'undefined') {
    return Swal.fire({
      icon: failed || needsResubmit ? 'error' : 'info',
      title,
      html,
      confirmButtonColor: '#1f7b3e',
      confirmButtonText: failed || needsResubmit ? 'OK, understood' : 'OK'
    });
  }
  alert(title + (pending ? ' — pending verification.' : ''));
  return Promise.resolve();
}

function requireApprovedAccess(accountStatus, featureName, onAllowed) {
  const normalized = typeof normalizeAccountStatus === 'function'
    ? normalizeAccountStatus(accountStatus, 0)
    : accountStatus;
  if (normalized === 'approved') {
    if (typeof onAllowed === 'function') onAllowed();
    return true;
  }
  showLockedFeatureAlert(featureName, accountStatus);
  return false;
}

function notifyRejectedApplication(role) {
  const key = `farmez_${role}_rejected_notice_shown`;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  const label = role === 'agency' ? 'agency' : 'client';
  if (typeof Swal !== 'undefined') {
    Swal.fire({
      icon: 'error',
      title: 'Application Rejected',
      html: `<p>Your ${label} application has been <strong>rejected</strong> by the admin team.</p>
             <p>Please review the message on your dashboard and re-submit your documents if you would like another review.</p>`,
      confirmButtonColor: '#1f7b3e',
      confirmButtonText: 'View Dashboard'
    });
  }
}

function confirmLogout(options) {
  const { loginUrl, storageKeys = [] } = options;
  const performLogout = () => {
    if (window.FarmEZSession) {
      FarmEZSession.end(loginUrl, 'logout');
      return;
    }
    storageKeys.forEach((k) => localStorage.removeItem(k));
    window.location.replace(loginUrl);
  };

  if (typeof Swal !== 'undefined') {
    Swal.fire({
      title: 'Logout',
      text: 'Are you sure you want to logout?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#1f7b3e',
      cancelButtonColor: '#6c757d',
      confirmButtonText: 'Yes, logout',
      cancelButtonText: 'Cancel'
    }).then((result) => {
      if (result.isConfirmed) performLogout();
    });
    return;
  }
  if (confirm('Are you sure you want to logout?')) performLogout();
}

function bindLogoutButton(buttonId, options) {
  const btn = document.getElementById(buttonId);
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    confirmLogout(options);
  });
}

