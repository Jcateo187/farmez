/**
 * FarmEZ MVVM Unit & Boundary Verification Suite
 * Run with: node tests/mvvm-check.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { ObservableViewModel, createCommand } = require('../shared/js/mvvm/observable.js');
const JobPost = require('../shared/js/models/job-post.model.js');
const JobFlow = require('../shared/js/models/job-flow.model.js');
const MatchResult = require('../shared/js/models/match-result.model.js');
const Notification = require('../shared/js/models/notification.model.js');
const { ClientJobPostingViewModel } = require('../client/js/viewmodels/client-job-posting.vm.js');
const { ClientAssignedWorkersViewModel } = require('../client/js/viewmodels/client-assigned-workers.vm.js');
const { AgencyRequestsViewModel } = require('../agency/js/viewmodels/agency-requests.vm.js');
const { AgencyTrackProgressViewModel } = require('../agency/js/viewmodels/agency-track-progress.vm.js');
const { AdminMonitoringViewModel } = require('../admin/js/viewmodels/admin-monitoring.vm.js');

const failures = [];

async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  FAIL  ${name}: ${err.message}`);
  }
}

async function run() {
  console.log('Running FarmEZ MVVM verification...');

  // 1. Strict MVVM boundary check: Models & ViewModels must never touch document.* directly
  await test('Models and ViewModels have zero direct DOM (document.*) access', () => {
    const dirs = [
      path.join(__dirname, '..', 'shared', 'js', 'models'),
      path.join(__dirname, '..', 'client', 'js', 'viewmodels'),
      path.join(__dirname, '..', 'agency', 'js', 'viewmodels'),
      path.join(__dirname, '..', 'admin', 'js', 'viewmodels'),
    ];
    for (const dir of dirs) {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.js')) continue;
        const src = fs.readFileSync(path.join(dir, file), 'utf8');
        assert.ok(!/\bdocument\s*\./.test(src), `${file} accesses document.* directly (violates MVVM)`);
      }
    }
  });

  // 2. ObservableViewModel reactivity & watch
  await test('ObservableViewModel notifies only changed keys and supports dispose()', async () => {
    const vm = new ObservableViewModel({ count: 0, busy: false, error: null });
    const watched = [];
    vm.watch('count', (val) => watched.push(val));
    vm.setState({ count: 1 });
    vm.setState({ count: 1 }); // unchanged — should not re-fire
    vm.setState({ count: 2 });
    assert.deepStrictEqual(watched, [1, 2]);

    const cmd = createCommand(vm, 'busy', async () => {
      assert.strictEqual(vm.get('busy'), true);
      return 'ok';
    });
    const res = await cmd();
    assert.strictEqual(res, 'ok');
    assert.strictEqual(vm.get('busy'), false);

    vm.dispose();
    vm.setState({ count: 3 });
    assert.deepStrictEqual(watched, [1, 2]);
  });

  // 3. JobPost domain validation
  await test('JobPost.validate enforces rate >= 450, valid dates, and required fields', () => {
    const badRate = JobPost.validate({
      clientId: 'c1',
      title: 'Sugarcane Harvest',
      skills: ['Harvesting'],
      workersNeeded: 5,
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      startTime: '06:00',
      endTime: '15:00',
      hourlyRate: 300,
      experienceYears: 1,
    });
    assert.strictEqual(badRate.valid, false);
    assert.ok(badRate.errors.some((e) => e.includes('450')));

    const badDates = JobPost.validate({
      clientId: 'c1',
      title: 'Sugarcane Harvest',
      skills: ['Harvesting'],
      workersNeeded: 5,
      startDate: '2026-12-15',
      endDate: '2026-12-10',
      startTime: '06:00',
      endTime: '15:00',
      hourlyRate: 500,
      experienceYears: 1,
    });
    assert.strictEqual(badDates.valid, false);

    const good = JobPost.validate({
      clientId: 'c1',
      title: 'Sugarcane Harvest',
      skills: ['Harvesting'],
      farmSites: [{ name: 'North Field', location: 'Bacolod', workersNeeded: 6, latitude: 10.67, longitude: 122.95 }],
      startDate: '2026-12-10',
      endDate: '2026-12-15',
      startTime: '06:00',
      endTime: '15:00',
      hourlyRate: 500,
      experienceYears: 2,
    });
    assert.strictEqual(good.valid, true);
    assert.strictEqual(good.normalized.workersNeeded, 6);
    assert.strictEqual(good.normalized.location, 'Bacolod');
  });

  // 4. ClientJobPostingViewModel end-to-end with mocked Supabase + Firebase DSS API
  await test('ClientJobPostingViewModel creates job, runs DSS matching, and sends to agency', async () => {
    const savedRequests = [];
    const savedFlows = [];
    const updatedRequests = [];
    let dssCalled = false;

    const mockApi = {
      DEFAULT_WEIGHTS: { skillMatch: 0.30, locationProximity: 0.20, workerCapacity: 0.15, rateMatch: 0.10, experience: 0.10, rating: 0.15 },
      async createLaborRequest(payload) {
        savedRequests.push(payload);
        return 'lr_test_101';
      },
      async getLaborRequestsByClient(cid) {
        return savedRequests.filter((r) => r.client_id === cid).map((r) => ({ ...r, id: 'lr_test_101' }));
      },
      async getMatchesForRequest() {
        return [{ labor_request_id: 'lr_test_101', agency_id: 'ag_1', agency_name: 'Negros Crew', compatibility_score: 0.88, match_rank: 1 }];
      },
      async matchRequestToAgencies(reqId, weights) {
        dssCalled = true;
        assert.strictEqual(reqId, 'lr_test_101');
        assert.strictEqual(weights.rating, 0.15);
        return [{ agency_id: 'ag_1', agency_name: 'Negros Crew', score: 0.88, distance_km: 4.2, breakdown: { skill: 1 } }];
      },
      async saveJobFlow(id, flow) {
        savedFlows.push({ id, flow });
        return id;
      },
      async updateLaborRequest(id, patch) {
        updatedRequests.push({ id, patch });
      },
      async recordUnrecognizedServices() { return { recorded: 0 }; },
    };

    const vm = new ClientJobPostingViewModel({ apiProvider: () => mockApi });
    let matchCallbackRows = null;

    const created = await vm.createJobPost({
      clientId: 'client_1',
      title: 'Rice Planting Crew',
      skills: ['Planting'],
      workersNeeded: 8,
      startDate: '2026-12-10',
      endDate: '2026-12-14',
      startTime: '06:00',
      endTime: '15:00',
      hourlyRate: 480,
      experienceYears: 1,
    }, {
      onDssMatches: (rows) => { matchCallbackRows = rows; },
    });

    // Allow microtask queue for async DSS matching to complete
    await new Promise((r) => setTimeout(r, 20));

    assert.strictEqual(created.id, 'lr_test_101');
    assert.strictEqual(dssCalled, true);
    assert.strictEqual(vm.get('jobs').length, 1);
    assert.strictEqual(matchCallbackRows.length, 1);
    assert.strictEqual(matchCallbackRows[0].score, 88);

    // Send request to matched agency
    await vm.sendRequestToAgency(
      created,
      { id: 'flow_lr_test_101_ag_1', jobId: created.id, clientId: 'client_1', agencyId: 'ag_1', flowStatus: 'request_sent' },
      { id: 'ag_1', name: 'Negros Crew' }
    );
    assert.strictEqual(savedFlows.length, 1);
    assert.strictEqual(updatedRequests.length, 1);
    assert.strictEqual(updatedRequests[0].patch.selected_agency_id, 'ag_1');
    assert.strictEqual(vm.get('syncStatus'), 'synced');
    assert.strictEqual(vm.get('error'), null);
  });

  // 5. ClientJobPostingViewModel surfaces DB errors cleanly (never silent)
  await test('ClientJobPostingViewModel surfaces save errors in reactive error state', async () => {
    const failingApi = {
      async saveJobFlow() { throw new Error('Simulated Supabase failure'); },
      async updateLaborRequest() {},
    };
    const vm = new ClientJobPostingViewModel({ apiProvider: () => failingApi });
    let threw = false;
    try {
      await vm.sendRequestToAgency({ id: 'lr_1' }, { id: 'flow_1' }, { id: 'ag_1', name: 'A' });
    } catch (e) {
      threw = true;
    }
    assert.strictEqual(threw, true);
    assert.strictEqual(vm.get('syncStatus'), 'error');
    assert.ok(vm.get('error').includes('Simulated Supabase failure'));
  });

  // 6. AgencyRequestsViewModel loads enriched matches & tracks incoming counts reactively
  await test('AgencyRequestsViewModel enriches DSS matches and summarizes Realtime flows', async () => {
    let pushFlows = null;
    const mockApi = {
      async getMatchesForAgency(aid) {
        return [{ labor_request_id: 'lr_99', agency_id: aid, agency_name: 'AgriCo', compatibility_score: 0.91, match_rank: 1 }];
      },
      async getLaborRequest(id) {
        return { id, client_id: 'c9', title: 'Cane Cutting', workers_needed: 10, hourly_rate: 500 };
      },
      subscribeJobFlows(_scope, cb) {
        pushFlows = cb;
        return () => {};
      },
      async saveJobFlow(id) { return id; },
    };

    const vm = new AgencyRequestsViewModel({ apiProvider: () => mockApi });
    const enriched = await vm.loadMatches('ag_9', 5);
    assert.strictEqual(enriched.length, 1);
    assert.strictEqual(enriched[0].title, 'Cane Cutting');
    assert.strictEqual(enriched[0].score, 91);

    vm.startSync('ag_9', 'AgriCo');
    pushFlows([
      { id: 'f1', flowStatus: 'request_sent', updatedAt: '2026-12-07T10:00:00Z' },
      { id: 'f2', flowStatus: 'workers_deployed', updatedAt: '2026-12-07T09:00:00Z' },
      { id: 'f3', flowStatus: 'job_completed', updatedAt: '2026-12-07T08:00:00Z' },
    ]);
    assert.deepStrictEqual(vm.get('counts'), { total: 3, incoming: 1, inProgress: 1, completed: 1, rejected: 0 });
  });

  // 7. AdminMonitoringViewModel aggregates jobs, flows, and matches
  await test('AdminMonitoringViewModel aggregates KPI counts across jobs, flows, and matches', async () => {
    const mockApi = {
      async getAllLaborRequests() {
        return [{ id: 'lr_1', title: 'Harvest', client_id: 'c1' }, { id: 'lr_2', title: 'Weeding', client_id: 'c2' }];
      },
      async listJobFlows() {
        return [{ id: 'f1', flowStatus: 'request_sent' }, { id: 'f2', flowStatus: 'job_completed' }];
      },
      async getAllJobMatches() {
        return [{ labor_request_id: 'lr_1', agency_id: 'ag_1', compatibility_score: 0.85 }];
      },
    };
    const vm = new AdminMonitoringViewModel({ apiProvider: () => mockApi });
    await vm.loadAll();
    const counts = vm.get('counts');
    assert.strictEqual(counts.totalJobs, 2);
    assert.strictEqual(counts.matchedJobs, 1);
    assert.strictEqual(counts.totalFlows, 2);
    assert.strictEqual(counts.incoming, 1);
    assert.strictEqual(counts.completed, 1);
  });

  // 8. Notification model normalization
  await test('Notification.fromRecord normalizes snake_case and camelCase records', () => {
    const n = Notification.fromRecord({ id: 'n1', user_id: 'u1', title: 'New Request', ref_id: 'lr_1', read: false });
    assert.strictEqual(n.userId, 'u1');
    assert.strictEqual(n.refId, 'lr_1');
    assert.strictEqual(n.read, false);
  });

  // 9. ClientAssignedWorkersViewModel: agency grouping, search, filters, and farm-grouped drill-down
  await test('ClientAssignedWorkersViewModel groups by agency, filters by search, and drills into job titles + farm workers', () => {
    const vm = new ClientAssignedWorkersViewModel();
    vm.setEntries([
      {
        agencyId: 'ag_1',
        agencyName: 'GreenHarvest Labor',
        jobId: 'job_1',
        jobTitle: 'Sugarcane Harvest Crew',
        flow: { id: 'f1', flowStatus: 'workers_deployed', updatedAt: '2026-12-07T10:00:00Z' },
        farmSites: [
          { id: 'site_a', name: 'North Hacienda', location: 'Silay City', workersNeeded: 2 },
          { id: 'site_b', name: 'South Plot', location: 'Talisay City', workersNeeded: 1 },
        ],
        workers: [
          { id: 'w1', name: 'Juan Dela Cruz', skills: 'Harvesting', siteId: 'site_a', siteName: 'North Hacienda' },
          { id: 'w2', name: 'Pedro Santos', skills: 'Loading', siteId: 'site_b', siteName: 'South Plot' },
        ],
      },
      {
        agencyId: 'ag_1',
        agencyName: 'GreenHarvest Labor',
        jobId: 'job_2',
        jobTitle: 'Irrigation Maintenance',
        flow: { id: 'f2', flowStatus: 'job_completed', updatedAt: '2026-12-06T09:00:00Z' },
        farmSites: [{ id: 'site_a', name: 'North Hacienda', location: 'Silay City', workersNeeded: 1 }],
        workers: [{ id: 'w3', name: 'Lito Reyes', skills: 'Irrigation', siteId: 'site_a', siteName: 'North Hacienda' }],
      },
      {
        agencyId: 'ag_2',
        agencyName: 'Visayas AgriCrew',
        jobId: 'job_3',
        jobTitle: 'Rice Transplanting',
        flow: { id: 'f3', flowStatus: 'agreement_confirmed', updatedAt: '2026-12-07T11:00:00Z' },
        farmSites: [{ id: 'site_c', name: 'East Paddy', location: 'Bago City', workersNeeded: 4 }],
        workers: [],
      },
    ]);

    assert.strictEqual(vm.getPartnerAgencyCount(), 2);
    const agenciesDesc = vm.getAgencies();
    assert.strictEqual(agenciesDesc.length, 2);
    // Default sort is date_desc (Newest -> Oldest): Visayas (11:00) before GreenHarvest (10:00)
    assert.strictEqual(agenciesDesc[0].agencyName, 'Visayas AgriCrew');
    assert.strictEqual(agenciesDesc[1].agencyName, 'GreenHarvest Labor');

    // Toggle date sort to Oldest -> Newest (date_asc): GreenHarvest (Dec 6) before Visayas (Dec 7)
    vm.toggleDateSort();
    assert.strictEqual(vm.get('sortBy'), 'date_asc');
    const agenciesAsc = vm.getAgencies();
    assert.strictEqual(agenciesAsc[0].agencyName, 'GreenHarvest Labor');
    assert.strictEqual(agenciesAsc[0].jobs[0].jobTitle, 'Irrigation Maintenance'); // older job first
    assert.strictEqual(agenciesAsc[0].jobs[1].jobTitle, 'Sugarcane Harvest Crew'); // newer job second

    // Toggle back to Newest -> Oldest (date_desc)
    vm.toggleDateSort();
    assert.strictEqual(vm.get('sortBy'), 'date_desc');

    // Select GreenHarvest Labor (opens Screen 2) and verify job titles & workers grouped by farm
    vm.selectAgency('ag_1');
    const selected = vm.getSelectedAgency();
    assert.strictEqual(selected.agencyName, 'GreenHarvest Labor');
    assert.strictEqual(selected.jobCount, 2);
    assert.strictEqual(selected.totalWorkers, 3);
    assert.strictEqual(selected.jobs[0].jobTitle, 'Sugarcane Harvest Crew');
    assert.strictEqual(selected.jobs[0].filteredFarmGroups.length, 2);
    assert.strictEqual(selected.jobs[0].filteredFarmGroups[0].name, 'North Hacienda');
    assert.strictEqual(selected.jobs[0].filteredFarmGroups[0].workers[0].name, 'Juan Dela Cruz');
    assert.strictEqual(selected.jobs[0].filteredFarmGroups[1].name, 'South Plot');
    assert.strictEqual(selected.jobs[0].filteredFarmGroups[1].workers[0].name, 'Pedro Santos');

    // Close Screen 2 back to Screen 1 (Agency List)
    vm.clearSelectedAgency();
    assert.strictEqual(vm.getSelectedAgency(), null);
    vm.selectAgency('ag_1');

    // Search by worker name narrows to matching agency, job, and farm
    vm.setSearchQuery('Pedro');
    const searched = vm.getAgencies();
    assert.strictEqual(searched.length, 1);
    assert.strictEqual(searched[0].agencyName, 'GreenHarvest Labor');
    assert.strictEqual(searched[0].jobs.length, 1);
    assert.strictEqual(searched[0].jobs[0].filteredFarmGroups.length, 1);
    assert.strictEqual(searched[0].jobs[0].filteredFarmGroups[0].name, 'South Plot');

    // Status filter + view mode toggles
    vm.resetFilters();
    vm.setStatusFilter('pending');
    assert.strictEqual(vm.getAgencies().length, 1);
    assert.strictEqual(vm.getAgencies()[0].agencyName, 'Visayas AgriCrew');

    vm.setViewMode('table');
    assert.strictEqual(vm.get('viewMode'), 'table');
    vm.toggleGroupByFarm();
    assert.strictEqual(vm.get('groupByFarm'), false);
  });

  // 10. Daily attendance (Present/Late/Absent), Clock In/Out, and multi-day progress tracking
  await test('ClientAssignedWorkersViewModel tracks Present/Late/Absent, Clock In/Out, and progress per work day', () => {
    const vm = new ClientAssignedWorkersViewModel();
    let track = { workerId: 'w1', name: 'Juan Dela Cruz', progress: 0, dailyLog: [] };

    // Day 1: Present, 06:00 - 15:00, 40%
    let res = ClientAssignedWorkersViewModel.buildWorkerDayPatch(track, {
      date: '2026-12-05',
      attendance: 'present',
      clockIn: '06:00',
      clockOut: '15:00',
      progress: 40,
      note: 'Cleared North field',
    });
    track = res.track;
    assert.strictEqual(track.progress, 40);
    assert.strictEqual(track.status, 'Working');

    // Day 2: Late, 06:45 - 15:00, 75%
    res = ClientAssignedWorkersViewModel.buildWorkerDayPatch(track, {
      date: '2026-12-06',
      attendance: 'late',
      clockIn: '06:45',
      clockOut: '15:00',
      progress: 75,
      note: 'Arrived 45m late due to rain',
    });
    track = res.track;
    assert.strictEqual(track.dailyLog.length, 2);
    assert.strictEqual(track.progress, 75);

    // Day 3: Absent -> dayShare becomes 0 and status marks Absent
    res = ClientAssignedWorkersViewModel.buildWorkerDayPatch(track, {
      date: '2026-12-07',
      attendance: 'absent',
      note: 'Family emergency',
    });
    track = res.track;
    assert.strictEqual(track.dailyLog.length, 3);
    assert.strictEqual(res.dayEntry.dayShare, 0);
    assert.strictEqual(track.status, 'Absent');

    // Retrieve individual days cleanly
    const d1 = ClientAssignedWorkersViewModel.getWorkerLogForDate(track, '2026-12-05');
    assert.strictEqual(d1.attendance, 'present');
    assert.strictEqual(d1.clockIn, '06:00');
    assert.strictEqual(d1.clockOut, '15:00');
    assert.strictEqual(d1.progress, 40);

    const d2 = ClientAssignedWorkersViewModel.getWorkerLogForDate(track, '2026-12-06');
    assert.strictEqual(d2.attendance, 'late');
    assert.strictEqual(d2.clockIn, '06:45');

    const d3 = ClientAssignedWorkersViewModel.getWorkerLogForDate(track, '2026-12-07');
    assert.strictEqual(d3.attendance, 'absent');

    // Per-date agency attendance summary
    vm.setEntries([{
      agencyId: 'ag_1',
      agencyName: 'GreenHarvest',
      jobId: 'job_1',
      jobTitle: 'Harvest',
      flow: { id: 'f1', flowStatus: 'job_in_progress' },
      workers: [
        { id: 'w1', name: 'Juan', dailyLog: track.dailyLog, progress: track.progress },
        { id: 'w2', name: 'Pedro', dailyLog: [{ date: '2026-12-06', attendance: 'present', clockIn: '06:00', progress: 60 }] },
      ],
    }]);
    vm.setSelectedWorkDate('2026-12-06');
    vm.selectAgency('ag_1');
    const summary = vm.getAttendanceSummaryForAgency(vm.getSelectedAgency(), '2026-12-06');
    assert.deepStrictEqual(summary, { present: 1, late: 1, absent: 0, unmarked: 0, total: 2 });

    // Auto-calculated Track Progress: only advances when BOTH Clock In and Clock Out are confirmed
    let autoTrack = { workerId: 'w9', name: 'Elena', progress: 0, dailyLog: [] };
    autoTrack = ClientAssignedWorkersViewModel.buildWorkerDayPatch(autoTrack, {
      date: '2026-12-16', attendance: 'present', clockIn: '06:30', totalDays: 5,
    }).track;
    assert.strictEqual(autoTrack.progress, 0, 'Clock In alone should not advance Track Progress');
    autoTrack = ClientAssignedWorkersViewModel.buildWorkerDayPatch(autoTrack, {
      date: '2026-12-16', clockOut: '15:30', totalDays: 5,
    }).track;
    assert.strictEqual(autoTrack.progress, 20, 'Confirming Clock In + Clock Out on 1/5 days = 20%');
    autoTrack = ClientAssignedWorkersViewModel.buildWorkerDayPatch(autoTrack, {
      date: '2026-12-17', attendance: 'late', clockIn: '07:00', clockOut: '16:00', totalDays: 5,
    }).track;
    assert.strictEqual(autoTrack.progress, 40, 'Confirming 2/5 days = 40%');
  });

  // 11. AgencyTrackProgressViewModel: shows deployed job titles, workers, and client-set Present/Late/Absent per day
  await test('AgencyTrackProgressViewModel displays deployed job titles, worker names, and client daily attendance', () => {
    const vm = new AgencyTrackProgressViewModel();
    vm.setJobs([
      {
        flowId: 'flow_1',
        jobId: 'job_1',
        jobTitle: 'Sugarcane Harvest Crew',
        clientName: 'Hacienda Maria',
        location: 'Silay City',
        sortDate: '2026-12-07T09:00:00Z',
        workers: [
          {
            id: 'w1',
            name: 'Juan Dela Cruz',
            farmName: 'North Field',
            progress: 60,
            dailyLog: [
              { date: '2026-12-07', attendance: 'present', clockIn: '06:00', clockOut: '15:00', progress: 60, updatedBy: 'client' },
              { date: '2026-12-06', attendance: 'late', clockIn: '06:45', clockOut: '15:00', progress: 35, updatedBy: 'client' },
            ],
          },
          {
            id: 'w2',
            name: 'Pedro Santos',
            farmName: 'North Field',
            progress: 40,
            dailyLog: [
              { date: '2026-12-07', attendance: 'absent', progress: 40, note: 'Sick leave', updatedBy: 'client' },
            ],
          },
        ],
      },
      {
        flowId: 'flow_2',
        jobId: 'job_2',
        jobTitle: 'Rice Planting Team',
        clientName: 'Bago Valley Farm',
        location: 'Bago City',
        sortDate: '2026-12-05T08:00:00Z',
        workers: [
          {
            id: 'w3',
            name: 'Lito Reyes',
            farmName: 'East Paddy',
            progress: 80,
            dailyLog: [
              { date: '2026-12-07', attendance: 'late', clockIn: '07:10', progress: 80, updatedBy: 'client' },
            ],
          },
        ],
      },
    ]);

    vm.setSelectedWorkDate('2026-12-07');
    const summary = vm.getOverallDaySummary();
    assert.deepStrictEqual(summary, { totalJobs: 2, totalWorkers: 3, present: 1, late: 1, absent: 1, unmarked: 0 });

    const jobsDesc = vm.getJobs();
    assert.strictEqual(jobsDesc[0].jobTitle, 'Sugarcane Harvest Crew'); // newest first
    assert.strictEqual(jobsDesc[0].tally.present, 1);
    assert.strictEqual(jobsDesc[0].tally.absent, 1);

    // Filter to Absent workers only
    vm.setAttendanceFilter('absent');
    const absentJobs = vm.getJobs();
    assert.strictEqual(absentJobs.length, 1);
    assert.strictEqual(absentJobs[0].visibleWorkers.length, 1);
    assert.strictEqual(absentJobs[0].visibleWorkers[0].name, 'Pedro Santos');
    assert.strictEqual(absentJobs[0].visibleWorkers[0].dayRecord.attendance, 'absent');
    assert.strictEqual(absentJobs[0].visibleWorkers[0].dayRecord.updatedBy, 'client');

    // Switch date to Dec 6 -> Juan was Late
    vm.resetFilters();
    vm.setSelectedWorkDate('2026-12-06');
    vm.selectJob('flow_1');
    const selected = vm.getSelectedJob();
    assert.strictEqual(selected.jobTitle, 'Sugarcane Harvest Crew');
    assert.strictEqual(selected.workersWithDay[0].dayRecord.attendance, 'late');
    assert.strictEqual(selected.workersWithDay[0].dayRecord.clockIn, '06:45');
  });

  // 12. ClientAssignedWorkersViewModel: lists agency-approved and contract-signed jobs with qualification filters
  await test('ClientAssignedWorkersViewModel lists agency-approved and contract-signed jobs and drills into a selected job', () => {
    const vm = new ClientAssignedWorkersViewModel();
    vm.setEntries([
      {
        agencyId: 'ag_1',
        agencyName: 'GreenHarvest Labor',
        jobId: 'job_approved',
        jobTitle: 'Corn Planting Crew',
        workersNeeded: 5,
        flow: { id: 'f_app', flowStatus: 'agency_approved', updatedAt: '2026-12-17T08:00:00Z' },
        farmSites: [{ id: 'site_1', name: 'West Field', location: 'Bago City', workersNeeded: 5 }],
        workers: [],
      },
      {
        agencyId: 'ag_2',
        agencyName: 'Visayas AgriCrew',
        jobId: 'job_signed',
        jobTitle: 'Sugarcane Harvest',
        workersNeeded: 3,
        flow: {
          id: 'f_sig',
          flowStatus: 'agreement_confirmed',
          contract: { fileName: 'signed-agreement.pdf' },
          updatedAt: '2026-12-17T09:00:00Z',
        },
        farmSites: [{ id: 'site_2', name: 'North Hacienda', location: 'Silay City', workersNeeded: 3 }],
        workers: [{ id: 'w1', name: 'Juan Dela Cruz', skills: 'Harvesting', siteId: 'site_2', siteName: 'North Hacienda' }],
      },
    ]);

    assert.strictEqual(vm.getApprovedJobsCount(), 2);
    assert.deepStrictEqual(vm.getQualificationCounts(), { all: 2, approved: 1, signed: 1 });

    // Default getJobs() lists newest first (Contract Signed job first, Agency Approved job second)
    const allJobs = vm.getJobs();
    assert.strictEqual(allJobs.length, 2);
    assert.strictEqual(allJobs[0].jobId, 'job_signed');
    assert.strictEqual(allJobs[0].contractSigned, true);
    assert.strictEqual(allJobs[0].qualification, 'signed');
    assert.strictEqual(allJobs[1].jobId, 'job_approved');
    assert.strictEqual(allJobs[1].contractSigned, false);
    assert.strictEqual(allJobs[1].qualification, 'approved');

    // Filter to Approved by Agency only
    vm.setQualificationFilter('approved');
    assert.strictEqual(vm.getJobs().length, 1);
    assert.strictEqual(vm.getJobs()[0].jobId, 'job_approved');

    // Filter to Contract Signed only
    vm.setQualificationFilter('signed');
    assert.strictEqual(vm.getJobs().length, 1);
    assert.strictEqual(vm.getJobs()[0].jobId, 'job_signed');

    // Reset and drill directly into the approved job entry
    vm.resetFilters();
    vm.selectJobEntry('ag_1', 'job_approved');
    assert.strictEqual(vm.get('selectedAgencyKey'), 'ag_1');
    assert.strictEqual(vm.get('selectedJobId'), 'job_approved');
    assert.strictEqual(vm.getSelectedAgency().agencyName, 'GreenHarvest Labor');
  });

  if (failures.length) {
    console.error(`\nmvvm-check: ${failures.length} test(s) failed.`);
    process.exit(1);
  }
  console.log('\nmvvm-check: all tests passed.');
}

run();
