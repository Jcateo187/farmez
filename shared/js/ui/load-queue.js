/**
 * FarmEZ — 1-by-1 Sequential Panel & Row Load Queue
 *
 * Prevents dashboards from blasting all cloud queries simultaneously.
 * Panels load strictly ONE AT A TIME (concurrency = 1):
 *   - Active panel:  .is-panel-loading  (animated shimmer + emerald arc spinner)
 *   - Waiting panel: .is-panel-waiting  (calm static skeleton + "Waiting" badge)
 *   - Done panel:    .fz-loaded-fade    (live data revealed row-by-row)
 *
 * Also handles cloud quota / offline banners gracefully so skeletons never hang forever.
 */
(function (global) {
  'use strict';

  function resolveEl(target) {
    if (!target) return null;
    if (typeof target === 'string') {
      return document.getElementById(target) || document.querySelector(target);
    }
    return target;
  }

  function setPanelState(targets, state, label) {
    const list = Array.isArray(targets) ? targets : [targets];
    list.forEach((t) => {
      const el = resolveEl(t);
      if (!el) return;
      el.classList.remove('is-panel-waiting', 'is-panel-loading', 'is-panel-done');
      if (state === 'waiting') {
        el.classList.add('is-panel-waiting');
        el.setAttribute('data-queue-label', label || 'Waiting');
        el.setAttribute('aria-busy', 'true');
      } else if (state === 'loading') {
        el.classList.add('is-panel-loading');
        el.setAttribute('data-queue-label', label || 'Loading…');
        el.setAttribute('aria-busy', 'true');
      } else {
        el.classList.add('is-panel-done');
        el.removeAttribute('data-queue-label');
        el.removeAttribute('aria-busy');
      }
    });
  }

  /**
   * Run an ordered list of panel tasks strictly 1-by-1.
   * Each step: { name, panels: [el|selector], run: async () => any, onDone?: (res) => void, onError?: (err) => void }
   */
  async function runSequential(steps, options = {}) {
    const list = Array.isArray(steps) ? steps.filter(Boolean) : [];
    const gapMs = Number.isFinite(options.gapMs) ? options.gapMs : 70;

    // 1. Mark all queued panels as calmly "Waiting" so nothing spins all at once
    list.forEach((step, idx) => {
      if (step.panels) {
        setPanelState(step.panels, idx === 0 ? 'loading' : 'waiting', idx === 0 ? (step.loadingLabel || 'Loading…') : 'Waiting');
      }
    });

    const results = [];
    for (let i = 0; i < list.length; i += 1) {
      const step = list[i];
      if (step.panels) {
        setPanelState(step.panels, 'loading', step.loadingLabel || 'Loading…');
      }
      try {
        const value = await Promise.resolve().then(() => step.run());
        results.push({ name: step.name, ok: true, value });
        if (typeof step.onDone === 'function') {
          try { step.onDone(value); } catch (e) { /* non-blocking UI callback */ }
        }
      } catch (err) {
        results.push({ name: step.name, ok: false, error: err });
        if (typeof step.onError === 'function') {
          try { step.onError(err); } catch (e) { /* non-blocking UI callback */ }
        }
      } finally {
        if (step.panels) {
          setPanelState(step.panels, 'done');
        }
      }
      if (gapMs > 0 && i < list.length - 1) {
        await new Promise((r) => setTimeout(r, gapMs));
      }
    }
    return results;
  }

  /**
   * Stream rendered table rows into a <tbody> 1-by-1 so each row enters smoothly
   * while remaining placeholders sit below without layout jump.
   */
  const _rowTimers = new WeakMap();
  function renderRowsOneByOne(tbodyOrId, rowsHtml, options = {}) {
    const tbody = resolveEl(tbodyOrId);
    if (!tbody) return;
    const prev = _rowTimers.get(tbody);
    if (prev) {
      prev.forEach((id) => clearTimeout(id));
      _rowTimers.delete(tbody);
    }

    const items = Array.isArray(rowsHtml) ? rowsHtml : [];
    const emptyHtml = options.emptyHtml || '';
    if (!items.length) {
      tbody.innerHTML = emptyHtml;
      if (typeof options.onComplete === 'function') options.onComplete();
      return;
    }

    const maxStagger = Number(options.maxStagger) || 10;
    const stepMs = Number(options.stepMs) || 38;
    const colCount = Number(options.cols) || 6;

    // Small initial render or reduced motion -> instant paint
    const reduced = typeof global.matchMedia === 'function'
      && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || stepMs <= 0) {
      tbody.innerHTML = items.join('');
      if (typeof options.onComplete === 'function') options.onComplete();
      return;
    }

    const animateCount = Math.min(items.length, maxStagger);
    const tail = items.slice(animateCount);
    const timers = [];
    tbody.innerHTML = '';

    // Pre-fill remaining skeleton placeholders for the rows about to enter
    const placeholders = [];
    for (let p = 0; p < animateCount; p += 1) {
      const tr = document.createElement('tr');
      tr.className = 'fz-skel-row fz-row-waiting';
      tr.innerHTML = `<td colspan="${colCount}"><span class="fz-skel fz-skel-line ${p % 2 === 0 ? 'w-lg' : 'w-md'}"></span></td>`;
      tbody.appendChild(tr);
      placeholders.push(tr);
    }

    const tmp = document.createElement('tbody');
    for (let i = 0; i < animateCount; i += 1) {
      const tid = setTimeout(() => {
        tmp.innerHTML = items[i];
        const nextRow = tmp.firstElementChild;
        if (nextRow) {
          nextRow.classList.add('fz-row-enter');
          if (placeholders[i] && placeholders[i].parentNode === tbody) {
            tbody.replaceChild(nextRow, placeholders[i]);
          } else {
            tbody.appendChild(nextRow);
          }
        }
        if (i === animateCount - 1) {
          if (tail.length) {
            tbody.insertAdjacentHTML('beforeend', tail.join(''));
          }
          if (typeof options.onComplete === 'function') options.onComplete();
        }
      }, i * stepMs);
      timers.push(tid);
    }
    _rowTimers.set(tbody, timers);
  }

  /**
   * Show a sleek non-blocking frosted-glass banner when Firebase/Supabase quota or offline occurs,
   * with a one-click Retry button that resets both circuit breakers.
   */
  let _bannerShown = false;
  function showCloudNotice(detail = {}) {
    if (_bannerShown) return;
    const host = document.querySelector('.fz-elms-main')
      || document.getElementById('dashboardView')
      || document.querySelector('.dashboard-content')
      || document.querySelector('.content');
    if (!host) return;
    _bannerShown = true;

    const existing = document.getElementById('fzCloudQuotaBanner');
    if (existing) existing.remove();

    const isQuota = /quota|resource_exhausted|429/i.test(String(detail.message || detail.code || ''));
    const title = isQuota
      ? 'Firebase free-tier read quota reached'
      : 'Cloud database temporarily unreachable';
    const body = isQuota
      ? 'Firestore returned 429 (Quota exceeded) while Supabase is paused. Showing cached data — quota resets daily at 4:00 PM PHT, or unpause Supabase to restore full sync.'
      : (detail.message || 'Could not reach Firebase/Supabase right now. Showing available cached data.');

    const banner = document.createElement('div');
    banner.id = 'fzCloudQuotaBanner';
    banner.className = 'fz-cloud-quota-banner fz-loaded-fade';
    banner.setAttribute('role', 'status');
    banner.innerHTML = `
      <div class="fz-cloud-quota-icon"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i></div>
      <div class="fz-cloud-quota-copy">
        <strong>${title}</strong>
        <span>${body}</span>
      </div>
      <div class="fz-cloud-quota-actions">
        <button type="button" class="btn-secondary" id="fzCloudRetryBtn"><i class="fas fa-rotate-right"></i> Retry</button>
        <button type="button" class="fz-rail-action" id="fzCloudDismissBtn" aria-label="Dismiss"><i class="fas fa-times"></i></button>
      </div>
    `;
    host.insertBefore(banner, host.firstChild);

    document.getElementById('fzCloudDismissBtn')?.addEventListener('click', () => {
      banner.remove();
    });
    document.getElementById('fzCloudRetryBtn')?.addEventListener('click', () => {
      try {
        sessionStorage.removeItem('farmez_sb_offline_until');
        localStorage.removeItem('farmez_sb_offline_until');
        sessionStorage.removeItem('farmez_fs_quota_until');
        localStorage.removeItem('farmez_fs_quota_until');
      } catch (e) { /* ignore */ }
      if (typeof global.farmezAPI?.resetCloudCircuits === 'function') {
        global.farmezAPI.resetCloudCircuits();
      }
      const p = (global.FarmEZApp && typeof global.FarmEZApp.clearCache === 'function')
        ? global.FarmEZApp.clearCache().catch(() => {})
        : Promise.resolve();
      p.finally(() => global.location.reload());
    });
  }

  global.addEventListener('farmez:cloud-quota', (ev) => {
    showCloudNotice(ev.detail || {});
  });

  global.FarmEZLoadQueue = Object.freeze({
    setPanelState,
    runSequential,
    renderRowsOneByOne,
    showCloudNotice,
  });
})(typeof window !== 'undefined' ? window : globalThis);
