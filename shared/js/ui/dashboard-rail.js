/**
 * FarmEZ — STI eLMS-Style Right Utility Panel Rail & Dark-Glass Chart Polish
 *
 * Non-invasively upgrades #dashboardView across Client, Agency, Admin, and
 * Super Admin portals into a 2-column Row/Column Grid Layout:
 *   - Left/Center: Existing dashboard rows & multi-column widgets
 *   - Right Rail:  Calendar, To-Do Action Queue, Announcements, and Upcoming Schedule
 * Each rail panel manages its own independent skeleton/spinner loading state.
 */
(function (global) {
  'use strict';

  const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();
  let mounted = false;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyChartDarkGlassDefaults() {
    if (typeof global.Chart === 'undefined' || !global.Chart.defaults) return;
    try {
      global.Chart.defaults.color = 'rgba(210, 236, 222, 0.8)';
      global.Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';
      if (global.Chart.defaults.scale && global.Chart.defaults.scale.grid) {
        global.Chart.defaults.scale.grid.color = 'rgba(255, 255, 255, 0.08)';
      }
      if (global.Chart.defaults.plugins && global.Chart.defaults.plugins.legend && global.Chart.defaults.plugins.legend.labels) {
        global.Chart.defaults.plugins.legend.labels.color = 'rgba(226, 242, 234, 0.85)';
      }
    } catch (e) { /* ignore chart default override errors */ }
  }

  function getPortalRole() {
    return String(document.body?.getAttribute('data-portal-role') || '').toLowerCase();
  }

  function readNumericText(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    if (el.getAttribute('aria-busy') === 'true' || el.querySelector('.fz-skel')) return null;
    const raw = (el.textContent || '').trim();
    if (!raw || !/^\d+$/.test(raw)) return null;
    return Number(raw);
  }

  function collectEventDates() {
    const set = new Set();
    try {
      const Flow = global.JobRequestFlow;
      const flows = (Flow && typeof Flow.load === 'function') ? (Flow.load() || []) : [];
      flows.forEach((f) => {
        [f?.startDate, f?.endDate].forEach((d) => {
          if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
            set.add(d.slice(0, 10));
          }
        });
      });
    } catch (e) { /* ignore */ }
    try {
      const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
      if (u && u.id) {
        const jobs = JSON.parse(localStorage.getItem(`farmez_client_${u.id}_jobs`) || '[]');
        (Array.isArray(jobs) ? jobs : []).forEach((j) => {
          [j?.startDate, j?.endDate].forEach((d) => {
            if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) set.add(d.slice(0, 10));
          });
        });
      }
    } catch (e) { /* ignore */ }
    return set;
  }

  function renderCalendar() {
    const monthLabel = document.getElementById('fzRailCalMonth');
    const grid = document.getElementById('fzRailCalGrid');
    if (!monthLabel || !grid) return;

    monthLabel.textContent = `${MONTHS[calMonth]} ${calYear}`;
    const today = new Date();
    const todayY = today.getFullYear();
    const todayM = today.getMonth();
    const todayD = today.getDate();
    const eventDates = collectEventDates();

    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();

    const cells = DOW.map((d) => `<span class="fz-cal-dow">${d}</span>`);
    for (let i = firstDay - 1; i >= 0; i -= 1) {
      cells.push(`<span class="fz-cal-day is-out">${prevMonthDays - i}</span>`);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isToday = calYear === todayY && calMonth === todayM && d === todayD;
      const hasEv = eventDates.has(iso);
      cells.push(
        `<span class="fz-cal-day${isToday ? ' is-today' : ''}${hasEv ? ' has-event' : ''}" title="${iso}">${d}</span>`
      );
    }
    const trailing = (7 - ((firstDay + daysInMonth) % 7)) % 7;
    for (let t = 1; t <= trailing; t += 1) {
      cells.push(`<span class="fz-cal-day is-out">${t}</span>`);
    }
    grid.innerHTML = cells.join('');
  }

  function clickNav(selector) {
    const target = document.querySelector(selector);
    if (target) target.click();
  }

  let lastTodoSig = '';
  let todoLoadedOnce = false;
  let lastAnnHtml = '';
  let lastUpHtml = '';

  function setTodoLoading(todoBox, html) {
    // Once real To-do items have rendered, never flash back to a loading spinner
    if (todoLoadedOnce) return;
    const sig = 'loading:' + html;
    if (sig === lastTodoSig) return;
    lastTodoSig = sig;
    todoBox.innerHTML = html;
  }

  function renderRoleTodoAndUpcoming() {
    const todoBox = document.getElementById('fzRailTodoBody');
    const upBox = document.getElementById('fzRailUpcomingBody');
    const annBox = document.getElementById('fzRailAnnouncementsBody');
    if (!todoBox || !upBox || !annBox) return;

    const role = getPortalRole();
    const skel = global.FarmEZSkeleton;

    // 1. To-Do / Action Queue (independent per-panel loading state!)
    if (role === 'client') {
      const total = readNumericText('kpiTotalRequests');
      const active = readNumericText('kpiActiveOngoing');
      const hired = readNumericText('kpiWorkersHired');
      if (total === null) {
        setTodoLoading(todoBox, skel ? skel.panelRingHtml('Syncing tasks…', true) : '');
      } else {
        const items = [];
        let pendingWalkin = [];
        try {
          if (typeof global.FarmEZClientWalkin?.pending === 'function') {
            pendingWalkin = global.FarmEZClientWalkin.pending() || [];
          } else {
            const Flow = global.JobRequestFlow;
            const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
            if (Flow && Flow.FLOW && typeof Flow.getFlowsForClient === 'function') {
              const F = Flow.FLOW;
              const wait = [F.AGENCY_APPROVED, F.OFFER_CONFIRMED, F.WORKERS_CONFIRMED, F.CONTRACT_PENDING, F.REVISION_REQUESTED];
              pendingWalkin = Flow.getFlowsForClient(u.id || null, u.name || u.fullName || '').filter((f) => (
                wait.includes(f.flowStatus) && !f.contract?.fileName
              ));
            }
          }
        } catch (e) { /* ignore */ }
        if (pendingWalkin.length > 0) {
          const latest = pendingWalkin[0];
          items.push({
            icon: 'fa-file-signature',
            variant: 'action-required',
            badge: 'Action Required',
            title: pendingWalkin.length === 1
              ? 'Walk-in contract signing'
              : `${pendingWalkin.length} contracts need signing`,
            sub: `${latest.agencyName || 'Agency'} · ${latest.jobTitle || 'View contract details'}`,
            onClick: () => {
              if (typeof global.FarmEZClientWalkin?.open === 'function') {
                global.FarmEZClientWalkin.open();
              } else {
                clickNav('[data-tab="contracts"] a');
              }
            },
          });
        }
        if (active > 0) {
          items.push({
            icon: 'fa-briefcase',
            title: `${active} active labor request${active === 1 ? '' : 's'}`,
            sub: 'Track agency matches and schedules',
            onClick: () => clickNav('[data-tab="requests"] a, #viewAllLink'),
          });
        }
        if (hired > 0) {
          items.push({
            icon: 'fa-users',
            title: `${hired} assigned worker${hired === 1 ? '' : 's'}`,
            sub: 'Review approved crews & attendance',
            onClick: () => clickNav('[data-tab="crew"] a'),
          });
        }
        items.push({
          icon: 'fa-plus-circle',
          title: 'Post a new farm labor job',
          sub: 'Match with verified Negros agencies',
          onClick: () => document.getElementById('floatingPostBtn')?.click(),
        });
        renderActionItems(todoBox, items);
      }
    } else if (role === 'agency') {
      const pending = readNumericText('kpiPendingRequests');
      const avail = readNumericText('kpiAvailableWorkers');
      const contracts = readNumericText('kpiContractsAction');
      if (avail === null && pending === null) {
        setTodoLoading(todoBox, skel ? skel.panelRingHtml('Syncing queue…', true) : '');
      } else {
        const items = [];
        if (pending) {
          items.push({
            icon: 'fa-inbox',
            title: `${pending} client request${pending === 1 ? '' : 's'} awaiting review`,
            sub: 'Respond promptly to secure farm contracts',
            onClick: () => clickNav('[data-tab="clientRequests"] a'),
          });
        }
        if (contracts) {
          items.push({
            icon: 'fa-file-signature',
            title: `${contracts} contract${contracts === 1 ? '' : 's'} needing action`,
            sub: 'Upload signed scans to unlock deployment',
            onClick: () => clickNav('[data-tab="contracts"] a'),
          });
        }
        items.push({
          icon: 'fa-user-check',
          title: `${avail ?? 0} available worker${avail === 1 ? '' : 's'} in pool`,
          sub: 'Keep crew skills & availability updated',
          onClick: () => clickNav('[data-tab="workerPool"] a'),
        });
        renderActionItems(todoBox, items);
      }
    } else if (role === 'admin') {
      const agPend = readNumericText('dash-agency-pending');
      const clPend = readNumericText('dash-client-pending');
      if (agPend === null && clPend === null) {
        setTodoLoading(todoBox, skel ? skel.panelRingHtml('Loading verification queue…', true) : '');
      } else {
        const items = [
          {
            icon: 'fa-building',
            title: `${agPend ?? 0} pending agenc${agPend === 1 ? 'y' : 'ies'}`,
            sub: 'Review business permits & compliance',
            onClick: () => clickNav('.nav-link[data-view="agency-pending"]'),
          },
          {
            icon: 'fa-user-tie',
            title: `${clPend ?? 0} pending client${clPend === 1 ? '' : 's'}`,
            sub: 'Verify farm owner IDs & profiles',
            onClick: () => clickNav('.nav-link[data-view="client-pending"]'),
          },
          {
            icon: 'fa-clipboard-list',
            title: 'Monitor active job requests',
            sub: 'Inspect live platform deployments',
            onClick: () => clickNav('.nav-link[data-view="job-requests"]'),
          },
        ];
        renderActionItems(todoBox, items);
      }
    } else if (role === 'super_admin') {
      const admins = readNumericText('statAdmins');
      const clients = readNumericText('statClients');
      const agencies = readNumericText('statAgencies');
      if (admins === null && agencies === null) {
        setTodoLoading(todoBox, skel ? skel.panelRingHtml('Loading governance queue…', true) : '');
      } else {
        const items = [
          {
            icon: 'fa-user-shield',
            title: `${admins ?? 0} active administrator${admins === 1 ? '' : 's'}`,
            sub: 'Review admin roles & access templates',
            onClick: () => clickNav('[data-view="admins"] a'),
          },
          {
            icon: 'fa-building',
            title: `${agencies ?? '…'} agencies · ${clients ?? '…'} clients`,
            sub: 'Open Admin verification portal',
            onClick: () => { global.location.href = '../admin/dashboard.html'; },
          },
          {
            icon: 'fa-list-ul',
            title: 'Audit platform activity logs',
            sub: 'Track approvals, resets & system alerts',
            onClick: () => clickNav('[data-view="logs"] a'),
          },
        ];
        renderActionItems(todoBox, items);
      }
    }

    // 2. Announcements Panel
    let announcements = [];
    try {
      announcements = global.FarmEZNotifications?.getAnnouncements?.() || [];
    } catch (e) { /* ignore */ }
    let nextAnnHtml = '';
    if (announcements.length) {
      nextAnnHtml = `<div class="fz-rail-list">${announcements.slice(0, 3).map((a) => `
        <div class="fz-rail-item">
          <i class="fas fa-bullhorn" aria-hidden="true"></i>
          <div><strong>${escapeHtml(a.title || 'Announcement')}</strong><span>${escapeHtml(a.message || a.body || '')}</span></div>
        </div>`).join('')}</div>`;
    } else {
      const sbOff = (() => {
        try { return Number(localStorage.getItem('farmez_sb_offline_until') || 0) > Date.now(); } catch { return false; }
      })();
      nextAnnHtml = `<div class="fz-rail-list">
        <div class="fz-rail-item">
          <i class="fas fa-bolt" aria-hidden="true"></i>
          <div>
            <strong>FarmEZ Cloud Sync Active</strong>
            <span>${sbOff ? 'Using Firebase Firestore live fallback while Supabase is paused.' : 'Connected to Firebase & Supabase cloud services.'}</span>
          </div>
        </div>
      </div>`;
    }
    if (nextAnnHtml !== lastAnnHtml) {
      lastAnnHtml = nextAnnHtml;
      annBox.innerHTML = nextAnnHtml;
    }

    // 3. Upcoming Schedule Panel
    const upcoming = [];
    try {
      const Flow = global.JobRequestFlow;
      const flows = (Flow && typeof Flow.load === 'function') ? (Flow.load() || []) : [];
      flows
        .filter((f) => f && f.startDate)
        .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
        .slice(0, 3)
        .forEach((f) => {
          upcoming.push({
            date: f.startDate,
            title: f.jobTitle || 'Scheduled job',
            sub: `${f.agencyName || f.clientName || 'FarmEZ'} · ${f.location || 'Negros Occidental'}`,
          });
        });
    } catch (e) { /* ignore */ }

    let nextUpHtml = '';
    if (upcoming.length) {
      nextUpHtml = `<div class="fz-rail-list">${upcoming.map((u) => `
        <div class="fz-rail-item">
          <i class="fas fa-calendar-check" aria-hidden="true"></i>
          <div>
            <span class="fz-rail-pill-date">${escapeHtml(u.date)}</span>
            <strong>${escapeHtml(u.title)}</strong>
            <span>${escapeHtml(u.sub)}</span>
          </div>
        </div>`).join('')}</div>`;
    } else {
      const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      nextUpHtml = `<div class="fz-rail-list">
        <div class="fz-rail-item">
          <i class="fas fa-calendar-day" aria-hidden="true"></i>
          <div>
            <span class="fz-rail-pill-date">${escapeHtml(todayLabel)}</span>
            <strong>Schedule is up to date</strong>
            <span>Approved jobs and farm start dates will highlight on your calendar.</span>
          </div>
        </div>
      </div>`;
    }
    if (nextUpHtml !== lastUpHtml) {
      lastUpHtml = nextUpHtml;
      upBox.innerHTML = nextUpHtml;
    }
  }

  function renderActionItems(container, items) {
    const sig = 'items:' + items.map((i) => `${i.variant || ''}|${i.badge || ''}|${i.icon}|${i.title}|${i.sub}`).join('||');
    if (sig === lastTodoSig) return;
    const isFirstReveal = !todoLoadedOnce;
    lastTodoSig = sig;
    todoLoadedOnce = true;

    container.innerHTML = '';
    const list = document.createElement('div');
    list.className = isFirstReveal ? 'fz-rail-list fz-loaded-fade' : 'fz-rail-list';
    items.forEach((item) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = item.variant === 'action-required'
        ? 'fz-rail-item is-action-required'
        : 'fz-rail-item';
      row.style.width = '100%';
      row.style.textAlign = 'left';
      const badgeHtml = item.badge
        ? `<span class="fz-rail-action-badge"><span class="fz-rail-action-dot" aria-hidden="true"></span>${escapeHtml(item.badge)}</span>`
        : '';
      row.innerHTML = `<i class="fas ${item.icon}" aria-hidden="true"></i><div>${badgeHtml}<strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.sub)}</span></div>`;
      if (typeof item.onClick === 'function') row.addEventListener('click', item.onClick);
      list.appendChild(row);
    });
    container.appendChild(list);
  }

  function mountRail() {
    if (mounted) return;
    const dashView = document.getElementById('dashboardView');
    if (!dashView || dashView.querySelector('.fz-elms-shell')) return;
    mounted = true;

    applyChartDarkGlassDefaults();

    const shell = document.createElement('div');
    shell.className = 'fz-elms-shell';
    const mainCol = document.createElement('div');
    mainCol.className = 'fz-elms-main';

    // Move existing overview children cleanly into the main grid column (preserves all listeners & IDs!)
    while (dashView.firstChild) {
      mainCol.appendChild(dashView.firstChild);
    }

    const rail = document.createElement('aside');
    rail.className = 'fz-elms-rail';
    rail.setAttribute('aria-label', 'Workspace quick panels');
    rail.innerHTML = `
      <section class="fz-rail-card" data-skel-panel="calendar">
        <div class="fz-rail-head">
          <span class="fz-rail-title"><i class="fas fa-calendar-alt" aria-hidden="true"></i> Calendar</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="fz-rail-action" id="fzRailCalPrev" aria-label="Previous month"><i class="fas fa-chevron-left"></i></button>
            <button type="button" class="fz-rail-action" id="fzRailCalNext" aria-label="Next month"><i class="fas fa-chevron-right"></i></button>
          </div>
        </div>
        <div class="fz-cal-nav">
          <span class="fz-cal-month" id="fzRailCalMonth"></span>
        </div>
        <div class="fz-cal-grid" id="fzRailCalGrid"></div>
      </section>

      <section class="fz-rail-card" data-skel-panel="todo">
        <div class="fz-rail-head">
          <span class="fz-rail-title"><i class="fas fa-check-circle" aria-hidden="true"></i> To-do</span>
        </div>
        <div id="fzRailTodoBody"></div>
      </section>

      <section class="fz-rail-card" data-skel-panel="announcements">
        <div class="fz-rail-head">
          <span class="fz-rail-title"><i class="fas fa-bullhorn" aria-hidden="true"></i> Announcements</span>
        </div>
        <div id="fzRailAnnouncementsBody"></div>
      </section>

      <section class="fz-rail-card" data-skel-panel="upcoming">
        <div class="fz-rail-head">
          <span class="fz-rail-title"><i class="fas fa-clock" aria-hidden="true"></i> Upcoming</span>
        </div>
        <div id="fzRailUpcomingBody"></div>
      </section>
    `;

    shell.appendChild(mainCol);
    shell.appendChild(rail);
    dashView.appendChild(shell);

    document.getElementById('fzRailCalPrev')?.addEventListener('click', () => {
      calMonth -= 1;
      if (calMonth < 0) { calMonth = 11; calYear -= 1; }
      renderCalendar();
    });
    document.getElementById('fzRailCalNext')?.addEventListener('click', () => {
      calMonth += 1;
      if (calMonth > 11) { calMonth = 0; calYear += 1; }
      renderCalendar();
    });

    renderCalendar();
    renderRoleTodoAndUpcoming();

    // Sync rail reactively as portal streams resolve (and stop spinner cleanly on cloud quota)
    const refresh = () => {
      applyChartDarkGlassDefaults();
      renderCalendar();
      renderRoleTodoAndUpcoming();
    };
    global.addEventListener('farmez:job-flows', refresh);
    global.addEventListener('farmez:admin-users-loaded', refresh);
    global.addEventListener('farmez:app-ready', refresh);
    global.addEventListener('farmez:cloud-quota', () => {
      setTimeout(refresh, 250);
    });

    // Lightweight observer while initial KPIs finish hydrating (auto-stops once settled)
    let ticks = 0;
    const poll = setInterval(() => {
      ticks += 1;
      renderRoleTodoAndUpcoming();
      if (ticks >= 16) clearInterval(poll);
    }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountRail, { once: true });
  } else {
    mountRail();
  }

  global.FarmEZDashboardRail = Object.freeze({
    mount: mountRail,
    refresh: () => { renderCalendar(); renderRoleTodoAndUpcoming(); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
