/**
 * FarmEZ — Main Application Processor (Central Entry Point)
 *
 * Single central orchestrator shared by every page in FarmEZ:
 *   1. Central route registry (client/, agency/, admin/, super-admin/, auth/, landing/)
 *   2. Root-aware URL resolution (works on both domain roots and hosted subfolders)
 *   3. Signed-in user auto-routing for the landing page
 *   4. Declarative, ordered script & ES-module boot pipelines via `data-app-page="..."`
 *
 * Usage in any HTML page:
 *   <script src="../shared/js/main.js?v=20261207app1" data-app-page="client-dashboard"></script>
 */
(function (global) {
  'use strict';

  const APP_VERSION = '20261230s';
  const ROLE_DIRS = /^\/?(?:.*\/)?(client|agency|admin|super-admin|auth|landing|tools)\/[^/]*$/i;

  /* ------------------------------------------------------------------------
   * 1. Central Route Map & Root-Aware URL Resolver
   * ------------------------------------------------------------------------ */
  const ROUTES = Object.freeze({
    home: 'index.html',
    emailVerified: 'email-verified.html',
    client: Object.freeze({
      login: 'client/login.html',
      register: 'client/register.html',
      pending: 'client/pending.html',
      dashboard: 'client/dashboard.html',
      forgotPassword: 'client/forgot-password.html',
    }),
    agency: Object.freeze({
      login: 'agency/login.html',
      register: 'agency/register.html',
      pending: 'agency/pending.html',
      dashboard: 'agency/dashboard.html',
      forgotPassword: 'agency/forgot-password.html',
    }),
    admin: Object.freeze({
      login: 'admin/login.html',
      dashboard: 'admin/dashboard.html',
    }),
    superAdmin: Object.freeze({
      login: 'super-admin/login.html',
      dashboard: 'super-admin/dashboard.html',
    }),
  });

  function rootPrefix() {
    const p = String((global.location && global.location.pathname) || '').replace(/\\/g, '/');
    return ROLE_DIRS.test(p) ? '../' : '';
  }

  function url(rootRelPath) {
    if (!rootRelPath) return rootPrefix() + ROUTES.home;
    if (/^(https?:)?\/\//i.test(rootRelPath)) return rootRelPath;
    return rootPrefix() + String(rootRelPath).replace(/^\.?\//, '');
  }

  /* ------------------------------------------------------------------------
   * 2. Dashboard URL Resolver & Token-Verified Session Router
   *    (Never auto-redirects off the landing page from localStorage cache alone.)
   * ------------------------------------------------------------------------ */
  function getDashboardUrlForRole(roleInput) {
    function approved(raw) {
      try {
        const row = JSON.parse(raw || '{}');
        return row.status === 'approved'
          || row.status === 'verified'
          || row.is_verified === true
          || Number(row.is_verified) === 1;
      } catch (e) {
        return false;
      }
    }
    const role = roleInput || localStorage.getItem('farmez_role') || '';
    if (role === 'client') {
      return url(approved(localStorage.getItem('farmez_user')) ? ROUTES.client.dashboard : ROUTES.client.pending);
    }
    if (role === 'agency') {
      return url(approved(localStorage.getItem('farmez_agency') || localStorage.getItem('farmez_current_agency'))
        ? ROUTES.agency.dashboard
        : ROUTES.agency.pending);
    }
    if (role === 'super_admin') return url(ROUTES.superAdmin.dashboard);
    if (role === 'admin') return url(ROUTES.admin.dashboard);
    return '';
  }

  function routeSignedInUser(options) {
    // Landing page stays visible by default — never hijack visitors off index.html using stale cache.
    if (!options || options.allowRedirect !== true) return false;
    if ((global.location.search || '').indexOf('preview=1') !== -1) return false;
    const role = localStorage.getItem('farmez_role');
    if (!role) return false;
    const kind = role === 'agency' ? 'agency' : ((role === 'admin' || role === 'super_admin') ? role : 'client');
    if (!global.FarmEZSession || typeof global.FarmEZSession.hasValidToken !== 'function' || !global.FarmEZSession.hasValidToken(kind)) {
      return false;
    }
    const dest = getDashboardUrlForRole(role);
    if (!dest) return false;
    global.location.replace(dest);
    return true;
  }

  /* ------------------------------------------------------------------------
   * 3. Shared Dependency Bundles & Per-Page Boot Pipelines
   * ------------------------------------------------------------------------ */
  const BUNDLES = {
    firebaseBridge: [
      'shared/js/services/firebase-shim.js',
      { src: 'shared/js/services/firebase-api-bridge.js', type: 'module', blocking: false },
    ],
    authOtpEmail: [
      'auth/js/otp-config.js',
      'shared/js/core/farmez-email-config.js',
      'shared/js/core/farmez-email-notifications.js',
      'auth/js/otp-verification.js',
      'auth/js/registration-terms.js',
    ],
    portalCommon: [
      'shared/js/ui/skeleton-loader.js',
      'shared/js/ui/load-queue.js',
      'shared/js/ui/dashboard-rail.js',
      'auth/js/account-status.js',
      'auth/js/application-support.js',
      'shared/js/core/farmez-mock-registry.js',
      'shared/js/core/farmez-notifications.js',
      'shared/js/core/farmez-support-tickets.js',
      { src: 'shared/js/core/job-request-flow.js', type: 'module' },
      'shared/js/core/farmez-analytics-range.js',
    ],
    portalEmailPending: [
      'shared/js/ui/empty-states.js',
      'shared/js/ui/feature-lock.js',
      'shared/js/core/farmez-email-config.js',
      'shared/js/core/farmez-email-notifications.js',
      'auth/js/pending-portal-init.js',
    ],
    mvvmModels: [
      'shared/js/mvvm/observable.js',
      'shared/js/models/job-post.model.js',
      'shared/js/models/job-flow.model.js',
      'shared/js/models/match-result.model.js',
      'shared/js/models/notification.model.js',
    ],
  };

  const PAGES = {
    landing: [
      'auth/js/session-guard.js',
      'auth/js/account-status.js',
      { src: 'shared/js/services/firebase-api-bridge.js', type: 'module', blocking: false },
      'landing/js/landing.js',
    ],

    'client-login': [
      ...BUNDLES.firebaseBridge,
      'auth/js/session-guard.js',
      'auth/js/account-status.js',
      ...BUNDLES.authOtpEmail,
      'auth/js/auth-split-switcher.js',
      'client/js/login.js',
      'client/js/register.js',
    ],
    'client-register': [
      ...BUNDLES.firebaseBridge,
      'auth/js/session-guard.js',
      'auth/js/account-status.js',
      ...BUNDLES.authOtpEmail,
      'auth/js/auth-split-switcher.js',
      'client/js/login.js',
      'client/js/register.js',
    ],
    'client-pending': [
      ...BUNDLES.firebaseBridge,
      'auth/js/account-status.js',
      'auth/js/application-support.js',
      'auth/js/pending-portal-init.js',
      'auth/js/pending-dashboard.boot.js',
    ],
    'client-dashboard': [
      'shared/js/services/firebase-shim.js',
      'shared/js/core/farmez-matching-config.js',
      'shared/js/core/farmez-labor-types.js',
      'shared/js/core/farmez-service-search.js',
      'shared/js/core/farmez-service-autocomplete.js',
      { src: 'shared/js/services/firebase-api-bridge.js', type: 'module', blocking: false },
      ...BUNDLES.portalCommon,
      ...BUNDLES.portalEmailPending,
      ...BUNDLES.mvvmModels,
      'client/js/viewmodels/client-job-posting.vm.js',
      'client/js/viewmodels/client-assigned-workers.vm.js',
      'client/js/views/client-job-posting.view.js',
      'client/js/views/client-assigned-workers.view.js',
      { src: 'client/js/portal.js', type: 'module' },
      'shared/js/core/farmez-place-map.js',
      'shared/js/ui/dashboard-shell.js',
      'client/js/dashboard.boot.js',
    ],

    'agency-login': [
      ...BUNDLES.firebaseBridge,
      'auth/js/session-guard.js',
      'auth/js/account-status.js',
      'shared/js/core/farmez-labor-types.js',
      ...BUNDLES.authOtpEmail,
      'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
      'shared/js/core/farmez-place-map.js',
      'auth/js/auth-split-switcher.js',
      'agency/js/login.js',
      'agency/js/register.js',
    ],
    'agency-register': [
      ...BUNDLES.firebaseBridge,
      'auth/js/session-guard.js',
      'auth/js/account-status.js',
      'shared/js/core/farmez-labor-types.js',
      ...BUNDLES.authOtpEmail,
      'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
      'shared/js/core/farmez-place-map.js',
      'auth/js/auth-split-switcher.js',
      'agency/js/login.js',
      'agency/js/register.js',
    ],
    'agency-pending': [
      ...BUNDLES.firebaseBridge,
      'auth/js/account-status.js',
      'auth/js/application-support.js',
      'auth/js/pending-portal-init.js',
      'auth/js/pending-dashboard.boot.js',
    ],
    'agency-dashboard': [
      'shared/js/services/firebase-shim.js',
      'shared/js/core/farmez-labor-types.js',
      'shared/js/core/farmez-service-autocomplete.js',
      { src: 'shared/js/services/firebase-api-bridge.js', type: 'module', blocking: false },
      ...BUNDLES.portalCommon,
      'agency/js/workforce-seed.js',
      ...BUNDLES.portalEmailPending,
      ...BUNDLES.mvvmModels,
      'agency/js/viewmodels/agency-requests.vm.js',
      'agency/js/viewmodels/agency-track-progress.vm.js',
      'agency/js/views/agency-requests.view.js',
      'agency/js/views/agency-track-progress.view.js',
      { src: 'agency/js/portal.js', type: 'module' },
      'shared/js/ui/dashboard-shell.js',
      'agency/js/dashboard.boot.js',
    ],

    'admin-login': [
      'auth/js/session-guard.js',
      'auth/js/admin-auth.js',
      { src: 'admin/js/login.js', type: 'module' },
    ],
    'admin-dashboard': [
      'shared/js/ui/skeleton-loader.js',
      'shared/js/ui/load-queue.js',
      'shared/js/ui/dashboard-rail.js',
      'https://cdnjs.cloudflare.com/ajax/libs/sweetalert2/11.14.5/sweetalert2.all.min.js',
      'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
      ...BUNDLES.firebaseBridge,
      'auth/js/admin-auth.js',
      'shared/js/core/farmez-mock-registry.js',
      'shared/js/core/farmez-notifications.js',
      { src: 'admin/js/platform.js', type: 'module' },
      'shared/js/core/farmez-labor-types.js',
      'shared/js/core/farmez-service-search.js',
      'admin/js/analytics.js',
      'shared/js/mvvm/observable.js',
      'shared/js/models/job-post.model.js',
      'shared/js/models/job-flow.model.js',
      'shared/js/models/match-result.model.js',
      'admin/js/viewmodels/admin-monitoring.vm.js',
      'admin/js/views/admin-monitoring.view.js',
      { src: 'admin/js/extended-views.js', type: 'module' },
      'shared/js/ui/dashboard-shell.js',
      'admin/js/dashboard.boot.js',
    ],

    'super-admin-login': [
      'auth/js/session-guard.js',
      'auth/js/admin-auth.js',
      { src: 'super-admin/js/login.js', type: 'module' },
    ],
    'super-admin-dashboard': [
      'shared/js/ui/skeleton-loader.js',
      'shared/js/ui/load-queue.js',
      'shared/js/ui/dashboard-rail.js',
      ...BUNDLES.firebaseBridge,
      'auth/js/admin-auth.js',
      'shared/js/core/farmez-mock-registry.js',
      'shared/js/ui/dashboard-shell.js',
      'super-admin/js/portal.js',
      'super-admin/js/dashboard.boot.js',
    ],
  };

  /* ------------------------------------------------------------------------
   * 4. Service Worker Registration & Parallel Preload + Ordered Execution
   * ------------------------------------------------------------------------ */
  const loadedSet = new Set();

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (global.location && global.location.protocol !== 'https:' && global.location.hostname !== 'localhost' && global.location.hostname !== '127.0.0.1') {
      return;
    }
    const swUrl = url('sw.js');
    navigator.serviceWorker.register(swUrl).then((reg) => {
      if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
    }).catch(() => { /* ignore if unsupported */ });
  }

  async function clearCache() {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'FARMEZ_CLEAR_CACHE' });
    }
    if ('caches' in global) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('farmez-')).map((k) => caches.delete(k)));
    }
  }

  function normalizeEntry(entry) {
    if (typeof entry === 'string') return { src: entry, type: 'classic', blocking: true };
    return {
      src: entry.src,
      type: entry.type || 'classic',
      blocking: entry.blocking !== false,
    };
  }

  function resolveAssetSrc(rawSrc) {
    if (/^(https?:)?\/\//i.test(rawSrc)) return rawSrc;
    const base = url(rawSrc);
    return base.indexOf('?') === -1 ? `${base}?v=${APP_VERSION}` : base;
  }

  /**
   * Append a batch of consecutive classic scripts simultaneously with async=false:
   * browsers download the whole batch in parallel and execute in exact insertion order.
   */
  function loadClassicBatch(batch) {
    const parent = document.body || document.head;
    const promises = [];
    batch.forEach((entry) => {
      const fullSrc = resolveAssetSrc(entry.src);
      if (loadedSet.has(fullSrc)) return;
      promises.push(new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        const el = document.createElement('script');
        el.async = false;
        el.src = fullSrc;
        el.onload = () => {
          loadedSet.add(fullSrc);
          finish();
        };
        el.onerror = () => {
          console.error(`FarmEZApp failed to load script: ${fullSrc}`);
          finish();
        };
        parent.appendChild(el);
        global.setTimeout(finish, 8000);
      }));
    });
    return Promise.all(promises);
  }

  function loadModuleScript(entry) {
    const fullSrc = resolveAssetSrc(entry.src);
    if (loadedSet.has(fullSrc)) return Promise.resolve();
    const parent = document.body || document.head;
    const p = new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const el = document.createElement('script');
      el.type = 'module';
      el.async = false;
      el.src = fullSrc;
      el.onload = () => {
        loadedSet.add(fullSrc);
        finish();
      };
      el.onerror = () => {
        console.error(`FarmEZApp failed to load module: ${fullSrc}`);
        finish();
      };
      parent.appendChild(el);
      // Safety cap so a slow/blocked module can never freeze dashboard boot forever
      global.setTimeout(finish, 6000);
    });
    return entry.blocking ? p : Promise.resolve();
  }

  function dismissIdleLoaderSafely() {
    const loader = document.getElementById('pageIdleLoader');
    if (loader) loader.hidden = true;
  }

  async function boot(pageId) {
    registerServiceWorker();
    const pipeline = PAGES[pageId];
    if (!pipeline) {
      console.error(`[FarmEZApp] Unknown page pipeline: "${pageId}"`);
      dismissIdleLoaderSafely();
      return;
    }

    // Hard failsafe: never leave a dashboard frozen behind the splash loader
    const loaderFailsafe = global.setTimeout(dismissIdleLoaderSafely, 4000);

    const normalized = pipeline.map(normalizeEntry);

    // Fire non-blocking background modules (like firebase-api-bridge) immediately in parallel
    normalized.forEach((item) => {
      if (item.type === 'module' && !item.blocking) {
        loadModuleScript(item);
      }
    });

    // Execute blocking classic batches & blocking ES modules in exact dependency order
    let classicBatch = [];
    for (let i = 0; i < normalized.length; i += 1) {
      const item = normalized[i];
      if (item.type === 'module' && !item.blocking) continue;
      if (item.type === 'module') {
        if (classicBatch.length) {
          await loadClassicBatch(classicBatch);
          classicBatch = [];
        }
        await loadModuleScript(item);
      } else {
        classicBatch.push(item);
      }
    }
    if (classicBatch.length) {
      await loadClassicBatch(classicBatch);
    }

    global.clearTimeout(loaderFailsafe);
    // Ensure FarmEZShell initializes even if loaded after DOMContentLoaded
    if (global.FarmEZShell && typeof global.FarmEZShell.init === 'function') {
      global.FarmEZShell.init();
    }
    global.dispatchEvent(new CustomEvent('farmez:app-ready', { detail: { page: pageId } }));
  }

  global.FarmEZApp = Object.freeze({
    VERSION: APP_VERSION,
    ROUTES,
    PAGES,
    rootPrefix,
    url,
    getDashboardUrlForRole,
    routeSignedInUser,
    boot,
    clearCache,
  });

  // Compatibility global used by landing page
  global.farmezRouteSignedInUser = routeSignedInUser;

  // Auto-boot when loaded with data-app-page="..."
  const currentScript = document.currentScript;
  const pageId = currentScript && currentScript.getAttribute('data-app-page');
  if (pageId) {
    // Decouple Firebase/Supabase bridge loading from DOMContentLoaded so cloud connections
    // and early data prefetch start IMMEDIATELY in parallel with HTML/CSS/CDN libraries.
    const earlyPipeline = PAGES[pageId];
    if (Array.isArray(earlyPipeline)) {
      const earlyHead = document.head || document.documentElement;
      earlyPipeline.map(normalizeEntry).forEach((item) => {
        if (item.type === 'module' && !item.blocking && earlyHead) {
          const fullSrc = resolveAssetSrc(item.src);
          if (!loadedSet.has(fullSrc)) {
            loadedSet.add(fullSrc);
            const el = document.createElement('script');
            el.type = 'module';
            el.src = fullSrc;
            earlyHead.appendChild(el);
          }
        }
      });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => boot(pageId), { once: true });
    } else {
      boot(pageId);
    }
  }
})(window);
