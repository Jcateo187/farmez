/**
 * FarmEZ ViewModel — ClientAssignedWorkersViewModel
 *
 * Pure MVVM ViewModel (ZERO DOM access):
 *   - Groups contracted job flows by Agency -> Job Title -> Farm Site -> Workers
 *   - Drives search (agency, job title, farm name/location, worker name, skills)
 *   - Drives icon UX filters (all | active | pending | completed), sort order,
 *     view mode (cards | table), and farm grouping toggle
 *   - Tracks selectedAgencyKey & selectedJobId for drill-down inspection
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
  root.FarmEZMVVM.ViewModels.ClientAssignedWorkersViewModel = api.ClientAssignedWorkersViewModel;
})(typeof window !== 'undefined' ? window : globalThis, function (ObservableViewModel) {
  'use strict';

  function agencyKeyFor(entry) {
    const id = String(entry?.agencyId || entry?.flow?.agencyId || '').trim();
    const name = String(entry?.agencyName || entry?.flow?.agencyName || 'Agency').trim();
    return id || `name:${name.toLowerCase()}`;
  }

  function classifyStatusBucket(entry) {
    const status = String(entry?.flow?.flowStatus || entry?.status || '').toLowerCase();
    const hasWorkers = Array.isArray(entry?.workers) && entry.workers.length > 0;
    if (status === 'job_completed' || status === 'rated_archived') return 'completed';
    if (hasWorkers || status === 'workers_deployed' || status === 'job_in_progress' || status === 'extension_pending') {
      return 'active';
    }
    return 'pending';
  }

  function classifyQualification(entry) {
    if (entry?.contractSigned === true || entry?.qualification === 'signed') return 'signed';
    if (entry?.flow?.contract?.fileName || entry?.contractFileName) return 'signed';
    const status = String(entry?.flow?.flowStatus || entry?.status || '').toLowerCase();
    if (status === 'agreement_confirmed' || status === 'contract_pending_review' || status === 'revision_requested') {
      return 'signed';
    }
    return 'approved';
  }

  function buildFarmGroups(entry) {
    const workers = Array.isArray(entry?.workers) ? entry.workers : [];
    const declaredSites = Array.isArray(entry?.farmSites)
      ? entry.farmSites
      : (Array.isArray(entry?.job?.farmSites) ? entry.job.farmSites : (Array.isArray(entry?.flow?.farmSites) ? entry.flow.farmSites : []));

    const map = new Map();

    // Seed declared farm sites so farms awaiting worker assignment still appear clearly
    declaredSites.forEach((site, idx) => {
      const name = String(site?.name || `Farm ${idx + 1}`).trim();
      const key = String(site?.id || name.toLowerCase());
      map.set(key, {
        key,
        name,
        location: String(site?.location || entry?.job?.location || entry?.flow?.location || '').trim(),
        workersNeeded: Number(site?.workersNeeded ?? site?.workers_needed ?? 0) || 0,
        workers: [],
      });
    });

    workers.forEach((worker) => {
      const siteId = String(worker?.siteId || '').trim();
      const siteName = String(worker?.siteName || worker?.farmLabel || '').trim();
      const fallbackLoc = String(worker?.location || worker?.place || entry?.job?.location || entry?.flow?.location || '').trim();

      let target = null;
      if (siteId && map.has(siteId)) {
        target = map.get(siteId);
      } else if (siteName) {
        for (const group of map.values()) {
          if (group.name.toLowerCase() === siteName.toLowerCase()) {
            target = group;
            break;
          }
        }
      }
      if (!target && map.size === 1 && !siteName) {
        target = map.values().next().value;
      }
      if (!target) {
        const label = siteName || fallbackLoc || 'Assigned Farm';
        const key = label.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: label,
            location: fallbackLoc && fallbackLoc.toLowerCase() !== label.toLowerCase() ? fallbackLoc : '',
            workersNeeded: 0,
            workers: [],
          });
        }
        target = map.get(key);
      }
      target.workers.push(worker);
    });

    if (!map.size) {
      map.set('default', {
        key: 'default',
        name: String(entry?.job?.location || entry?.flow?.location || 'Assigned Farm').trim() || 'Assigned Farm',
        location: '',
        workersNeeded: Number(entry?.flow?.workersNeeded || entry?.job?.workersNeeded || 0) || 0,
        workers: [],
      });
    }

    return [...map.values()];
  }

  function matchesSearch(needle, textParts) {
    if (!needle) return true;
    const hay = textParts.filter(Boolean).join(' ').toLowerCase();
    return hay.includes(needle);
  }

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

  function normalizeAttendanceMark(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (raw === 'present' || raw === 'late' || raw === 'absent') return raw;
    return '';
  }

  function normalizeTimeValue(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const m = raw.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '';
    const hh = Math.max(0, Math.min(23, Number(m[1])));
    const mm = Math.max(0, Math.min(59, Number(m[2])));
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  function clampPercent(value, fallback = 0) {
    if (value === null || value === undefined || value === '') return fallback;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, n));
  }

  /**
   * Retrieve the worker's attendance, clock-in/out, progress, and note for a specific YYYY-MM-DD date.
   */
  function getWorkerLogForDate(worker, dateKey) {
    const targetDate = String(dateKey || todayLocalDateKey());
    const logs = Array.isArray(worker?.dailyLog) ? worker.dailyLog : [];
    const hit = logs.find((item) => item && String(item.date) === targetDate) || null;
    if (hit) {
      return {
        date: targetDate,
        attendance: normalizeAttendanceMark(hit.attendance),
        clockIn: normalizeTimeValue(hit.clockIn),
        clockOut: normalizeTimeValue(hit.clockOut),
        progress: hit.progress != null && hit.progress !== '' ? clampPercent(hit.progress) : clampPercent(worker?.progress, 0),
        dayShare: hit.dayShare != null && hit.dayShare !== '' ? clampPercent(hit.dayShare) : null,
        note: String(hit.note || ''),
        hasEntry: true,
        updatedBy: hit.updatedBy || '',
      };
    }
    const sameTrackDate = String(worker?.trackAttendanceDate || '') === targetDate;
    return {
      date: targetDate,
      attendance: sameTrackDate ? normalizeAttendanceMark(worker?.trackAttendance) : '',
      clockIn: sameTrackDate ? normalizeTimeValue(worker?.clockIn) : '',
      clockOut: sameTrackDate ? normalizeTimeValue(worker?.clockOut) : '',
      progress: clampPercent(worker?.progress, 0),
      dayShare: null,
      note: '',
      hasEntry: false,
      updatedBy: '',
    };
  }

  function inclusiveJobDays(startDate, endDate) {
    const a = String(startDate || '').slice(0, 10);
    const b = String(endDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return 1;
    const d1 = new Date(`${a}T12:00:00`);
    const d2 = new Date(`${b}T12:00:00`);
    if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 1;
    return Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
  }

  /**
   * Computes honest Track Progress strictly from confirmed shifts
   * (days where attendance is not absent AND both Clock In and Clock Out are confirmed).
   */
  function computeConfirmedProgress(dailyLog, totalDays) {
    const daysTotal = Math.max(1, Number(totalDays) || 1);
    const logs = Array.isArray(dailyLog) ? dailyLog : [];
    const confirmedDates = new Set();
    logs.forEach((item) => {
      if (!item || !item.date) return;
      const att = normalizeAttendanceMark(item.attendance);
      if (att === 'absent') return;
      const hasIn = Boolean(normalizeTimeValue(item.clockIn));
      const hasOut = Boolean(normalizeTimeValue(item.clockOut));
      if (hasIn && hasOut) confirmedDates.add(String(item.date));
    });
    const confirmedDays = confirmedDates.size;
    const percent = Math.min(100, Math.round((confirmedDays / daysTotal) * 100));
    return { confirmedDays, totalDays: daysTotal, percent };
  }

  /**
   * Pure builder for updating a worker's track & dailyLog for a given work day.
   * Compatible with both ClientAssignedWorkersView and Agency workerTracks sync.
   */
  function buildWorkerDayPatch(existingTrack, patch = {}) {
    const base = existingTrack && typeof existingTrack === 'object' ? { ...existingTrack } : {};
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(patch.date || ''))
      ? String(patch.date)
      : todayLocalDateKey();

    const prevLogs = Array.isArray(base.dailyLog)
      ? base.dailyLog.map((item) => ({ ...item }))
      : [];
    const prevIdx = prevLogs.findIndex((item) => item && String(item.date) === date);
    const prevEntry = prevIdx >= 0 ? prevLogs[prevIdx] : {};

    const attendance = patch.attendance !== undefined
      ? normalizeAttendanceMark(patch.attendance)
      : normalizeAttendanceMark(prevEntry.attendance || (base.attendanceDate === date ? base.attendance : ''));

    const clockIn = patch.clockIn !== undefined
      ? normalizeTimeValue(patch.clockIn)
      : normalizeTimeValue(prevEntry.clockIn || (base.attendanceDate === date ? base.clockIn : ''));

    const clockOut = patch.clockOut !== undefined
      ? normalizeTimeValue(patch.clockOut)
      : normalizeTimeValue(prevEntry.clockOut || (base.attendanceDate === date ? base.clockOut : ''));

    const effIn = attendance === 'absent' && patch.clockIn === undefined ? '' : clockIn;
    const effOut = attendance === 'absent' && patch.clockOut === undefined ? '' : clockOut;
    const isConfirmedShift = attendance !== 'absent' && Boolean(effIn) && Boolean(effOut);

    const note = patch.note !== undefined
      ? String(patch.note || '').trim().slice(0, 300)
      : String(prevEntry.note || '');

    const prevProgress = clampPercent(base.progress, 0);
    const hasExplicitProgress = patch.progress !== undefined && patch.progress !== null && patch.progress !== '';
    const totalDays = Math.max(1, Number(patch.totalDays) || 1);

    const dayEntry = {
      ...prevEntry,
      date,
      attendance,
      clockIn: effIn,
      clockOut: effOut,
      confirmed: isConfirmedShift,
      progress: hasExplicitProgress ? clampPercent(patch.progress, prevProgress) : prevProgress,
      dayShare: attendance === 'absent'
        ? 0
        : (patch.dayShare != null ? clampPercent(patch.dayShare) : (isConfirmedShift ? Math.round(100 / totalDays) : 0)),
      note,
      updatedBy: patch.updatedBy || 'client',
      at: new Date().toISOString(),
    };

    if (prevIdx >= 0) prevLogs[prevIdx] = dayEntry;
    else prevLogs.push(dayEntry);
    prevLogs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    const autoStats = computeConfirmedProgress(prevLogs, totalDays);
    const nextProgress = hasExplicitProgress
      ? clampPercent(patch.progress, prevProgress)
      : autoStats.percent;
    dayEntry.progress = nextProgress;

    const latest = prevLogs[0] || dayEntry;
    const updatedTrack = {
      ...base,
      workerId: String(base.workerId || patch.workerId || ''),
      name: String(base.name || patch.workerName || base.workerId || 'Worker'),
      progress: nextProgress,
      dailyLog: prevLogs,
      attendance: latest.attendance || base.attendance || '',
      attendanceDate: latest.date || date,
      clockIn: latest.clockIn || '',
      clockOut: latest.clockOut || '',
      note: latest.note || base.note || '',
      updatedAt: dayEntry.at,
    };

    if (latest.date === date) {
      if (attendance === 'absent') {
        updatedTrack.status = base.status === 'Finished' ? 'Finished' : 'Absent';
      } else if (nextProgress >= 100) {
        updatedTrack.status = 'Finished';
      } else if (attendance === 'present' || attendance === 'late' || clockIn) {
        updatedTrack.status = 'Working';
      }
    }

    return { track: updatedTrack, dayEntry };
  }

  class ClientAssignedWorkersViewModel extends ObservableViewModel {
    constructor() {
      super({
        entries: [],
        searchQuery: '',
        statusFilter: 'all',        // 'all' | 'active' | 'pending' | 'completed'
        qualificationFilter: 'all', // 'all' | 'approved' | 'signed'
        sortBy: 'date_desc',        // 'date_desc' | 'date_asc' | 'workers' | 'name'
        viewMode: 'table',          // 'table' (6-col Roster Grid) | 'cards' (2-col Cards)
        groupByFarm: true,
        selectedAgencyKey: null,
        selectedJobId: 'all',
        selectedWorkDate: todayLocalDateKey(),
        lastUpdatedAt: null,
      });
    }

    setEntries(rawEntries) {
      const normalized = (Array.isArray(rawEntries) ? rawEntries : []).map((entry) => {
        const statusBucket = entry.statusBucket || classifyStatusBucket(entry);
        const qualification = classifyQualification(entry);
        const contractSigned = qualification === 'signed';
        const farmGroups = buildFarmGroups(entry);
        const sortDate = String(
          entry.updatedAt
          || entry.flow?.updatedAt
          || entry.flow?.updated_at
          || entry.flow?.createdAt
          || entry.job?.datePosted
          || entry.flow?.startDate
          || ''
        );
        return {
          ...entry,
          agencyKey: agencyKeyFor(entry),
          agencyId: String(entry.agencyId || entry.flow?.agencyId || ''),
          agencyName: String(entry.agencyName || entry.flow?.agencyName || 'Agency'),
          jobId: String(entry.jobId || entry.flow?.jobId || entry.job?.id || entry.flow?.id || ''),
          jobTitle: String(entry.jobTitle || entry.flow?.jobTitle || entry.job?.title || 'Job Posting'),
          workersNeeded: Number(entry.workersNeeded || entry.flow?.workersNeeded || entry.job?.workersNeeded || 0) || 0,
          qualification,
          contractSigned,
          agencyApproved: entry.agencyApproved !== false,
          contractFileName: String(entry.contractFileName || entry.flow?.contract?.fileName || ''),
          statusBucket,
          farmGroups,
          updatedAt: sortDate,
          sortDate,
        };
      });

      // Keep selectedAgencyKey & selectedJobId valid if entries changed
      let selectedAgencyKey = this.get('selectedAgencyKey');
      let selectedJobId = this.get('selectedJobId');
      if (selectedAgencyKey && !normalized.some((e) => e.agencyKey === selectedAgencyKey)) {
        selectedAgencyKey = null;
        selectedJobId = 'all';
      } else if (selectedJobId && selectedJobId !== 'all' && !normalized.some((e) => e.jobId === selectedJobId)) {
        selectedJobId = 'all';
      }

      this.setState({
        entries: normalized,
        selectedAgencyKey,
        selectedJobId,
        lastUpdatedAt: new Date().toISOString(),
      });
    }

    setSearchQuery(query) {
      this.setState({ searchQuery: String(query || '') });
    }

    setStatusFilter(status) {
      const allowed = ['all', 'active', 'pending', 'completed'];
      const next = allowed.includes(status) ? status : 'all';
      this.setState({ statusFilter: next });
    }

    setQualificationFilter(mode) {
      const allowed = ['all', 'approved', 'signed'];
      const next = allowed.includes(mode) ? mode : 'all';
      this.setState({ qualificationFilter: next });
    }

    setSortBy(sortBy) {
      const normalized = sortBy === 'recent' ? 'date_desc' : sortBy;
      const allowed = ['date_desc', 'date_asc', 'workers', 'name'];
      const next = allowed.includes(normalized) ? normalized : 'date_desc';
      this.setState({ sortBy: next });
    }

    toggleDateSort() {
      const cur = this.get('sortBy');
      this.setState({ sortBy: cur === 'date_asc' ? 'date_desc' : 'date_asc' });
    }

    setViewMode(mode) {
      this.setState({ viewMode: mode === 'table' ? 'table' : 'cards' });
    }

    toggleGroupByFarm() {
      this.setState({ groupByFarm: !this.get('groupByFarm') });
    }

    selectAgency(agencyKey) {
      const key = agencyKey ? String(agencyKey) : null;
      this.setState({ selectedAgencyKey: key, selectedJobId: 'all' });
    }

    clearSelectedAgency() {
      this.setState({ selectedAgencyKey: null, selectedJobId: 'all' });
    }

    selectJob(jobId) {
      this.setState({ selectedJobId: jobId ? String(jobId) : 'all' });
    }

    selectJobEntry(agencyKey, jobId) {
      const key = agencyKey ? String(agencyKey) : null;
      const jid = jobId ? String(jobId) : 'all';
      this.setState({ selectedAgencyKey: key, selectedJobId: jid });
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

    /** Summarize Present / Late / Absent counts across an agency's workers for the selectedWorkDate. */
    getAttendanceSummaryForAgency(agency, dateKey) {
      const target = String(dateKey || this.get('selectedWorkDate') || todayLocalDateKey());
      const summary = { present: 0, late: 0, absent: 0, unmarked: 0, total: 0 };
      if (!agency || !Array.isArray(agency.jobs)) return summary;
      agency.jobs.forEach((jobEntry) => {
        const list = jobEntry.filteredWorkers || jobEntry.workers || [];
        list.forEach((w) => {
          summary.total += 1;
          const log = getWorkerLogForDate(w, target);
          if (log.attendance === 'present') summary.present += 1;
          else if (log.attendance === 'late') summary.late += 1;
          else if (log.attendance === 'absent') summary.absent += 1;
          else summary.unmarked += 1;
        });
      });
      return summary;
    }

    resetFilters() {
      this.setState({ searchQuery: '', statusFilter: 'all', qualificationFilter: 'all', sortBy: 'date_desc' });
    }

    /** Compute status chip counts across all entries before filtering. */
    getFilterCounts() {
      const entries = this.get('entries') || [];
      const counts = { all: entries.length, active: 0, pending: 0, completed: 0 };
      entries.forEach((e) => {
        if (counts[e.statusBucket] != null) counts[e.statusBucket] += 1;
      });
      return counts;
    }

    /** Compute approval/contract qualification chip counts across all entries. */
    getQualificationCounts() {
      const entries = this.get('entries') || [];
      const counts = { all: entries.length, approved: 0, signed: 0 };
      entries.forEach((e) => {
        if (e.contractSigned || e.qualification === 'signed') counts.signed += 1;
        else counts.approved += 1;
      });
      return counts;
    }

    /** Total approved or contract-signed jobs available in Assigned Workers. */
    getApprovedJobsCount() {
      return (this.get('entries') || []).length;
    }

    /**
     * Filter and sort individual approved / contract-signed jobs for the main Assigned Workers list.
     */
    getJobs() {
      const entries = this.get('entries') || [];
      const needle = String(this.get('searchQuery') || '').trim().toLowerCase();
      const statusFilter = this.get('statusFilter') || 'all';
      const qualFilter = this.get('qualificationFilter') || 'all';
      const sortBy = this.get('sortBy') || 'date_desc';

      const list = [];

      entries.forEach((entry) => {
        if (statusFilter !== 'all' && entry.statusBucket !== statusFilter) return;
        if (qualFilter !== 'all' && entry.qualification !== qualFilter) return;

        const qualText = entry.contractSigned ? 'contract signed notarized agreement' : 'approved by agency walk-in contract signing';
        const jobMatches = matchesSearch(needle, [
          entry.jobTitle,
          entry.agencyName,
          entry.statusLabel,
          entry.contractFileName,
          qualText,
          entry.job?.location,
          entry.flow?.location,
        ]);

        const matchingFarms = entry.farmGroups.map((farm) => {
          const farmMatches = matchesSearch(needle, [farm.name, farm.location]);
          const matchedWorkers = (jobMatches || farmMatches || !needle)
            ? farm.workers
            : farm.workers.filter((w) => matchesSearch(needle, [
                w.name,
                w.id,
                w.gender,
                w.skills,
                (w.otherSkills || []).join(' '),
                w.farmLabel,
                w.siteName,
                w.location,
                w.workStatus,
              ]));
          return {
            ...farm,
            workers: matchedWorkers,
            _matched: jobMatches || farmMatches || matchedWorkers.length > 0,
          };
        }).filter((f) => f._matched);

        if (needle && !jobMatches && !matchingFarms.length) return;

        const filteredFarmGroups = matchingFarms.length ? matchingFarms : entry.farmGroups;
        const filteredWorkers = needle
          ? filteredFarmGroups.reduce((all, f) => all.concat(f.workers), [])
          : (entry.workers || []);

        list.push({
          ...entry,
          filteredFarmGroups,
          filteredWorkers,
          workerCount: filteredWorkers.length,
          farmCount: filteredFarmGroups.length,
          farmNames: filteredFarmGroups.map((f) => f.name).filter(Boolean),
        });
      });

      list.sort((a, b) => {
        if (sortBy === 'workers') {
          return b.workerCount - a.workerCount || a.jobTitle.localeCompare(b.jobTitle);
        }
        if (sortBy === 'name') {
          return a.jobTitle.localeCompare(b.jobTitle) || a.agencyName.localeCompare(b.agencyName);
        }
        if (sortBy === 'date_asc') {
          return String(a.sortDate || '').localeCompare(String(b.sortDate || ''))
            || a.jobTitle.localeCompare(b.jobTitle);
        }
        return String(b.sortDate || '').localeCompare(String(a.sortDate || ''))
          || b.workerCount - a.workerCount;
      });

      return list;
    }

    /**
     * Group filtered entries into Partner Agencies (for the Agency drill-down
     * and Selected Agency detail panel).
     */
    getAgencies() {
      const entries = this.get('entries') || [];
      const needle = String(this.get('searchQuery') || '').trim().toLowerCase();
      const statusFilter = this.get('statusFilter') || 'all';
      const qualFilter = this.get('qualificationFilter') || 'all';
      const sortBy = this.get('sortBy') || 'recent';

      const byAgency = new Map();

      entries.forEach((entry) => {
        if (statusFilter !== 'all' && entry.statusBucket !== statusFilter) return;
        if (qualFilter !== 'all' && entry.qualification !== qualFilter) return;

        // Check if agency/job/farm/worker matches search
        const agencyOrJobMatches = matchesSearch(needle, [
          entry.agencyName,
          entry.jobTitle,
          entry.statusLabel,
          entry.job?.location,
          entry.flow?.location,
        ]);

        const matchingFarms = entry.farmGroups.map((farm) => {
          const farmMatches = matchesSearch(needle, [farm.name, farm.location]);
          const matchedWorkers = (agencyOrJobMatches || farmMatches || !needle)
            ? farm.workers
            : farm.workers.filter((w) => matchesSearch(needle, [
                w.name,
                w.id,
                w.gender,
                w.skills,
                (w.otherSkills || []).join(' '),
                w.farmLabel,
                w.siteName,
                w.location,
                w.workStatus,
              ]));
          return {
            ...farm,
            workers: matchedWorkers,
            _matched: agencyOrJobMatches || farmMatches || matchedWorkers.length > 0,
          };
        }).filter((f) => f._matched);

        if (needle && !agencyOrJobMatches && !matchingFarms.length) return;

        const filteredWorkers = matchingFarms.reduce((all, f) => all.concat(f.workers), []);

        if (!byAgency.has(entry.agencyKey)) {
          byAgency.set(entry.agencyKey, {
            key: entry.agencyKey,
            agencyId: entry.agencyId,
            agencyName: entry.agencyName,
            jobs: [],
            totalWorkers: 0,
            farmNames: new Set(),
            latestUpdatedAt: entry.updatedAt || '',
            buckets: new Set(),
          });
        }

        const bucket = byAgency.get(entry.agencyKey);
        bucket.jobs.push({
          ...entry,
          filteredFarmGroups: matchingFarms.length ? matchingFarms : entry.farmGroups,
          filteredWorkers: needle ? filteredWorkers : entry.workers,
        });
        bucket.totalWorkers += (needle ? filteredWorkers.length : (entry.workers || []).length);
        (matchingFarms.length ? matchingFarms : entry.farmGroups).forEach((f) => {
          if (f.name) bucket.farmNames.add(f.name);
        });
        bucket.buckets.add(entry.statusBucket);
        if (String(entry.updatedAt || '') > String(bucket.latestUpdatedAt || '')) {
          bucket.latestUpdatedAt = entry.updatedAt;
        }
      });

      const list = [...byAgency.values()].map((a) => {
        const sortedJobs = a.jobs.slice().sort((j1, j2) => {
          const d1 = String(j1.sortDate || j1.updatedAt || '');
          const d2 = String(j2.sortDate || j2.updatedAt || '');
          return sortBy === 'date_asc' ? d1.localeCompare(d2) : d2.localeCompare(d1);
        });
        const earliest = sortedJobs.reduce((min, j) => {
          const d = String(j.sortDate || j.updatedAt || '');
          if (!d) return min;
          return !min || d < min ? d : min;
        }, '');
        return {
          key: a.key,
          agencyId: a.agencyId,
          agencyName: a.agencyName,
          jobs: sortedJobs,
          jobCount: sortedJobs.length,
          totalWorkers: a.totalWorkers,
          farmCount: a.farmNames.size,
          farmList: [...a.farmNames],
          latestUpdatedAt: a.latestUpdatedAt,
          earliestUpdatedAt: earliest || a.latestUpdatedAt,
          primaryBucket: a.buckets.has('active')
            ? 'active'
            : (a.buckets.has('pending') ? 'pending' : 'completed'),
        };
      });

      list.sort((a, b) => {
        if (sortBy === 'workers') return b.totalWorkers - a.totalWorkers || a.agencyName.localeCompare(b.agencyName);
        if (sortBy === 'name') return a.agencyName.localeCompare(b.agencyName);
        if (sortBy === 'date_asc') {
          return String(a.earliestUpdatedAt || '').localeCompare(String(b.earliestUpdatedAt || ''))
            || a.agencyName.localeCompare(b.agencyName);
        }
        // Default: date_desc (Newest to Oldest)
        return String(b.latestUpdatedAt || '').localeCompare(String(a.latestUpdatedAt || ''))
          || b.totalWorkers - a.totalWorkers;
      });

      return list;
    }

    /** Return the currently selected agency (or null if none selected / filtered out). */
    getSelectedAgency() {
      const key = this.get('selectedAgencyKey');
      if (!key) return null;
      return this.getAgencies().find((a) => a.key === key) || null;
    }

    /** Total distinct partner agencies across all contracted entries. */
    getPartnerAgencyCount() {
      const keys = new Set((this.get('entries') || []).map((e) => e.agencyKey));
      return keys.size;
    }
  }

  Object.assign(ClientAssignedWorkersViewModel, {
    todayLocalDateKey,
    shiftDateKey,
    normalizeAttendanceMark,
    normalizeTimeValue,
    getWorkerLogForDate,
    buildWorkerDayPatch,
    computeConfirmedProgress,
    inclusiveJobDays,
  });

  return {
    ClientAssignedWorkersViewModel,
    classifyStatusBucket,
    classifyQualification,
    buildFarmGroups,
    todayLocalDateKey,
    shiftDateKey,
    normalizeAttendanceMark,
    normalizeTimeValue,
    getWorkerLogForDate,
    buildWorkerDayPatch,
    computeConfirmedProgress,
    inclusiveJobDays,
  };
});
