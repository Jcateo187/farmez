/**
 * FarmEZ Client Portal — Analytics Charts, Skills Picker, Ratings & Offer Payment
 * Modular slice extracted from client/js/portal.js
 */

import { addActivity, agencyLockedOut, buildRequestsOverTimeSeries, buildSeriesBetween, chosenAgencyId, computeJobKpis, dashboardTrendSelection, escapeHtml, flowApi, formatPeso, formatSchedule, getAgency, getClientInfo, persistAll, rankAgencies, renderOrUpdateChart, scheduleLines, state, syncJobsFromFlow, toMatchPercent, yearsInServiceLabel } from './01-state-sync.js?v=20261217s';
import { paintDeploymentSummary, renderAll } from './07-assigned-workers.js?v=20261217s';
import { crewFitCardHtml, crewRateRange, crewRecords, flowsForJob, matchScaleButton, mergeCatalogAgency, normalizeAgencyCard, personInitials, pesoDay, qualifiedCrew, scoreAgencyMatch, shownCrew } from './02-matching.js?v=20261217s';
import { successPopup } from './04-messages-details.js?v=20261217s';

export function chartScaleOptions() {
  const tick = { color: '#6f9a7c', font: { size: 11 } };
  return {
    x: {
      ticks: tick,
      grid: { display: false },
      border: { color: '#e8f0e4' },
    },
    y: {
      beginAtZero: true,
      ticks: { ...tick, stepSize: 1, precision: 0 },
      grid: { color: '#e8f0e4' },
      border: { color: '#e8f0e4' },
    },
  };
}


