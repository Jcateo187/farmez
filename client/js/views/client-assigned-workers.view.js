/**
 * FarmEZ View — ClientAssignedWorkersView
 *
 * Thin MVVM View layer for the Assigned Workers screen (#crewView):
 *   - Binds search bar & icon UX controls (status pills, Cards/Table toggle,
 *     Group-by-Farm toggle, sort selector, refresh button) to ClientAssignedWorkersViewModel
 *   - Renders the Selected Agency drill-down panel (Job Title + Workers in this Farm)
 *   - Renders the Partner Agency List at the bottom; clicking any agency displays its
 *     Job Titles and Farm Workers.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
  root.FarmEZMVVM.Views.ClientAssignedWorkersView = api.ClientAssignedWorkersView;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function initials(name) {
    const parts = String(name || 'A').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'AG';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function statusPillClass(bucket) {
    if (bucket === 'completed') return 'is-done';
    if (bucket === 'pending') return 'is-pending';
    return '';
  }

  function statusShortText(bucket, entry) {
    if (bucket === 'completed') return 'Completed';
    if (bucket === 'pending') {
      if (entry && !entry.contractSigned) return 'Awaiting Contract';
      return 'Awaiting Crew';
    }
    return 'Active / Deployed';
  }

  function qualificationBadgeHtml(entry) {
    if (entry && entry.contractSigned) {
      const title = entry.contractFileName
        ? `Signed contract on file: ${entry.contractFileName}`
        : 'Contract signed';
      return `<span class="aw-qual-badge is-signed" title="${esc(title)}"><i class="fas fa-file-signature" aria-hidden="true"></i> Contract Signed</span>`;
    }
    return `<span class="aw-qual-badge is-approved" title="Approved by agency"><i class="fas fa-check-circle" aria-hidden="true"></i> Approved by Agency</span>`;
  }

  function nowLocalTimeHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatReadableDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return String(dateKey || 'Today');
    const d = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateKey;
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatListDate(raw) {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10) || '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function workerLogFor(vm, worker, dateKey) {
    const helper = vm && vm.constructor && vm.constructor.getWorkerLogForDate;
    if (typeof helper === 'function') return helper(worker, dateKey);
    return {
      date: dateKey,
      attendance: '',
      clockIn: '',
      clockOut: '',
      progress: Number(worker?.progress) || 0,
      note: '',
      hasEntry: false,
    };
  }

  class ClientAssignedWorkersView {
    constructor(viewModel, options = {}) {
      this.vm = viewModel;
      this.doc = options.doc || (typeof document !== 'undefined' ? document : null);
      this.onRefresh = options.onRefresh || null;
      this.onMessageAgency = options.onMessageAgency || null;
      this.onOpenContracts = options.onOpenContracts || null;
      this.onOpenPostJob = options.onOpenPostJob || null;
      this.onAfterRender = options.onAfterRender || null;
      this.onSaveWorkerDailyLog = options.onSaveWorkerDailyLog || null;
      this.onOpenWorkerDailyLog = options.onOpenWorkerDailyLog || null;
      this._unsubs = [];
      this._bound = false;
      this._lastRenderedHash = '';
    }

    mount() {
      if (!this.vm || !this.doc) return this;
      this._bindControls();
      this.unmountSubscriptions();
      this._unsubs.push(
        this.vm.subscribe(() => this.render(), { immediate: true })
      );
      return this;
    }

    unmountSubscriptions() {
      while (this._unsubs.length) {
        const stop = this._unsubs.pop();
        try { stop(); } catch (e) { /* ignore */ }
      }
    }

    _bindControls() {
      if (this._bound || !this.doc) return;
      const rootEl = this.doc.getElementById('crewView');
      if (!rootEl) return;
      this._bound = true;

      const searchInput = this.doc.getElementById('awSearchInput');
      const searchClear = this.doc.getElementById('awSearchClear');
      const sortSelect = this.doc.getElementById('awSortSelect');
      const refreshBtn = this.doc.getElementById('awRefreshBtn');

      if (searchInput) {
        searchInput.addEventListener('input', (e) => {
          this.vm.setSearchQuery(e.target.value || '');
        });
      }

      if (searchClear) {
        searchClear.addEventListener('click', () => {
          this.vm.setSearchQuery('');
          if (searchInput) {
            searchInput.value = '';
            searchInput.focus();
          }
        });
      }

      if (sortSelect) {
        sortSelect.addEventListener('change', (e) => {
          this.vm.setSortBy(e.target.value || 'recent');
        });
      }

      if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
          const icon = refreshBtn.querySelector('i');
          if (icon) icon.classList.add('fa-spin');
          refreshBtn.disabled = true;
          try {
            if (typeof this.onRefresh === 'function') await this.onRefresh();
          } finally {
            setTimeout(() => {
              if (icon) icon.classList.remove('fa-spin');
              refreshBtn.disabled = false;
            }, 350);
          }
        });
      }

      // Event delegation inside #crewView for chips, toggles, agency clicks, job tabs, and hero actions
      rootEl.addEventListener('click', (e) => {
        const statusBtn = e.target.closest('[data-aw-status]');
        if (statusBtn) {
          this.vm.setStatusFilter(statusBtn.getAttribute('data-aw-status'));
          return;
        }

        const qualBtn = e.target.closest('[data-aw-qual]');
        if (qualBtn && typeof this.vm.setQualificationFilter === 'function') {
          this.vm.setQualificationFilter(qualBtn.getAttribute('data-aw-qual'));
          return;
        }

        const viewBtn = e.target.closest('[data-aw-view]');
        if (viewBtn) {
          this.vm.setViewMode(viewBtn.getAttribute('data-aw-view'));
          return;
        }

        const groupBtn = e.target.closest('[data-aw-group-farm]');
        if (groupBtn) {
          this.vm.toggleGroupByFarm();
          return;
        }

        const dateSortBtn = e.target.closest('[data-aw-toggle-date-sort]');
        if (dateSortBtn) {
          this.vm.toggleDateSort();
          return;
        }

        const jobEntryRow = e.target.closest('[data-aw-select-job-entry]');
        if (jobEntryRow) {
          const agencyKey = jobEntryRow.getAttribute('data-aw-agency-key');
          const jobId = jobEntryRow.getAttribute('data-aw-job-id') || 'all';
          if (typeof this.vm.selectJobEntry === 'function') {
            this.vm.selectJobEntry(agencyKey, jobId);
          } else {
            this.vm.selectAgency(agencyKey);
          }
          const crewEl = this.doc.getElementById('crewView');
          if (crewEl && typeof crewEl.scrollIntoView === 'function') {
            setTimeout(() => crewEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
          }
          return;
        }

        const agencyRow = e.target.closest('[data-aw-select-agency]');
        if (agencyRow) {
          const key = agencyRow.getAttribute('data-aw-select-agency');
          this.vm.selectAgency(key);
          const crewEl = this.doc.getElementById('crewView');
          if (crewEl && typeof crewEl.scrollIntoView === 'function') {
            setTimeout(() => crewEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
          }
          return;
        }

        const closeBtn = e.target.closest('[data-aw-close-agency]');
        if (closeBtn) {
          this.vm.clearSelectedAgency();
          const crewEl = this.doc.getElementById('crewView');
          if (crewEl && typeof crewEl.scrollIntoView === 'function') {
            setTimeout(() => crewEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
          }
          return;
        }

        const jobTab = e.target.closest('[data-aw-select-job]');
        if (jobTab) {
          this.vm.selectJob(jobTab.getAttribute('data-aw-select-job'));
          return;
        }

        const resetBtn = e.target.closest('[data-aw-reset-filters]');
        if (resetBtn) {
          this.vm.resetFilters();
          if (searchInput) searchInput.value = '';
          return;
        }

        const msgBtn = e.target.closest('[data-aw-message-agency]');
        if (msgBtn && typeof this.onMessageAgency === 'function') {
          this.onMessageAgency(
            msgBtn.getAttribute('data-aw-message-agency'),
            msgBtn.getAttribute('data-aw-job-id') || ''
          );
          return;
        }

        const contractsBtn = e.target.closest('[data-aw-open-contracts]');
        if (contractsBtn && typeof this.onOpenContracts === 'function') {
          this.onOpenContracts();
          return;
        }

        const postBtn = e.target.closest('[data-aw-post-job]');
        if (postBtn && typeof this.onOpenPostJob === 'function') {
          this.onOpenPostJob();
          return;
        }

        // Daily Work Date navigation
        if (e.target.closest('[data-aw-date-prev]')) {
          this.vm.shiftSelectedWorkDate(-1);
          return;
        }
        if (e.target.closest('[data-aw-date-next]')) {
          this.vm.shiftSelectedWorkDate(1);
          return;
        }
        if (e.target.closest('[data-aw-date-today]')) {
          this.vm.resetWorkDateToToday();
          return;
        }

        // Quick 1-click Attendance (Present / Late / Absent)
        const attBtn = e.target.closest('[data-aw-mark-att]');
        if (attBtn && typeof this.onSaveWorkerDailyLog === 'function') {
          const flowId = attBtn.getAttribute('data-flow-id') || '';
          const workerId = attBtn.getAttribute('data-worker-id') || '';
          const workerName = attBtn.getAttribute('data-worker-name') || '';
          const mark = attBtn.getAttribute('data-aw-mark-att') || '';
          const date = this.vm.get('selectedWorkDate');
          const patch = { flowId, workerId, workerName, date, attendance: mark };
          // Auto-stamp current Clock In if marking Present/Late and Clock In is still empty
          const container = attBtn.closest('.aw-worker-card, tr');
          const inInput = container && container.querySelector('[data-aw-time-field="clockIn"]');
          if ((mark === 'present' || mark === 'late') && inInput && !inInput.value) {
            patch.clockIn = nowLocalTimeHHMM();
          }
          this.onSaveWorkerDailyLog(patch);
          return;
        }

        // Quick "Now" Clock In / Clock Out stamp
        const nowBtn = e.target.closest('[data-aw-stamp-now]');
        if (nowBtn && typeof this.onSaveWorkerDailyLog === 'function') {
          const field = nowBtn.getAttribute('data-aw-stamp-now');
          const flowId = nowBtn.getAttribute('data-flow-id') || '';
          const workerId = nowBtn.getAttribute('data-worker-id') || '';
          const workerName = nowBtn.getAttribute('data-worker-name') || '';
          const date = this.vm.get('selectedWorkDate');
          const stamp = nowLocalTimeHHMM();
          const patch = { flowId, workerId, workerName, date, [field]: stamp };
          if (field === 'clockIn') {
            const container = nowBtn.closest('.aw-worker-card, tr');
            const activeAtt = container && container.querySelector('[data-aw-mark-att].is-active');
            if (!activeAtt) patch.attendance = 'present';
          }
          this.onSaveWorkerDailyLog(patch);
          return;
        }

        // Open full Daily Work Progress & History modal
        const logBtn = e.target.closest('[data-aw-open-log]');
        if (logBtn && typeof this.onOpenWorkerDailyLog === 'function') {
          this.onOpenWorkerDailyLog({
            flowId: logBtn.getAttribute('data-flow-id') || '',
            workerId: logBtn.getAttribute('data-worker-id') || '',
            date: this.vm.get('selectedWorkDate'),
          });
        }
      });

      // Live slider preview while dragging daily progress
      rootEl.addEventListener('input', (e) => {
        const slider = e.target.closest('[data-aw-progress-input]');
        if (!slider) return;
        const wrap = slider.closest('.aw-progress-editor, td');
        const label = wrap && wrap.querySelector('.aw-progress-pct');
        if (label) label.textContent = `${slider.value}%`;
      });

      // Delegated change listeners for work date, clock-in/out times, and progress save
      rootEl.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'awWorkDateInput') {
          this.vm.setSelectedWorkDate(e.target.value);
          return;
        }

        const timeInput = e.target.closest('[data-aw-time-field]');
        if (timeInput && typeof this.onSaveWorkerDailyLog === 'function') {
          const field = timeInput.getAttribute('data-aw-time-field');
          const flowId = timeInput.getAttribute('data-flow-id') || '';
          const workerId = timeInput.getAttribute('data-worker-id') || '';
          const workerName = timeInput.getAttribute('data-worker-name') || '';
          const date = this.vm.get('selectedWorkDate');
          const patch = { flowId, workerId, workerName, date, [field]: timeInput.value || '' };
          if (field === 'clockIn' && timeInput.value) {
            const container = timeInput.closest('.aw-worker-card, tr');
            const activeAtt = container && container.querySelector('[data-aw-mark-att].is-active');
            if (!activeAtt) patch.attendance = 'present';
          }
          this.onSaveWorkerDailyLog(patch);
          return;
        }

        const progressInput = e.target.closest('[data-aw-progress-input]');
        if (progressInput && typeof this.onSaveWorkerDailyLog === 'function') {
          const flowId = progressInput.getAttribute('data-flow-id') || '';
          const workerId = progressInput.getAttribute('data-worker-id') || '';
          const workerName = progressInput.getAttribute('data-worker-name') || '';
          const date = this.vm.get('selectedWorkDate');
          this.onSaveWorkerDailyLog({
            flowId,
            workerId,
            workerName,
            date,
            progress: Number(progressInput.value),
          });
        }
      });
    }

    _renderWorkerCard(worker, entry, workDate) {
      const flowId = entry.flow?.id || '';
      const dayLog = workerLogFor(this.vm, worker, workDate);
      const logCount = Array.isArray(worker.dailyLog) ? worker.dailyLog.length : 0;
      const skillsOtherBtn = worker.otherSkills && worker.otherSkills.length
        ? `<button type="button" class="btn-outline-sm btn-icon" data-action="worker-skills" data-name="${esc(worker.name)}" data-skills="${encodeURIComponent(worker.otherSkills.join('|'))}" title="View more skills" aria-label="Other skills"><i class="fas fa-ellipsis-h" aria-hidden="true"></i></button>`
        : '';
      const note = String(dayLog.note || worker.note || worker.reason || '').trim();
      const noteHtml = note && !/^\d+\s*%/.test(note)
        ? `<div class="aw-worker-row"><i class="fas fa-sticky-note"></i><span class="work-note">${esc(note)}</span></div>`
        : '';
      const dateText = (worker.fromDateLabel || '—') + ' to ' + (worker.dueDateLabel || '—');
      const curProgress = Number(dayLog.progress != null ? dayLog.progress : worker.progress) || 0;

      return `<article class="aw-worker-card">
        <div class="aw-worker-top">
          <div class="aw-worker-avatar">${esc(initials(worker.name))}</div>
          <div class="aw-worker-idblock">
            <div class="aw-worker-name" title="${esc(worker.name)}">${esc(worker.name)}</div>
            <div class="aw-worker-sub">
              <span><i class="fas fa-id-badge"></i> ${esc(worker.id || '—')}</span>
              ${worker.gender ? `<span><i class="fas fa-venus-mars"></i> ${esc(worker.gender)}</span>` : ''}
              <span><i class="fas fa-phone-alt"></i> ${esc(worker.contactLabel || '—')}</span>
            </div>
          </div>
        </div>
        <div class="aw-worker-details">
          <div class="aw-worker-row">
            <i class="fas fa-tools"></i>
            <span style="flex:1;min-width:0;">${esc(worker.skills || '—')}</span>
            ${skillsOtherBtn}
          </div>
          <div class="aw-worker-row">
            <i class="fas fa-tractor"></i>
            <span><strong>${esc(worker.farmLabel || 'Assigned Farm')}</strong></span>
          </div>
          <div class="aw-worker-row">
            <i class="fas fa-map-marker-alt"></i>
            <span>${worker.placeCellHtml || esc(worker.location || '—')}</span>
          </div>
          <div class="aw-worker-row">
            <i class="fas fa-calendar-alt"></i>
            <span>${esc(dateText)}</span>
          </div>
          ${noteHtml}
        </div>

        <!-- Client Daily Attendance, Clock In/Out & Work Progress Controls -->
        <div class="aw-daily-panel">
          <div class="aw-daily-panel-head">
            <span><i class="fas fa-clipboard-check"></i> ${esc(formatReadableDate(workDate))}</span>
            <button type="button" class="aw-log-btn" data-aw-open-log="1" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" title="Open day-by-day attendance &amp; work progress log">
              <i class="fas fa-history"></i> Daily Log${logCount ? ` (${logCount}d)` : ''}
            </button>
          </div>
          <div class="aw-att-group" role="group" aria-label="Attendance for ${esc(worker.name)} on ${esc(workDate)}">
            <button type="button" class="aw-att-btn is-present ${dayLog.attendance === 'present' ? 'is-active' : ''}" data-aw-mark-att="present" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}">
              <i class="fas fa-check-circle"></i> Present
            </button>
            <button type="button" class="aw-att-btn is-late ${dayLog.attendance === 'late' ? 'is-active' : ''}" data-aw-mark-att="late" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}">
              <i class="fas fa-clock"></i> Late
            </button>
            <button type="button" class="aw-att-btn is-absent ${dayLog.attendance === 'absent' ? 'is-active' : ''}" data-aw-mark-att="absent" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}">
              <i class="fas fa-times-circle"></i> Absent
            </button>
          </div>
          <div class="aw-time-grid">
            <div class="aw-time-field">
              <label><span><i class="fas fa-sign-in-alt"></i> Clock In</span></label>
              <div class="aw-time-control">
                <input type="time" class="aw-time-input" data-aw-time-field="clockIn" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" value="${esc(dayLog.clockIn)}" aria-label="Clock in time for ${esc(worker.name)}">
                <button type="button" class="aw-now-btn" data-aw-stamp-now="clockIn" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" title="Set Clock In to current time">Now</button>
              </div>
            </div>
            <div class="aw-time-field">
              <label><span><i class="fas fa-sign-out-alt"></i> Clock Out</span></label>
              <div class="aw-time-control">
                <input type="time" class="aw-time-input" data-aw-time-field="clockOut" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" value="${esc(dayLog.clockOut)}" aria-label="Clock out time for ${esc(worker.name)}">
                <button type="button" class="aw-now-btn" data-aw-stamp-now="clockOut" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" title="Set Clock Out to current time">Now</button>
              </div>
            </div>
          </div>
          <div class="aw-progress-editor" title="Set work progress percentage">
            <span style="font-size:11px;font-weight:700;color:#547561;"><i class="fas fa-chart-line"></i> Progress</span>
            <input type="range" class="aw-progress-slider" min="0" max="100" step="5" value="${curProgress}" data-aw-progress-input="1" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" aria-label="Work progress percent for ${esc(worker.name)}">
            <span class="aw-progress-pct">${curProgress}%</span>
          </div>
        </div>

        <div class="aw-worker-foot">
          <span>${worker.workPillHtml || ''}</span>
          <span>${dayLog.attendance ? `<span class="work-pill attend-${esc(dayLog.attendance)}">${esc(dayLog.attendance.charAt(0).toUpperCase() + dayLog.attendance.slice(1))}</span>` : '<span class="work-note">Not marked</span>'}</span>
        </div>
      </article>`;
    }

    _renderWorkersTable(workers, entry, workDate) {
      const flowId = entry.flow?.id || '';
      const rows = workers.length
        ? workers.map((worker) => {
            const dayLog = workerLogFor(this.vm, worker, workDate);
            const curProgress = Number(dayLog.progress != null ? dayLog.progress : worker.progress) || 0;
            const logCount = Array.isArray(worker.dailyLog) ? worker.dailyLog.length : 0;
            const note = String(dayLog.note || worker.note || worker.reason || '').trim();
            const noteHtml = note && !/^\d+\s*%/.test(note) ? `<p class="work-note">${esc(note)}</p>` : '';
            const skillsOtherBtn = worker.otherSkills && worker.otherSkills.length
              ? `<button type="button" class="btn-outline-sm btn-icon" data-action="worker-skills" data-name="${esc(worker.name)}" data-skills="${encodeURIComponent(worker.otherSkills.join('|'))}" title="Other skills" aria-label="Other skills"><i class="fas fa-ellipsis-h" aria-hidden="true"></i></button>`
              : '';
            return `<tr>
              <td><strong>${esc(worker.name)}</strong>${worker.gender ? `<br><small style="color:#658470;">${esc(worker.gender)}</small>` : ''}</td>
              <td>${esc(worker.contactLabel || '—')}</td>
              <td>${esc(worker.id || '—')}</td>
              <td class="crew-skills"><span class="crew-skill-line">${esc(worker.skills || '—')}</span>${skillsOtherBtn}</td>
              <td>${esc(worker.farmLabel || '—')}</td>
              <td>${worker.placeCellHtml || esc(worker.location || '—')}</td>
              <td>
                <div style="display:flex;align-items:center;gap:6px;min-width:110px;">
                  <input type="range" class="aw-progress-slider" min="0" max="100" step="5" value="${curProgress}" data-aw-progress-input="1" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}">
                  <span class="aw-progress-pct">${curProgress}%</span>
                </div>
              </td>
              <td><input type="time" class="aw-tbl-time" data-aw-time-field="clockIn" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" value="${esc(dayLog.clockIn)}"></td>
              <td><input type="time" class="aw-tbl-time" data-aw-time-field="clockOut" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" value="${esc(dayLog.clockOut)}"></td>
              <td>${worker.workPillHtml || ''}</td>
              <td>
                <div class="aw-tbl-att">
                  <button type="button" class="aw-att-btn is-present ${dayLog.attendance === 'present' ? 'is-active' : ''}" data-aw-mark-att="present" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" title="Mark Present">P</button>
                  <button type="button" class="aw-att-btn is-late ${dayLog.attendance === 'late' ? 'is-active' : ''}" data-aw-mark-att="late" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" title="Mark Late">L</button>
                  <button type="button" class="aw-att-btn is-absent ${dayLog.attendance === 'absent' ? 'is-active' : ''}" data-aw-mark-att="absent" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}" data-worker-name="${esc(worker.name)}" title="Mark Absent">A</button>
                </div>
                ${noteHtml}
              </td>
              <td>
                <button type="button" class="aw-log-btn" data-aw-open-log="1" data-flow-id="${esc(flowId)}" data-worker-id="${esc(worker.id)}">
                  <i class="fas fa-history"></i> Log${logCount ? ` (${logCount})` : ''}
                </button>
              </td>
            </tr>`;
          }).join('')
        : `<tr><td colspan="12">${entry.contractSigned
            ? `Contract signed on file — awaiting worker deployment from ${esc(entry.agencyName || 'the agency')}.`
            : `Approved by ${esc(entry.agencyName || 'the agency')} — complete walk-in contract signing and upload the signed contract to unlock worker deployment.`
          }</td></tr>`;

      return `<div class="jobs-table-wrap">
        <table class="jobs-table crew-table">
          <thead>
            <tr>
              <th>Worker</th><th>Contact</th><th>ID</th><th>Skills</th><th>Farm</th><th>Location</th>
              <th>Progress</th><th>Clock in</th><th>Clock out</th>
              <th>Work status</th><th>Attendance (${esc(workDate)})</th><th>Daily Log</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    }

    _renderWorkersBody(workers, entry, viewMode, workDate) {
      if (viewMode === 'table') {
        return this._renderWorkersTable(workers, entry, workDate);
      }
      if (!workers.length) {
        if (!entry.contractSigned) {
          return `<div class="aw-stage-notice is-approved">
            <div>
              <strong><i class="fas fa-file-signature" aria-hidden="true"></i> Approved by ${esc(entry.agencyName || 'Agency')} — awaiting contract signing</strong>
              <p>Complete walk-in contract signing with the agency and upload the signed scan in Contract Vault. Workers will appear here once deployed.</p>
            </div>
            <div class="aw-stage-notice-actions">
              <button type="button" class="btn-outline-sm" data-aw-open-contracts="1"><i class="fas fa-file-contract"></i> Open Contracts</button>
              ${entry.agencyId ? `<button type="button" class="btn-primary-sm" data-aw-message-agency="${esc(entry.agencyId)}" data-aw-job-id="${esc(entry.jobId || '')}"><i class="fas fa-comments"></i> Message Agency</button>` : ''}
            </div>
          </div>`;
        }
        return `<p class="empty-note" style="margin:6px 0;">Contract signed on file — no workers assigned yet for this farm. They appear once ${esc(entry.agencyName || 'the agency')} deploys the crew.</p>`;
      }
      return `<div class="aw-worker-grid">${workers.map((w) => this._renderWorkerCard(w, entry, workDate)).join('')}</div>`;
    }

    _renderSelectedAgencyStage(selectedAgency, state) {
      const mainScreen = this.doc.getElementById('awMainScreen');
      const stage = this.doc.getElementById('awSelectedAgencyStage');
      if (!stage) return;

      if (!selectedAgency) {
        if (mainScreen) mainScreen.hidden = false;
        stage.hidden = true;
        stage.innerHTML = '';
        return;
      }

      if (mainScreen) mainScreen.hidden = true;

      const activeJobId = state.selectedJobId || 'all';
      const visibleJobs = activeJobId === 'all'
        ? selectedAgency.jobs
        : selectedAgency.jobs.filter((j) => j.jobId === activeJobId);
      const jobsToRender = visibleJobs.length ? visibleJobs : selectedAgency.jobs;
      const firstJobId = selectedAgency.jobs[0]?.jobId || '';

      const jobTabsHtml = selectedAgency.jobs.length > 1
        ? `<div class="aw-job-tabs" role="tablist" aria-label="Job titles for ${esc(selectedAgency.agencyName)}">
            <button type="button" class="aw-job-tab ${activeJobId === 'all' ? 'is-active' : ''}" data-aw-select-job="all">
              <i class="fas fa-th-list"></i> All Jobs (${selectedAgency.jobs.length})
            </button>
            ${selectedAgency.jobs.map((entry) => `
              <button type="button" class="aw-job-tab ${activeJobId === entry.jobId ? 'is-active' : ''}" data-aw-select-job="${esc(entry.jobId)}">
                <i class="fas fa-briefcase"></i> ${esc(entry.jobTitle)} (${(entry.filteredWorkers || entry.workers || []).length})
              </button>
            `).join('')}
          </div>`
        : '';

      const workDate = state.selectedWorkDate || (this.vm.constructor.todayLocalDateKey ? this.vm.constructor.todayLocalDateKey() : '');
      const daySummary = typeof this.vm.getAttendanceSummaryForAgency === 'function'
        ? this.vm.getAttendanceSummaryForAgency(selectedAgency, workDate)
        : { present: 0, late: 0, absent: 0, unmarked: 0 };

      const isOldestFirst = state.sortBy === 'date_asc';

      const focusedJob = activeJobId !== 'all' && jobsToRender.length === 1 ? jobsToRender[0] : null;
      const topNavBarHtml = `
        <div class="aw-screen-topbar">
          <div class="aw-screen-topbar-left">
            <button type="button" class="aw-back-screen-btn" data-aw-close-agency="1">
              <i class="fas fa-arrow-left"></i> Back to Approved &amp; Signed Jobs
            </button>
            <span class="aw-screen-crumb">
              Assigned Workers <i class="fas fa-chevron-right"></i> <strong>${esc(selectedAgency.agencyName)}</strong>${focusedJob ? ` <i class="fas fa-chevron-right"></i> <strong>${esc(focusedJob.jobTitle)}</strong>` : ''}
            </span>
          </div>
          <div class="aw-screen-topbar-controls">
            <div class="aw-icon-group" role="group" aria-label="Worker display mode">
              <button type="button" class="aw-icon-btn ${state.viewMode === 'cards' ? 'is-active' : ''}" data-aw-view="cards" title="Worker cards view">
                <i class="fas fa-th-large"></i> Cards
              </button>
              <button type="button" class="aw-icon-btn ${state.viewMode === 'table' ? 'is-active' : ''}" data-aw-view="table" title="Worker table view">
                <i class="fas fa-table"></i> Table
              </button>
            </div>
            <button type="button" class="aw-standalone-btn ${state.groupByFarm ? 'is-active' : ''}" data-aw-group-farm="1" aria-pressed="${state.groupByFarm ? 'true' : 'false'}">
              <i class="fas fa-tractor"></i> By Farm
            </button>
            <button type="button" class="aw-standalone-btn" data-aw-toggle-date-sort="1" title="Switch job date order between Newest to Oldest and Oldest to Newest">
              <i class="fas ${isOldestFirst ? 'fa-sort-amount-up-alt' : 'fa-sort-amount-down'}"></i> ${isOldestFirst ? 'Old → New' : 'New → Old'}
            </button>
          </div>
        </div>
      `;

      const workdayBarHtml = `
        <div class="aw-workday-bar" aria-label="Daily attendance and clock-in date">
          <div class="aw-workday-picker">
            <span class="aw-workday-label"><i class="fas fa-calendar-day"></i> Daily Work Log:</span>
            <button type="button" class="aw-date-nav-btn" data-aw-date-prev="1" title="Previous day" aria-label="Previous day"><i class="fas fa-chevron-left"></i></button>
            <input type="date" id="awWorkDateInput" class="aw-date-input" value="${esc(workDate)}" aria-label="Select work date">
            <button type="button" class="aw-date-nav-btn" data-aw-date-next="1" title="Next day" aria-label="Next day"><i class="fas fa-chevron-right"></i></button>
            <button type="button" class="aw-today-btn" data-aw-date-today="1">Today</button>
          </div>
          <div class="aw-day-pills">
            <span class="aw-day-pill is-present"><i class="fas fa-check-circle"></i> ${daySummary.present} Present</span>
            <span class="aw-day-pill is-late"><i class="fas fa-clock"></i> ${daySummary.late} Late</span>
            <span class="aw-day-pill is-absent"><i class="fas fa-times-circle"></i> ${daySummary.absent} Absent</span>
            ${daySummary.unmarked ? `<span class="aw-day-pill is-unmarked"><i class="fas fa-minus-circle"></i> ${daySummary.unmarked} Unmarked</span>` : ''}
          </div>
        </div>
      `;

      const jobBlocksHtml = jobsToRender.map((entry) => {
        const farms = entry.filteredFarmGroups || entry.farmGroups || [];
        const allWorkers = entry.filteredWorkers || entry.workers || [];

        const workersSectionHtml = state.groupByFarm
          ? farms.map((farm) => {
              const quotaText = farm.workersNeeded > 0
                ? `${farm.workers.length} / ${farm.workersNeeded} worker${farm.workersNeeded === 1 ? '' : 's'}`
                : `${farm.workers.length} worker${farm.workers.length === 1 ? '' : 's'}`;
              return `<div class="aw-farm-section">
                <div class="aw-farm-head">
                  <div>
                    <div class="aw-farm-title"><i class="fas fa-tractor"></i> ${esc(farm.name)}</div>
                    ${farm.location ? `<div class="aw-farm-loc"><i class="fas fa-map-marker-alt"></i> ${esc(farm.location)}</div>` : ''}
                  </div>
                  <span class="aw-farm-count"><i class="fas fa-users"></i> ${esc(quotaText)}</span>
                </div>
                ${this._renderWorkersBody(farm.workers, entry, state.viewMode, workDate)}
              </div>`;
            }).join('')
          : `<div class="aw-farm-section">
              <div class="aw-farm-head">
                <div class="aw-farm-title"><i class="fas fa-users"></i> Assigned Workers</div>
                <span class="aw-farm-count"><i class="fas fa-user-check"></i> ${allWorkers.length} worker${allWorkers.length === 1 ? '' : 's'}</span>
              </div>
              ${this._renderWorkersBody(allWorkers, entry, state.viewMode, workDate)}
            </div>`;

        return `<section class="aw-job-block">
          <div class="aw-job-block-head">
            <div class="aw-job-title-wrap">
              <div class="aw-job-title-line">
                <h3><i class="fas fa-briefcase" style="color:#1f7b3e;"></i> ${esc(entry.jobTitle)}</h3>
                ${qualificationBadgeHtml(entry)}
                <span class="aw-job-status-pill ${statusPillClass(entry.statusBucket)}">${esc(entry.statusLabel || statusShortText(entry.statusBucket, entry))}</span>
              </div>
              <div class="aw-job-meta-row">
                ${entry.sortDate ? `<span><i class="fas fa-calendar-plus"></i> ${esc(formatListDate(entry.sortDate))}</span>` : ''}
                ${entry.scheduleLabel ? `<span><i class="fas fa-calendar-alt"></i> ${esc(entry.scheduleLabel)}</span>` : ''}
                ${entry.clockInLabel && entry.clockInLabel !== '—' ? `<span><i class="fas fa-clock"></i> Shift ${esc(entry.clockInLabel)} – ${esc(entry.clockOutLabel || '—')}</span>` : ''}
                <span><i class="fas fa-tractor"></i> ${farms.length} farm${farms.length === 1 ? '' : 's'}</span>
                <span><i class="fas fa-users"></i> ${allWorkers.length} worker${allWorkers.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            ${entry.payButtonHtml ? `<div>${entry.payButtonHtml}</div>` : ''}
          </div>
          ${entry.progressBoardHtml ? `<div style="margin-bottom:12px;">${entry.progressBoardHtml}</div>` : ''}
          ${workersSectionHtml}
        </section>`;
      }).join('');

      stage.hidden = false;
      stage.innerHTML = `
        ${topNavBarHtml}
        <div class="aw-detail-stage">
          <div class="aw-detail-hero">
            <div class="aw-detail-hero-left">
              <div class="aw-agency-avatar">${esc(initials(selectedAgency.agencyName))}</div>
              <div>
                <div class="aw-detail-breadcrumb">
                  <i class="fas fa-building"></i> Partner Agency
                  <i class="fas fa-chevron-right" style="font-size:9px;"></i> Jobs &amp; Farm Workers
                </div>
                <h2>${esc(selectedAgency.agencyName)}</h2>
                <div class="aw-detail-substats">
                  <span><i class="fas fa-briefcase"></i> ${selectedAgency.jobCount} job${selectedAgency.jobCount === 1 ? '' : 's'}</span>
                  <span><i class="fas fa-users"></i> ${selectedAgency.totalWorkers} worker${selectedAgency.totalWorkers === 1 ? '' : 's'}</span>
                  <span><i class="fas fa-tractor"></i> ${selectedAgency.farmCount} farm${selectedAgency.farmCount === 1 ? '' : 's'}</span>
                  <span><i class="fas fa-calendar-alt"></i> Updated ${esc(formatListDate(selectedAgency.latestUpdatedAt))}</span>
                </div>
              </div>
            </div>
            <div class="aw-detail-hero-actions">
              ${selectedAgency.agencyId ? `<button type="button" class="aw-hero-btn" data-aw-message-agency="${esc(selectedAgency.agencyId)}" data-aw-job-id="${esc(firstJobId)}"><i class="fas fa-comments"></i> Message</button>` : ''}
              <button type="button" class="aw-hero-btn" data-aw-open-contracts="1"><i class="fas fa-file-contract"></i> Contracts</button>
            </div>
          </div>
          ${workdayBarHtml}
          ${jobTabsHtml}
          ${jobBlocksHtml}
        </div>
      `;
    }

    _renderJobsList(jobs, state) {
      const mount = this.doc.getElementById('awAgencyListMount');
      const countBadge = this.doc.getElementById('awAgencyListCount');
      if (countBadge) countBadge.textContent = String(jobs.length);
      if (!mount) return;

      const totalRaw = (state.entries || []).length;

      if (!totalRaw) {
        mount.innerHTML = `<div class="aw-empty-box">
          <i class="fas fa-clipboard-check aw-empty-icon"></i>
          <h4>No approved or contract-signed jobs yet</h4>
          <p>Jobs appear here once an agency approves your job request or after a signed contract is uploaded in Contract Vault.</p>
          <div class="aw-empty-actions">
            <button type="button" class="post-job-btn" data-aw-post-job="1"><i class="fas fa-plus"></i> Post a Job</button>
            <button type="button" class="aw-standalone-btn" data-aw-open-contracts="1"><i class="fas fa-file-contract"></i> Open Contracts</button>
          </div>
        </div>`;
        return;
      }

      if (!jobs.length) {
        mount.innerHTML = `<div class="aw-empty-box">
          <i class="fas fa-search aw-empty-icon"></i>
          <h4>No matching approved or contract-signed jobs</h4>
          <p>Try a different job title, agency name, farm location, skill, or worker name.</p>
          <button type="button" class="aw-standalone-btn" data-aw-reset-filters="1"><i class="fas fa-undo"></i> Clear filters</button>
        </div>`;
        return;
      }

      const isOldestFirst = state.sortBy === 'date_asc';

      mount.innerHTML = `<div class="aw-agency-list" role="list" aria-label="Approved and contract-signed jobs list">
        <div class="aw-agency-list-head" aria-hidden="true">
          <span>Job &amp; Agency</span>
          <span>Date (${isOldestFirst ? 'Old → New' : 'New → Old'})</span>
          <span>Crew &amp; Farms</span>
          <span>Status</span>
          <span style="text-align:right;">Open</span>
        </div>
        ${jobs.map((job) => {
          const shownDate = job.scheduleLabel && job.scheduleLabel !== '—'
            ? job.scheduleLabel
            : formatListDate(job.sortDate || job.updatedAt);
          const farmTags = (job.farmNames || []).slice(0, 2).map((name) =>
            `<span class="aw-job-pill"><i class="fas fa-tractor"></i> ${esc(name)}</span>`
          ).join('');
          const extraFarms = (job.farmNames || []).length > 2
            ? `<span class="aw-job-pill">+${job.farmNames.length - 2} farms</span>`
            : '';
          const workerMetric = job.workersNeeded > 0
            ? `${job.workerCount} / ${job.workersNeeded} Worker${job.workersNeeded === 1 ? '' : 's'}`
            : `${job.workerCount} Worker${job.workerCount === 1 ? '' : 's'}`;
          const monoClass = job.contractSigned ? ' is-signed' : ' is-approved';
          const monoIcon = job.contractSigned ? 'fa-file-signature' : 'fa-clipboard-check';

          return `<button type="button" class="aw-agency-row" role="listitem" data-aw-select-job-entry="1" data-aw-agency-key="${esc(job.agencyKey)}" data-aw-job-id="${esc(job.jobId)}">
            <div class="aw-agency-row-main">
              <div class="aw-agency-monogram${monoClass}" aria-hidden="true"><i class="fas ${monoIcon}"></i></div>
              <div class="aw-agency-row-copy">
                <div class="aw-agency-name">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(job.jobTitle)}</span>
                  ${qualificationBadgeHtml(job)}
                </div>
                <div class="aw-job-row-agency">
                  <i class="fas fa-building" aria-hidden="true"></i>
                  <span>${esc(job.agencyName)}</span>
                  <i class="fas fa-check-circle aw-verified-dot" title="Verified Partner Agency" aria-hidden="true"></i>
                  ${job.contractFileName ? `<span class="aw-contract-file-chip"><i class="fas fa-paperclip" aria-hidden="true"></i> ${esc(job.contractFileName)}</span>` : ''}
                </div>
                ${farmTags ? `<div class="aw-agency-jobs-preview">${farmTags}${extraFarms}</div>` : ''}
              </div>
            </div>
            <div class="aw-agency-row-date">
              <i class="fas fa-calendar-alt"></i>
              <span>${esc(shownDate)}</span>
            </div>
            <div class="aw-agency-row-metrics">
              <span><i class="fas fa-users"></i> ${esc(workerMetric)}</span>
              <span><i class="fas fa-tractor"></i> ${job.farmCount} Farm${job.farmCount === 1 ? '' : 's'}</span>
            </div>
            <div class="aw-agency-row-status">
              <span class="aw-job-status-pill ${statusPillClass(job.statusBucket)}">${esc(statusShortText(job.statusBucket, job))}</span>
            </div>
            <div class="aw-agency-row-open">
              <span>View Workers</span>
              <i class="fas fa-chevron-right"></i>
            </div>
          </button>`;
        }).join('')}
      </div>`;
    }

    _syncToolbarState(state, jobs) {
      const searchInput = this.doc.getElementById('awSearchInput');
      const searchClear = this.doc.getElementById('awSearchClear');
      const sortSelect = this.doc.getElementById('awSortSelect');
      const dateSortToggle = this.doc.getElementById('awDateSortToggle');
      const resultHint = this.doc.getElementById('awResultHint');

      if (searchInput && searchInput.value !== state.searchQuery) {
        searchInput.value = state.searchQuery;
      }
      if (searchClear) {
        searchClear.hidden = !state.searchQuery;
      }
      if (sortSelect && sortSelect.value !== state.sortBy) {
        sortSelect.value = state.sortBy;
      }
      if (dateSortToggle) {
        const isAsc = state.sortBy === 'date_asc';
        dateSortToggle.classList.toggle('is-active', state.sortBy === 'date_desc' || state.sortBy === 'date_asc');
        dateSortToggle.innerHTML = isAsc
          ? '<i class="fas fa-sort-amount-up-alt"></i> Old → New'
          : '<i class="fas fa-sort-amount-down"></i> New → Old';
      }

      const counts = this.vm.getFilterCounts();
      this.doc.querySelectorAll('#crewView [data-aw-status]').forEach((btn) => {
        const key = btn.getAttribute('data-aw-status');
        btn.classList.toggle('is-active', key === state.statusFilter);
        const countEl = btn.querySelector('.aw-chip-count');
        if (countEl && counts[key] != null) countEl.textContent = String(counts[key]);
      });

      const qualCounts = typeof this.vm.getQualificationCounts === 'function'
        ? this.vm.getQualificationCounts()
        : { all: (state.entries || []).length, approved: 0, signed: 0 };
      this.doc.querySelectorAll('#crewView [data-aw-qual]').forEach((btn) => {
        const key = btn.getAttribute('data-aw-qual');
        btn.classList.toggle('is-active', key === (state.qualificationFilter || 'all'));
        const countEl = btn.querySelector('.aw-chip-count');
        if (countEl && qualCounts[key] != null) countEl.textContent = String(qualCounts[key]);
      });

      this.doc.querySelectorAll('#crewView [data-aw-view]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.getAttribute('data-aw-view') === state.viewMode);
      });

      const groupBtn = this.doc.querySelector('#crewView [data-aw-group-farm]');
      if (groupBtn) {
        groupBtn.classList.toggle('is-active', Boolean(state.groupByFarm));
        groupBtn.setAttribute('aria-pressed', state.groupByFarm ? 'true' : 'false');
      }

      this.doc.querySelectorAll('[data-deploy-count="agencies"]').forEach((el) => {
        el.textContent = String(this.vm.getPartnerAgencyCount());
      });
      this.doc.querySelectorAll('[data-deploy-count="approvedJobs"]').forEach((el) => {
        el.textContent = String(typeof this.vm.getApprovedJobsCount === 'function'
          ? this.vm.getApprovedJobsCount()
          : (state.entries || []).length);
      });

      if (resultHint) {
        const totalWorkers = jobs.reduce((s, j) => s + (j.workerCount || 0), 0);
        const orderLabel = state.sortBy === 'date_asc'
          ? 'Oldest → Newest'
          : (state.sortBy === 'date_desc' ? 'Newest → Oldest' : (state.sortBy === 'workers' ? 'Most Workers' : 'Job A–Z'));
        resultHint.innerHTML = `<i class="fas fa-filter"></i> Showing <strong>${jobs.length}</strong> job${jobs.length === 1 ? '' : 's'} · <strong>${totalWorkers}</strong> worker${totalWorkers === 1 ? '' : 's'} · ${esc(orderLabel)}`;
      }
    }

    render() {
      if (!this.doc) return;
      const rootEl = this.doc.getElementById('crewView');
      if (!rootEl) return;

      const state = this.vm.getState();
      const jobs = typeof this.vm.getJobs === 'function' ? this.vm.getJobs() : [];
      const selectedAgency = this.vm.getSelectedAgency();

      this._syncToolbarState(state, jobs);
      this._renderSelectedAgencyStage(selectedAgency, state);
      this._renderJobsList(jobs, state);

      if (typeof this.onAfterRender === 'function') {
        this.onAfterRender(rootEl);
      }
    }
  }

  return { ClientAssignedWorkersView };
});
