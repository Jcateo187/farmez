/**
 * FarmEZ Unified Split Auth Controller
 * - Left column: Interactive 3-slide FarmEZ carousel (persists slide index smoothly)
 * - Right column top-right: Client | Agency toggle
 * - Right column bottom: Register <-> Log in in-place switcher (ONLY right form changes)
 */
(function (global) {
  'use strict';

  const SLIDE_KEY = 'farmez_auth_carousel_idx';

  function initCarousel(shell) {
    const carousel = shell.querySelector('[data-auth-carousel]');
    if (!carousel) return;

    const slides = Array.from(carousel.querySelectorAll('.auth-slide'));
    const dots = Array.from(carousel.querySelectorAll('.auth-dot'));
    const prevBtn = carousel.querySelector('[data-carousel-prev]');
    const nextBtn = carousel.querySelector('[data-carousel-next]');
    if (slides.length <= 1) return;

    let index = 0;
    try {
      const saved = Number(sessionStorage.getItem(SLIDE_KEY));
      if (!Number.isNaN(saved) && saved >= 0 && saved < slides.length) index = saved;
    } catch (e) { /* ignore */ }
    let timer = null;

    function go(nextIdx) {
      index = (nextIdx + slides.length) % slides.length;
      try { sessionStorage.setItem(SLIDE_KEY, String(index)); } catch (e) { /* ignore */ }
      slides.forEach((s, i) => {
        const active = i === index;
        s.classList.toggle('is-active', active);
        s.setAttribute('aria-hidden', active ? 'false' : 'true');
      });
      dots.forEach((d, i) => {
        const active = i === index;
        d.classList.toggle('is-active', active);
        d.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    function start() {
      stop();
      timer = setInterval(() => go(index + 1), 4600);
    }

    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
    }

    dots.forEach((dot, i) => {
      dot.addEventListener('click', () => { go(i); start(); });
    });
    if (prevBtn) prevBtn.addEventListener('click', () => { go(index - 1); start(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { go(index + 1); start(); });

    carousel.addEventListener('mouseenter', stop);
    carousel.addEventListener('mouseleave', start);
    carousel.addEventListener('focusin', stop);
    carousel.addEventListener('focusout', start);

    go(index);
    start();
  }

  function init() {
    const shell = document.querySelector('.auth-split-shell');
    if (!shell) return;

    initCarousel(shell);

    const panes = {
      register: document.getElementById('authPaneRegister'),
      login: document.getElementById('authPaneLogin'),
    };
    const roleBtns = Array.from(shell.querySelectorAll('[data-role-switch]'));
    const formCol = shell.querySelector('.auth-form-col');
    const pageRole = shell.getAttribute('data-auth-role') === 'agency' ? 'agency' : 'client';
    let activeRole = pageRole;
    let currentMode = shell.getAttribute('data-default-mode') || 'register';

    function updateLoginCopyForRole(role) {
      const loginPane = panes.login;
      if (!loginPane) return;
      const heading = loginPane.querySelector('.auth-pane-head h2');
      const sub = loginPane.querySelector('.auth-pane-head p');
      const emailInput = loginPane.querySelector('input[type="email"]');
      if (heading) heading.textContent = role === 'agency' ? 'Agency Log In' : 'Client Log In';
      if (sub) {
        sub.textContent = role === 'agency'
          ? 'Sign in to manage client requests and worker crews.'
          : 'Sign in to manage your farm labor requests.';
      }
      if (emailInput) {
        emailInput.placeholder = role === 'agency' ? 'name@agency.com' : 'name@company.com';
      }
    }

    function syncRoleButtons() {
      roleBtns.forEach((btn) => {
        const isOn = btn.getAttribute('data-role-switch') === activeRole;
        btn.classList.toggle('is-active', isOn);
        btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      });
    }

    function setMode(mode, opts) {
      const target = mode === 'login' ? 'login' : 'register';
      currentMode = target;

      // If switching to Register while viewing the other role in Sign In, seamlessly load that role's Register form
      if (target === 'register' && activeRole !== pageRole) {
        if (formCol) formCol.classList.add('is-switching');
        setTimeout(() => {
          global.location.href = `../${activeRole}/register.html`;
        }, 120);
        return;
      }

      Object.keys(panes).forEach((key) => {
        const el = panes[key];
        if (!el) return;
        const active = key === target;
        el.hidden = !active;
        el.classList.toggle('is-active', active);
      });

      const roleLabel = activeRole === 'agency' ? 'Agency' : 'Client';
      document.title = target === 'login'
        ? `FarmEZ | ${roleLabel} Log In`
        : `FarmEZ | ${roleLabel} Registration`;

      if (target === 'login') {
        updateLoginCopyForRole(activeRole);
      }

      if (target === 'register' && global.L) {
        setTimeout(() => {
          try { global.dispatchEvent(new Event('resize')); } catch (e) { /* ignore */ }
        }, 60);
      }

      if (opts && opts.focus === true) {
        const firstInput = panes[target]?.querySelector('input:not([type="hidden"]):not([disabled])');
        if (firstInput) {
          try { firstInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
      }
    }

    function setRole(nextRole) {
      const targetRole = nextRole === 'agency' ? 'agency' : 'client';
      if (targetRole === activeRole) return;
      activeRole = targetRole;
      syncRoleButtons();

      // In Login mode, swap ONLY the right-column login form in-place (zero reload!)
      if (currentMode === 'login') {
        const loginPane = panes.login;
        if (loginPane) {
          loginPane.classList.remove('is-active');
          void loginPane.offsetWidth;
          updateLoginCopyForRole(activeRole);
          loginPane.classList.add('is-active');
        }
        document.title = `FarmEZ | ${activeRole === 'agency' ? 'Agency' : 'Client'} Log In`;
        return;
      }

      // In Register mode, smoothly transition right form column to the chosen role's registration form
      if (targetRole !== pageRole) {
        if (formCol) formCol.classList.add('is-switching');
        setTimeout(() => {
          global.location.href = `../${targetRole}/register.html`;
        }, 120);
      }
    }

    roleBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        setRole(btn.getAttribute('data-role-switch'));
      });
    });

    shell.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-auth-goto]');
      if (!trigger) return;
      e.preventDefault();
      setMode(trigger.getAttribute('data-auth-goto'), { focus: true });
    });

    let initialMode = shell.getAttribute('data-default-mode') || 'register';
    try {
      const q = new URLSearchParams(global.location.search).get('mode');
      if (q === 'login' || q === 'register') initialMode = q;
    } catch (e) { /* ignore */ }

    syncRoleButtons();
    setMode(initialMode, { focus: false });
    global.FarmEZAuthSplit = {
      setMode,
      setRole,
      getRole: () => activeRole,
      getMode: () => currentMode,
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
