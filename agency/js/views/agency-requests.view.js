/**
 * FarmEZ View — AgencyRequestsView
 *
 * Thin View binder (DOM only, zero business logic or DB calls):
 *   - Subscribes to AgencyRequestsViewModel reactive state
 *   - Keeps agency request sync status and live incoming badges updated
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
  root.FarmEZMVVM.Views.AgencyRequestsView = api.AgencyRequestsView;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  class AgencyRequestsView {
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
          this.doc.body.dataset.farmezIncomingRequests = String(counts.incoming || 0);
        }, { immediate: true })
      );

      this._unsubs.push(
        this.vm.subscribe((state, _prev, changedKeys) => {
          if (typeof root.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
          if (changedKeys.includes('flows') || changedKeys.includes('matches') || changedKeys.includes('counts')) {
            root.dispatchEvent(new CustomEvent('farmez:mvvm-agency-updated', {
              detail: { changedKeys, state },
            }));
          }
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

  return { AgencyRequestsView };
});
