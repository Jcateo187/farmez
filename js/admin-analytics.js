/**
 * FarmEZ Admin Reports & Analytics
 * Descriptive KPIs/charts from Firestore (clients, agencies, workers, labor_requests, job_matches).
 *
 * Job status after a match is read from Firestore job_flows when that collection is available.
 * workers_assigned on labor_requests may stay 0 until an agency records a deployment.
 * TODO(attendance/performance): No attendance or worker-performance collections exist yet.
 *   Add analytics here only after those fields are written to Firestore.
 */
(function (global) {
  'use strict';

  const GREEN = '#1f7b3e';
  const GREEN_SOFT = 'rgba(31,123,62,0.12)';
  const PALETTE = ['#1f7b3e', '#2d9f55', '#0f4b2b', '#3b82f6', '#f0a500', '#8b5cf6', '#14b8a6', '#64748b', '#ef4444', '#0ea5e9'];

  let snapshot = null;
  let filters = {
    range: 'all',
    customFrom: '',
    customTo: '',
    agencyId: '',
    service: '',
    location: '',
  };
  const charts = {
    overTime: null,
    byService: null,
    byStatus: null,
    byLocation: null,
  };
  let lastReport = null;
  let mountRoot = null;

  function api() {
    return global.farmezAPI;
  }

  function toDate(value) {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value.toDate === 'function') {
      try {
        const d = value.toDate();
        return Number.isNaN(d.getTime()) ? null : d;
      } catch (e) {
        return null;
      }
    }
    if (typeof value.seconds === 'number') {
      const d = new Date(value.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function startOfMonth(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  function startOfYear(d) {
    return new Date(d.getFullYear(), 0, 1);
  }

  function addMonths(d, n) {
    return new Date(d.getFullYear(), d.getMonth() + n, 1);
  }

  function isCompletedStatus(status) {
    const s = String(status || '').toLowerCase();
    return s === 'completed' || s === 'job completed' || s === 'rated / archived';
  }

  function locationKey(loc) {
    if (!loc) return '';
    return String(loc).split(',')[0].trim();
  }

  function jobPostedAt(job) {
    return toDate(job.date_posted || job.datePosted || job.created_at || job.createdAt);
  }

  function userCreatedAt(u) {
    return toDate(u.created_at || u.createdAt);
  }

  function jobServices(job) {
    const skills = Array.isArray(job.skills) ? job.skills.filter(Boolean) : [];
    if (skills.length) return skills.map(String);
    const wt = job.work_type || job.workType;
    return wt ? [String(wt)] : ['Unspecified'];
  }

  function countCreatedThisMonth(items, getDate) {
    const start = startOfMonth(new Date());
    let n = 0;
    items.forEach((item) => {
      const d = getDate(item);
      if (d && d >= start) n += 1;
    });
    return n;
  }

  function resolveDateBounds(f) {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let start = null;
    if (f.range === 'month') start = startOfMonth(now);
    else if (f.range === '3months') start = addMonths(startOfMonth(now), -2);
    else if (f.range === 'year') start = startOfYear(now);
    else if (f.range === 'custom') {
      if (f.customFrom) {
        start = new Date(f.customFrom);
        start.setHours(0, 0, 0, 0);
      }
      let customEnd = end;
      if (f.customTo) {
        customEnd = new Date(f.customTo);
        customEnd.setHours(23, 59, 59, 999);
      }
      return { start, end: customEnd };
    }
    return { start, end };
  }

  function filterJobs(jobs, f) {
    const { start, end } = resolveDateBounds(f);
    return (jobs || []).filter((job) => {
      const posted = jobPostedAt(job);
      if (start && (!posted || posted < start)) return false;
      if (end && posted && posted > end) return false;

      if (f.agencyId) {
        const selected = job.selected_agency_id || job.selectedAgencyId || '';
        const matchIds = job._matchAgencyIds || [];
        if (String(selected) !== String(f.agencyId) && !matchIds.map(String).includes(String(f.agencyId))) {
          return false;
        }
      }

      if (f.service) {
        const services = jobServices(job).map((s) => s.toLowerCase());
        if (!services.includes(String(f.service).toLowerCase())) return false;
      }

      if (f.location) {
        if (locationKey(job.location).toLowerCase() !== String(f.location).toLowerCase()) return false;
      }

      return true;
    });
  }

  function filterMatches(matches, jobs) {
    const jobIds = new Set((jobs || []).map((j) => j.id));
    return (matches || []).filter((m) => jobIds.has(m.labor_request_id || m.laborRequestId));
  }

  function computeKpis(users, workers, jobs) {
    const clients = (users || []).filter((u) => u.type === 'client');
    const agencies = (users || []).filter((u) => u.type === 'agency');
    const completed = (jobs || []).filter((j) => isCompletedStatus(j.status));
    return {
      clients: clients.length,
      agencies: agencies.length,
      workers: (workers || []).length,
      requests: (jobs || []).length,
      completed: completed.length,
      clientsDelta: countCreatedThisMonth(clients, userCreatedAt),
      agenciesDelta: countCreatedThisMonth(agencies, userCreatedAt),
      workersDelta: countCreatedThisMonth(workers || [], (w) => toDate(w.created_at || w.createdAt)),
      requestsDelta: countCreatedThisMonth(jobs || [], jobPostedAt),
      completedDelta: countCreatedThisMonth(completed, (j) => toDate(j.updated_at || j.updatedAt || jobPostedAt(j))),
    };
  }

  function seriesOverTime(jobs, f) {
    const { start, end } = resolveDateBounds(f);
    const endDate = end || new Date();
    let startDate = start;
    if (!startDate) {
      // All time: last 6 months window for readability
      startDate = addMonths(startOfMonth(endDate), -5);
    }
    const spanMs = endDate - startDate;
    const spanDays = Math.max(1, Math.ceil(spanMs / (24 * 60 * 60 * 1000)));
    let mode = 'month';
    if (spanDays <= 31) mode = 'day';
    else if (spanDays <= 90) mode = 'week';

    const buckets = [];
    if (mode === 'day') {
      const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
      const last = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
      while (cursor <= last) {
        buckets.push({
          key: cursor.toISOString().slice(0, 10),
          label: cursor.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          start: new Date(cursor),
          end: new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 23, 59, 59, 999),
        });
        cursor.setDate(cursor.getDate() + 1);
      }
    } else if (mode === 'week') {
      const cursor = new Date(startDate);
      cursor.setHours(0, 0, 0, 0);
      while (cursor <= endDate) {
        const weekEnd = new Date(cursor);
        weekEnd.setDate(weekEnd.getDate() + 6);
        weekEnd.setHours(23, 59, 59, 999);
        buckets.push({
          key: cursor.toISOString().slice(0, 10),
          label: cursor.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          start: new Date(cursor),
          end: weekEnd > endDate ? endDate : weekEnd,
        });
        cursor.setDate(cursor.getDate() + 7);
      }
    } else {
      let cursor = startOfMonth(startDate);
      const last = startOfMonth(endDate);
      while (cursor <= last) {
        const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999);
        buckets.push({
          key: `${cursor.getFullYear()}-${cursor.getMonth()}`,
          label: cursor.toLocaleString('default', { month: 'short', year: '2-digit' }),
          start: new Date(cursor),
          end: monthEnd,
        });
        cursor = addMonths(cursor, 1);
      }
    }

    const counts = buckets.map((b) => (jobs || []).filter((j) => {
      const d = jobPostedAt(j);
      return d && d >= b.start && d <= b.end;
    }).length);

    return { labels: buckets.map((b) => b.label), counts, mode };
  }

  function byService(jobs) {
    const map = {};
    (jobs || []).forEach((j) => {
      jobServices(j).forEach((s) => {
        map[s] = (map[s] || 0) + 1;
      });
    });
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    return {
      labels: entries.map(([k]) => k),
      counts: entries.map(([, v]) => v),
      top: entries[0] ? entries[0][0] : '—',
    };
  }

  function byStatus(jobs) {
    const map = {};
    (jobs || []).forEach((j) => {
      const s = j.status || 'Unknown';
      map[s] = (map[s] || 0) + 1;
    });
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    return {
      labels: entries.map(([k]) => k),
      counts: entries.map(([, v]) => v),
    };
  }

  /**
   * Fulfillment from labor_requests fields only.
   * Note: workers_assigned may remain 0 until agency deploy writes back to Firestore.
   */
  function fulfillment(jobs) {
    let requested = 0;
    let assigned = 0;
    (jobs || []).forEach((j) => {
      requested += Number(j.workers_needed ?? j.workersNeeded ?? 0) || 0;
      assigned += Number(j.workers_assigned ?? j.workersAssigned ?? 0) || 0;
    });
    const rate = requested > 0 ? Math.round((assigned / requested) * 1000) / 10 : 0;
    return { requested, assigned, rate };
  }

  function byLocation(jobs) {
    const map = {};
    (jobs || []).forEach((j) => {
      const key = locationKey(j.location) || 'Unspecified';
      map[key] = (map[key] || 0) + 1;
    });
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 10);
    return {
      labels: entries.map(([k]) => k),
      counts: entries.map(([, v]) => v),
    };
  }

  function agencyPerformance(users, jobs, matches) {
    const agencies = (users || []).filter((u) => u.type === 'agency');
    const nameById = {};
    agencies.forEach((a) => {
      nameById[a.id] = a.agency_name || a.agencyName || a.name || a.full_name || 'Agency';
    });

    const matchedCount = {};
    (matches || []).forEach((m) => {
      const aid = m.agency_id || m.agencyId;
      if (!aid) return;
      matchedCount[aid] = (matchedCount[aid] || 0) + 1;
      if (!nameById[aid] && (m.agency_name || m.agencyName)) {
        nameById[aid] = m.agency_name || m.agencyName;
      }
    });

    const selectedCount = {};
    const completedCount = {};
    (jobs || []).forEach((j) => {
      const aid = j.selected_agency_id || j.selectedAgencyId;
      if (!aid) return;
      selectedCount[aid] = (selectedCount[aid] || 0) + 1;
      if (isCompletedStatus(j.status)) {
        completedCount[aid] = (completedCount[aid] || 0) + 1;
      }
    });

    const ids = new Set([
      ...Object.keys(matchedCount),
      ...Object.keys(selectedCount),
      ...agencies.map((a) => String(a.id)),
    ]);

    const rows = [...ids].map((id) => {
      const matched = matchedCount[id] || 0;
      const accepted = selectedCount[id] || 0;
      const completed = completedCount[id] || 0;
      // Completion rate only when selected_agency_id links jobs to the agency.
      const rate = accepted > 0 ? Math.round((completed / accepted) * 1000) / 10 : null;
      return {
        id,
        name: nameById[id] || id,
        matched,
        accepted,
        completed,
        rate,
        sortKey: matched * 1000 + accepted * 10 + completed,
      };
    }).filter((r) => r.matched || r.accepted || r.completed);

    rows.sort((a, b) => b.sortKey - a.sortKey || a.name.localeCompare(b.name));
    return rows;
  }

  function destroyChart(key) {
    if (charts[key]) {
      try { charts[key].destroy(); } catch (e) { /* ignore */ }
      charts[key] = null;
    }
  }

  function upsertChart(key, canvasId, config) {
    if (typeof Chart === 'undefined') return null;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    destroyChart(key);
    if (typeof Chart.getChart === 'function') {
      const existing = Chart.getChart(canvas);
      if (existing) {
        try { existing.destroy(); } catch (e) { /* ignore */ }
      }
    }
    charts[key] = new Chart(canvas.getContext('2d'), config);
    return charts[key];
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function buildReport(users, workers, jobs, matches, f) {
    const filteredJobs = filterJobs(jobs, f);
    const filteredMatches = filterMatches(matches, filteredJobs);
    // Account KPIs use full user/worker lists; request metrics respect filters.
    const overviewKpis = computeKpis(users, workers, filteredJobs);

    return {
      kpis: overviewKpis,
      overTime: seriesOverTime(filteredJobs, f),
      service: byService(filteredJobs),
      status: byStatus(filteredJobs),
      fulfillment: fulfillment(filteredJobs),
      location: byLocation(filteredJobs),
      agencies: agencyPerformance(users, filteredJobs, filteredMatches),
      jobCount: filteredJobs.length,
    };
  }

  function renderKpis(kpis) {
    setText('rptKpiClients', kpis.clients);
    setText('rptKpiAgencies', kpis.agencies);
    setText('rptKpiWorkers', kpis.workers);
    setText('rptKpiRequests', kpis.requests);
    setText('rptKpiCompleted', kpis.completed);
    setText('rptKpiClientsSub', kpis.clientsDelta ? `+${kpis.clientsDelta} this month` : 'No new this month');
    setText('rptKpiAgenciesSub', kpis.agenciesDelta ? `+${kpis.agenciesDelta} this month` : 'No new this month');
    setText('rptKpiWorkersSub', kpis.workersDelta ? `+${kpis.workersDelta} this month` : 'No new this month');
    setText('rptKpiRequestsSub', kpis.requestsDelta ? `+${kpis.requestsDelta} this month` : 'In selected range');
    setText('rptKpiCompletedSub', kpis.completedDelta ? `${kpis.completedDelta} updated this month` : 'In selected range');
  }

  function renderFulfillment(ful) {
    setText('rptWorkersRequested', ful.requested);
    setText('rptWorkersAssigned', ful.assigned);
    setText('rptFulfillmentRate', `${ful.rate}%`);
  }

  function renderAgencyTable(rows) {
    const tbody = document.getElementById('rptAgencyPerfBody');
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No agency match activity for the selected filters.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td>${escapeHtml(r.name)}</td>
        <td>${r.matched}</td>
        <td>${r.accepted}</td>
        <td>${r.completed}</td>
        <td>${r.rate == null ? '—' : `${r.rate}%`}</td>
      </tr>`).join('');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderCharts(report) {
    const empty = !report.jobCount;

    upsertChart('overTime', 'rptRequestsOverTimeChart', {
      type: 'line',
      data: {
        labels: report.overTime.labels.length ? report.overTime.labels : ['—'],
        datasets: [{
          label: 'Job requests',
          data: report.overTime.counts.length ? report.overTime.counts : [0],
          borderColor: GREEN,
          backgroundColor: GREEN_SOFT,
          fill: true,
          tension: 0.3,
          pointBackgroundColor: GREEN,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0, stepSize: 1 } } },
      },
    });

    setText('rptTopService', report.service.top);
    upsertChart('byService', 'rptByServiceChart', {
      type: 'doughnut',
      data: {
        labels: report.service.labels.length ? report.service.labels : ['No data'],
        datasets: [{
          data: report.service.counts.length ? report.service.counts : [1],
          backgroundColor: report.service.counts.length
            ? PALETTE.slice(0, report.service.counts.length)
            : ['#e5e7eb'],
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
      },
    });

    upsertChart('byStatus', 'rptByStatusChart', {
      type: 'bar',
      data: {
        labels: report.status.labels.length ? report.status.labels : ['No data'],
        datasets: [{
          label: 'Requests',
          data: report.status.counts.length ? report.status.counts : [0],
          backgroundColor: GREEN,
          borderRadius: 8,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0, stepSize: 1 } } },
      },
    });

    upsertChart('byLocation', 'rptByLocationChart', {
      type: 'bar',
      data: {
        labels: report.location.labels.length ? report.location.labels : ['No data'],
        datasets: [{
          label: 'Requests',
          data: report.location.counts.length ? report.location.counts : [0],
          backgroundColor: '#0f4b2b',
          borderRadius: 8,
        }],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: true,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0, stepSize: 1 } } },
      },
    });

    const note = document.getElementById('rptEmptyNote');
    if (note) note.style.display = empty ? 'block' : 'none';
  }

  function populateFilterOptions(jobs, users) {
    const agencySel = document.getElementById('rptFilterAgency');
    const serviceSel = document.getElementById('rptFilterService');
    const locationSel = document.getElementById('rptFilterLocation');

    if (agencySel && agencySel.options.length <= 1) {
      const agencies = (users || []).filter((u) => u.type === 'agency')
        .map((a) => ({ id: a.id, name: a.agency_name || a.agencyName || a.name || a.id }))
        .sort((a, b) => a.name.localeCompare(b.name));
      agencies.forEach((a) => {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.name;
        agencySel.appendChild(opt);
      });
    }

    if (serviceSel) {
      const current = serviceSel.value;
      const services = [...new Set((jobs || []).flatMap(jobServices))].sort((a, b) => a.localeCompare(b));
      serviceSel.innerHTML = '<option value="">All services</option>';
      services.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s;
        serviceSel.appendChild(opt);
      });
      if (current && services.includes(current)) serviceSel.value = current;
    }

    if (locationSel) {
      const current = locationSel.value;
      const locs = [...new Set((jobs || []).map((j) => locationKey(j.location)).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));
      locationSel.innerHTML = '<option value="">All locations</option>';
      locs.forEach((loc) => {
        const opt = document.createElement('option');
        opt.value = loc;
        opt.textContent = loc;
        locationSel.appendChild(opt);
      });
      if (current && locs.includes(current)) locationSel.value = current;
    }
  }

  function readFiltersFromDom() {
    filters = {
      range: document.getElementById('rptFilterRange')?.value || 'all',
      customFrom: document.getElementById('rptFilterFrom')?.value || '',
      customTo: document.getElementById('rptFilterTo')?.value || '',
      agencyId: document.getElementById('rptFilterAgency')?.value || '',
      service: document.getElementById('rptFilterService')?.value || '',
      location: document.getElementById('rptFilterLocation')?.value || '',
    };
    const customWrap = document.getElementById('rptCustomDateWrap');
    if (customWrap) customWrap.style.display = filters.range === 'custom' ? 'flex' : 'none';
    return filters;
  }

  function refresh() {
    if (!snapshot) return;
    const f = readFiltersFromDom();
    const report = buildReport(snapshot.users, snapshot.workers, snapshot.jobs, snapshot.matches, f);
    lastReport = report;
    renderKpis(report.kpis);
    renderFulfillment(report.fulfillment);
    renderAgencyTable(report.agencies);
    renderCharts(report);
    setText('rptOverTimeMode', report.overTime.mode === 'day' ? 'Daily' : report.overTime.mode === 'week' ? 'Weekly' : 'Monthly');
  }

  function csvEscape(val) {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function exportCsv() {
    if (!lastReport) {
      if (typeof Swal !== 'undefined') Swal.fire('Nothing to export', 'Load analytics first.', 'info');
      return;
    }
    const lines = [];
    lines.push('FarmEZ Admin Analytics Report');
    lines.push(`Generated,${new Date().toISOString()}`);
    lines.push(`Date range,${filters.range}`);
    lines.push(`Agency filter,${filters.agencyId || 'All'}`);
    lines.push(`Service filter,${filters.service || 'All'}`);
    lines.push(`Location filter,${filters.location || 'All'}`);
    lines.push('');
    lines.push('KPI,Value');
    lines.push(`Total Clients,${lastReport.kpis.clients}`);
    lines.push(`Total Agencies,${lastReport.kpis.agencies}`);
    lines.push(`Total Workers,${lastReport.kpis.workers}`);
    lines.push(`Total Job Requests,${lastReport.kpis.requests}`);
    lines.push(`Completed Jobs,${lastReport.kpis.completed}`);
    lines.push('');
    lines.push('Fulfillment,Value');
    lines.push(`Workers Requested,${lastReport.fulfillment.requested}`);
    lines.push(`Workers Assigned,${lastReport.fulfillment.assigned}`);
    lines.push(`Fulfillment Rate %,${lastReport.fulfillment.rate}`);
    lines.push('');
    lines.push('Service,Count');
    lastReport.service.labels.forEach((label, i) => {
      lines.push(`${csvEscape(label)},${lastReport.service.counts[i]}`);
    });
    lines.push('');
    lines.push('Status,Count');
    lastReport.status.labels.forEach((label, i) => {
      lines.push(`${csvEscape(label)},${lastReport.status.counts[i]}`);
    });
    lines.push('');
    lines.push('Location,Count');
    lastReport.location.labels.forEach((label, i) => {
      lines.push(`${csvEscape(label)},${lastReport.location.counts[i]}`);
    });
    lines.push('');
    lines.push('Agency,Jobs Matched,Jobs Selected,Completed Jobs,Completion Rate %');
    lastReport.agencies.forEach((r) => {
      lines.push([
        csvEscape(r.name),
        r.matched,
        r.accepted,
        r.completed,
        r.rate == null ? '' : r.rate,
      ].join(','));
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `farmez-admin-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function annotateJobsWithMatches(jobs, matches) {
    const byJob = {};
    (matches || []).forEach((m) => {
      const jid = m.labor_request_id || m.laborRequestId;
      const aid = m.agency_id || m.agencyId;
      if (!jid || !aid) return;
      if (!byJob[jid]) byJob[jid] = [];
      byJob[jid].push(aid);
    });
    return (jobs || []).map((j) => ({
      ...j,
      _matchAgencyIds: byJob[j.id] || [],
    }));
  }

  async function loadSnapshot(users) {
    const farmez = api();
    let workers = [];
    let jobs = [];
    let matches = [];

    try {
      if (farmez?.adminGetWorkers) workers = await farmez.adminGetWorkers() || [];
      else if (farmez?.getAllWorkers) workers = await farmez.getAllWorkers() || [];
    } catch (e) {
      console.warn('Admin analytics: workers load failed', e);
      workers = [];
    }

    try {
      if (farmez?.getAllLaborRequests) jobs = await farmez.getAllLaborRequests() || [];
      else if (farmez?.queryDocuments) jobs = await farmez.queryDocuments('labor_requests') || [];
    } catch (e) {
      console.warn('Admin analytics: labor_requests load failed', e);
      jobs = [];
    }

    try {
      if (farmez?.getAllJobMatches) matches = await farmez.getAllJobMatches() || [];
      else if (farmez?.queryDocuments) matches = await farmez.queryDocuments('job_matches') || [];
    } catch (e) {
      console.warn('Admin analytics: job_matches load failed', e);
      matches = [];
    }

    jobs = annotateJobsWithMatches(jobs, matches);
    try {
      if (farmez?.listJobFlows) {
        const flows = await farmez.listJobFlows({ admin: true }) || [];
        const latest = {};
        flows.forEach((flow) => {
          if (!flow || !flow.jobId) return;
          const prev = latest[flow.jobId];
          if (!prev || String(flow.updatedAt || '') > String(prev.updatedAt || '')) latest[flow.jobId] = flow;
        });
        jobs = jobs.map((job) => {
          const flow = latest[job.id];
          if (!flow) return job;
          return { ...job, status: flow.flowStatus || job.status, _flowStatus: flow.flowStatus };
        });
      }
    } catch (e) {
      console.warn('Admin analytics: job flow status unavailable', e);
    }
    snapshot = {
      users: users || [],
      workers: Array.isArray(workers) ? workers : [],
      jobs,
      matches: Array.isArray(matches) ? matches : [],
    };
    return snapshot;
  }

  function bindUi() {
    const root = mountRoot || document.getElementById('platformView');
    if (!root) return;

    // Event delegation so remount/refresh does not stack duplicate listeners.
    if (root.dataset.rptDelegated !== '1') {
      root.dataset.rptDelegated = '1';
      root.addEventListener('change', (e) => {
        const id = e.target?.id || '';
        if (!id.startsWith('rptFilter')) return;
        refresh();
      });
      root.addEventListener('click', async (e) => {
        const exportBtn = e.target.closest('#rptExportCsvBtn');
        if (exportBtn) {
          e.preventDefault();
          exportCsv();
          return;
        }
        const refreshBtn = e.target.closest('#rptRefreshBtn');
        if (refreshBtn) {
          e.preventDefault();
          await mount(root, snapshot?.users || global.users || []);
        }
      });
    }
  }

  async function mount(rootEl, users) {
    mountRoot = rootEl || document.getElementById('platformView');
    const loading = document.getElementById('rptLoading');
    if (loading) loading.style.display = 'block';

    try {
      await loadSnapshot(users || []);
      populateFilterOptions(snapshot.jobs, snapshot.users);
      bindUi();
      refresh();
    } catch (e) {
      console.error('Admin analytics mount failed', e);
      if (typeof Swal !== 'undefined') {
        Swal.fire('Analytics error', e.message || 'Could not load analytics data.', 'error');
      }
    } finally {
      if (loading) loading.style.display = 'none';
    }
  }

  global.AdminAnalytics = {
    mount,
    refresh,
    exportCsv,
  };
})(window);
