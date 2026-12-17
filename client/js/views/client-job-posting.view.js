/**
 * FarmEZ View — ClientJobPostingView
 *
 * Thin View binder (DOM only, zero business logic or DB calls):
 *   - Subscribes to ClientJobPostingViewModel reactive state
 *   - Updates button busy states, sync indicator badges, and dispatches
 *     non-intrusive UI events when jobs/matches/errors change.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
  root.FarmEZMVVM.Views.ClientJobPostingView = api.ClientJobPostingView;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  class ClientJobPostingView {
    constructor(viewModel, doc) {
      this.vm = viewModel;
      this.doc = doc || (typeof document !== 'undefined' ? document : null);
      this._unsubs = [];
    }

    mount() {
      if (!this.vm || !this.doc) return this;
      this.unmount();

      // Bind "Send Request" button busy state reactively
      this._unsubs.push(
        this.vm.watch('sendingRequest', (busy) => {
          const btn = this.doc.getElementById('matchedSendRequestBtn');
          if (!btn) return;
          btn.disabled = Boolean(busy);
          btn.setAttribute('aria-busy', busy ? 'true' : 'false');
        })
      );

      // Bind "Post Job" submit button busy state reactively
      this._unsubs.push(
        this.vm.watch('postingJob', (busy) => {
          const btn = this.doc.querySelector('#jobRequestForm button[type="submit"]');
          if (!btn) return;
          btn.disabled = Boolean(busy);
          btn.setAttribute('aria-busy', busy ? 'true' : 'false');
        })
      );

      // Expose sync state as a data attribute on <body> for optional styling/debugging
      this._unsubs.push(
        this.vm.watch('syncStatus', (status) => {
          if (this.doc.body) {
            this.doc.body.dataset.farmezSync = String(status || 'idle');
          }
        }, { immediate: true })
      );

      // Notify listeners whenever reactive jobs or matches change
      this._unsubs.push(
        this.vm.subscribe((state, _prev, changedKeys) => {
          if (typeof root.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
          if (changedKeys.includes('jobs') || changedKeys.includes('matchesByJobId') || changedKeys.includes('flows')) {
            root.dispatchEvent(new CustomEvent('farmez:mvvm-client-updated', {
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

  return { ClientJobPostingView };
});
