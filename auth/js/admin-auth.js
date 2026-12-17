/**
 * FarmEZ admin / super admin session helpers
 */
const ADMIN_SESSION_KEY = 'farmez_admin_session';

function parseAdminSession() {
  const raw = localStorage.getItem(ADMIN_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.id || !parsed.role) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function persistAdminSession(user, email) {
  const record = {
    id: user.id,
    name: user.name,
    email: email || user.email || '',
    role: user.role
  };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(record));
  localStorage.setItem('farmez_admin_logged_in', 'true');
  if (window.FarmEZSession) FarmEZSession.stamp(record.role === 'super_admin' ? 'super_admin' : 'admin');
  return record;
}

function clearAdminSession() {
  localStorage.removeItem(ADMIN_SESSION_KEY);
  localStorage.removeItem('farmez_admin_logged_in');
}

function farmezStaffRootPrefix() {
  const p = String((window.location && window.location.pathname) || '').replace(/\\/g, '/');
  return /\/(client|agency|admin|super-admin|tools)\/[^/]*$/i.test(p) ? '../' : '';
}

function getAdminLoginUrl(role) {
  return farmezStaffRootPrefix() + (role === 'super_admin' ? 'super-admin/login.html' : 'admin/login.html');
}

function requireAdminAuth(allowedRoles) {
  const roles = allowedRoles || ['admin', 'super_admin'];
  const preferred = (allowedRoles && allowedRoles[0]) || 'admin';
  const session = parseAdminSession();
  const exp = Number(localStorage.getItem('farmez_admin_session_expires') || 0);
  if (session && roles.includes(session.role) && exp && exp <= Date.now()) {
    const loginUrl = getAdminLoginUrl(session.role);
    if (window.FarmEZSession) FarmEZSession.end(loginUrl, 'timeout');
    else {
      clearAdminSession();
      window.location.replace(loginUrl + '?ended=timeout');
    }
    return null;
  }
  if (!session || !roles.includes(session.role)) {
    let suffix = '';
    try { if (sessionStorage.getItem('farmez_token_invalid_reason')) suffix = '?ended=token_expired'; } catch (e) { /* ignore */ }
    window.location.replace(getAdminLoginUrl(preferred) + suffix);
    return null;
  }
  return session;
}

function getAdminDashboardUrl(role) {
  return farmezStaffRootPrefix() + (role === 'super_admin' ? 'super-admin/dashboard.html' : 'admin/dashboard.html');
}

function logoutAdmin(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const session = parseAdminSession();
  const redirect = opts.redirect || getAdminLoginUrl(session && session.role);
  const message = opts.message || 'You will return to the staff login page.';

  function performLogout() {
    if (window.FarmEZSession) {
      FarmEZSession.end(redirect, 'logout');
      return;
    }
    clearAdminSession();
    window.location.replace(redirect);
  }

  if (opts.skipConfirm) {
    performLogout();
    return;
  }

  if (typeof window.Swal !== 'undefined' && window.Swal.fire) {
    window.Swal.fire({
      title: 'Log out?',
      text: message,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#1f7b3e',
      cancelButtonColor: '#6f9a7c',
      confirmButtonText: 'Yes, log out',
      cancelButtonText: 'Cancel',
    }).then((result) => {
      if (result.isConfirmed) performLogout();
    });
    return;
  }

  if (window.confirm(`${message}\n\nContinue?`)) performLogout();
}

function bindAdminLogout(selector, options) {
  const el = document.querySelector(selector);
  if (!el) return;
  el.addEventListener('click', (e) => {
    e.preventDefault();
    logoutAdmin(options);
  });
}

function fillAdminHeader(session) {
  if (!session) return;
  const nameEl = document.getElementById('adminUserName');
  const roleEl = document.getElementById('adminUserRole');
  const avatarEl = document.getElementById('adminUserAvatar');
  const label = session.name || session.email || 'Admin';
  if (nameEl) nameEl.textContent = label;
  if (roleEl) {
    roleEl.textContent = session.role === 'super_admin' ? 'Super Admin' : 'Administrator';
  }
  if (avatarEl) {
    const parts = String(label).trim().split(/\s+/);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : String(label).slice(0, 2).toUpperCase();
    avatarEl.textContent = initials;
  }
}
