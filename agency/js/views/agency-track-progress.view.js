/**
 * FarmEZ View — AgencyTrackProgressView
 *
 * Thin MVVM View renderer for the Agency "Track Progress" screen (#trackProgressView):
 *   - Screen 1: Deployed jobs list (Job Title + Deployed Worker Names with client-set
 *     Present / Late / Absent status for the selected day)
 *   - Screen 2: Dedicated job attendance screen showing every deployed worker's
 *     client-set Present / Late / Absent status, Clock In/Out, Work Progress %,
 *     daily notes, and day-by-day attendance history.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Views = root.FarmEZMVVM.Views || {};
  root.FarmEZMVVM.Views.AgencyTrackProgressView = api.AgencyTrackProgressView;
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

  function formatReadableDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return String(dateKey || 'Today');
    const d = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateKey;
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatShortDate(raw) {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10) || '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatClock12(hhmm) {
    const raw = String(hhmm || '').trim();
    const m = raw.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '—';
    let h = Number(m[1]);
    const min = m[2];
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${min} ${ampm}`;
  }

  function attBadgeHtml(att, updatedBy) {
    const key = att || 'unmarked';
    const map = {
      present: { icon: 'fa-check-circle', label: 'Present' },
      late: { icon: 'fa-clock', label: 'Late' },
      absent: { icon: 'fa-times-circle', label: 'Absent' },
      unmarked: { icon: 'fa-minus-circle', label: 'Not marked yet' },
    };
    const meta = map[key] || map.unmarked;
    const byClient = updatedBy === 'client' && key !== 'unmarked'
      ? '<span class="tp-client-tag"><i class="fas fa-user-check"></i> Client</span>'
      : '';
    return `<span class="tp-att-pill is-${key}"><i class="fas ${meta.icon}"></i> ${meta.label}</span>${byClient}`;
  }

  class AgencyTrackProgressView {
    constructor(viewModel, options = {}) {
      this.vm = viewModel;
      this.doc = options.doc || (typeof document !== 'undefined' ? document : null);
      this.onRefresh = options.onRefresh || null;
      this.onMessageClient = options.onMessageClient || null;
      this.onOpenWorkerHistory = options.onOpenWorkerHistory || null;
      this._unsubs = [];
      this._bound = false;
      this._lastDetailHtml = '';
    }

    mount() {
      if (!this.vm || !this.doc) return this;
      this._bindControls();
      this.unmountSubscriptions();
      this._unsubs.push(this.vm.subscribe(() => this.render(), { immediate: true }));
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
      const rootEl = this.doc.getElementById('trackProgressView');
      if (!rootEl) return;
      this._bound = true;

      const searchInput = this.doc.getElementById('tpSearchInput');
      const searchClear = this.doc.getElementById('tpSearchClear');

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

      rootEl.addEventListener('change', (e) => {
        if (e.target && (e.target.id === 'tpWorkDateInput' || e.target.id === 'tpDetailWorkDateInput')) {
          this.vm.setSelectedWorkDate(e.target.value);
        }
      });

      rootEl.addEventListener('click', async (e) => {
        if (e.target.closest('[data-tp-date-prev]')) {
          this.vm.shiftSelectedWorkDate(-1);
          return;
        }
        if (e.target.closest('[data-tp-date-next]')) {
          this.vm.shiftSelectedWorkDate(1);
          return;
        }
        if (e.target.closest('[data-tp-date-today]')) {
          this.vm.resetWorkDateToToday();
          return;
        }

        const attChip = e.target.closest('[data-tp-att-filter]');
        if (attChip) {
          this.vm.setAttendanceFilter(attChip.getAttribute('data-tp-att-filter'));
          return;
        }

        if (e.target.closest('[data-tp-toggle-date-sort]')) {
          this.vm.toggleDateSort();
          return;
        }

        if (e.target.closest('[data-tp-reset]')) {
          this.vm.resetFilters();
          if (searchInput) searchInput.value = '';
          return;
        }

        const refreshBtn = e.target.closest('[data-tp-refresh]');
        if (refreshBtn) {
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
          return;
        }

        const jobRow = e.target.closest('[data-tp-select-job]');
        if (jobRow) {
          this.vm.selectJob(jobRow.getAttribute('data-tp-select-job'));
          if (typeof rootEl.scrollIntoView === 'function') {
            setTimeout(() => rootEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
          }
          return;
        }

        if (e.target.closest('[data-tp-back]')) {
          this.vm.clearSelectedJob();
          return;
        }

        const msgBtn = e.target.closest('[data-tp-msg-client]');
        if (msgBtn && typeof this.onMessageClient === 'function') {
          this.onMessageClient(msgBtn.getAttribute('data-tp-msg-client'));
          return;
        }

        const histBtn = e.target.closest('[data-tp-worker-history]');
        if (histBtn && typeof this.onOpenWorkerHistory === 'function') {
          this.onOpenWorkerHistory({
            flowId: histBtn.getAttribute('data-flow-id') || '',
            workerId: histBtn.getAttribute('data-worker-id') || '',
          });
        }
      });
    }

    _syncHeaderAndToolbar(state, summary, jobs) {
      const setText = (id, val) => {
        const el = this.doc.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setText('tpCountJobs', summary.totalJobs);
      setText('tpCountPresent', summary.present);
      setText('tpCountLate', summary.late);
      setText('tpCountAbsent', summary.absent);
      setText('tpCountUnmarked', summary.unmarked);
      setText('tpJobsListCount', jobs.length);

      const dateInput = this.doc.getElementById('tpWorkDateInput');
      if (dateInput && dateInput.value !== state.selectedWorkDate) {
        dateInput.value = state.selectedWorkDate;
      }

      const searchInput = this.doc.getElementById('tpSearchInput');
      const searchClear = this.doc.getElementById('tpSearchClear');
      if (searchInput && searchInput.value !== state.searchQuery) searchInput.value = state.searchQuery;
      if (searchClear) searchClear.hidden = !state.searchQuery;

      const sortBtn = this.doc.getElementById('tpDateSortBtn');
      if (sortBtn) {
        const isAsc = state.sortBy === 'date_asc';
        sortBtn.innerHTML = isAsc
          ? '<i class="fas fa-sort-amount-up-alt"></i> Old → New'
          : '<i class="fas fa-sort-amount-down"></i> New → Old';
      }

      const countsMap = {
        all: summary.totalWorkers,
        present: summary.present,
        late: summary.late,
        absent: summary.absent,
        unmarked: summary.unmarked,
      };
      this.doc.querySelectorAll('#trackProgressView [data-tp-att-filter]').forEach((chip) => {
        const key = chip.getAttribute('data-tp-att-filter');
        chip.classList.toggle('is-active', key === state.attendanceFilter);
        const cnt = chip.querySelector('.tp-chip-count');
        if (cnt && countsMap[key] != null) cnt.textContent = String(countsMap[key]);
      });

      const hint = this.doc.getElementById('tpResultHint');
      if (hint) {
        hint.innerHTML = `<i class="fas fa-calendar-day"></i> <strong>${esc(formatReadableDate(state.selectedWorkDate))}</strong> · ${jobs.length} job${jobs.length === 1 ? '' : 's'}`;
      }
    }

    _renderJobsList(jobs, state) {
      const mount = this.doc.getElementById('tpJobsListMount');
      if (!mount) return;
      const totalRaw = (state.jobs || []).length;

      if (!totalRaw) {
        mount.innerHTML = `<div class="tp-empty">
          <i class="fas fa-user-check"></i>
          <h4>No deployed jobs to track yet</h4>
          <p>Once you deploy workers to an accepted client job post, each job title and its deployed workers will appear here along with the client’s daily Present, Late, or Absent attendance records.</p>
        </div>`;
        return;
      }

      if (!jobs.length) {
        mount.innerHTML = `<div class="tp-empty">
          <i class="fas fa-search"></i>
          <h4>No jobs or workers match this filter</h4>
          <p>Try another work date, attendance filter, job title, or worker name.</p>
          <button type="button" class="tp-btn" data-tp-reset="1" style="margin-top:12px;"><i class="fas fa-undo"></i> Clear filters</button>
        </div>`;
        return;
      }

      const isAsc = state.sortBy === 'date_asc';

      mount.innerHTML = `<div class="tp-job-list" role="list" aria-label="Deployed jobs progress list">
        <div class="tp-job-list-head" aria-hidden="true">
          <span>Job Title &amp; Client (${isAsc ? 'Old → New' : 'New → Old'})</span>
          <span>Deployed Workers (${esc(formatReadableDate(state.selectedWorkDate))})</span>
          <span>Client Attendance</span>
          <span style="text-align:right;">Details</span>
        </div>
        ${jobs.map((job) => {
          const workers = job.visibleWorkers || [];
          const workerChips = workers.slice(0, 6).map((w) => {
            const att = w.dayRecord.attendance || 'unmarked';
            const attText = att === 'unmarked' ? 'Unmarked' : (att.charAt(0).toUpperCase() + att.slice(1));
            return `<span class="tp-worker-chip" title="${esc(w.name)} — ${esc(attText)}">
              <span class="tp-worker-dot is-${att}"></span>
              <span>${esc(w.name)}</span>
              <small style="color:#5c7b67;">(${esc(attText)})</small>
            </span>`;
          }).join('');
          const moreChip = workers.length > 6
            ? `<span class="tp-worker-chip">+${workers.length - 6} more</span>`
            : '';

          return `<button type="button" class="tp-job-row" role="listitem" data-tp-select-job="${esc(job.flowId)}">
            <div>
              <div class="tp-job-title"><i class="fas fa-briefcase" style="color:#1f7b3e;"></i> ${esc(job.jobTitle)}</div>
              <div class="tp-job-sub">
                <span><i class="fas fa-user-tie"></i> ${esc(job.clientName)}</span>
                ${job.location ? `<span><i class="fas fa-map-marker-alt"></i> ${esc(job.location)}</span>` : ''}
                <span><i class="fas fa-calendar-alt"></i> ${esc(formatShortDate(job.sortDate))}</span>
              </div>
            </div>
            <div class="tp-worker-pills">
              ${workerChips || '<span style="color:#7c9886;font-size:12.5px;">No deployed workers yet</span>'}${moreChip}
            </div>
            <div class="tp-row-tally">
              ${job.tally.present ? `<span class="tp-att-pill is-present"><i class="fas fa-check-circle"></i> ${job.tally.present} Present</span>` : ''}
              ${job.tally.late ? `<span class="tp-att-pill is-late"><i class="fas fa-clock"></i> ${job.tally.late} Late</span>` : ''}
              ${job.tally.absent ? `<span class="tp-att-pill is-absent"><i class="fas fa-times-circle"></i> ${job.tally.absent} Absent</span>` : ''}
              ${(!job.tally.present && !job.tally.late && !job.tally.absent) ? `<span class="tp-att-pill is-unmarked"><i class="fas fa-minus-circle"></i> ${job.tally.unmarked} Unmarked</span>` : ''}
            </div>
            <div class="tp-row-open">
              <span>Inspect</span>
              <i class="fas fa-chevron-right"></i>
            </div>
          </button>`;
        }).join('')}
      </div>`;
    }

    _renderDetailScreen(selectedJob, state) {
      const mainScreen = this.doc.getElementById('tpMainScreen');
      const detail = this.doc.getElementById('tpDetailScreen');
      if (!detail) return;

      if (!selectedJob) {
        if (mainScreen) mainScreen.hidden = false;
        detail.hidden = true;
        detail.innerHTML = '';
        return;
      }

      if (mainScreen) mainScreen.hidden = true;
      detail.hidden = false;

      const workDate = state.selectedWorkDate;
      const workers = selectedJob.visibleWorkers || selectedJob.workersWithDay || [];

      const rowsHtml = workers.length
        ? workers.map((w) => {
            const rec = w.dayRecord || { attendance: '', clockIn: '', clockOut: '', progress: 0, note: '', updatedBy: '' };
            const logCount = Array.isArray(w.dailyLog) ? w.dailyLog.length : 0;
            return `<tr>
              <td>
                <strong>${esc(w.name)}</strong>
                <div style="font-size:11.5px;color:#62806e;">${esc(w.id || '—')}${w.gender ? ` · ${esc(w.gender)}` : ''}</div>
              </td>
              <td>${esc(w.farmName || selectedJob.location || 'Assigned Farm')}</td>
              <td>${attBadgeHtml(rec.attendance, rec.updatedBy)}</td>
              <td>${esc(formatClock12(rec.clockIn))}</td>
              <td>${esc(formatClock12(rec.clockOut))}</td>
              <td>
                <div class="tp-progress-bar-wrap">
                  <div class="tp-progress-track"><div class="tp-progress-fill" style="width:${Number(rec.progress) || 0}%;"></div></div>
                  <strong style="font-size:12px;color:#166534;">${Number(rec.progress) || 0}%</strong>
                </div>
              </td>
              <td style="max-width:220px;font-size:12.5px;color:#3c5d49;">${esc(rec.note || '—')}</td>
              <td>
                <button type="button" class="tp-btn is-compact" data-tp-worker-history="1" data-flow-id="${esc(selectedJob.flowId)}" data-worker-id="${esc(w.id)}">
                  <i class="fas fa-history"></i> History${logCount ? ` (${logCount}d)` : ''}
                </button>
              </td>
            </tr>`;
          }).join('')
        : '<tr><td colspan="8" style="text-align:center;padding:22px;color:#6f9a7c;">No deployed workers match the active filter for this day.</td></tr>';

      const nextDetailHtml = `
        <div class="tp-screen-topbar">
          <button type="button" class="tp-back-btn" data-tp-back="1">
            <i class="fas fa-arrow-left"></i> Back to Track Progress
          </button>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="tp-btn" data-tp-refresh="1">
              <i class="fas fa-sync-alt"></i> Sync Client Updates
            </button>
          </div>
        </div>
        <div class="tp-detail-card">
          <div class="tp-detail-hero">
            <div>
              <div style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.06em;opacity:0.8;">
                <i class="fas fa-briefcase"></i> Deployed Job Post · Client Attendance Feed
              </div>
              <h2>${esc(selectedJob.jobTitle)}</h2>
              <div class="tp-detail-substats">
                <span><i class="fas fa-user-tie"></i> Client: <strong>${esc(selectedJob.clientName)}</strong></span>
                ${selectedJob.location ? `<span><i class="fas fa-map-marker-alt"></i> ${esc(selectedJob.location)}</span>` : ''}
                <span><i class="fas fa-users"></i> ${(selectedJob.workersWithDay || []).length} Deployed Worker${(selectedJob.workersWithDay || []).length === 1 ? '' : 's'}</span>
                ${selectedJob.statusLabel ? `<span><i class="fas fa-info-circle"></i> ${esc(selectedJob.statusLabel)}</span>` : ''}
              </div>
            </div>
            <div>
              <button type="button" class="tp-hero-btn" data-tp-msg-client="${esc(selectedJob.flowId)}">
                <i class="fas fa-comments"></i> Message Client
              </button>
            </div>
          </div>

          <div class="tp-detail-daybar">
            <div class="tp-date-picker-group">
              <span class="tp-date-label"><i class="fas fa-calendar-day"></i> Work Day:</span>
              <button type="button" class="tp-date-nav-btn" data-tp-date-prev="1" title="Previous day"><i class="fas fa-chevron-left"></i></button>
              <input type="date" id="tpDetailWorkDateInput" class="tp-date-input" value="${esc(workDate)}">
              <button type="button" class="tp-date-nav-btn" data-tp-date-next="1" title="Next day"><i class="fas fa-chevron-right"></i></button>
              <button type="button" class="tp-btn is-compact" data-tp-date-today="1">Today</button>
            </div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;">
              <span class="tp-att-pill is-present"><i class="fas fa-check-circle"></i> ${selectedJob.tally.present} Present</span>
              <span class="tp-att-pill is-late"><i class="fas fa-clock"></i> ${selectedJob.tally.late} Late</span>
              <span class="tp-att-pill is-absent"><i class="fas fa-times-circle"></i> ${selectedJob.tally.absent} Absent</span>
              ${selectedJob.tally.unmarked ? `<span class="tp-att-pill is-unmarked"><i class="fas fa-minus-circle"></i> ${selectedJob.tally.unmarked} Unmarked</span>` : ''}
            </div>
          </div>

          <div class="jobs-table-wrap">
            <table class="jobs-table">
              <thead>
                <tr>
                  <th>Deployed Worker</th>
                  <th>Farm</th>
                  <th>Client Attendance (${esc(formatReadableDate(workDate))})</th>
                  <th>Clock In</th>
                  <th>Clock Out</th>
                  <th>Progress</th>
                  <th>Client Daily Note</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
      if (nextDetailHtml !== this._lastDetailHtml) {
        this._lastDetailHtml = nextDetailHtml;
        detail.innerHTML = nextDetailHtml;
      }
    }

    render() {
      if (!this.doc) return;
      const rootEl = this.doc.getElementById('trackProgressView');
      if (!rootEl) return;

      const state = this.vm.getState();
      const summary = this.vm.getOverallDaySummary();
      const jobs = this.vm.getJobs();
      const selectedJob = this.vm.getSelectedJob();

      this._syncHeaderAndToolbar(state, summary, jobs);
      this._renderJobsList(jobs, state);
      this._renderDetailScreen(selectedJob, state);
    }
  }

  return { AgencyTrackProgressView };
});
