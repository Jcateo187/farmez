/**
 * FarmEZ Model — JobPost Entity, Validation Rules, & Supabase Repository
 *
 * Pure Model layer:
 *   - No DOM references.
 *   - Normalizes snake_case (Supabase Postgres) <-> camelCase (UI) shapes.
 *   - Enforces domain validation rules (daily rate >= 450, workers >= 1, valid dates/times).
 *   - Delegates persistence to window.farmezAPI (backed by Supabase PostgreSQL).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FarmEZMVVM = root.FarmEZMVVM || {};
  root.FarmEZMVVM.Models = root.FarmEZMVVM.Models || {};
  root.FarmEZMVVM.Models.JobPost = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const MIN_DAILY_RATE = 450;

  function deriveDurationWeeks(startDate, endDate, explicitWeeks) {
    if (explicitWeeks != null && Number(explicitWeeks) >= 1) {
      return Math.max(1, Math.round(Number(explicitWeeks)));
    }
    if (!startDate || !endDate) return 1;
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 1;
    const days = Math.floor((end - start) / 86400000) + 1;
    return Math.max(1, Math.ceil(days / 7));
  }

  function normalizeFarmSite(site, index) {
    const s = site || {};
    const lat = s.latitude != null ? Number(s.latitude) : (s.lat != null ? Number(s.lat) : null);
    const lng = s.longitude != null ? Number(s.longitude) : (s.lng != null ? Number(s.lng) : null);
    return {
      id: String(s.id || `farm-${index + 1}`),
      name: String(s.name || `Farm ${index + 1}`).trim(),
      location: String(s.location || s.address || '').trim(),
      workersNeeded: Math.max(0, Number(s.workersNeeded ?? s.workers_needed ?? 0) || 0),
      latitude: Number.isFinite(lat) ? lat : null,
      longitude: Number.isFinite(lng) ? lng : null,
    };
  }

  /**
   * Normalize a raw Supabase/Firebase labor_requests record into a consistent JobPost entity.
   */
  function fromRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rawSites = Array.isArray(raw.farmSites || raw.farm_sites)
      ? (raw.farmSites || raw.farm_sites).map(normalizeFarmSite)
      : [];
    const primary = rawSites[0] || null;
    const skills = Array.isArray(raw.skills)
      ? raw.skills.filter(Boolean)
      : (typeof raw.skills === 'string' && raw.skills.trim()
        ? raw.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : []);
    const startDate = raw.startDate || raw.start_date || null;
    const endDate = raw.endDate || raw.end_date || null;
    const latRaw = primary?.latitude ?? raw.latitude ?? raw.lat ?? null;
    const lngRaw = primary?.longitude ?? raw.longitude ?? raw.lng ?? null;
    const latitude = latRaw != null && Number.isFinite(Number(latRaw)) ? Number(latRaw) : null;
    const longitude = lngRaw != null && Number.isFinite(Number(lngRaw)) ? Number(lngRaw) : null;

    const rateNum = Number(raw.hourlyRate ?? raw.hourly_rate ?? MIN_DAILY_RATE);
    const hourlyRate = Number.isFinite(rateNum) && rateNum >= MIN_DAILY_RATE ? rateNum : MIN_DAILY_RATE;

    const workersFromSites = rawSites.reduce((sum, s) => sum + (Number(s.workersNeeded) || 0), 0);
    const workersNeeded = Math.max(1, workersFromSites || Number(raw.workersNeeded ?? raw.workers_needed ?? 1) || 1);

    const datePosted = (() => {
      const v = raw.datePosted || raw.date_posted || raw.created_at;
      if (!v) return new Date().toISOString();
      if (typeof v === 'string') return v;
      if (typeof v.toDate === 'function') return v.toDate().toISOString();
      if (v.seconds) return new Date(v.seconds * 1000).toISOString();
      return new Date().toISOString();
    })();

    return {
      id: String(raw.id || ''),
      clientId: String(raw.clientId || raw.client_id || ''),
      title: String(raw.title || 'Untitled Job').trim(),
      workType: String(raw.workType || raw.work_type || skills[0] || '').trim(),
      skills,
      farmCategory: String(raw.farmCategory || raw.farm_category || 'General Agriculture').trim(),
      workersNeeded,
      workersAssigned: Math.max(0, Number(raw.workersAssigned ?? raw.workers_assigned ?? 0) || 0),
      deploymentStatus: String(raw.deploymentStatus || raw.deployment_status || 'Not Yet Assigned'),
      location: String(primary?.location || raw.location || 'Negros Occidental').trim(),
      farmSites: rawSites,
      workerDistributionMode: String(raw.workerDistributionMode || raw.worker_distribution_mode || 'per_farm_quota'),
      startDate,
      endDate,
      startTime: raw.startTime || raw.start_time || null,
      endTime: raw.endTime || raw.end_time || null,
      durationWeeks: deriveDurationWeeks(startDate, endDate, raw.durationWeeks ?? raw.duration_weeks),
      hourlyRate,
      experienceYears: Math.max(0, Number(raw.experienceYears ?? raw.experience_years ?? 0) || 0),
      notes: String(raw.notes || '').trim(),
      status: String(raw.status || 'Matching Agencies'),
      matchNote: raw.matchNote || raw.match_note || null,
      agencyId: raw.agencyId || raw.selected_agency_id || null,
      agencyName: raw.agencyName || '—',
      datePosted,
      lat: latitude,
      lng: longitude,
      latitude,
      longitude,
    };
  }

  /**
   * Validate a client job-post draft before saving to Supabase.
   * Returns { valid: boolean, errors: string[], normalized: Object|null }.
   */
  function validate(draft) {
    const errors = [];
    const d = draft || {};
    const title = String(d.title || '').trim();
    const clientId = String(d.clientId || d.client_id || '').trim();
    const skills = Array.isArray(d.skills) ? d.skills.filter(Boolean) : [];
    const farmSites = Array.isArray(d.farmSites || d.farm_sites)
      ? (d.farmSites || d.farm_sites).map(normalizeFarmSite)
      : [];
    const workersFromSites = farmSites.reduce((sum, s) => sum + (Number(s.workersNeeded) || 0), 0);
    const workersNeeded = workersFromSites || Number(d.workersNeeded ?? d.workers_needed ?? 0);
    const startDate = String(d.startDate || d.start_date || '').trim();
    const endDate = String(d.endDate || d.end_date || '').trim();
    const startTime = String(d.startTime || d.start_time || '').trim();
    const endTime = String(d.endTime || d.end_time || '').trim();
    const rate = Number(d.hourlyRate ?? d.hourly_rate);
    const exp = Number(d.experienceYears ?? d.experience_years ?? 0);

    if (!clientId) errors.push('Client session is missing. Please sign in again.');
    if (!title) errors.push('Job title is required.');
    if (!skills.length && !String(d.workType || d.work_type || '').trim()) {
      errors.push('Select at least one type of work / skill.');
    }
    if (!Number.isFinite(workersNeeded) || workersNeeded < 1) {
      errors.push('At least 1 worker is required.');
    }
    if (!startDate || !endDate) {
      errors.push('Choose both a preferred start date and end date.');
    } else if (new Date(endDate) < new Date(startDate)) {
      errors.push('Preferred end date must be on or after the start date.');
    }
    if (!startTime || !endTime) {
      errors.push('Choose both a start time and an end time.');
    } else if (startDate && endDate && startDate === endDate && endTime <= startTime) {
      errors.push('On the same day, the end time must be after the start time.');
    }
    if (!Number.isFinite(rate) || rate < MIN_DAILY_RATE) {
      errors.push(`Daily rate must be at least ₱${MIN_DAILY_RATE}.`);
    }
    if (!Number.isFinite(exp) || exp < 0) {
      errors.push('Years of experience must be 0 or higher.');
    }

    if (errors.length) {
      return { valid: false, errors, normalized: null };
    }

    const normalized = fromRecord({
      ...d,
      client_id: clientId,
      title,
      skills,
      workType: String(d.workType || d.work_type || skills[0] || '').trim(),
      farmSites,
      workersNeeded,
      startDate,
      endDate,
      startTime,
      endTime,
      hourlyRate: rate,
      experienceYears: Math.floor(exp),
    });

    return { valid: true, errors: [], normalized };
  }

  /**
   * Supabase Repository for JobPost records.
   */
  class JobPostRepository {
    constructor(apiProvider) {
      this._apiProvider = apiProvider || (() => root.farmezAPI);
    }

    _api() {
      const api = typeof this._apiProvider === 'function' ? this._apiProvider() : this._apiProvider;
      if (!api) throw new Error('FarmEZ API is not ready yet. Please refresh and try again.');
      return api;
    }

    async create(draft) {
      const check = validate(draft);
      if (!check.valid) throw new Error(check.errors[0]);
      const api = this._api();
      if (typeof api.createLaborRequest !== 'function') {
        throw new Error('Job posting API is unavailable.');
      }
      const payload = {
        ...draft,
        client_id: check.normalized.clientId,
        clientId: check.normalized.clientId,
        title: check.normalized.title,
        workType: check.normalized.workType,
        skills: check.normalized.skills,
        farmCategory: check.normalized.farmCategory,
        workersNeeded: check.normalized.workersNeeded,
        location: check.normalized.location,
        farmSites: check.normalized.farmSites,
        workerDistributionMode: check.normalized.workerDistributionMode,
        latitude: check.normalized.latitude,
        longitude: check.normalized.longitude,
        startDate: check.normalized.startDate,
        endDate: check.normalized.endDate,
        startTime: check.normalized.startTime,
        endTime: check.normalized.endTime,
        durationWeeks: check.normalized.durationWeeks,
        hourlyRate: check.normalized.hourlyRate,
        experienceYears: check.normalized.experienceYears,
        notes: check.normalized.notes,
      };
      const id = await api.createLaborRequest(payload);
      return fromRecord({ ...check.normalized, id, datePosted: new Date().toISOString() });
    }

    async getById(id) {
      if (!id) return null;
      const row = await this._api().getLaborRequest(String(id));
      return fromRecord(row);
    }

    async listByClient(clientId) {
      if (!clientId) return [];
      const rows = await this._api().getLaborRequestsByClient(String(clientId));
      return (rows || [])
        .map(fromRecord)
        .filter(Boolean)
        .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0));
    }

    async listAll() {
      const rows = await this._api().getAllLaborRequests();
      return (rows || [])
        .map(fromRecord)
        .filter(Boolean)
        .sort((a, b) => new Date(b.datePosted || 0) - new Date(a.datePosted || 0));
    }

    async update(id, patch) {
      if (!id) return;
      await this._api().updateLaborRequest(String(id), patch);
    }

    subscribeByClient(clientId, callback) {
      const api = this._apiProvider();
      if (!api || typeof api.subscribeLaborRequests !== 'function' || !clientId) return () => {};
      return api.subscribeLaborRequests(String(clientId), (rows) => {
        callback((rows || []).map(fromRecord).filter(Boolean));
      });
    }
  }

  return {
    MIN_DAILY_RATE,
    deriveDurationWeeks,
    normalizeFarmSite,
    fromRecord,
    validate,
    Repository: JobPostRepository,
  };
});
