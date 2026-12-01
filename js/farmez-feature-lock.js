/**
 * FarmEZ — lock portal features for unverified accounts (dashboard + help stay open).
 */
(function (global) {
  'use strict';

  if (global.Swal && !global.Swal.__farmezPopup) {
    var firePopup = global.Swal.fire.bind(global.Swal);
    global.Swal.fire = function (arg, text, icon) {
      if (arg && typeof arg === 'object') {
        return firePopup(Object.assign({}, arg, { showCloseButton: true, color: '#111111' }));
      }
      return firePopup({
        title: arg,
        text: text,
        icon: icon,
        showCloseButton: true,
        color: '#111111',
      });
    };
    global.Swal.__farmezPopup = true;
  }

  var DEFAULT_UNLOCKED = ['dashboard', 'help'];

  var TAB_LABELS = {
    client: {
      requests: 'Requests',
      crew: 'Matched workers',
      matched: 'Matched Agencies',
      contracts: 'Contracts',
      messages: 'Messages',
      analytics: 'Analytics',
      profile: 'Profile / Verification',
    },
    agency: {
      profile: 'Agency Profile',
      clientRequests: 'Client Requests',
      workerPool: 'Worker Management',
      contracts: 'Contracts',
      messages: 'Messages',
      analytics: 'Analytics',
    },
  };

  function showLockToast(featureName) {
    var msg = featureName
      ? featureName + ' is locked until your account is verified.'
      : 'This feature is locked until your account is verified.';
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'info',
        title: 'Feature Locked',
        text: msg,
        confirmButtonColor: '#1f7b3e',
      });
    }
  }

  function decorateLockedNav(unlockedTabs) {
    document.querySelectorAll('.sidebar .nav-links li[data-tab]').forEach(function (li) {
      var tab = li.getAttribute('data-tab');
      if (!tab || unlockedTabs.indexOf(tab) !== -1) return;
      li.classList.add('nav-item-locked');
      var link = li.querySelector('a');
      if (!link || link.querySelector('.lock-badge')) return;
      var badge = document.createElement('i');
      badge.className = 'fas fa-lock lock-badge';
      badge.setAttribute('aria-hidden', 'true');
      link.appendChild(badge);
    });
  }

  function bindLockedControls(selectors, onLocked) {
    (selectors || []).forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (el) {
        if (!el || el.dataset.lockBound === '1') return;
        el.dataset.lockBound = '1';
        el.classList.add('feature-action-locked');
        el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          onLocked(el);
        }, true);
      });
    });
  }

  function init(options) {
    options = options || {};
    var isApproved = !!options.isApproved;
    var unlockedTabs = options.unlockedTabs || DEFAULT_UNLOCKED;
    var views = options.views || {};
    var showViewFn = options.showViewFn;
    var role = options.role || 'client';
    var tabLabels = options.tabLabels || TAB_LABELS[role] || {};

    if (isApproved) {
      document.body.classList.remove('portal-features-locked');
      return {
        isLocked: false,
        showView: showViewFn,
      };
    }

    document.body.classList.add('portal-features-locked');
    decorateLockedNav(unlockedTabs);

    var lockedView = document.getElementById('featureLockedView');
    var lockedTitle = document.getElementById('lockedFeatureTitle');
    var lockedDesc = document.getElementById('lockedFeatureDesc');

    var pendingPanel = document.getElementById('accountPendingPanel');
    if (pendingPanel) pendingPanel.style.display = 'block';

    var roleEl = document.querySelector('.user-role');
    if (roleEl) {
      roleEl.textContent = role === 'agency' ? 'Pending Verification' : 'Pending Verification';
    }

    function showLockedView(viewId) {
      Object.keys(views).forEach(function (key) {
        if (views[key]) views[key].style.display = 'none';
      });
      if (lockedView) lockedView.style.display = 'block';
      var label = tabLabels[viewId] || viewId;
      if (lockedTitle) lockedTitle.textContent = label;
      if (lockedDesc) {
        lockedDesc.textContent = 'Complete account verification to unlock ' + label + '. Dashboard and Help Center remain available while your application is reviewed.';
      }
      document.querySelectorAll('.nav-links li[data-tab]').forEach(function (li) {
        li.classList.remove('active');
      });
      var activeLi = document.querySelector('.nav-links li[data-tab="' + viewId + '"]');
      if (activeLi) activeLi.classList.add('active');
    }

    function guardedShowView(viewId) {
      if (unlockedTabs.indexOf(viewId) !== -1) {
        if (lockedView) lockedView.style.display = 'none';
        showViewFn(viewId);
        return true;
      }
      showLockedView(viewId);
      return false;
    }

    bindLockedControls(options.lockedActionSelectors, function (el) {
      var label = el.getAttribute('data-lock-label') || 'This action';
      showLockToast(label);
    });

    var searchInput = document.getElementById('globalSearch');
    if (searchInput) {
      searchInput.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        showLockToast('Search across locked features');
      }, true);
      searchInput.addEventListener('input', function (e) {
        e.stopImmediatePropagation();
      }, true);
    }

    return {
      isLocked: true,
      showView: guardedShowView,
      showLockToast: showLockToast,
    };
  }

  global.FarmEZFeatureLock = {
    init: init,
    TAB_LABELS: TAB_LABELS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
