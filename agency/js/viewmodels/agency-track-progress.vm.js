/**
 * FarmEZ ViewModel — AgencyTrackProgressViewModel
 *
 * Pure MVVM ViewModel (ZERO DOM access):
 *   - Displays deployed job posts (Job Title + Client + Farm + Deployed Workers)
 *   - Shows the client-set daily attendance (Present / Late / Absent / Unmarked),
 *     Clock In / Clock Out, and Work Progress % for any selected work date
 *   - Supports search, attendance filtering, Newest -> Oldest date sorting,
 *     and Screen 1 (Deployed Jobs List) <-> Screen 2 (Dedicated Job Progress Screen)
 */
(function (root, factory) {
  let ObservableViewModel;
  if (typeof module === 'object' && module.exports) {
    ObservableViewModel = require('../../../shared/js/mvvm/observable.js').ObservableViewModel;
  } else {
    ObservableViewModel = root.FarmEZMVVM && root.FarmEZMVVM.ObservableViewModel;
  }
  const api = factory(ObservableViewModel);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.ViewModels = root.FarmEZMVVM.ViewModels || {};
  root.FarmEZMVVM.ViewModels.AgencyTrackProgressViewModel = api.AgencyTrackProgressViewModel;
})(typeof window !== 'undefined' ? window : globalThis, function (ObservableViewModel) {
  'use strict';

  function todayLocalDateKey(now = new Date()) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))
      ? new Date(`${dateKey}T12:00:00`)
      : new Date();
    base.setDate(base.getDate() + (Number(deltaDays) || 0));
    return todayLocalDateKey(base);
  }

  function normalizeAttendance(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'present' || raw === 'late' || raw === 'absent') return raw;
    return '';
  }

  function getWorkerDayRecord(worker, dateKey) {
    const target = String(dateKey || todayLocalDateKey());
    const logs = Array.isArray(worker?.dailyLog) ? worker.dailyLog : [];
    const hit = logs.find((item) => item && String(item.date) === target) || null;
    if (hit) {
      return {
        date: target,
        attendance: normalizeAttendance(hit.attendance),
        clockIn: String(hit.clockIn || ''),
        clockOut: String(hit.clockOut || ''),
        progress: hit.progress != null && hit.progress !== '' ? Math.max(0, Math.min(100, Math.round(Number(hit.progress) || 0))) : Math.max(0, Math.min(100, Math.round(Number(worker?.progress) || 0))),
        note: String(hit.note || ''),
        updatedBy: String(hit.updatedBy || ''),
        hasEntry: true,
      };
    }
    const sameTrackDate = String(worker?.trackAttendanceDate || '') === target;
    return {
      date: target,
      attendance: sameTrackDate ? normalizeAttendance(worker?.trackAttendance) : '',
      clockIn: sameTrackDate ? String(worker?.clockIn || '') : '',
      clockOut: sameTrackDate ? String(worker?.clockOut || '') : '',
      progress: Math.max(0, Math.min(100, Math.round(Number(worker?.progress) || 0))),
      note: sameTrackDate ? String(worker?.note || '') : '',
      updatedBy: '',
      hasEntry: false,
    };
  }

  class AgencyTrackProgressViewModel extends ObservableViewModel {
    constructor() {
      super({
        jobs: [],
        selectedWorkDate: todayLocalDateKey(),
        searchQuery: '',
        attendanceFilter: 'all', // 'all' | 'present' | 'late' | 'absent' | 'unmarked'
        sortBy: 'date_desc',     // 'date_desc' | 'date_asc' | 'title'
        selectedFlowId: null,
        lastUpdatedAt: null,
      });
    }

    setJobs(rawJobs) {
      const list = (Array.isArray(rawJobs) ? rawJobs : []).map((job) => ({
        ...job,
        flowId: String(job.flowId || job.id || ''),
        jobId: String(job.jobId || ''),
        jobTitle: String(job.jobTitle || 'Deployed Job'),
        clientId: String(job.clientId || ''),
        clientName: String(job.clientName || 'Client'),
        location: String(job.location || ''),
        statusLabel: String(job.statusLabel || ''),
        sortDate: String(job.sortDate || job.updatedAt || job.startDate || ''),
        workers: Array.isArray(job.workers) ? job.workers : [],
      }));

      let selectedFlowId = this.get('selectedFlowId');
      if (selectedFlowId && !list.some((j) => j.flowId === selectedFlowId)) {
        selectedFlowId = null;
      }

      this.setState({
        jobs: list,
        selectedFlowId,
        lastUpdatedAt: new Date().toISOString(),
      });
    }

    setSelectedWorkDate(dateKey) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return;
      this.setState({ selectedWorkDate: String(dateKey) });
    }

    shiftSelectedWorkDate(deltaDays) {
      this.setState({ selectedWorkDate: shiftDateKey(this.get('selectedWorkDate'), deltaDays) });
    }

    resetWorkDateToToday() {
      this.setState({ selectedWorkDate: todayLocalDateKey() });
    }

    setSearchQuery(q) {
      this.setState({ searchQuery: String(q || '') });
    }

    setAttendanceFilter(filter) {
      const allowed = ['all', 'present', 'late', 'absent', 'unmarked'];
      this.setState({ attendanceFilter: allowed.includes(filter) ? filter : 'all' });
    }

    setSortBy(sortBy) {
      const allowed = ['date_desc', 'date_asc', 'title'];
      this.setState({ sortBy: allowed.includes(sortBy) ? sortBy : 'date_desc' });
    }

    toggleDateSort() {
      const cur = this.get('sortBy');
      this.setState({ sortBy: cur === 'date_asc' ? 'date_desc' : 'date_asc' });
    }

    selectJob(flowId) {
      this.setState({ selectedFlowId: flowId ? String(flowId) : null });
    }

    clearSelectedJob() {
      this.setState({ selectedFlowId: null });
    }

    resetFilters() {
      this.setState({ searchQuery: '', attendanceFilter: 'all', sortBy: 'date_desc' });
    }

    /** Compute overall counts for the selectedWorkDate across all deployed jobs. */
    getOverallDaySummary() {
      const jobs = this.get('jobs') || [];
      const workDate = this.get('selectedWorkDate') || todayLocalDateKey();
      const summary = {
        totalJobs: jobs.length,
        totalWorkers: 0,
        present: 0,
        late: 0,
        absent: 0,
        unmarked: 0,
      };
      jobs.forEach((job) => {
        (job.workers || []).forEach((w) => {
          summary.totalWorkers += 1;
          const rec = getWorkerDayRecord(w, workDate);
          if (rec.attendance === 'present') summary.present += 1;
          else if (rec.attendance === 'late') summary.late += 1;
          else if (rec.attendance === 'absent') summary.absent += 1;
          else summary.unmarked += 1;
        });
      });
      return summary;
    }

    /** Return enriched, filtered, and sorted deployed jobs with each worker's day attendance. */
    getJobs() {
      const jobs = this.get('jobs') || [];
      const workDate = this.get('selectedWorkDate') || todayLocalDateKey();
      const needle = String(this.get('searchQuery') || '').trim().toLowerCase();
      const attFilter = this.get('attendanceFilter') || 'all';
      const sortBy = this.get('sortBy') || 'date_desc';

      const out = [];
      jobs.forEach((job) => {
        const enrichedWorkers = (job.workers || []).map((w) => ({
          ...w,
          dayRecord: getWorkerDayRecord(w, workDate),
        }));

        const tally = { present: 0, late: 0, absent: 0, unmarked: 0 };
        enrichedWorkers.forEach((w) => {
          const att = w.dayRecord.attendance || 'unmarked';
          if (tally[att] != null) tally[att] += 1;
        });

        const jobMetaMatches = !needle || [
          job.jobTitle,
          job.clientName,
          job.location,
          job.statusLabel,
        ].filter(Boolean).join(' ').toLowerCase().includes(needle);

        const visibleWorkers = enrichedWorkers.filter((w) => {
          const attKey = w.dayRecord.attendance || 'unmarked';
          if (attFilter !== 'all' && attKey !== attFilter) return false;
          if (!needle || jobMetaMatches) return true;
          return [
            w.name,
            w.id,
            w.gender,
            w.farmName,
            w.location,
            w.skills,
            w.dayRecord.note,
            attKey,
          ].filter(Boolean).join(' ').toLowerCase().includes(needle);
        });

        if (attFilter !== 'all' && !visibleWorkers.length) return;
        if (needle && !jobMetaMatches && !visibleWorkers.length) return;

        out.push({
          ...job,
          workersWithDay: enrichedWorkers,
          visibleWorkers,
          tally,
        });
      });

      out.sort((a, b) => {
        if (sortBy === 'title') return a.jobTitle.localeCompare(b.jobTitle);
        if (sortBy === 'date_asc') return String(a.sortDate || '').localeCompare(String(b.sortDate || ''));
        return String(b.sortDate || '').localeCompare(String(a.sortDate || ''));
      });

      return out;
    }

    getSelectedJob() {
      const fid = this.get('selectedFlowId');
      if (!fid) return null;
      return this.getJobs().find((j) => j.flowId === fid)
        || (this.get('jobs') || []).map((job) => {
          const workDate = this.get('selectedWorkDate') || todayLocalDateKey();
          const enrichedWorkers = (job.workers || []).map((w) => ({
            ...w,
            dayRecord: getWorkerDayRecord(w, workDate),
          }));
          const tally = { present: 0, late: 0, absent: 0, unmarked: 0 };
          enrichedWorkers.forEach((w) => {
            const att = w.dayRecord.attendance || 'unmarked';
            if (tally[att] != null) tally[att] += 1;
          });
          return { ...job, workersWithDay: enrichedWorkers, visibleWorkers: enrichedWorkers, tally };
        }).find((j) => j.flowId === fid)
        || null;
    }
  }

  Object.assign(AgencyTrackProgressViewModel, {
    todayLocalDateKey,
    shiftDateKey,
    normalizeAttendance,
    getWorkerDayRecord,
  });

  return {
    AgencyTrackProgressViewModel,
    todayLocalDateKey,
    shiftDateKey,
    normalizeAttendance,
    getWorkerDayRecord,
  };
});
