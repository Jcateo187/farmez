/**
 * Ends FarmEZ sign-in on logout, blocks the browser Back/swipe restore,
 * and expires each account after 30 minutes without activity.
 */
(function (global) {
  'use strict';

  var TIMEOUT_MS = 30 * 60 * 1000;
  var BLOCK_KEY = 'farmez_block_back';
  var AUTH_TOKEN_KEY = 'farmez_auth_token';
  var AUTH_UID_KEY = 'farmez_auth_uid';
  var AUTH_TOKEN_EXP_KEY = 'farmez_auth_token_exp';
  var JWT_RE = /^[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/;
  var SESSION_KEYS = [
    'farmez_role',
    'farmez_user',
    'farmez_logged_in',
    'farmez_user_role',
    'farmez_password',
    'farmez_user_name',
    'farmez_user_email',
    'farmez_agency',
    'farmez_agency_logged_in',
    'farmez_current_agency',
    'farmez_admin_session',
    'farmez_admin_logged_in',
    'farmez_client_session_expires',
    'farmez_agency_session_expires',
    'farmez_admin_session_expires',
    AUTH_TOKEN_KEY,
    AUTH_UID_KEY,
    AUTH_TOKEN_EXP_KEY
  ];

  function storedUid(kind) {
    if (kind === 'agency') {
      var a = readJson('farmez_agency') || readJson('farmez_current_agency');
      return a && a.id ? String(a.id) : '';
    }
    if (kind === 'admin' || kind === 'super_admin') {
      var adm = readAdmin();
      return adm && adm.id ? String(adm.id) : '';
    }
    var u = readJson('farmez_user');
    return u && u.id ? String(u.id) : '';
  }

  function hasValidToken(kind) {
    try {
      var token = localStorage.getItem(AUTH_TOKEN_KEY) || '';
      var exp = Number(localStorage.getItem(AUTH_TOKEN_EXP_KEY) || 0);
      var uid = String(localStorage.getItem(AUTH_UID_KEY) || '');
      if (!token || !JWT_RE.test(token)) return false;
      if (!exp || exp <= Date.now()) return false;
      if (kind) {
        var expectedUid = storedUid(kind);
        if (expectedUid && uid && expectedUid !== uid) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearAuthToken() {
    [AUTH_TOKEN_KEY, AUTH_UID_KEY, AUTH_TOKEN_EXP_KEY].forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
    });
  }

  function expiryKey(kind) {
    if (kind === 'admin' || kind === 'super_admin') return 'farmez_admin_session_expires';
    if (kind === 'agency') return 'farmez_agency_session_expires';
    return 'farmez_client_session_expires';
  }

  function readAdmin() {
    try {
      return JSON.parse(localStorage.getItem('farmez_admin_session') || 'null');
    } catch (e) {
      return null;
    }
  }

  function readJson(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (e) {
      return null;
    }
  }

  function identity(kind) {
    if (kind === 'client') {
      var roleNow = localStorage.getItem('farmez_role');
      if (roleNow === 'agency' || roleNow === 'admin' || roleNow === 'super_admin') return false;
      if (roleNow === 'client' && localStorage.getItem('farmez_logged_in') === 'true') return true;
      var storedUser = readJson('farmez_user');
      if (storedUser && (storedUser.role === 'agency' || storedUser.role === 'admin' || storedUser.role === 'super_admin')) return false;
      return localStorage.getItem('farmez_logged_in') === 'true' || !!storedUser;
    }
    if (kind === 'agency') {
      return localStorage.getItem('farmez_agency_logged_in') === 'true'
        || !!localStorage.getItem('farmez_agency')
        || !!localStorage.getItem('farmez_current_agency');
    }
    var session = readAdmin();
    if (!session || !session.id || !session.role) return false;
    if (kind === 'super_admin') return session.role === 'super_admin';
    return session.role === 'admin' || session.role === 'super_admin';
  }

  function backIsBlocked() {
    try { return sessionStorage.getItem(BLOCK_KEY) === '1'; } catch (e) { return false; }
  }

  function markLoggedOut() {
    try { sessionStorage.setItem(BLOCK_KEY, '1'); } catch (e) { /* ignore */ }
  }

  function clearLoggedOutMark() {
    try { sessionStorage.removeItem(BLOCK_KEY); } catch (e) { /* ignore */ }
  }

  function stamp(kind) {
    var keyKind = kind === 'super_admin' ? 'admin' : kind;
    localStorage.setItem(expiryKey(keyKind), String(Date.now() + TIMEOUT_MS));
    clearLoggedOutMark();
  }

  function isActive(kind) {
    if (!identity(kind)) return false;
    var exp = Number(localStorage.getItem(expiryKey(kind)) || 0);
    if (!exp) return true;
    return exp > Date.now();
  }

  function touch(kind) {
    if (!isActive(kind)) return;
    stamp(kind);
  }

  function clearAll() {
    SESSION_KEYS.forEach(function (key) {
      localStorage.removeItem(key);
    });
    try {
      sessionStorage.removeItem('farmez_just_logged_in_client');
      sessionStorage.removeItem('farmez_just_logged_in_agency');
    } catch (e) { /* ignore */ }
  }

  function appRootPrefix() {
    var p = String((global.location && global.location.pathname) || '').replace(/\\/g, '/');
    return /\/(client|agency|admin|super-admin|tools)\/[^/]*$/i.test(p) ? '../' : '';
  }

  function kindFromUrl(url) {
    var path = (String(url || '') + ' ' + String((global.location && global.location.pathname) || '')).toLowerCase();
    if (path.indexOf('/agency/') !== -1 || path.indexOf('agency') !== -1) return 'agency';
    if (path.indexOf('/super-admin/') !== -1 || path.indexOf('/admin/') !== -1 || path.indexOf('admin') !== -1) return 'admin';
    if (path.indexOf('/client/') !== -1 || path.indexOf('client') !== -1) return 'client';
    return '';
  }

  function rememberRemainingRole() {
    var role = localStorage.getItem('farmez_role');
    var roleStillValid = (role === 'client' && identity('client'))
      || (role === 'agency' && identity('agency'))
      || ((role === 'admin' || role === 'super_admin') && identity('admin'));
    if (roleStillValid) return;
    if (identity('agency')) localStorage.setItem('farmez_role', 'agency');
    else if (identity('client')) localStorage.setItem('farmez_role', 'client');
    else if (identity('admin')) {
      var admin = readAdmin();
      if (admin && admin.role) localStorage.setItem('farmez_role', admin.role);
      else localStorage.removeItem('farmez_role');
    } else {
      localStorage.removeItem('farmez_role');
    }
  }

  function clearKind(kind) {
    var keys = {
      client: ['farmez_logged_in', 'farmez_user_role', 'farmez_user', 'farmez_user_name', 'farmez_user_email', 'farmez_password', 'farmez_client_session_expires'],
      agency: ['farmez_agency', 'farmez_agency_logged_in', 'farmez_current_agency', 'farmez_agency_session_expires'],
      admin: ['farmez_admin_session', 'farmez_admin_logged_in', 'farmez_admin_session_expires']
    }[kind];
    clearAuthToken();
    if (!keys) {
      clearAll();
      return;
    }
    keys.forEach(function (key) { localStorage.removeItem(key); });
    rememberRemainingRole();
  }

  function end(url, reason) {
    if (reason === 'logout' || reason === 'timeout') markLoggedOut();
    var kind = kindFromUrl(url);
    if (kind) clearKind(kind);
    else clearAll();
    var dest = url || (appRootPrefix() + 'index.html');
    if (reason === 'timeout' || reason === 'token_expired') {
      dest += (dest.indexOf('?') === -1 ? '?' : '&') + 'ended=' + encodeURIComponent(reason);
    }
    // Also sign out of Firebase Auth so IndexedDB does not silently resurrect a logged-out account
    if ((reason === 'logout' || reason === 'timeout') && global.farmezAPI && typeof global.farmezAPI.logout === 'function') {
      var moved = false;
      var goNow = function () {
        if (moved) return;
        moved = true;
        global.location.replace(dest);
      };
      try {
        Promise.resolve(global.farmezAPI.logout()).then(goNow, goNow);
      } catch (e) { goNow(); }
      global.setTimeout(goNow, 650);
      return;
    }
    global.location.replace(dest);
  }

  function noteEnded() {
    var ended = '';
    try {
      ended = new URLSearchParams(global.location.search).get('ended') || '';
    } catch (e) {
      ended = '';
    }
    var sub = document.querySelector('.auth-sub');
    var invalidTokenFlag = false;
    try {
      invalidTokenFlag = Boolean(sessionStorage.getItem('farmez_token_invalid_reason'));
      sessionStorage.removeItem('farmez_token_invalid_reason');
    } catch (e) { /* ignore */ }
    if (ended === 'timeout' && sub) {
      sub.textContent = 'Your session timed out after 30 minutes without activity. Sign in again to continue.';
    } else if ((ended === 'token_expired' || invalidTokenFlag) && sub) {
      sub.textContent = 'Your browser session token expired or was missing. Sign in again to load your account data.';
    }
    armBackLock();
  }

  function armBackLock() {
    if (!backIsBlocked() || !global.history || !global.history.pushState) return;
    var i;
    for (i = 0; i < 8; i += 1) {
      global.history.pushState({ farmezLock: i + 1 }, '', global.location.href);
    }
    global.addEventListener('popstate', function () {
      if (!backIsBlocked()) return;
      global.history.pushState({ farmezLock: Date.now() }, '', global.location.href);
    });
  }

  function guard(kind, loginUrl) {
    var style = document.createElement('style');
    style.textContent = 'html.farmez-session-hold body{visibility:hidden!important}';
    document.head.appendChild(style);

    function leaveToLogin(reason) {
      document.documentElement.classList.add('farmez-session-hold');
      try {
        if (document.body) document.body.replaceChildren();
      } catch (e) { /* ignore */ }
      if (reason === 'timeout' || reason === 'token_expired') end(loginUrl, reason);
      else global.location.replace(loginUrl);
    }

    function storageReadable() {
      try {
        localStorage.getItem('farmez_role');
        return true;
      } catch (e) {
        return false;
      }
    }

    var hiddenAt = 0;
    var wasAway = false;

    function showPage() {
      clearLoggedOutMark();
      document.documentElement.classList.remove('farmez-session-hold');
    }

    function markAway() {
      wasAway = true;
      hiddenAt = hiddenAt || Date.now();
    }

    function returnedFromAway() {
      if (!wasAway && !hiddenAt) return;
      if (hiddenAt && identity(kind)) {
        var away = Date.now() - hiddenAt;
        var key = expiryKey(kind);
        var exp = Number(localStorage.getItem(key) || 0);
        if (exp && away > 0) localStorage.setItem(key, String(exp + away));
      }
      hiddenAt = 0;
      wasAway = false;
      if (identity(kind)) stamp(kind);
    }

    function waitingForResumeReload() {
      try { return sessionStorage.getItem('farmez_resume_reload') === '1'; } catch (e) { return false; }
    }

    function enforce(fromNavigation) {
      if (!storageReadable()) return;
      if (document.visibilityState === 'hidden') return;
      returnedFromAway();
      if (!identity(kind)) {
        if (!global.__farmezResumeSettled) {
          document.documentElement.classList.add('farmez-session-hold');
          return;
        }
        var tokReason = '';
        try { if (sessionStorage.getItem('farmez_token_invalid_reason')) tokReason = 'token_expired'; } catch (e) { /* ignore */ }
        leaveToLogin(tokReason);
        return;
      }
      // Require a real Firebase Auth JWT token — never let stale localStorage cache bypass login
      if (!hasValidToken(kind)) {
        if (!global.__farmezResumeSettled) {
          document.documentElement.classList.add('farmez-session-hold');
          return;
        }
        leaveToLogin('token_expired');
        return;
      }
      if (fromNavigation || !Number(localStorage.getItem(expiryKey(kind)) || 0)) stamp(kind);
      if (isActive(kind)) {
        if (waitingForResumeReload() && !fromNavigation) return;
        showPage();
        return;
      }
      leaveToLogin('timeout');
    }

    function holdDashboard() {
      try {
        global.history.pushState({ farmezDash: Date.now() }, '', global.location.href);
      } catch (e) { /* ignore */ }
    }

    function settleResume() {
      global.__farmezResumeSettled = true;
      enforce(false);
      if (isActive(kind) && hasValidToken(kind)) {
        holdDashboard();
        holdDashboard();
      }
    }

    global.addEventListener('farmez:auth-token-invalid', function () {
      global.__farmezResumeSettled = true;
      leaveToLogin('token_expired');
    });

    enforce(true);
    if (isActive(kind) && hasValidToken(kind)) {
      holdDashboard();
      holdDashboard();
    } else {
      global.addEventListener('farmez-auth-resume', settleResume);
      global.setTimeout(settleResume, 4000);
    }
    global.addEventListener('pageshow', function () {
      if (!storageReadable() || document.visibilityState === 'hidden') return;
      if (!identity(kind)) return;
      stamp(kind);
      showPage();
    });
    global.addEventListener('pagehide', markAway);
    document.addEventListener('freeze', markAway);
    document.addEventListener('resume', function () {
      if (!storageReadable()) return;
      returnedFromAway();
      if (identity(kind)) showPage();
    });
    global.addEventListener('popstate', function () {
      if (document.visibilityState === 'hidden') return;
      if (!storageReadable()) return;
      if (identity(kind)) {
        stamp(kind);
        showPage();
        holdDashboard();
        return;
      }
      if (!global.__farmezResumeSettled) return;
      leaveToLogin('');
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        markAway();
        return;
      }
      if (!storageReadable()) return;
      returnedFromAway();
      if (identity(kind)) showPage();
    });
    ['click', 'keydown', 'touchstart', 'scroll'].forEach(function (name) {
      global.addEventListener(name, function () { touch(kind); }, { passive: true });
    });
    global.setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      enforce();
    }, 20000);
  }

  global.FarmEZSession = {
    TIMEOUT_MS: TIMEOUT_MS,
    stamp: stamp,
    touch: touch,
    isActive: isActive,
    hasValidToken: hasValidToken,
    clearAuthToken: clearAuthToken,
    clearAll: clearAll,
    end: end,
    guard: guard,
    noteEnded: noteEnded,
    armBackLock: armBackLock
  };
})(window);
