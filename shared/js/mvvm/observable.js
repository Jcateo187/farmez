/**
 * FarmEZ MVVM Core — ObservableViewModel & Declarative View Binding Helpers
 *
 * Strict MVVM boundaries:
 *   - Model      (js/models/*)      : Domain entities, validation, and Supabase/Firebase repositories.
 *   - ViewModel  (js/viewmodels/*)  : Reactive UI state + commands (NO direct DOM access).
 *   - View       (js/views/*)       : Thin DOM binders subscribing to ViewModel state changes.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.ObservableViewModel = api.ObservableViewModel;
  root.FarmEZMVVM.createCommand = api.createCommand;
  root.FarmEZMVVM.bindElement = api.bindElement;
  root.FarmEZMVVM.Models = root.FarmEZMVVM.Models || {};
  root.FarmEZMVVM.ViewModels = root.FarmEZMVVM.ViewModels || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  class ObservableViewModel {
    constructor(initialState = {}) {
      this._state = { ...initialState };
      this._listeners = new Set();
      this._keyListeners = new Map();
      this._disposables = [];
    }

    /** Return a shallow immutable snapshot of the current ViewModel state. */
    getState() {
      return { ...this._state };
    }

    /** Read a single state property. */
    get(key) {
      return this._state[key];
    }

    /**
     * Merge a partial state update and notify only subscribers whose watched keys changed.
     * @param {Object|Function} patchOrUpdater
     */
    setState(patchOrUpdater) {
      const patch = typeof patchOrUpdater === 'function'
        ? patchOrUpdater(this.getState())
        : patchOrUpdater;
      if (!patch || typeof patch !== 'object') return;

      const changedKeys = [];
      const prev = { ...this._state };
      Object.keys(patch).forEach((key) => {
        if (!Object.is(this._state[key], patch[key])) {
          this._state[key] = patch[key];
          changedKeys.push(key);
        }
      });
      if (!changedKeys.length) return;

      const next = this.getState();
      this._listeners.forEach((fn) => {
        try { fn(next, prev, changedKeys); } catch (e) { console.error('[MVVM] Subscriber error:', e); }
      });

      changedKeys.forEach((key) => {
        const subs = this._keyListeners.get(key);
        if (!subs) return;
        subs.forEach((fn) => {
          try { fn(next[key], prev[key], next); } catch (e) { console.error(`[MVVM] Key watcher (${key}) error:`, e); }
        });
      });
    }

    /** Subscribe to any state change. Returns an unsubscribe function. */
    subscribe(listener, { immediate = false } = {}) {
      if (typeof listener !== 'function') return () => {};
      this._listeners.add(listener);
      if (immediate) {
        try { listener(this.getState(), this.getState(), Object.keys(this._state)); } catch (e) { console.error(e); }
      }
      return () => { this._listeners.delete(listener); };
    }

    /** Watch a specific state property. Returns an unsubscribe function. */
    watch(key, listener, { immediate = false } = {}) {
      if (!key || typeof listener !== 'function') return () => {};
      if (!this._keyListeners.has(key)) this._keyListeners.set(key, new Set());
      this._keyListeners.get(key).add(listener);
      if (immediate) {
        try { listener(this._state[key], undefined, this.getState()); } catch (e) { console.error(e); }
      }
      return () => {
        const set = this._keyListeners.get(key);
        if (set) set.delete(listener);
      };
    }

    /** Track a cleanup callback (e.g. Realtime unsubscribe) for dispose(). */
    track(disposable) {
      if (typeof disposable === 'function') this._disposables.push(disposable);
      return disposable;
    }

    /** Dispose all tracked subscriptions and listeners. */
    dispose() {
      while (this._disposables.length) {
        const fn = this._disposables.pop();
        try { fn(); } catch (e) { /* ignore */ }
      }
      this._listeners.clear();
      this._keyListeners.clear();
    }
  }

  /**
   * Wrap an async ViewModel action with automatic busy/error state tracking.
   */
  function createCommand(vm, busyKey, actionFn) {
    return async function command(...args) {
      if (vm.get(busyKey)) return null;
      vm.setState({ [busyKey]: true, error: null });
      try {
        return await actionFn(...args);
      } catch (err) {
        const message = (err && err.message) ? err.message : String(err || 'Action failed');
        vm.setState({ error: message });
        throw err;
      } finally {
        vm.setState({ [busyKey]: false });
      }
    };
  }

  /**
   * Bind a DOM element declaratively to a ViewModel key (View helper).
   */
  function bindElement(vm, key, element, renderFn) {
    if (!vm || !element || typeof renderFn !== 'function') return () => {};
    return vm.watch(key, (val, prev, state) => {
      renderFn(element, val, prev, state);
    }, { immediate: true });
  }

  return {
    ObservableViewModel,
    createCommand,
    bindElement,
  };
});
