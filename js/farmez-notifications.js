/**
 * FarmEZ — in-app notifications. New alerts are also written to Firestore
 * so the other person sees them on their own browser.
 */
(function (global) {
  'use strict';

  const STORAGE_NOTIFICATIONS = 'farmez_notifications';
  const STORAGE_ANNOUNCEMENTS = 'farmez_admin_announcements';

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function initAnnouncements() {
    const stored = loadJson(STORAGE_ANNOUNCEMENTS, null);
    if (!Array.isArray(stored)) return [];
    const demoIds = new Set(['ANN-1', 'ANN-2', 'ANN-3', 'ANN-4']);
    return stored.filter((item) => item && !demoIds.has(item.id));
  }

  function getAnnouncements() {
    return loadJson(STORAGE_ANNOUNCEMENTS, initAnnouncements());
  }

  function saveAnnouncements(list) {
    saveJson(STORAGE_ANNOUNCEMENTS, list);
  }

  function getNotifications() {
    return loadJson(STORAGE_NOTIFICATIONS, []);
  }

  function saveNotifications(list) {
    saveJson(STORAGE_NOTIFICATIONS, list.slice(0, 200));
  }

  /** @param {{ recipientType:'client'|'agency'|'all', recipientId?:string|null, category:string, title:string, message:string, refId?:string }} payload */
  function push(payload) {
    const list = getNotifications();
    const note = {
      id: uid('ntf'),
      recipientType: payload.recipientType || 'all',
      recipientId: payload.recipientId || null,
      category: payload.category || 'system',
      title: payload.title || 'Notification',
      message: payload.message || '',
      refId: payload.refId || null,
      read: false,
      createdAt: new Date().toISOString(),
    };
    list.unshift(note);
    saveNotifications(list);
    global.dispatchEvent(new CustomEvent('farmez:notifications-updated'));
    const api = global.farmezAPI;
    if (api && note.recipientId && typeof api.addNotification === 'function') {
      api.addNotification({
        userId: String(note.recipientId),
        recipientType: note.recipientType,
        title: note.title,
        message: note.message,
        category: note.category,
        refId: note.refId || '',
        createdAt: note.createdAt,
      }).catch((e) => console.warn('Notification was saved on this browser only.', e));
    }
    return note;
  }

  function targetToRecipientType(target) {
    const t = String(target || '').toLowerCase();
    if (t.includes('agenc')) return 'agency';
    if (t.includes('client')) return 'client';
    return 'all';
  }

  function publishAnnouncement(ann) {
    const list = getAnnouncements();
    const idx = list.findIndex((a) => a.id === ann.id);
    const record = { ...ann, status: 'published', posted: new Date().toISOString().slice(0, 10) };
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    saveAnnouncements(list);

    const rType = targetToRecipientType(record.target);
    push({
      recipientType: rType,
      recipientId: null,
      category: 'announcement',
      title: record.title,
      message: record.message,
      refId: record.id,
    });
    return record;
  }

  function createAnnouncementDraft(data) {
    const list = getAnnouncements();
    const record = {
      id: uid('ANN'),
      title: data.title,
      message: data.message,
      target: data.target || 'All users',
      posted: '—',
      status: data.publish ? 'published' : 'draft',
    };
    if (data.publish) {
      record.posted = new Date().toISOString().slice(0, 10);
      list.unshift(record);
      saveAnnouncements(list);
      publishAnnouncement(record);
      return record;
    }
    list.unshift(record);
    saveAnnouncements(list);
    return record;
  }

  function syncPublishedAnnouncements(recipientType, recipientId) {
    const announcements = getAnnouncements().filter((a) => a.status === 'published');
    if (!announcements.length) return;
    const existing = getNotifications();
    announcements.forEach((ann) => {
      const rType = targetToRecipientType(ann.target);
      if (!matchesRecipient({ recipientType: rType, recipientId: null }, recipientType, recipientId)) return;
      if (existing.some((n) => n.refId === ann.id && n.category === 'announcement')) return;
      push({
        recipientType: rType,
        recipientId: null,
        category: 'announcement',
        title: ann.title,
        message: ann.message,
        refId: ann.id,
      });
    });
  }

  function syncLegacyAlerts(recipientType, recipientId) {
    const reg = global.FarmEZMockRegistry;
    if (!reg?.getAlertsFor) return;
    const alerts = reg.getAlertsFor(recipientType, recipientId);
    if (!alerts.length) return;
    const existing = getNotifications();
    alerts.forEach((a) => {
      if (existing.some((n) => n.refId === a.id)) return;
      push({
        recipientType,
        recipientId,
        category: 'admin',
        title: 'FarmEZ notice',
        message: a.message,
        refId: a.id,
      });
    });
    reg.markAlertsRead(recipientType, recipientId);
  }

  function resolveClientRecipient() {
    const reg = global.FarmEZMockRegistry;
    let name = 'Ethan Clarke';
    try {
      const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
      name = u.name || u.fullName || name;
    } catch (e) { /* ignore */ }
    return reg?.getClientByName(name) || reg?.getClient('cl1') || { id: 'cl1', name };
  }

  function resolveAgencyRecipient() {
    const reg = global.FarmEZMockRegistry;
    let name = 'GreenHarvest Labor Solutions';
    try {
      const u = JSON.parse(localStorage.getItem('farmez_agency_user') || localStorage.getItem('farmez_user') || '{}');
      name = u.agencyName || u.name || name;
    } catch (e) { /* ignore */ }
    return reg?.getAgencyByName(name) || reg?.getAgency('ag1') || { id: 'ag1', name };
  }

  function matchesRecipient(note, recipientType, recipientId) {
    if (note.recipientType === 'all') return true;
    if (note.recipientType !== recipientType) return false;
    if (!note.recipientId) return true;
    return note.recipientId === recipientId;
  }

  function getForRecipient(recipientType, recipientId) {
    syncPublishedAnnouncements(recipientType, recipientId);
    syncLegacyAlerts(recipientType, recipientId);
    return getNotifications()
      .filter((n) => matchesRecipient(n, recipientType, recipientId))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  function unreadCount(recipientType, recipientId) {
    return getForRecipient(recipientType, recipientId).filter((n) => !n.read).length;
  }

  function markRead(id, recipientType, recipientId) {
    const list = getNotifications();
    const note = list.find((n) => n.id === id && matchesRecipient(n, recipientType, recipientId));
    if (note) note.read = true;
    saveNotifications(list);
    global.dispatchEvent(new CustomEvent('farmez:notifications-updated'));
  }

  function markAllRead(recipientType, recipientId) {
    const list = getNotifications();
    list.forEach((n) => {
      if (matchesRecipient(n, recipientType, recipientId)) n.read = true;
    });
    saveNotifications(list);
    global.dispatchEvent(new CustomEvent('farmez:notifications-updated'));
  }

  function categoryIcon(cat) {
    switch (cat) {
      case 'announcement': return 'fa-bullhorn';
      case 'message': return 'fa-clipboard-list';
      case 'job': return 'fa-clipboard-list';
      case 'match': return 'fa-handshake';
      case 'ticket': return 'fa-ticket-alt';
      case 'admin': return 'fa-user-shield';
      default: return 'fa-bell';
    }
  }

  function isMessageNote(note) {
    if (note?.category === 'message') return true;
    return /^message from\b/i.test(String(note?.title || ''));
  }

  function formatTime(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function mountBell(options) {
    const btn = document.getElementById(options.buttonId || 'notifBellBtn');
    const panel = document.getElementById(options.panelId || 'notifDropdown');
    const badge = document.getElementById(options.badgeId || 'notifBadge');
    const listEl = document.getElementById(options.listId || 'notifList');
    if (!btn || !panel || !listEl) {
      console.warn('[FarmEZNotifications] Bell elements missing — check notifBellBtn, notifDropdown, notifList in the header.');
      return false;
    }
    if (btn.dataset.notifMounted === '1') return true;

    const recipientType = options.recipientType;
    const getRecipientId = options.getRecipientId || (() => null);
    const notificationsEnabled = options.enabled !== false;
    const pendingEmptyMessage = options.pendingEmptyMessage
      || 'No notifications yet. Alerts unlock after your account is verified.';
    btn.dataset.notifMounted = '1';

    function pullShared() {
      const api = global.farmezAPI;
      const rid = getRecipientId();
      if (!api || !rid || typeof api.subscribeNotifications !== 'function') return false;
      api.subscribeNotifications(String(rid), (rows) => {
        const list = getNotifications();
        (rows || []).forEach((row) => {
          if (!row || list.some((n) => n.id === row.id || (n.title === row.title && n.createdAt === row.createdAt))) return;
          list.unshift({
            id: row.id,
            recipientType: row.recipientType || recipientType,
            recipientId: row.userId,
            category: row.category || 'system',
            title: row.title || 'Notification',
            message: row.message || '',
            refId: row.refId || null,
            read: !!row.read,
            createdAt: row.createdAt || new Date().toISOString(),
          });
        });
        saveNotifications(list);
        global.dispatchEvent(new CustomEvent('farmez:notifications-updated'));
      });
      return true;
    }
    if (!pullShared()) {
      let tries = 0;
      const timer = setInterval(() => {
        tries += 1;
        if (pullShared() || tries > 20) clearInterval(timer);
      }, 300);
    }

    function render() {
      if (!notificationsEnabled) {
        if (badge) badge.style.display = 'none';
        listEl.innerHTML = `<div class="notif-empty">${escapeHtml(pendingEmptyMessage)}</div>`;
        return;
      }
      const recipientId = getRecipientId();
      let items = getForRecipient(recipientType, recipientId);
      if (typeof options.includeNote === 'function') items = items.filter(options.includeNote);
      const amount = items.length;
      if (badge) badge.style.display = 'none';
      const countEl = document.getElementById('notifCountLabel') || panel.querySelector('.notif-count');
      if (countEl) countEl.textContent = amount > 0 ? String(amount > 99 ? '99+' : amount) : '';
      if (!items.length) {
        listEl.innerHTML = '<div class="notif-empty">No notifications yet.</div>';
        return;
      }
      listEl.innerHTML = items.slice(0, 30).map((n) => {
        const message = isMessageNote(n);
        const kind = message ? 'message' : (n.category || 'system');
        const icon = message ? 'fa-clipboard-list' : categoryIcon(n.category);
        return `
        <button type="button" class="notif-item${n.read ? '' : ' unread'}" data-notif-id="${escapeHtml(n.id)}">
          <span class="notif-item-icon ${escapeHtml(kind)}"><i class="fas ${icon}"></i></span>
          <span class="notif-item-body">
            <strong>${escapeHtml(n.title)}</strong>
            <span>${escapeHtml(n.message)}</span>
            <time>${formatTime(n.createdAt)}</time>
          </span>
        </button>`;
      }).join('');
      listEl.querySelectorAll('[data-notif-id]').forEach((el) => {
        el.addEventListener('click', () => {
          const note = items.find((n) => n.id === el.dataset.notifId);
          markRead(el.dataset.notifId, recipientType, getRecipientId());
          panel.classList.remove('open');
          btn.setAttribute('aria-expanded', 'false');
          render();
          if (typeof options.onOpen === 'function' && note) {
            options.onOpen(note);
          }
        });
      });
    }

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = !panel.classList.contains('open');
      panel.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) render();
    });

    panel.addEventListener('click', (e) => e.stopPropagation());

    document.getElementById(options.markAllId || 'notifMarkAllBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      markAllRead(recipientType, getRecipientId());
      render();
    });

    document.addEventListener('click', () => {
      panel.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
    });

    global.addEventListener('farmez:notifications-updated', render);
    render();
    return true;
  }

  /** Job / matching notification helpers */
  function notifyJob(recipientType, recipientId, title, message, refId) {
    push({ recipientType, recipientId, category: 'job', title, message, refId });
  }

  function notifyMessage(recipientType, recipientId, title, message, refId) {
    push({ recipientType, recipientId, category: 'message', title, message, refId });
  }

  function notifyMatch(recipientType, recipientId, title, message, refId) {
    push({ recipientType, recipientId, category: 'match', title, message, refId });
  }

  function notifyTicket(recipientType, recipientId, title, message, refId) {
    push({ recipientType, recipientId, category: 'ticket', title, message, refId });
  }

  function notifyTicketStatus(ticket) {
    if (!ticket) return;
    const rType = ticket.reporterType === 'agency' ? 'agency' : 'client';
    notifyTicket(
      rType,
      ticket.reporterId,
      `Ticket ${ticket.id} updated`,
      `Your ${ticket.ticketType.toLowerCase()} is now "${ticket.status}".`,
      ticket.id,
    );
  }

  initAnnouncements();

  global.FarmEZNotifications = {
    getAnnouncements,
    saveAnnouncements,
    createAnnouncementDraft,
    publishAnnouncement,
    push,
    getNotifications,
    notifyJob,
    notifyMessage,
    notifyMatch,
    notifyTicket,
    notifyTicketStatus,
    getForRecipient,
    unreadCount,
    markRead,
    markAllRead,
    mountBell,
    resolveClientRecipient,
    resolveAgencyRecipient,
    targetToRecipientType,
  };
})(typeof window !== 'undefined' ? window : globalThis);