export function renderDashboardTrendChart() {
  const sel = dashboardTrendSelection();
  const caption = document.getElementById('dashTrendCaption');
  if (caption) caption.textContent = sel.label;
  const spanDays = (sel.to - sel.from) / 86400000;
  const daily = sel.preset === '7d' || sel.preset === 'month' || (sel.preset === 'custom' && spanDays <= 45);
  let series;
  if (sel.preset === '6m') {
    series = buildRequestsOverTimeSeries(state.jobs || [], 6);
  } else if (sel.preset === 'all') {
    const dates = (state.jobs || [])
      .map((j) => new Date(j.datePosted || 0).getTime())
      .filter((t) => !Number.isNaN(t) && t > new Date(2000, 0, 1).getTime());
    const from = dates.length ? Math.min(...dates) : sel.from;
    series = buildSeriesBetween(state.jobs || [], from, Date.now(), 'month');
    if (!series.labels.length) series = buildRequestsOverTimeSeries(state.jobs || [], 6);
  } else {
    series = buildSeriesBetween(state.jobs || [], sel.from, sel.to, daily ? 'day' : 'month');
  }
  renderOrUpdateChart('dashboardTrend', 'spendingChart', {
    type: 'line',
    data: {
      labels: series.labels,
      datasets: [{
        label: 'Job requests',
        data: series.counts,
        borderColor: '#1f7b3e',
        backgroundColor: 'rgba(31,123,62,0.05)',
        fill: true,
        tension: 0.3,
        pointBackgroundColor: '#1f7b3e',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: chartScaleOptions(),
    },
  });
}


export function updateKpis() {
  const jobs = state.jobs || [];
  const skel = window.FarmEZSkeleton;
  if (state.initialLoading && !jobs.length) {
    if (skel?.setKpiLoading) {
      skel.setKpiLoading(['kpiTotalRequests', 'kpiActiveOngoing', 'kpiCompleted', 'kpiWorkersHired']);
    }
    return;
  }
  const kpis = computeJobKpis(jobs);
  const set = (id, val) => {
    if (skel?.setValue) skel.setValue(id, val);
    else {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    }
  };
  set('kpiTotalRequests', kpis.total);
  set('kpiActiveOngoing', kpis.active);
  set('kpiCompleted', kpis.completed);
  set('kpiWorkersHired', kpis.workersHired);
  paintDeploymentSummary();
}


export let serviceAutocomplete = null;

export let postingJob = false;


export function groupedCatalog(groups) {
  return (groups || []).flatMap((group) => (group.options || []).map((name) => ({ name, group: group.label })));
}


export function skillCatalog(workType) {
  const Labor = window.FarmEZLaborTypes;
  const type = workType != null ? workType : (document.getElementById('clientWorkType')?.value || '');
  if (type && Labor?.skillGroupsForWorkType) {
    return groupedCatalog(Labor.skillGroupsForWorkType(type));
  }
  return groupedCatalog(Labor?.SKILL_GROUPS);
}


export function fillWorkTypeSelect() {
  const sel = document.getElementById('clientWorkType');
  if (!sel || sel.dataset.ready === '1') return;
  const current = sel.value;
  const options = groupedCatalog(window.FarmEZLaborTypes?.WORK_TYPE_GROUPS);
  sel.innerHTML = `<option value="">Select a type of work</option>${options.map((item) => `<option value="${escapeHtml(item.name)}">${escapeHtml(item.name)}</option>`).join('')}`;
  if (current) sel.value = current;
  sel.dataset.ready = '1';
}


export function applySkillsForWorkType(workType, { prefill } = {}) {
  const catalog = skillCatalog(workType);
  const hint = document.getElementById('skillsFilterHint');
  if (hint) {
    hint.textContent = workType
      ? `Suggested skills for “${workType}”. You can still add other skills below.`
      : 'Choose a type of work above to filter suggested skills. You can still add other skills below.';
  }
  if (prefill && workType && window.FarmEZLaborTypes?.skillsForWorkType) {
    const suggested = window.FarmEZLaborTypes.skillsForWorkType(workType) || [];
    // Prefill common skills for the type; keep any custom skills the client already added.
    const custom = (state.selectedSkills || []).filter((skill) => !suggested.includes(skill));
    state.selectedSkills = [...suggested.slice(0, 6), ...custom];
  }
  if (serviceAutocomplete?.setCatalog) {
    serviceAutocomplete.setCatalog(catalog, { allowCustom: false });
    serviceAutocomplete.setSelected(state.selectedSkills);
    return;
  }
  renderSkillTags();
}


export function renderSkillTags() {
  fillWorkTypeSelect();
  const el = document.getElementById('workTypePicker');
  if (!el || !window.FarmEZServiceAutocomplete?.mount) return;
  const catalog = skillCatalog();
  if (serviceAutocomplete) {
    if (serviceAutocomplete.setCatalog) serviceAutocomplete.setCatalog(catalog, { allowCustom: false });
    serviceAutocomplete.setSelected(state.selectedSkills);
    return;
  }
  serviceAutocomplete = window.FarmEZServiceAutocomplete.mount(el, {
    initial: state.selectedSkills,
    catalog,
    openOnFocus: true,
    allowCustom: false,
    label: 'Skills',
    placeholder: 'Select skills',
    onChange: (list) => {
      state.selectedSkills = list;
    },
  });
}


export function addOtherWorkType() {
  const input = document.getElementById('workTypeOther');
  const raw = input?.value?.trim() || '';
  if (!raw) return false;
  raw.split(/[,;\n]/).map((part) => part.trim()).filter(Boolean).forEach((job) => {
    if (!state.selectedSkills.includes(job)) state.selectedSkills.push(job);
  });
  if (input) input.value = '';
  renderSkillTags();
  return true;
}


export function rankedMatchesForJob(job) {
  const stored = (job && state.matches[job.id]) || [];
  const ranked = stored.map((raw) => {
    const a = normalizeAgencyCard(mergeCatalogAgency(raw)) || raw;
    if (!a) return null;
    const scored = scoreAgencyMatch(job, a);
    return {
      ...a,
      id: a.id || raw.agencyId || raw.agency_id,
      score: scored.score,
      compatibility: scored.score,
      distanceKm: a.distanceKm ?? raw.distance_km ?? raw.distanceKm,
      breakdown: scored.breakdown,
    };
  }).filter(Boolean);
  return rankAgencies(job, ranked);
}


export function closeMatchResultsModal() {
  const modal = document.getElementById('matchResultsModal');
  if (modal) modal.style.display = 'none';
}


export function matchCardHtml(raw, idx, job, opts) {
  return crewFitCardHtml(raw, job, { ...(opts || {}), jobId: job?.id });
}


export function profileRateLabel(agency, offerDaily) {
  if (offerDaily) return formatPeso(offerDaily);
  const min = agency?.rateMin;
  const max = agency?.rateMax;
  if (min && max && min !== max) return `₱${Number(min).toLocaleString('en-PH')}–₱${Number(max).toLocaleString('en-PH')}/day`;
  if (min) return formatPeso(min);
  return 'Not added yet';
}


export function localRatings() {
  try {
    const parsed = JSON.parse(localStorage.getItem('farmez_agency_ratings') || '[]');
    if (Array.isArray(parsed)) return parsed.filter((item) => item && typeof item === 'object');
    if (parsed && typeof parsed === 'object') {
      // Self-heal legacy object-map format ({ [agencyId]: [...] }) written by older agency seed
      const flat = [];
      Object.entries(parsed).forEach(([key, val]) => {
        const rows = Array.isArray(val) ? val : (val && typeof val === 'object' ? [val] : []);
        rows.forEach((row) => {
          if (!row || typeof row !== 'object') return;
          flat.push({ ...row, agencyId: row.agencyId != null ? String(row.agencyId) : String(key) });
        });
      });
      try { localStorage.setItem('farmez_agency_ratings', JSON.stringify(flat)); } catch (e) { /* quota */ }
      return flat;
    }
    return [];
  } catch (e) {
    return [];
  }
}


export function ratingKey(item) {
  return `${item.jobId || item.ratedAt || ''}|${item.clientId || ''}`;
}


export function collectedRatings(agency) {
  const remote = Array.isArray(agency?.clientRatings) ? agency.clientRatings : [];
  const local = localRatings().filter((item) => String(item.agencyId) === String(agency?.id));
  const byJob = new Map();
  remote.forEach((item) => byJob.set(ratingKey(item), item));
  local.forEach((item) => byJob.set(ratingKey(item), item));
  return [...byJob.values()];
}


export function ratingLine(agency) {
  const list = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  if (!list.length) return '0';
  const average = Math.round((list.reduce((sum, item) => sum + Number(item.score || 0), 0) / list.length) * 10) / 10;
  const rounded = Math.max(0, Math.min(5, Math.round(average)));
  const stars = `${'★'.repeat(rounded)}${'☆'.repeat(5 - rounded)}`;
  const comments = list.map((item) => String(item.comment || '').trim()).filter(Boolean).slice(-2);
  return `${stars} ${average} (${list.length} rating${list.length === 1 ? '' : 's'})${comments.length ? ` — ${escapeHtml(comments.join(' · '))}` : ''}`;
}


export function yourRatingHtml(rating) {
  const score = Math.max(1, Math.min(5, Math.round(Number(rating?.score) || 0)));
  if (!score) return '';
  const stars = `${'★'.repeat(score)}${'☆'.repeat(5 - score)}`;
  const comment = String(rating.comment || '').trim();
  return `${stars} ${score}/5${comment ? ` — ${escapeHtml(comment)}` : ''}`;
}


export function completedFlowFor(job, agencyId) {
  const Flow = flowApi();
  if (!Flow || !job || !agencyId) return null;
  const flow = Flow.getFlow(job.id, agencyId);
  if (!flow) return null;
  if (flow.flowStatus === Flow.FLOW.JOB_COMPLETED || flow.flowStatus === Flow.FLOW.RATED_ARCHIVED) return flow;
  return null;
}


export function jobRatesAllowed(job, agencyId) {
  if (completedFlowFor(job, agencyId)) return true;
  if (!job || !agencyId || String(job.agencyId) !== String(agencyId)) return false;
  return ['Job Completed', 'Completed', 'Rated / Archived'].includes(String(job.status || ''));
}


export function existingJobRating(job, agencyId) {
  if (!job) return null;
  const Flow = flowApi();
  const flow = Flow ? Flow.getFlow(job.id, agencyId || job.agencyId) : null;
  if (flow?.rating && Number(flow.rating.score)) {
    return { score: Number(flow.rating.score), comment: flow.rating.comment || '' };
  }
  const client = getClientInfo();
  const clientId = String(client.id || client.email || 'client');
  const hit = localRatings().find((item) =>
    String(item.agencyId) === String(agencyId || job.agencyId)
    && String(item.jobId || '') === String(job.id)
    && String(item.clientId) === clientId
  );
  if (!hit || !Number(hit.score)) return null;
  return { score: Number(hit.score), comment: hit.comment || '' };
}


export function providerTransactionsFor(agency) {
  if (agency?.providerTransactions != null) return String(agency.providerTransactions);
  const Flow = flowApi();
  if (Flow?.getFlowsForAgency && agency) {
    const done = Flow.getFlowsForAgency(agency.name, agency.id).filter((flow) =>
      ['job_completed', 'rated_archived'].includes(flow.flowStatus)
    );
    if (done.length) return String(done.length);
  }
  return 'Not added yet';
}


export async function saveClientRating(agencyId, agencyName, score, comment, jobId) {
  const client = getClientInfo();
  const clientId = client.id || client.email || 'client';
  const entry = {
    agencyId: String(agencyId),
    jobId: String(jobId || ''),
    clientId: String(clientId),
    clientName: client.name,
    score: Number(score),
    comment: comment || '',
    ratedAt: new Date().toISOString(),
  };
  const stored = localRatings().filter((item) => !(
    String(item.agencyId) === entry.agencyId
    && String(item.jobId || '') === entry.jobId
    && String(item.clientId) === entry.clientId
  ));
  stored.push(entry);
  try { localStorage.setItem('farmez_agency_ratings', JSON.stringify(stored)); } catch (e) { /* quota */ }
  const catalog = getAgency(agencyId);
  let remote = Array.isArray(catalog?.clientRatings) ? catalog.clientRatings.slice() : [];
  try {
    if (window.farmezAPI?.getAgency) {
      const doc = await farmezAPI.getAgency(agencyId);
      if (Array.isArray(doc?.client_ratings)) remote = doc.client_ratings.slice();
    }
  } catch (e) { /* keep the ratings already on screen */ }
  const sameJob = (item) => String(item.clientId) === entry.clientId && String(item.jobId || '') === entry.jobId;
  const next = remote.filter((item) => !sameJob(item));
  next.push({
    clientId: entry.clientId,
    clientName: entry.clientName,
    jobId: entry.jobId,
    score: entry.score,
    comment: entry.comment,
    ratedAt: entry.ratedAt,
  });
  const average = Math.round((next.reduce((sum, item) => sum + Number(item.score || 0), 0) / next.length) * 10) / 10;
  if (catalog) {
    catalog.clientRatings = next;
    catalog.rating = average;
    catalog.ratingCount = next.length;
  }
  try {
    if (window.farmezAPI?.saveAgencyRating) {
      await farmezAPI.saveAgencyRating(entry);
    }
  } catch (e) {
    console.warn('Rating sync skipped', e);
  }
}


export const RATE_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export let rateDraft = null;


export function paintRateStars(score) {
  const box = document.getElementById('rateStars');
  const word = document.getElementById('rateWord');
  if (box) {
    box.dataset.score = String(score || 0);
    box.querySelectorAll('[data-star]').forEach((star) => {
      star.classList.toggle('is-on', Number(star.getAttribute('data-star')) <= score);
    });
  }
  if (word) word.textContent = RATE_WORDS[score] || '';
}


export function closeRateAgency() {
  const modal = document.getElementById('rateAgencyModal');
  if (modal) modal.style.display = 'none';
  rateDraft = null;
}


export function openRateAgency(agencyId, agencyName, job) {
  if (!jobRatesAllowed(job, agencyId)) return;
  const prior = existingJobRating(job, agencyId);
  const agency = getAgency(agencyId) || { id: agencyId, name: agencyName || 'Agency' };
  const name = agencyName || agency.name || 'Agency';
  rateDraft = { agencyId: agency.id || agencyId, name, job, locked: !!prior };
  const mark = document.getElementById('rateAgencyMark');
  const title = document.getElementById('rateAgencyName');
  const comment = document.getElementById('rateComment');
  const error = document.getElementById('rateError');
  const submit = document.getElementById('rateSubmitBtn');
  if (mark) mark.textContent = personInitials(name);
  if (title) title.textContent = name;
  if (comment) {
    comment.value = prior?.comment || '';
    comment.readOnly = !!prior;
  }
  if (error) error.hidden = true;
  if (submit) submit.hidden = !!prior;
  paintRateStars(prior ? Number(prior.score) : 0);
  const modal = document.getElementById('rateAgencyModal');
  if (modal) modal.style.display = 'flex';
}


export async function submitRateAgency() {
  if (!rateDraft || rateDraft.locked) return;
  const score = Number(document.getElementById('rateStars')?.dataset.score || 0);
  const comment = document.getElementById('rateComment')?.value?.trim() || '';
  const error = document.getElementById('rateError');
  if (!score) {
    if (error) error.hidden = false;
    return;
  }
  if (error) error.hidden = true;
  const { agencyId, name, job } = rateDraft;
  await saveClientRating(agencyId, name, score, comment, job?.id);
  if (job) {
    const Flow = flowApi();
    const flow = Flow ? Flow.getFlow(job.id, agencyId || job.agencyId) : null;
    if (flow) Flow.rateAgency(flow, score, comment);
    job.status = Flow ? Flow.getClientLabel(Flow.FLOW.RATED_ARCHIVED) : 'Rated / Archived';
    persistAll();
    syncJobsFromFlow();
  }
  addActivity(`Rated ${name}`, 'fa-star');
  closeRateAgency();
  renderAll();
  if (document.getElementById('agencyComparisonModal')?.style.display === 'flex') {
    openAgencyComparison(agencyId, job?.id);
  }
  successPopup('Thank you', 'Your rating is now on this agency’s profile.');
}


export function comparisonRow(job, raw) {
  const agency = normalizeAgencyCard(mergeCatalogAgency(raw)) || raw;
  const offer = flowsForJob(job).find((flow) => String(flow.agencyId) === String(agency.id))?.offer;
  const workers = agency.availableWorkers == null ? null : Number(agency.availableWorkers);
  const daily = offer?.workerDailySalary ? Number(offer.workerDailySalary) : null;
  const needed = Number(job?.workersNeeded) || 0;
  const total = offer?.total != null ? Number(offer.total) : (daily != null ? needed * daily : null);
  return {
    agency: {
      ...agency,
      breakdown: raw.breakdown || agency.breakdown,
      score: raw.score ?? agency.score,
      compatibility: raw.compatibility ?? agency.compatibility,
    },
    workers,
    daily,
    total,
    offer,
  };
}


export function crewHeadcount(job, agency, fallback) {
  const crew = job ? qualifiedCrew(job, agency) : crewRecords(agency);
  if (crew.length) return crew.length;
  const all = crewRecords(agency);
  if (all.length) return all.length;
  return fallback == null ? null : fallback;
}


export function crewExperienceShort(job, agency) {
  const team = job ? qualifiedCrew(job, agency) : crewRecords(agency);
  const source = team.length ? team : crewRecords(agency);
  if (!source.length) return '—';
  const average = source.reduce((sum, worker) => sum + (Number(worker.experience) || 0), 0) / source.length;
  return `${average.toFixed(1)} yrs`;
}


export function ratingCompact(agency) {
  const list = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  if (!list.length) return '—';
  const average = list.reduce((sum, item) => sum + Number(item.score || 0), 0) / list.length;
  return `${average.toFixed(1)} (${list.length})`;
}


export function plainRate(value) {
  return String(value || '—').replace('/day', '');
}


export function profileLooksIncomplete(agency) {
  return !String(agency?.description || '').trim()
    || !String(agency?.serviceArea || '').trim()
    || !(agency?.jobTypes || []).length
    || agency?.yearsInBusiness == null
    || agency?.yearsInBusiness === ''
    || !(Number(agency?.rateMin) > 0);
}


export function openCompareAgencies(job) {
  const modal = document.getElementById('compareAgenciesModal');
  const body = document.getElementById('compareAgenciesBody');
  const subtitle = document.getElementById('compareAgenciesSubtitle');
  if (!modal || !body || !job) return;
  state.viewingMatchJobId = job.id;
  state.activeJobId = job.id;
  const list = rankedMatchesForJob(job);
  const seenNames = new Set();
  const priced = list.map((raw) => comparisonRow(job, raw)).filter((row) => {
    const key = String(row.agency?.name || '').trim().toLowerCase();
    if (!key || seenNames.has(key)) return false;
    seenNames.add(key);
    return true;
  });
  if (subtitle) subtitle.textContent = `${job.title || 'Job posting'} · ${formatSchedule(job)}`;
  body.innerHTML = priced.length ? priced.map((row) => {
    const agency = row.agency;
    const scored = scoreAgencyMatch(job, agency);
    const breakdown = scored.breakdown || agency.breakdown || {};
    const score = toMatchPercent(scored.score ?? agency.compatibility ?? agency.score);
    const locked = agencyLockedOut(job, agency.id);
    const chosen = chosenAgencyId(job) && String(chosenAgencyId(job)) === String(agency.id);
    const blocked = locked;
    const headcount = crewHeadcount(job, agency, row.workers);
    const preview = shownCrew(job, agency).slice(0, 2);
    const extra = Math.max(0, (headcount || preview.length) - preview.length);
    const canRate = jobRatesAllowed(job, agency.id) && !existingJobRating(job, agency.id);
    const status = chosen ? 'Selected' : locked ? 'Closed' : 'Open';
    const statusClassName = chosen ? 'is-selected' : locked ? 'is-closed' : 'is-open';
    const previewSlots = [0, 1].map((index) => {
      const worker = preview[index];
      if (!worker) return '<li class="is-empty" aria-hidden="true"></li>';
      return `<li><span class="crew-fit-avatar">${escapeHtml(personInitials(worker.fullName))}</span><strong>${escapeHtml(worker.fullName || 'Worker')}</strong><em>${escapeHtml(plainRate(pesoDay(worker.dailyRate) || '—'))}</em></li>`;
    }).join('');
    const moreLine = extra ? `+ ${extra} more in this crew` : (preview.length ? '' : 'Crew not shared yet');
    const previewHtml = `<ul class="confirm-preview">${previewSlots}</ul><p class="confirm-more">${escapeHtml(moreLine)}</p>`;
    const actions = chosen
      ? `<button type="button" class="crew-fit-primary" data-action="confirm-selected">Confirm</button>${canRate ? `<button type="button" class="crew-fit-ghost" data-action="rate-agency" data-agency-id="${escapeHtml(agency.id)}" data-agency-name="${escapeHtml(agency.name)}" data-job-id="${escapeHtml(job.id)}">Rate</button>` : ''}`
      : `<button type="button" class="crew-fit-ghost" data-action="send-request" data-agency-id="${escapeHtml(agency.id)}" data-job-id="${escapeHtml(job.id)}" ${blocked ? 'disabled' : ''}>${locked ? 'Closed' : 'Select'}</button><button type="button" class="crew-fit-ghost" data-action="view-profile" data-agency-id="${escapeHtml(agency.id)}">View</button>`;
    return `<article class="confirm-card ${statusClassName}${locked ? ' is-locked' : ''}">
      <div class="confirm-pills"><span class="confirm-status ${statusClassName}">${status}</span><span class="confirm-match">${score}% match</span></div>
      <h3>${escapeHtml(agency.name)}</h3>
      ${matchScaleButton(agency.id, job.id, score)}
      <dl class="confirm-stats">
        <div><dt>Workers</dt><dd>${headcount == null ? '—' : headcount}</dd></div>
        <div><dt>Daily pay</dt><dd>${escapeHtml(plainRate(crewRateRange((job ? qualifiedCrew(job, agency) : crewRecords(agency)), agency)))}</dd></div>
        <div><dt>Crew experience</dt><dd>${escapeHtml(crewExperienceShort(job, agency))}</dd></div>
        <div><dt>Rating</dt><dd>${escapeHtml(ratingCompact(agency))}</dd></div>
      </dl>
      <p class="confirm-kicker">Crew preview</p>
      ${previewHtml}
      <div class="confirm-actions">${actions}</div>
    </article>`;
  }).join('') : '<p class="empty-note">No agencies to compare yet.</p>';
  modal.style.display = 'flex';
  modal.classList.remove('is-open');
  void modal.offsetWidth;
  requestAnimationFrame(() => modal.classList.add('is-open'));
}


export function closeCompareAgencies() {
  const modal = document.getElementById('compareAgenciesModal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.style.display = 'none';
}


export function openAgencyComparison(agencyId, jobId) {
  const job = state.jobs.find((j) => j.id === (jobId || state.viewingMatchJobId || state.activeJobId));
  const raw = (job && (state.matches[job.id] || []).find((a) => String(a.id) === String(agencyId))) || getAgency(agencyId);
  const agency = normalizeAgencyCard(mergeCatalogAgency(raw));
  const modal = document.getElementById('agencyComparisonModal');
  const body = document.getElementById('agencyComparisonBody');
  const actions = document.getElementById('agencyComparisonActions');
  if (!modal || !body || !agency) return;
  if (job) {
    state.viewingMatchJobId = job.id;
    state.activeJobId = job.id;
  }
  const row = comparisonRow(job || { workersNeeded: 1, hourlyRate: agency.hourlyRate }, agency);
  const chosen = !!(job && chosenAgencyId(job) && String(chosenAgencyId(job)) === String(agency.id));
  const locked = agencyLockedOut(job, agency.id);
  const skills = (agency.jobTypes || []).join(', ') || '—';
  const canRate = jobRatesAllowed(job, agency.id);
  const priorRating = canRate ? existingJobRating(job, agency.id) : null;
  const shift = scheduleLines(job || {});
  const ratings = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  const rateText = profileRateLabel(agency, row.daily);
  const yearsText = agency.yearsInBusiness == null || agency.yearsInBusiness === '' ? 'Not added' : yearsInServiceLabel(agency.yearsInBusiness).replace(' in service', '');
  const detailRow = (label, value) => `<div class="agency-detail-row"><span>${label}</span><strong>${value}</strong></div>`;
  body.innerHTML = `
    <div class="agency-sheet-head">
      <span class="crew-fit-avatar agency-sheet-mark">${escapeHtml(personInitials(agency.name))}</span>
      <div>
        <h2>${escapeHtml(agency.name)}</h2>
        <div class="agency-sheet-pills">
          <span class="confirm-status ${chosen ? 'is-selected' : 'is-open'}">${chosen ? 'Selected' : 'Not selected'}</span>
          ${profileLooksIncomplete(agency) ? '<span class="status-pill is-warn">Profile incomplete</span>' : ''}
        </div>
      </div>
    </div>
    <div class="agency-sheet-stats">
      <div><span>Daily rate</span><strong>${escapeHtml(/not added/i.test(rateText) ? 'Not added' : rateText)}</strong></div>
      <div><span>Years in service</span><strong>${escapeHtml(yearsText)}</strong></div>
      <div><span>Ratings</span><strong>${ratings.length ? escapeHtml(ratingCompact(agency).split(' ')[0]) : '0'}</strong></div>
    </div>
    <section class="agency-sheet-section">
      <h3>About</h3>
      <div class="agency-detail-list">
        ${detailRow('Description', escapeHtml(agency.description || 'Not added yet'))}
        ${detailRow('Service area', escapeHtml(agency.serviceArea || 'Not added yet'))}
        ${detailRow('Skills', escapeHtml(skills))}
        ${detailRow('Available workers', row.workers == null ? 'Not added yet' : escapeHtml(String(row.workers)))}
      </div>
    </section>
    <section class="agency-sheet-section">
      <h3>Your job</h3>
      <div class="agency-detail-list">
        ${detailRow('Dates', escapeHtml(shift.dates))}
        ${detailRow('Clock in', escapeHtml(shift.clockIn))}
        ${detailRow('Clock out', escapeHtml(shift.clockOut))}
        ${detailRow('Total', row.total == null ? '—' : `₱${row.total.toLocaleString('en-PH')}/day`)}
      </div>
    </section>
    <section class="agency-sheet-section">
      <h3>Activity</h3>
      <div class="agency-detail-list">
        ${detailRow('Provider transactions', escapeHtml(providerTransactionsFor(agency)))}
        ${detailRow('Ratings', ratings.length ? escapeHtml(ratingCompact(agency)) : '0')}
        ${priorRating ? detailRow('Your rating', yourRatingHtml(priorRating)) : ''}
      </div>
    </section>`;
  if (actions) {
    const selectLabel = chosen ? 'Selected' : locked ? 'Closed' : 'Select agency';
    actions.innerHTML = `
      <button type="button" class="crew-fit-ghost" data-action="view-profile" data-agency-id="${escapeHtml(agency.id)}">View profile</button>
      <button type="button" class="crew-fit-primary" data-action="send-request" data-agency-id="${escapeHtml(agency.id)}" ${job?.id ? `data-job-id="${escapeHtml(job.id)}"` : ''} ${locked || chosen ? 'disabled' : ''}>${selectLabel}</button>`;
  }
  modal.style.display = 'flex';
}


export function closeAgencyComparison() {
  const modal = document.getElementById('agencyComparisonModal');
  if (modal) modal.style.display = 'none';
}


export const CLIENT_FEE_RATE = 0.10;

export const PAY_METHODS = [
  { id: 'external_transfer', name: 'External transfer later', kind: 'external', mark: '↗', color: '#1f7b3e' },
  { id: 'pay_in_person', name: 'Pay at agency later', kind: 'person', mark: '₱', color: '#0f4b2b' },
];

export let payDraft = null;


export function payPeso(amount) {
  return `₱${Number(amount || 0).toLocaleString('en-PH')}`;
}


export function payDayCount(job, flow) {
  const start = new Date(job?.startDate || job?.dateNeeded || flow?.startDate || flow?.dateNeeded || '');
  const end = new Date(job?.endDate || flow?.endDate || '');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
}


export function selectedPayMethod() {
  return PAY_METHODS.find((method) => method.id === payDraft?.method) || PAY_METHODS[0];
}


export function clientFeeRate() {
  const rate = Number(flowApi()?.SERVICE_FEE_RATE);
  return Number.isFinite(rate) ? rate : CLIENT_FEE_RATE;
}


export function openClientPayment(job) {
  const Flow = flowApi();
  if (!Flow || !job) return;
  const client = getClientInfo();
  const flow = Flow.getFlowsForClient(client.id, client.name).find((item) => item.jobId === job.id && item.flowStatus === Flow.FLOW.OFFER_PENDING);
  if (!flow || !flow.offer) return Swal.fire('No offer', 'This request has no pending agency offer.', 'info');
  const workers = Math.max(1, Number(flow.offer.availableWorkers) || Number(job.workersNeeded) || 1);
  const daily = Number(flow.offer.workerDailySalary) || Number(job.hourlyRate) || 450;
  const days = payDayCount(job, flow);
  const wages = Math.round(workers * daily * days);
  const feeRate = clientFeeRate();
  const fee = Math.round(wages * feeRate);
  payDraft = {
    jobId: job.id,
    flowId: flow.id,
    title: job.title || flow.jobTitle || 'Job',
    agency: flow.agencyName || 'the agency',
    workers,
    daily,
    days,
    wages,
    fee,
    feeRate,
    total: wages + fee,
    method: 'external_transfer',
    step: 1,
  };
  renderClientPayment();
  const modal = document.getElementById('clientPayModal');
  if (modal) modal.style.display = 'flex';
}


export function closeClientPayment() {
  const modal = document.getElementById('clientPayModal');
  if (modal) modal.style.display = 'none';
}


export function renderPayMethods() {
  const list = document.getElementById('payMethodList');
  if (!list || !payDraft) return;
  list.innerHTML = PAY_METHODS.map((method) => `
    <button type="button" class="pay-method${method.id === payDraft.method ? ' is-selected' : ''}" data-pay-method="${method.id}">
      <span class="pay-mark" style="background:${method.color}">${escapeHtml(method.mark)}</span>
      <span class="pay-method-copy">
        <strong>${escapeHtml(method.name)}</strong>
        <small>${method.kind === 'person' ? 'In person after the job' : 'GCash / bank after the job'}</small>
      </span>
      <i class="fas ${method.id === payDraft.method ? 'fa-check-circle' : 'fa-chevron-right'}"></i>
    </button>`).join('');
}


export function renderClientPayment() {
  if (!payDraft) return;
  const step = payDraft.step;
  const title = document.getElementById('payTitle');
  if (title) title.textContent = step === 1 ? 'Confirm offer' : 'Offer confirmed';
  const steps = document.getElementById('paySteps');
  const visualStep = step >= 3 ? 2 : 1;
  if (steps) steps.style.setProperty('--pay-fill', visualStep === 1 ? '0' : '1');
  steps?.querySelectorAll('.pay-step').forEach((node) => {
    const number = Number(node.dataset.step);
    const done = number < visualStep || step >= 3;
    node.classList.toggle('is-done', done);
    node.classList.toggle('is-current', number === visualStep && step < 3);
    const bubble = node.querySelector('span');
    if (bubble) bubble.innerHTML = done ? '<i class="fas fa-check"></i>' : String(number);
  });
  const step1 = document.getElementById('payStep1');
  const step2 = document.getElementById('payStep2');
  const step3 = document.getElementById('payStep3');
  if (step1) step1.hidden = step !== 1;
  if (step2) step2.hidden = true;
  if (step3) step3.hidden = step !== 3;
  if (step === 1) {
    const total = document.getElementById('payHeroTotal');
    const meta = document.getElementById('payHeroMeta');
    const lines = document.getElementById('payLines');
    const feePct = Math.round((payDraft.feeRate || clientFeeRate()) * 100);
    if (total) total.textContent = payPeso(payDraft.total);
    if (meta) meta.textContent = `${payDraft.title} · ${payDraft.agency}`;
    if (lines) {
      lines.innerHTML = `
        <div><span>Worker wages</span><strong>${payPeso(payDraft.wages)}</strong></div>
        <div><span>${payDraft.workers} × ${payPeso(payDraft.daily)} × ${payDraft.days} ${payDraft.days === 1 ? 'day' : 'days'}</span><strong></strong></div>
        <div><span>FarmEZ service fee (${feePct}%)</span><strong>${payPeso(payDraft.fee)}</strong></div>
        <div><span>Estimated total</span><strong>${payPeso(payDraft.total)}</strong></div>`;
    }
    const error = document.getElementById('payFieldError');
    if (error) error.hidden = true;
    renderPayMethods();
  }
  if (step === 3) {
    const success = document.getElementById('paySuccessText');
    const method = selectedPayMethod();
    if (success) {
      success.textContent = `Offer confirmed with ${method.name}. You will pay FarmEZ after the job and upload proof — no charge now. ${payPeso(payDraft.wages)} goes to ${payDraft.agency} after verify; ${payPeso(payDraft.fee)} is the FarmEZ fee. The agency can now deploy workers.`;
    }
  }
}


export function submitClientPayment() {
  if (!payDraft) return;
  const method = selectedPayMethod();
  const error = document.getElementById('payFieldError');
  if (error) error.hidden = true;
  const Flow = flowApi();
  const client = getClientInfo();
  const flow = Flow?.getFlowsForClient(client.id, client.name).find((item) => item.id === payDraft.flowId && item.flowStatus === Flow.FLOW.OFFER_PENDING);
  if (!flow) return Swal.fire('No offer', 'This offer is no longer waiting for confirmation.', 'info');
  const feeRate = payDraft.feeRate || clientFeeRate();
  flow.clientPayment = {
    method: method.id,
    methodLabel: method.name,
    wages: payDraft.wages,
    fee: payDraft.fee,
    feeRate,
    total: payDraft.total,
    recordedAt: new Date().toISOString(),
  };
  try {
    Flow.confirmClientOffer(flow);
  } catch (err) {
    Swal.fire('Could not confirm', err.message || 'Try again.', 'error');
    return;
  }
  syncJobsFromFlow();
  persistAll();
  renderAll();
  payDraft.step = 3;
  renderClientPayment();
}


export function confirmClientOfferForJob(job) {
  openClientPayment(job);
}

export function _set_postingJob(value) {
  postingJob = value;
  return postingJob;
}

