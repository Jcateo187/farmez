/**
 * FarmEZ Model — Notification Entity & Supabase Repository
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Models = root.FarmEZMVVM.Models || {};
  root.FarmEZMVVM.Models.Notification = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function fromRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      id: String(raw.id || ''),
      userId: String(raw.userId || raw.user_id || ''),
      recipientType: String(raw.recipientType || raw.recipient_type || 'system'),
      title: String(raw.title || 'Notification'),
      message: String(raw.message || ''),
      category: String(raw.category || 'system'),
      refId: String(raw.refId || raw.ref_id || ''),
      read: Boolean(raw.read),
      createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    };
  }

  class NotificationRepository {
    constructor(apiProvider) {
      this._apiProvider = apiProvider || (() => root.farmezAPI);
    }

    async push(payload) {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api || typeof api.addNotification !== 'function' || !payload?.userId) return null;
      return api.addNotification({
        userId: String(payload.userId),
        recipientType: payload.recipientType || '',
        title: String(payload.title || 'Notification'),
        message: String(payload.message || ''),
        category: payload.category || 'job',
        refId: payload.refId ? String(payload.refId) : '',
        createdAt: payload.createdAt || new Date().toISOString(),
      });
    }

    subscribe(userId, callback) {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api || typeof api.subscribeNotifications !== 'function' || !userId) return () => {};
      return api.subscribeNotifications(String(userId), (rows) => {
        callback((rows || []).map(fromRecord).filter(Boolean));
      });
    }
  }

  return {
    fromRecord,
    Repository: NotificationRepository,
  };
});
