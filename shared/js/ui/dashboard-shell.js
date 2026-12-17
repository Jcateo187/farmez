/**
 * FarmEZ Shared Dashboard Shell Controller
 * Handles responsive sidebar rail / mobile slide-over drawer, topbar page title,
 * collapsible filter drawers, accessible focus/Escape handling, and calm toasts.
 */
(function (global) {
  'use strict';

  const MOBILE_BP = 1024;
  let initialized = false;
  let sidebarEl = null;
  let backdropEl = null;
  let toggleBtnEl = null;
  let storageKey = 'farmez_sidebar_collapsed';

  function isMobileViewport() {
    return global.innerWidth <= MOBILE_BP;
  }

  function ensureBackdrop() {
    let el = document.getElementById('fzSidebarBackdrop');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fzSidebarBackdrop';
      el.className = 'fz-sidebar-backdrop';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  function syncToggleAria() {
    if (!toggleBtnEl || !sidebarEl) return;
    const expanded = isMobileViewport()
      ? (sidebarEl.classList.contains('mobile-open') || sidebarEl.classList.contains('open'))
      : !sidebarEl.classList.contains('close');
    toggleBtnEl.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }

  function closeMobileDrawer() {
    if (!sidebarEl) return;
    sidebarEl.classList.remove('mobile-open', 'open');
    if (backdropEl) backdropEl.classList.remove('is-open');
    document.body.style.overflow = '';
    syncToggleAria();
  }

  function openMobileDrawer() {
    if (!sidebarEl) return;
    sidebarEl.classList.add('mobile-open', 'open');
    if (backdropEl) backdropEl.classList.add('is-open');
    syncToggleAria();
  }

  function toggleSidebar() {
    if (!sidebarEl) return;
    if (isMobileViewport()) {
      const isOpen = sidebarEl.classList.contains('mobile-open') || sidebarEl.classList.contains('open');
      if (isOpen) closeMobileDrawer();
      else openMobileDrawer();
    } else {
      const collapsed = sidebarEl.classList.toggle('close');
      try { localStorage.setItem(storageKey, collapsed ? '1' : '0'); } catch (e) { /* ignore */ }
      syncToggleAria();
    }
  }

  function setHeaderTitle(title) {
    const titleEl = document.getElementById('fzHeaderTitle');
    if (titleEl && title) {
      titleEl.textContent = String(title).trim();
    }
  }

  function hydrateNavTooltips(sidebar) {
    if (!sidebar) return;
    sidebar.querySelectorAll('.nav-links li a, .sidebar-nav a.nav-single, .sidebar-footer button').forEach((link) => {
      if (link.getAttribute('title')) return;
      const labelNode = link.querySelector('.link_name, .nav-single-label');
      const text = labelNode ? labelNode.textContent.replace(/\s+/g, ' ').trim() : '';
      if (text) link.setAttribute('title', text);
    });
  }

  function syncHeaderFromActiveNav(sidebar) {
    if (!sidebar) return;
    const active = sidebar.querySelector('.nav-links li.active .link_name, .sidebar-nav .nav-link.active');
    if (!active) return;
    const label = active.textContent.replace(/\d+\s*$/, '').replace(/\s+/g, ' ').trim();
    if (label) setHeaderTitle(label);
  }

  function initCollapsibleFilterDrawer() {
    const toggleBtn = document.getElementById('fzMatchFiltersToggle');
    const drawer = document.getElementById('fzMatchFiltersDrawer');
    const countBadge = document.getElementById('fzMatchFiltersCount');
    const clearBtn = document.getElementById('fzMatchFiltersClear');
    if (!toggleBtn || !drawer) return;

    const inputs = Array.from(drawer.querySelectorAll('input, select'));

    function updateCount() {
      const activeCount = inputs.reduce((acc, el) => {
        const val = String(el.value || '').trim();
        return acc + (val !== '' ? 1 : 0);
      }, 0);
      if (countBadge) {
        countBadge.textContent = String(activeCount);
        countBadge.hidden = activeCount === 0;
      }
      if (clearBtn) {
        clearBtn.hidden = activeCount === 0;
      }
    }

    toggleBtn.addEventListener('click', () => {
      const willOpen = drawer.hidden;
      drawer.hidden = !willOpen;
      toggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    inputs.forEach((el) => {
      el.addEventListener('input', updateCount);
      el.addEventListener('change', updateCount);
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        inputs.forEach((el) => {
          el.value = '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
        updateCount();
      });
    }

    updateCount();
  }

  /* Calm non-blocking toast stack */
  function ensureToastStack() {
    let stack = document.getElementById('fzToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'fzToastStack';
      stack.className = 'fz-toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(message, type, duration) {
    if (!message) return;
    const stack = ensureToastStack();
    const item = document.createElement('div');
    const kind = type || 'info';
    const icons = {
      success: 'fa-check-circle',
      warn: 'fa-exclamation-triangle',
      error: 'fa-times-circle',
      info: 'fa-info-circle',
    };
    item.className = `fz-toast is-${kind}`;
    const iconEl = document.createElement('i');
    iconEl.className = `fas ${icons[kind] || icons.info}`;
    iconEl.setAttribute('aria-hidden', 'true');
    const textEl = document.createElement('span');
    textEl.textContent = String(message);
    item.appendChild(iconEl);
    item.appendChild(textEl);
    stack.appendChild(item);

    const ms = Number.isFinite(Number(duration)) ? Number(duration) : 3400;
    global.setTimeout(() => {
      item.classList.add('is-leaving');
      global.setTimeout(() => item.remove(), 220);
    }, ms);
  }

  function init(options) {
    if (initialized) return;
    const opts = options || {};
    sidebarEl = document.getElementById('sidebar');
    if (!sidebarEl) return;
    initialized = true;

    const roleKey = opts.role || document.body.getAttribute('data-portal-role') || 'default';
    storageKey = `farmez_sidebar_collapsed_${roleKey}`;
    backdropEl = ensureBackdrop();
    toggleBtnEl = document.getElementById(opts.toggleId || 'fzMenuToggle')
      || document.getElementById('menuToggle')
      || document.querySelector('.sidebar-toggle');

    // Restore persisted desktop sidebar preference (never lock mobile)
    if (!isMobileViewport() && opts.persistCollapse !== false) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved === '1') sidebarEl.classList.add('close');
        else if (saved === '0') sidebarEl.classList.remove('close');
      } catch (e) { /* ignore */ }
    }

    hydrateNavTooltips(sidebarEl);
    syncHeaderFromActiveNav(sidebarEl);
    syncToggleAria();

    // Only bind directly if button doesn't already have an inline onclick handler
    if (toggleBtnEl && !toggleBtnEl.getAttribute('onclick') && !toggleBtnEl.dataset.fzShellBound) {
      toggleBtnEl.dataset.fzShellBound = '1';
      toggleBtnEl.addEventListener('click', (e) => {
        e.preventDefault();
        toggleSidebar();
      });
    }

    backdropEl.addEventListener('click', closeMobileDrawer);

    // Clicking a nav link closes drawer on mobile and updates header title
    sidebarEl.addEventListener('click', (e) => {
      const navLink = e.target.closest('.nav-links li[data-tab] a, .nav-links li[data-view] a, .sidebar-nav a.nav-link');
      if (!navLink) return;
      const labelNode = navLink.querySelector('.link_name, .nav-single-label');
      const label = labelNode
        ? labelNode.textContent.replace(/\s+/g, ' ').trim()
        : navLink.textContent.replace(/\d+\s*$/, '').replace(/\s+/g, ' ').trim();
      if (label) setHeaderTitle(label);
      if (isMobileViewport()) closeMobileDrawer();
    });

    // Keep header title synced if view changes programmatically
    const observer = new MutationObserver(() => syncHeaderFromActiveNav(sidebarEl));
    observer.observe(sidebarEl, { attributes: true, subtree: true, attributeFilter: ['class'] });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMobileDrawer();
        document.querySelectorAll('.notif-dropdown.open, .user-dropdown.open').forEach((dd) => {
          dd.classList.remove('open');
        });
      }
    });

    global.addEventListener('resize', () => {
      if (!isMobileViewport()) closeMobileDrawer();
      syncToggleAria();
    });

    initCollapsibleFilterDrawer();
  }

  global.FarmEZShell = {
    init,
    toggleSidebar,
    openMobileDrawer,
    closeMobileDrawer,
    setHeaderTitle,
    isMobileViewport,
  };

  global.FarmEZUI = Object.assign(global.FarmEZUI || {}, { toast });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => init());
  } else {
    init();
  }
})(window);
