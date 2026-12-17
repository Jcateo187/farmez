/**
 * FarmEZ View — AdminMonitoringView
 *
 * Thin View binder for admin.html connecting AdminMonitoringViewModel
 * reactive state (jobs, flows, DSS matches, KPI counts) to DOM indicators.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
  root.FarmEZMVVM.Views.AdminMonitoringView = api.AdminMonitoringView;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  class AdminMonitoringView {
    constructor(viewModel, doc) {
      this.vm = viewModel;
      this.doc = doc || (typeof document !== 'undefined' ? document : null);
      this._unsubs = [];
    }

    mount() {
      if (!this.vm || !this.doc) return this;
      this.unmount();

      this._unsubs.push(
        this.vm.watch('syncStatus', (status) => {
          if (this.doc.body) {
            this.doc.body.dataset.farmezSync = String(status || 'idle');
          }
        }, { immediate: true })
      );

      this._unsubs.push(
        this.vm.watch('counts', (counts) => {
          if (!counts || !this.doc.body) return;
          this.doc.body.dataset.farmezTotalJobs = String(counts.totalJobs || 0);
          this.doc.body.dataset.farmezTotalFlows = String(counts.totalFlows || 0);
        }, { immediate: true })
      );

      this._unsubs.push(
        this.vm.subscribe((state, _prev, changedKeys) => {
          if (typeof root.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
          root.dispatchEvent(new CustomEvent('farmez:mvvm-admin-updated', {
            detail: { changedKeys, state },
          }));
        })
      );

      return this;
    }

    unmount() {
      while (this._unsubs.length) {
        const stop = this._unsubs.pop();
        try { stop(); } catch (e) { /* ignore */ }
      }
    }
  }

  return { AdminMonitoringView };
});
