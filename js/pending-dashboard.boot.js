/**
 * Pending (unverified) client/agency portal boot.
 * Approved accounts are sent to the verified dashboard.
 */
(function () {
  'use strict';

  var role = document.body.getAttribute('data-pending-role') === 'agency' ? 'agency' : 'client';
  var loginPage = role === 'agency' ? 'Agency_login.html' : 'Client_login.html';
  var verifiedPage = role === 'agency'
    ? 'Agency_Verified_Dashboard.html'
    : 'Client_Verified_Dashboard.html';

  function sessionOpen() {
    return role === 'agency'
      ? (typeof isAgencyLoggedIn === 'function' && isAgencyLoggedIn())
      : (typeof isClientLoggedIn === 'function' && isClientLoggedIn());
  }

  if (!sessionOpen()) {
    try { sessionStorage.setItem('farmez_resume_reload', '1'); } catch (e) { /* ignore */ }
    var pendingLeft = false;
    function leaveOrReloadPending() {
      if (pendingLeft) return;
      pendingLeft = true;
      if (sessionOpen()) {
        window.location.reload();
        return;
      }
      try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }
      window.location.replace(loginPage);
    }
    window.addEventListener('farmez-auth-resume', leaveOrReloadPending);
    window.setTimeout(leaveOrReloadPending, 4500);
    return;
  }
  try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }

  var approved = role === 'agency'
    ? (typeof isAgencyApprovedInStorage === 'function' && isAgencyApprovedInStorage())
    : (typeof isClientApprovedInStorage === 'function' && isClientApprovedInStorage());

  if (approved) {
    window.location.replace(verifiedPage);
    return;
  }

  function storedUser() {
    return role === 'agency'
      ? (typeof parseStoredAgency === 'function' ? parseStoredAgency() : null)
      : (typeof parseStoredClient === 'function' ? parseStoredClient() : null);
  }

  function showPendingPortal(user) {
    var displayName = (user && (user.name || user.agencyName || user.fullName)) || (role === 'agency' ? 'Agency' : 'Client');
    var firstName = String(displayName).split(' ')[0];
    var setText = function (id, val) {
      var el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setText('welcomeName', firstName);
    setText('userName', firstName);
    setText('userAvatar', String(displayName).split(' ').map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase());

    if (window.FarmEZPendingPortal) {
      FarmEZPendingPortal.init({ role: role, isApproved: false });
    }
  }

  function promoteApproved(data) {
    var status = typeof normalizeAccountStatus === 'function'
      ? normalizeAccountStatus(data && data.status, data && data.is_verified)
      : 'pending';
    if (status !== 'approved') return false;
    var key = role === 'agency' ? 'farmez_agency' : 'farmez_user';
    var raw = {};
    try { raw = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { raw = {}; }
    var next = Object.assign({}, raw, { status: 'approved', is_verified: true });
    if (role === 'agency' && typeof persistAgencySession === 'function') persistAgencySession(next, next.email);
    else if (typeof persistClientSession === 'function') persistClientSession(next, next.email);
    window.location.replace(verifiedPage);
    return true;
  }

  var tries = 0;
  var waitForStatus = setInterval(function () {
    var api = window.farmezAPI;
    if (!api || typeof api.checkStatus !== 'function') {
      tries += 1;
      if (tries > 30) {
        clearInterval(waitForStatus);
        showPendingPortal(storedUser());
      }
      return;
    }
    clearInterval(waitForStatus);
    var user = storedUser();
    if (!user || !user.id) {
      showPendingPortal(user);
      return;
    }
    api.checkStatus(user.id, role).then(function (data) {
      if (!promoteApproved(data)) showPendingPortal(user);
    }).catch(function () {
      if (role !== 'client') {
        showPendingPortal(user);
        return;
      }
      api.checkStatus(user.id, 'agency').then(function (data) {
        localStorage.setItem('farmez_role', 'agency');
        var raw = {};
        try { raw = JSON.parse(localStorage.getItem('farmez_user') || '{}'); } catch (e) { raw = {}; }
        var next = Object.assign({}, raw, data || {}, { id: user.id, role: 'agency' });
        if (typeof persistAgencySession === 'function') persistAgencySession(next, next.email);
        window.location.replace(typeof getAgencyDashboardUrl === 'function'
          ? getAgencyDashboardUrl(next.status, next.is_verified)
          : 'Agency_Verified_Dashboard.html');
      }).catch(function () {
        showPendingPortal(user);
      });
    });
  }, 100);

  document.getElementById('pendingLogoutBtn')?.addEventListener('click', function (e) {
    e.preventDefault();
    if (window.FarmEZSession) {
      FarmEZSession.end(loginPage, 'logout');
      return;
    }
    window.location.replace(loginPage);
  });

  document.getElementById('refreshStatusBtn')?.addEventListener('click', function () {
    window.location.reload();
  });
})();
