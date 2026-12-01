/**
 * Demo workforce seed for descriptive analytics (Objective 3).
 * Uses DEMO-W-* IDs so agency dropSampleWorkers (WRK-*) does not strip them.
 * Seeds workers + attendance/progress history into localStorage when the pool is empty.
 */
(function (global) {
  'use strict';

  const SEED_FLAG_PREFIX = 'farmez_workforce_seed_v1_';
  const RATINGS_KEY = 'farmez_agency_ratings';

  function ymdDaysAgo(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
  }

  function isoDaysAgo(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString();
  }

  function buildDailyLog(pattern) {
    // pattern: array of { offset, attendance, progress, note }
    return (pattern || []).map((row) => ({
      date: ymdDaysAgo(row.offset),
      attendance: row.attendance || 'present',
      dayShare: row.progress != null ? row.progress : 8,
      note: row.note || '',
      at: isoDaysAgo(row.offset),
    }));
  }

  function demoWorkers(agencyId) {
    const city = 'Bacolod City';
    const province = 'Negros Occidental';
    const base = [
      { id: 'DEMO-W-01', fullName: 'Juan Dela Cruz', skills: ['Sugarcane Harvesting', 'Loading and Hauling'], experience: 6, status: 'Deployed', rate: 480 },
      { id: 'DEMO-W-02', fullName: 'Maria Santos', skills: ['Sugarcane Harvesting', 'Weeding'], experience: 4, status: 'Deployed', rate: 460 },
      { id: 'DEMO-W-03', fullName: 'Pedro Reyes', skills: ['Rice Planting', 'Irrigation Assistance'], experience: 8, status: 'Available', rate: 470 },
      { id: 'DEMO-W-04', fullName: 'Ana Lopez', skills: ['Corn Harvesting', 'Loading and Hauling'], experience: 3, status: 'Available', rate: 450 },
      { id: 'DEMO-W-05', fullName: 'Carlo Mendoza', skills: ['Land Preparation', 'Fertilizer Application'], experience: 5, status: 'Deployed', rate: 455 },
      { id: 'DEMO-W-06', fullName: 'Liza Gomez', skills: ['Weeding', 'Pesticide Assistance'], experience: 2, status: 'Available', rate: 450 },
      { id: 'DEMO-W-07', fullName: 'Rico Navarro', skills: ['Sugarcane Harvesting', 'Post-Harvest Handling'], experience: 7, status: 'Unavailable', rate: 490, reason: 'Family leave' },
      { id: 'DEMO-W-08', fullName: 'Elena Cruz', skills: ['Livestock Support', 'Irrigation Assistance'], experience: 4, status: 'Available', rate: 465 },
      { id: 'DEMO-W-09', fullName: 'Mark Villanueva', skills: ['Loading and Hauling', 'Land Preparation'], experience: 5, status: 'Deployed', rate: 475 },
      { id: 'DEMO-W-10', fullName: 'Sofia Ramos', skills: ['Rice Planting', 'Weeding'], experience: 3, status: 'Available', rate: 450 },
      { id: 'DEMO-W-11', fullName: 'Diego Torres', skills: ['Sugarcane Harvesting', 'Fertilizer Application'], experience: 9, status: 'Deployed', rate: 500 },
      { id: 'DEMO-W-12', fullName: 'Grace Aquino', skills: ['Corn Harvesting', 'Post-Harvest Handling'], experience: 4, status: 'Inactive', rate: 450, reason: 'Seasonal break' },
    ];

    const attendancePatterns = {
      'DEMO-W-01': [
        { offset: 0, attendance: 'present', progress: 12 },
        { offset: 1, attendance: 'present', progress: 10 },
        { offset: 2, attendance: 'late', progress: 8 },
        { offset: 3, attendance: 'present', progress: 11 },
        { offset: 4, attendance: 'present', progress: 9 },
        { offset: 5, attendance: 'absent', progress: 0, note: 'Sick' },
        { offset: 6, attendance: 'present', progress: 10 },
        { offset: 7, attendance: 'present', progress: 12 },
        { offset: 8, attendance: 'present', progress: 9 },
        { offset: 9, attendance: 'present', progress: 11 },
        { offset: 10, attendance: 'late', progress: 7 },
        { offset: 11, attendance: 'present', progress: 10 },
        { offset: 12, attendance: 'present', progress: 12 },
        { offset: 13, attendance: 'present', progress: 10 },
      ],
      'DEMO-W-02': [
        { offset: 0, attendance: 'present', progress: 9 },
        { offset: 1, attendance: 'present', progress: 10 },
        { offset: 2, attendance: 'present', progress: 8 },
        { offset: 3, attendance: 'absent', progress: 0 },
        { offset: 4, attendance: 'present', progress: 9 },
        { offset: 5, attendance: 'present', progress: 10 },
        { offset: 6, attendance: 'late', progress: 6 },
        { offset: 7, attendance: 'present', progress: 9 },
        { offset: 8, attendance: 'present', progress: 11 },
        { offset: 9, attendance: 'present', progress: 8 },
        { offset: 10, attendance: 'present', progress: 10 },
        { offset: 11, attendance: 'present', progress: 9 },
        { offset: 12, attendance: 'present', progress: 10 },
        { offset: 13, attendance: 'present', progress: 9 },
      ],
      'DEMO-W-05': [
        { offset: 0, attendance: 'present', progress: 8 },
        { offset: 1, attendance: 'present', progress: 8 },
        { offset: 2, attendance: 'present', progress: 7 },
        { offset: 3, attendance: 'present', progress: 9 },
        { offset: 4, attendance: 'late', progress: 5 },
        { offset: 5, attendance: 'present', progress: 8 },
        { offset: 6, attendance: 'present', progress: 8 },
        { offset: 7, attendance: 'absent', progress: 0 },
        { offset: 8, attendance: 'present', progress: 9 },
        { offset: 9, attendance: 'present', progress: 8 },
        { offset: 10, attendance: 'present', progress: 7 },
        { offset: 11, attendance: 'present', progress: 8 },
        { offset: 12, attendance: 'present', progress: 9 },
        { offset: 13, attendance: 'present', progress: 8 },
      ],
      'DEMO-W-09': [
        { offset: 0, attendance: 'present', progress: 11 },
        { offset: 1, attendance: 'present', progress: 10 },
        { offset: 2, attendance: 'present', progress: 12 },
        { offset: 3, attendance: 'present', progress: 11 },
        { offset: 4, attendance: 'present', progress: 10 },
        { offset: 5, attendance: 'present', progress: 11 },
        { offset: 6, attendance: 'late', progress: 8 },
        { offset: 7, attendance: 'present', progress: 10 },
        { offset: 8, attendance: 'present', progress: 12 },
        { offset: 9, attendance: 'present', progress: 11 },
        { offset: 10, attendance: 'present', progress: 10 },
        { offset: 11, attendance: 'absent', progress: 0 },
        { offset: 12, attendance: 'present', progress: 11 },
        { offset: 13, attendance: 'present', progress: 10 },
      ],
      'DEMO-W-11': [
        { offset: 0, attendance: 'present', progress: 14 },
        { offset: 1, attendance: 'present', progress: 13 },
        { offset: 2, attendance: 'present', progress: 15 },
        { offset: 3, attendance: 'present', progress: 12 },
        { offset: 4, attendance: 'present', progress: 14 },
        { offset: 5, attendance: 'present', progress: 13 },
        { offset: 6, attendance: 'present', progress: 14 },
        { offset: 7, attendance: 'present', progress: 15 },
        { offset: 8, attendance: 'late', progress: 10 },
        { offset: 9, attendance: 'present', progress: 13 },
        { offset: 10, attendance: 'present', progress: 14 },
        { offset: 11, attendance: 'present', progress: 12 },
        { offset: 12, attendance: 'present', progress: 14 },
        { offset: 13, attendance: 'present', progress: 13 },
      ],
    };

    const defaultLog = [
      { offset: 0, attendance: 'present', progress: 8 },
      { offset: 1, attendance: 'present', progress: 8 },
      { offset: 2, attendance: 'present', progress: 7 },
      { offset: 3, attendance: 'late', progress: 5 },
      { offset: 4, attendance: 'present', progress: 8 },
      { offset: 5, attendance: 'present', progress: 8 },
      { offset: 6, attendance: 'absent', progress: 0 },
      { offset: 7, attendance: 'present', progress: 9 },
      { offset: 8, attendance: 'present', progress: 8 },
      { offset: 9, attendance: 'present', progress: 8 },
      { offset: 10, attendance: 'present', progress: 7 },
      { offset: 11, attendance: 'present', progress: 8 },
      { offset: 12, attendance: 'present', progress: 8 },
      { offset: 13, attendance: 'present', progress: 9 },
    ];

    return base.map((row, index) => {
      const log = buildDailyLog(attendancePatterns[row.id] || defaultLog);
      const today = log.find((entry) => entry.date === ymdDaysAgo(0)) || log[0];
      const progress = Math.min(100, log.reduce((sum, entry) => sum + (Number(entry.dayShare) || 0), 0));
      const deployed = row.status === 'Deployed';
      return {
        id: row.id,
        fullName: row.fullName,
        contact: `09${String(171000000 + index).slice(0, 9)}`,
        skills: row.skills,
        experience: row.experience,
        status: row.status,
        unavailableReason: row.reason || '',
        dailyRate: row.rate,
        street: `Purok ${index + 1}`,
        city,
        province,
        location: `${city}, ${province}`,
        createdAt: isoDaysAgo(40 + index),
        agencyId,
        workAttendance: today ? { date: today.date, mark: today.attendance } : null,
        deployment: deployed
          ? {
            flowId: 'demo_flow_harvest_a',
            status: 'in_progress',
            fieldStatus: 'Working',
            progress,
            dailyLog: log,
            attendance: today ? { date: today.date, mark: today.attendance } : null,
            startDate: ymdDaysAgo(14),
            endDate: ymdDaysAgo(-7),
            place: 'Block A — Bacolod',
            siteName: 'Farm Block A',
          }
          : {
            status: 'not_assigned',
            progress: 0,
            dailyLog: row.status === 'Available' ? log.slice(0, 5) : [],
          },
        _seed: true,
      };
    });
  }

  function seedAgencyRatings(agencyId) {
    if (!agencyId) return;
    try {
      const all = JSON.parse(localStorage.getItem(RATINGS_KEY) || '{}') || {};
      const key = String(agencyId);
      const existing = Array.isArray(all[key]) ? all[key] : [];
      if (existing.length >= 3) return;
      const samples = [
        { score: 5, comment: 'Crew arrived on time and finished the block.', ratedAt: isoDaysAgo(12), jobId: 'demo_job_1', clientName: 'Demo Farm Owner' },
        { score: 4, comment: 'Good harvest pace; one late day.', ratedAt: isoDaysAgo(20), jobId: 'demo_job_2', clientName: 'Demo Farm Owner' },
        { score: 5, comment: 'Reliable sugarcane team.', ratedAt: isoDaysAgo(35), jobId: 'demo_job_3', clientName: 'Demo Farm Owner' },
      ];
      all[key] = existing.concat(samples.slice(0, 3 - existing.length));
      localStorage.setItem(RATINGS_KEY, JSON.stringify(all));
    } catch (e) { /* ignore */ }
  }

  function workersStorageKey(agencyId) {
    return `farmez_agency_${agencyId || 'session'}_workers`;
  }

  function seedFlagKey(agencyId) {
    return `${SEED_FLAG_PREFIX}${agencyId || 'session'}`;
  }

  function ensureAgencyWorkforceSeed(options) {
    const agencyId = options?.agencyId || 'session';
    const force = !!options?.force;
    const flag = seedFlagKey(agencyId);
    try {
      if (!force && localStorage.getItem(flag) === '1') {
        // Still ensure ratings exist for analytics demos
        seedAgencyRatings(agencyId);
        return { seeded: false, reason: 'already_seeded' };
      }
    } catch (e) { /* continue */ }

    let current = [];
    try {
      current = JSON.parse(localStorage.getItem(workersStorageKey(agencyId)) || '[]') || [];
    } catch (e) {
      current = [];
    }
    const realCount = (Array.isArray(current) ? current : []).filter((w) => w && !String(w.id || '').startsWith('DEMO-W-')).length;
    if (!force && realCount >= 8) {
      try { localStorage.setItem(flag, '1'); } catch (e) { /* ignore */ }
      seedAgencyRatings(agencyId);
      return { seeded: false, reason: 'enough_real_workers', count: realCount };
    }

    const seeded = demoWorkers(agencyId);
    const keep = (Array.isArray(current) ? current : []).filter((w) => w && !String(w.id || '').startsWith('DEMO-W-'));
    const next = keep.concat(seeded);
    try {
      localStorage.setItem(workersStorageKey(agencyId), JSON.stringify(next));
      localStorage.setItem(flag, '1');
    } catch (e) {
      return { seeded: false, reason: 'storage_error', error: String(e && e.message || e) };
    }
    seedAgencyRatings(agencyId);
    return { seeded: true, count: seeded.length, total: next.length };
  }

  function summarizeSeedCoverage() {
    return {
      workers: '12 DEMO-W-* workers with skills, rates, status (Available/Deployed/Unavailable/Inactive)',
      attendance: '14-day present/absent/late logs on deployed workers',
      performance: 'daily progress (dayShare) rolled into deployment.progress',
      ratings: '3 sample client ratings in farmez_agency_ratings',
      missing: [
        'No dedicated Firestore attendance/performance collections (metrics live on worker tracks)',
        'Average response time needs approve/decline timestamps on job flows',
        'SEED_JOB_REQUESTS in mock registry remains unused for admin job lists',
      ],
    };
  }

  global.FarmEZWorkforceSeed = {
    ensureAgencyWorkforceSeed,
    demoWorkers,
    summarizeSeedCoverage,
    SEED_FLAG_PREFIX,
  };
})(window);
