/**
 * FarmEZ Client Portal — Multi-Farm Job Posting Workspace & Matched Agencies Screen
 * Modular slice extracted from client/js/portal.js
 */

import { addActivity, deriveDurationWeeks, escapeHtml, farmSitesSummary, flowApi, formatPeso, getAgencyCatalog, getClientId, getClientInfo, getJobPostingVM, inclusiveDayCount, loadJobsFromDatabase, notifyApi, persistAll, resolveAgencyRecipientId, resolveClientRecipientId, save, scheduleLines, setIdleLoader, showRequestPane, state, storageKeys, syncJobsFromFlow, toMatchPercent, yearsInServiceLabel } from './01-state-sync.js?v=20261217s';
import { flowsForJob, matchAgenciesForJob, mergeCatalogAgency, normalizeAgencyCard, personInitials, scoreAgencyMatch, shortPlace } from './02-matching.js?v=20261217s';
import { _set_postingJob, addOtherWorkType, closeMatchResultsModal, collectedRatings, postingJob, profileRateLabel, ratingCompact, renderSkillTags } from './05-analytics-ratings.js?v=20261217s';
import { agencyForSelection, successPopup } from './04-messages-details.js?v=20261217s';
import { experienceLabel } from './03-requests-contracts.js?v=20261217s';
import { renderAll, syncAdminJobOverrides } from './07-assigned-workers.js?v=20261217s';

export const TOP_AGENCIES_LIMIT = 5;


export function sentAgencyIdsForJob(job) {
  const sent = new Set();
  if (!job) return sent;
  const Flow = flowApi();
  if (Flow) {
    const client = getClientInfo();
    Flow.getFlowsForClient(client.id, client.name)
      .filter((flow) => String(flow.jobId) === String(job.id) && flow.flowStatus !== Flow.FLOW.REJECTED)
      .forEach((flow) => {
        if (flow.agencyId != null) sent.add(String(flow.agencyId));
      });
  }
  if (job.agencyId && /sent|approved|confirmed|progress|deploy|completed|offer|contract/i.test(String(job.status || ''))) {
    sent.add(String(job.agencyId));
  }
  return sent;
}


export function rankedAgenciesOnlyForJob(job) {
  if (!job) return { all: [], top5: [], more: [] };
  const byId = new Map();
  const register = (raw) => {
    const merged = normalizeAgencyCard(mergeCatalogAgency(raw)) || raw;
    if (!merged || merged.id == null) return;
    const key = String(merged.id);
    if (byId.has(key)) return;
    const scored = scoreAgencyMatch(job, merged);
    const score = toMatchPercent(scored?.score ?? merged.compatibility ?? merged.score ?? raw?.score ?? 0);
    byId.set(key, {
      ...merged,
      id: merged.id,
      score,
      compatibility: score,
      distanceKm: merged.distanceKm ?? raw?.distance_km ?? raw?.distanceKm ?? null,
      breakdown: scored?.breakdown || merged.breakdown || raw?.breakdown || {},
    });
  };

  (state.matches[job.id] || []).forEach(register);
  getAgencyCatalog().forEach(register);

  const all = [...byId.values()].sort((a, b) => {
    const diff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  return {
    all,
    top5: all.slice(0, TOP_AGENCIES_LIMIT),
    more: all.slice(TOP_AGENCIES_LIMIT),
  };
}


export function agencySelectionRowHtml(agency, rank, job, opts) {
  const { isTop5, isSelected, isSent, isLocked } = opts || {};
  const agencyId = String(agency.id);
  const score = toMatchPercent(agency.score ?? agency.compatibility ?? 0);
  const scoreTone = score >= 70 ? '' : (score >= 50 ? ' is-mid' : ' is-low');
  const place = shortPlace(agency.serviceArea) || 'Service area not listed';
  const tags = (agency.jobTypes || []).slice(0, 3);
  const rateLabel = profileRateLabel(agency);
  const yearsLabel = agency.yearsInBusiness == null || agency.yearsInBusiness === ''
    ? 'Experience not listed'
    : yearsInServiceLabel(agency.yearsInBusiness);
  const ratings = collectedRatings(agency).filter((item) => Number(item?.score) > 0);
  const ratingText = ratings.length ? ratingCompact(agency) : 'No ratings yet';
  const isDisabled = Boolean(isSent || isLocked);
  const rowStateClass = isSent ? ' is-sent' : (isSelected ? ' is-selected' : (isLocked ? ' is-locked' : ''));
  const toggleLabel = isSent
    ? '<i class="fas fa-paper-plane" aria-hidden="true"></i><span>Sent</span>'
    : (isSelected
      ? '<i class="fas fa-check" aria-hidden="true"></i><span>Selected</span>'
      : '<i class="fas fa-plus" aria-hidden="true"></i><span>Select</span>');
  const toggleClass = isSent ? ' is-sent' : (isSelected ? ' is-selected' : '');
  const lockTitle = isLocked ? ' title="Unselect the currently selected agency first"' : '';

  return `<div class="ma-agency-row${rowStateClass}" data-agency-row="${escapeHtml(agencyId)}">
    <div class="ma-col-select">
      <input type="checkbox" class="ma-checkbox" data-agency-toggle="${escapeHtml(agencyId)}"
        aria-label="Select ${escapeHtml(agency.name)}" ${isSelected || isSent ? 'checked' : ''} ${isDisabled ? 'disabled' : ''}${lockTitle}>
      <span class="ma-rank-badge${isTop5 ? ' is-top' : ''}">#${rank}</span>
    </div>
    <div class="ma-col-agency">
      <span class="ma-agency-avatar" aria-hidden="true">${escapeHtml(personInitials(agency.name))}</span>
      <div class="ma-agency-info">
        <div class="ma-agency-name-row">
          <h3 class="ma-agency-name">${escapeHtml(agency.name)}</h3>
          <i class="fas fa-check-circle ma-verified-icon" title="Verified agency" aria-hidden="true"></i>
        </div>
        <span class="ma-agency-area"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escapeHtml(place)}</span>
        ${tags.length ? `<div class="ma-agency-tags">${tags.map((t) => `<span class="ma-agency-tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      </div>
    </div>
    <div class="ma-col-match">
      <span class="ma-score-pill${scoreTone}"><i class="fas fa-bullseye" aria-hidden="true"></i> ${score}% match</span>
      <button type="button" class="ma-scale-link" data-action="view-match-scales" data-agency-id="${escapeHtml(agencyId)}" data-job-id="${escapeHtml(job?.id || '')}">
        <i class="fas fa-sliders-h" aria-hidden="true"></i> Score details
      </button>
    </div>
    <div class="ma-metric-col ma-col-rate">
      <span class="ma-mobile-label">Daily rate</span>
      <span class="ma-metric-main">${escapeHtml(rateLabel)}</span>
    </div>
    <div class="ma-metric-col ma-col-exp">
      <span class="ma-mobile-label">Experience</span>
      <span class="ma-metric-main">${escapeHtml(yearsLabel)}</span>
      <span class="ma-metric-sub"><i class="fas fa-star" aria-hidden="true"></i> ${escapeHtml(ratingText)}</span>
    </div>
    <div class="ma-col-actions">
      <button type="button" class="ma-action-btn ma-btn-profile" data-action="view-profile" data-agency-id="${escapeHtml(agencyId)}">
        <i class="far fa-building" aria-hidden="true"></i><span>Profile</span>
      </button>
      <button type="button" class="ma-action-btn ma-btn-toggle${toggleClass}" data-action="toggle-agency-select" data-agency-id="${escapeHtml(agencyId)}" ${isDisabled ? 'disabled' : ''}${lockTitle}>
        ${toggleLabel}
      </button>
    </div>
  </div>`;
}


export function toggleAgencySelection(agencyId) {
  const id = String(agencyId || '');
  if (!id) return;
  const job = state.jobs.find((j) => j.id === (state.viewingMatchJobId || state.activeJobId));
  const sentIds = job ? sentAgencyIdsForJob(job) : new Set();
  if (sentIds.size > 0) return;

  const current = (state.selectedAgencyIds || []).map(String);
  if (current.includes(id)) {
    // Deselect current agency so user can pick a new one
    state.selectedAgencyIds = [];
    renderMatchedAgenciesScreen();
    return;
  }
  if (current.length >= 1) {
    // Already selected 1 agency — cannot select another until current one is deselected
    return;
  }
  state.selectedAgencyIds = [id];
  renderMatchedAgenciesScreen();
}


export function renderMatchedAgenciesScreen() {
  const rowsEl = document.getElementById('matchedAgencyRows');
  if (!rowsEl) return;
  const job = state.jobs.find((j) => j.id === (state.viewingMatchJobId || state.activeJobId)) || state.jobs[0] || null;
  if (!job) {
    rowsEl.innerHTML = `<div class="ma-empty-state"><i class="fas fa-building"></i><strong>No active job posting</strong><span>Post a job first to review matched agencies.</span></div>`;
    return;
  }

  const { all, top5, more } = rankedAgenciesOnlyForJob(job);
  const sentIds = sentAgencyIdsForJob(job);
  const validIds = new Set(all.map((a) => String(a.id)));
  state.selectedAgencyIds = sentIds.size > 0
    ? []
    : (state.selectedAgencyIds || [])
      .map(String)
      .filter((id) => validIds.has(id) && !sentIds.has(id))
      .slice(0, 1);
  const selectedSet = new Set(state.selectedAgencyIds);
  const hasLockedChoice = selectedSet.size >= 1 || sentIds.size >= 1;

  const summaryEl = document.getElementById('matchedJobSummaryGrid');
  if (summaryEl) {
    const shift = scheduleLines(job);
    const locText = job.location || (job.farmSites?.[0]?.location) || '—';
    summaryEl.innerHTML = `
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-briefcase" aria-hidden="true"></i> Title</span>
        <span class="ma-summary-value" title="${escapeHtml(job.title || '')}">${escapeHtml(job.title || 'Job posting')}</span>
      </div>
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-layer-group" aria-hidden="true"></i> Type of work</span>
        <span class="ma-summary-value">${escapeHtml(job.workType || '—')}</span>
      </div>
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-users" aria-hidden="true"></i> Workers</span>
        <span class="ma-summary-value">${escapeHtml(String(job.workersNeeded || 1))} worker${Number(job.workersNeeded) === 1 ? '' : 's'}</span>
      </div>
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-coins" aria-hidden="true"></i> Daily rate</span>
        <span class="ma-summary-value">${escapeHtml(formatPeso(job.hourlyRate))}</span>
      </div>
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> Location</span>
        <span class="ma-summary-value" title="${escapeHtml(locText)}">${escapeHtml(shortPlace(locText) || locText)}</span>
      </div>
      <div class="ma-summary-item">
        <span class="ma-summary-label"><i class="fas fa-calendar-alt" aria-hidden="true"></i> Schedule</span>
        <span class="ma-summary-value">${escapeHtml(shift.dates)}</span>
      </div>`;
  }

  const selectedCount = selectedSet.size;
  const countPill = document.getElementById('matchedSelectedCountPill');
  if (countPill) {
    countPill.textContent = sentIds.size
      ? `${selectedCount} selected · ${sentIds.size} sent`
      : `${selectedCount} selected`;
  }

  const sendBtn = document.getElementById('matchedSendRequestBtn');
  if (sendBtn) {
    sendBtn.disabled = selectedCount === 0;
    sendBtn.innerHTML = selectedCount > 0
      ? '<i class="fas fa-paper-plane" aria-hidden="true"></i><span>Send request</span>'
      : '<i class="fas fa-paper-plane" aria-hidden="true"></i><span>Send request</span>';
  }
  const clearBtn = document.getElementById('matchedClearSelectBtn');
  if (clearBtn) {
    clearBtn.hidden = selectedCount === 0;
  }

  const extraCount = more.length;
  const findMoreLabel = state.matchedShowMore
    ? '<i class="fas fa-compress-alt" aria-hidden="true"></i><span>Show top 5</span>'
    : `<i class="fas fa-search-plus" aria-hidden="true"></i><span>Find more${extraCount > 0 ? ` (+${extraCount})` : ''}</span>`;
  const topFindBtn = document.getElementById('matchedFindMoreBtn');
  const inlineFindBtn = document.getElementById('matchedInlineFindMoreBtn');
  if (topFindBtn) topFindBtn.innerHTML = findMoreLabel;
  if (inlineFindBtn) {
    inlineFindBtn.innerHTML = findMoreLabel;
    inlineFindBtn.hidden = !state.matchedShowMore && extraCount === 0;
  }

  const searchBar = document.getElementById('matchedFindMoreBar');
  if (searchBar) searchBar.hidden = !state.matchedShowMore;

  const headingEl = document.getElementById('matchedAgenciesHeading');
  if (headingEl) {
    headingEl.innerHTML = state.matchedShowMore
      ? `<i class="fas fa-building" aria-hidden="true"></i> Verified Agencies (${all.length})`
      : `<i class="fas fa-building" aria-hidden="true"></i> Top ${Math.min(TOP_AGENCIES_LIMIT, all.length)} Agencies`;
  }

  const q = String(state.matchedSearchQuery || '').trim().toLowerCase();
  const matchesSearch = (agency) => {
    if (!q) return true;
    const hay = [agency.name, agency.serviceArea, ...(agency.jobTypes || [])].join(' ').toLowerCase();
    return hay.includes(q);
  };

  const MATCHED_PAGE_SIZE = 10;
  const renderMatchedPagination = (totalItems) => {
    const pagEl = document.getElementById('matchedAgenciesPagination');
    if (!pagEl) return;
    const totalPages = Math.max(1, Math.ceil(totalItems / MATCHED_PAGE_SIZE));
    const cur = Math.min(Math.max(1, Number(state.matchedPage) || 1), totalPages);
    state.matchedPage = cur;
    if (!state.matchedShowMore || totalItems <= MATCHED_PAGE_SIZE) {
      pagEl.hidden = true;
      pagEl.innerHTML = '';
      return;
    }
    const startNum = (cur - 1) * MATCHED_PAGE_SIZE + 1;
    const endNum = Math.min(totalItems, cur * MATCHED_PAGE_SIZE);
    const pages = [];
    const ws = Math.max(1, cur - 2);
    const we = Math.min(totalPages, cur + 2);
    if (ws > 1) pages.push(1);
    if (ws > 2) pages.push('…');
    for (let p = ws; p <= we; p += 1) pages.push(p);
    if (we < totalPages - 1) pages.push('…');
    if (we < totalPages) pages.push(totalPages);

    pagEl.hidden = false;
    pagEl.innerHTML = `
      <span class="jp-page-info">Showing ${startNum}–${endNum} of ${totalItems} agencies</span>
      <div class="jp-page-controls">
        <button type="button" class="jp-page-btn" data-mpage="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>
          <i class="fas fa-chevron-left" aria-hidden="true"></i> Prev
        </button>
        ${pages.map((p) => (p === '…'
          ? '<span class="jp-page-info" style="padding:0 4px;">…</span>'
          : `<button type="button" class="jp-page-btn${p === cur ? ' is-active' : ''}" data-mpage="${p}">${p}</button>`
        )).join('')}
        <button type="button" class="jp-page-btn" data-mpage="${cur + 1}" ${cur >= totalPages ? 'disabled' : ''}>
          Next <i class="fas fa-chevron-right" aria-hidden="true"></i>
        </button>
      </div>`;
    pagEl.onclick = (e) => {
      const btn = e.target.closest('button[data-mpage]');
      if (!btn || btn.disabled) return;
      const nextP = parseInt(btn.dataset.mpage, 10);
      if (Number.isFinite(nextP) && nextP >= 1 && nextP <= totalPages && nextP !== cur) {
        state.matchedPage = nextP;
        renderMatchedAgenciesScreen();
      }
    };
  };

  let html = '';
  let shownCount = 0;

  if (!all.length) {
    html = `<div class="ma-empty-state">
      <i class="fas fa-building"></i>
      <strong>No verified agencies available yet</strong>
      <span>Your job posting is saved and will match automatically once verified agencies are listed.</span>
    </div>`;
    renderMatchedPagination(0);
  } else if (state.matchedShowMore) {
    const pool = q ? all.filter(matchesSearch) : all;
    shownCount = pool.length;
    const totalPages = Math.max(1, Math.ceil(pool.length / MATCHED_PAGE_SIZE));
    state.matchedPage = Math.min(Math.max(1, Number(state.matchedPage) || 1), totalPages);
    const startIdx = (state.matchedPage - 1) * MATCHED_PAGE_SIZE;
    const pageItems = pool.slice(startIdx, startIdx + MATCHED_PAGE_SIZE);
    html = pageItems.length
      ? pageItems.map((agency) => {
        const rank = all.findIndex((item) => String(item.id) === String(agency.id)) + 1;
        const id = String(agency.id);
        const isSelected = selectedSet.has(id);
        const isSent = sentIds.has(id);
        return agencySelectionRowHtml(agency, rank, job, {
          isTop5: rank <= TOP_AGENCIES_LIMIT,
          isSelected,
          isSent,
          isLocked: hasLockedChoice && !isSelected && !isSent,
        });
      }).join('')
      : `<div class="ma-empty-state"><i class="fas fa-search"></i><strong>No agencies match "${escapeHtml(state.matchedSearchQuery)}"</strong><span>Try searching by a different agency name, city, or service.</span></div>`;
    renderMatchedPagination(pool.length);
  } else {
    shownCount = top5.length;
    html = top5.map((agency, idx) => {
      const id = String(agency.id);
      const isSelected = selectedSet.has(id);
      const isSent = sentIds.has(id);
      return agencySelectionRowHtml(agency, idx + 1, job, {
        isTop5: true,
        isSelected,
        isSent,
        isLocked: hasLockedChoice && !isSelected && !isSent,
      });
    }).join('');
    renderMatchedPagination(top5.length);
  }

  rowsEl.innerHTML = html;

  const searchMeta = document.getElementById('matchedAgencyCountMeta');
  if (searchMeta) {
    searchMeta.textContent = `Showing ${shownCount} of ${all.length} verified agenc${all.length === 1 ? 'y' : 'ies'}`;
  }
  const footerMeta = document.getElementById('matchedFooterMeta');
  if (footerMeta) {
    footerMeta.textContent = state.matchedShowMore
      ? `Showing ${shownCount} of ${all.length} agencies · ${selectedCount} selected`
      : `Showing top ${top5.length} of ${all.length} agencies · ${selectedCount} selected`;
  }
}


export function openMatchedAgenciesScreen(job, matches, opts) {
  closeMatchResultsModal();
  if (!job) return;
  if (matches) state.matches[job.id] = matches;
  state.viewingMatchJobId = job.id;
  state.activeJobId = job.id;
  if (!state.matches[job.id]?.length) {
    matchAgenciesForJob(job);
  }

  const shouldInitSelection = opts?.resetSelection === true || state.matchedSelectionJobId !== job.id;
  if (shouldInitSelection) {
    const { top5 } = rankedAgenciesOnlyForJob(job);
    const sentIds = sentAgencyIdsForJob(job);
    state.matchedSelectionJobId = job.id;
    state.matchedShowMore = false;
    state.matchedSearchQuery = '';
    const searchInput = document.getElementById('matchedAgencySearchInput');
    if (searchInput) searchInput.value = '';
    const firstSelectable = sentIds.size === 0
      ? top5.map((a) => String(a.id)).find((id) => !sentIds.has(id))
      : null;
    state.selectedAgencyIds = firstSelectable ? [firstSelectable] : [];
  }

  renderMatchedAgenciesScreen();
  if (window.clientPortalShowView) {
    window.clientPortalShowView('matchedAgencies');
  }
}


export function submitSelectedAgenciesForJob() {
  const job = state.jobs.find((j) => j.id === (state.viewingMatchJobId || state.activeJobId));
  if (!job) {
    Swal.fire({ icon: 'warning', title: 'No job posting', text: 'Post a job before sending requests.', confirmButtonColor: '#1f7b3e' });
    return;
  }
  const sentIds = sentAgencyIdsForJob(job);
  if (sentIds.size > 0) {
    Swal.fire({ icon: 'info', title: 'Agency already selected', text: 'A request has already been sent to an agency for this job posting.', confirmButtonColor: '#1f7b3e' });
    return;
  }
  const toSendIds = (state.selectedAgencyIds || []).map(String).filter((id) => !sentIds.has(id)).slice(0, 1);
  if (!toSendIds.length) {
    Swal.fire({ icon: 'info', title: 'Select an agency', text: 'Select one agency to send your job request.', confirmButtonColor: '#1f7b3e' });
    return;
  }

  const Flow = flowApi();
  const N = notifyApi();
  const clientInfo = getClientInfo();
  const clientRecipientId = resolveClientRecipientId();
  const sentAgencies = [];
  const createdFlows = [];

  toSendIds.forEach((agencyId) => {
    const agency = agencyForSelection(agencyId, job);
    if (!agency) return;
    let createdFlow = null;
    if (Flow) {
      createdFlow = Flow.createFlowFromJob(job, agency, clientInfo);
      Flow.addMessage(
        createdFlow,
        'client',
        `[Job Request Submitted]\nTitle: ${job.title}\nType of work: ${job.workType}\nWorkers: ${job.workersNeeded}\nFarms: ${farmSitesSummary(job.farmSites) || job.location}\nDistribution: ${job.workerDistributionMode || 'per_farm_quota'}\nDaily rate: ${formatPeso(job.hourlyRate)}\nYears of experience: ${experienceLabel(job.experienceYears)}\nSkills: ${(job.skills || []).join(', ')}`
      );
      createdFlows.push(createdFlow);
      state.activeChatFlowId = createdFlow.id;
      const chatKey = Flow.chatKey(job.id, agency.id || agencyId);
      state.chats[chatKey] = createdFlow.messages;
    } else {
      if (!state.chats[agencyId]) state.chats[agencyId] = [];
      state.chats[agencyId].push({
        id: 'msg_' + Date.now(),
        sender: 'client',
        text: `[Job Request Submitted]\nTitle: ${job.title}`,
        time: new Date().toISOString(),
      });
    }
    const agencyRecipientId = resolveAgencyRecipientId(agency);
    if (N) {
      const days = inclusiveDayCount(job.startDate, job.endDate);
      const farmCount = Math.max(1, (job.farmSites || []).length);
      const estTotal = Math.round((Number(job.workersNeeded) || 1) * (Number(job.hourlyRate) || 450) * days);
      N.notifyJob(
        'agency',
        agencyRecipientId,
        `New job request: ${job.title}`,
        `${clientInfo.name} · ${job.workersNeeded} worker${Number(job.workersNeeded) === 1 ? '' : 's'} · ${formatPeso(job.hourlyRate)} · ${farmCount} farm${farmCount === 1 ? '' : 's'} · ${days}d (Est. ₱${estTotal.toLocaleString('en-PH')})`,
        createdFlow?.id || job.id
      );
    }
    sentAgencies.push(agency);
  });

  if (!sentAgencies.length) return;

  // Persist immediately via MVVM ViewModel -> Supabase so delivery failures are never silent
  (async () => {
    try {
      const vm = getJobPostingVM();
      if (vm && createdFlows.length) {
        for (const flow of createdFlows) {
          await vm.sendRequestToAgency(job, flow, sentAgencies[0]);
        }
      } else {
        if (Flow && typeof Flow.persistFlowNow === 'function') {
          for (const flow of createdFlows) {
            await Flow.persistFlowNow(flow);
          }
        }
        if (window.farmezAPI && typeof window.farmezAPI.updateLaborRequest === 'function' && job.id) {
          await window.farmezAPI.updateLaborRequest(job.id, {
            selected_agency_id: String(sentAgencies[0].id || ''),
            status: 'Request Sent to Agency',
            deployment_status: 'Awaiting agency response',
          }).catch((e) => console.warn('Could not update labor_requests status:', e));
        }
      }
    } catch (persistErr) {
      Swal.fire({
        icon: 'error',
        title: 'Could not deliver job request',
        text: persistErr.message || 'Database write failed. Please verify Supabase setup and try again.',
        confirmButtonColor: '#1f7b3e',
      });
    }
  })();

  const allFlows = flowsForJob(job);
  const totalAgenciesCount = allFlows.length || sentAgencies.length;
  job.status = Flow ? Flow.getClientLabel(Flow.FLOW.REQUEST_SENT) : 'Request Sent to Agency';
  if (!job.agencyId) job.agencyId = sentAgencies[0].id;
  job.agencyName = totalAgenciesCount === 1
    ? sentAgencies[0].name
    : `${sentAgencies[0].name} + ${totalAgenciesCount - 1} more`;
  job.deploymentStatus = 'Awaiting agency response';

  if (N) {
    const summaryLabel = sentAgencies.length === 1
      ? sentAgencies[0].name
      : `${sentAgencies.length} agencies`;
    N.notifyJob('client', clientRecipientId, 'Request sent to agencies', `Your job "${job.title}" was sent to ${summaryLabel} for review.`, job.id);
  }

  state.selectedAgencyIds = [];
  persistAll();
  save(storageKeys().chats, state.chats);
  addActivity(
    sentAgencies.length === 1
      ? `Request sent to ${sentAgencies[0].name} for review`
      : `Request sent to ${sentAgencies.length} agencies for "${job.title}"`,
    'fa-paper-plane'
  );
  renderAll();

  if (window.clientPortalShowView) {
    state.skipRefreshOnce = true;
    window.clientPortalShowView('requests');
  }
  showRequestPane('postings');
  successPopup(
    sentAgencies.length === 1 ? 'Request Sent' : 'Requests Sent',
    sentAgencies.length === 1
      ? `Job request sent to ${sentAgencies[0].name}.`
      : `Job request sent to ${sentAgencies.length} selected agencies.`
  );
}


export function openMatchResultsModal(job, matches) {
  openMatchedAgenciesScreen(job, matches);
}


export let draftFarmSites = [];


export function nextFarmSiteId() {
  return `farm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}


export function updateFarmStepUI() {
  const stepHint = document.getElementById('farmFormStepHint');
  const farmNum = draftFarmSites.length + 1;
  if (stepHint) {
    stepHint.textContent = draftFarmSites.length
      ? `Farm ${farmNum} · ${draftFarmSites.length} saved`
      : `Farm ${farmNum}`;
  }
  const viewBtn = document.getElementById('viewRequestDraftBtn');
  if (viewBtn) {
    viewBtn.innerHTML = draftFarmSites.length
      ? `<i class="far fa-eye" aria-hidden="true"></i><span>View request (${draftFarmSites.length})</span>`
      : '<i class="far fa-eye" aria-hidden="true"></i><span>View request</span>';
  }
  const needCurrent = draftFarmSites.length === 0;
  const workersEl = document.getElementById('workersNeeded');
  const streetEl = document.getElementById('farmStreet');
  const cityEl = document.getElementById('farmCity');
  if (workersEl) workersEl.required = needCurrent;
  if (streetEl) streetEl.required = needCurrent;
  if (cityEl) cityEl.required = needCurrent;
}


export function readCurrentFarmFromForm() {
  const street = document.getElementById('farmStreet')?.value?.trim() || '';
  const barangay = document.getElementById('farmBarangay')?.value?.trim() || '';
  const city = document.getElementById('farmCity')?.value?.trim() || '';
  const province = document.getElementById('farmProvince')?.value?.trim() || '';
  const composed = [street, barangay, city, province].filter(Boolean).join(', ');
  const location = composed || document.getElementById('workLocation')?.value?.trim() || '';
  const locEl = document.getElementById('workLocation');
  if (locEl && composed) locEl.value = composed;
  const workersNeeded = parseInt(document.getElementById('workersNeeded')?.value, 10) || 0;
  const latRaw = document.getElementById('latitude')?.value;
  const lngRaw = document.getElementById('longitude')?.value;
  const lat = latRaw !== '' && latRaw != null ? Number(latRaw) : null;
  const lng = lngRaw !== '' && lngRaw != null ? Number(lngRaw) : null;
  return {
    id: nextFarmSiteId(),
    name: `Farm ${draftFarmSites.length + 1}`,
    street,
    barangay,
    city,
    province,
    location,
    workersNeeded,
    latitude: lat != null && !Number.isNaN(lat) ? lat : null,
    longitude: lng != null && !Number.isNaN(lng) ? lng : null,
  };
}


export function clearCurrentFarmFields() {
  ['workersNeeded', 'farmStreet', 'farmBarangay', 'farmCity', 'farmProvince', 'workLocation'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  if (typeof window.resetJobModalMap === 'function') {
    window.resetJobModalMap();
  } else {
    const latEl = document.getElementById('latitude');
    const lngEl = document.getElementById('longitude');
    if (latEl) latEl.value = '';
    if (lngEl) lngEl.value = '';
  }
}


export function syncFarmSitesLegacyFields(sites) {
  const list = Array.isArray(sites) ? sites : collectFarmSitesFromForm();
  const total = list.reduce((sum, site) => sum + (Number(site.workersNeeded) || 0), 0);
  const primary = list[0] || null;
  updateFarmStepUI();
  return { list, total, primary };
}


export function collectFarmSitesFromForm() {
  const current = readCurrentFarmFromForm();
  const hasCurrentInput = Boolean(
    current.location
    || current.workersNeeded > 0
    || (current.latitude != null && current.longitude != null)
  );
  if (!draftFarmSites.length) {
    return [current];
  }
  return hasCurrentInput ? [...draftFarmSites, current] : [...draftFarmSites];
}


export function applyPinToActiveFarm(lat, lng, label) {
  if (lat == null || lng == null) return;
  const latEl = document.getElementById('latitude');
  const lngEl = document.getElementById('longitude');
  const locEl = document.getElementById('workLocation');
  if (latEl) latEl.value = String(lat);
  if (lngEl) lngEl.value = String(lng);
  if (label && locEl) locEl.value = label;
}


export function renderFarmSites(sites) {
  if (Array.isArray(sites)) {
    draftFarmSites = sites.filter((s) => s && (s.location || s.workersNeeded > 0 || (s.latitude != null && s.longitude != null)));
  }
  updateFarmStepUI();
}


export function addFarmSiteRow() {
  const current = readCurrentFarmFromForm();
  if (!Number.isFinite(current.workersNeeded) || current.workersNeeded < 1) {
    return Swal.fire('Workers needed', `Enter how many workers ${current.name} needs before adding another farm.`, 'warning');
  }
  if (!current.location && (current.latitude == null || current.longitude == null)) {
    return Swal.fire('Farm location', `Pin the map or click Use Current Location for ${current.name} before adding another farm.`, 'warning');
  }
  draftFarmSites.push(current);
  clearCurrentFarmFields();
  updateFarmStepUI();
  window.refreshPostJobTabs?.();
  if (typeof window.scrollPostJobToSection === 'function') {
    window.scrollPostJobToSection('pay-crew');
  } else {
    document.querySelector('.home-section')?.scrollTo({ top: 0, behavior: 'smooth' });
  }
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon: 'success',
    title: `${current.name} saved. Now enter Farm ${draftFarmSites.length + 1}.`,
    showConfirmButton: false,
    timer: 2400,
  });
}


export function removeFarmSiteRow(siteId) {
  draftFarmSites = draftFarmSites
    .filter((site) => site.id !== siteId)
    .map((site, index) => ({ ...site, name: `Farm ${index + 1}` }));
  updateFarmStepUI();
}


export function viewRequestDraft() {
  const title = document.getElementById('jobTitle')?.value?.trim() || 'Untitled job';
  const workType = document.getElementById('clientWorkType')?.value || 'Not selected';
  const category = document.getElementById('farmCategory')?.value || 'General Agriculture';
  const rate = document.getElementById('hourlyRate')?.value?.trim() || '—';
  const expYears = document.getElementById('experienceYears')?.value ?? '0';
  const startDate = document.getElementById('startDate')?.value || '—';
  const endDate = document.getElementById('endDate')?.value || '—';
  const startTime = document.getElementById('startTime')?.value || '—';
  const endTime = document.getElementById('endTime')?.value || '—';
  const notesVal = document.getElementById('notes')?.value?.trim() || '';
  const sites = collectFarmSitesFromForm().filter((s) => s.location || s.workersNeeded > 0 || (s.latitude != null && s.longitude != null));
  const totalWorkers = sites.reduce((sum, s) => sum + (Number(s.workersNeeded) || 0), 0);
  const farmsHtml = sites.length
    ? sites.map((s, idx) => {
      const isSaved = idx < draftFarmSites.length;
      const badge = isSaved ? 'Saved' : 'Current';
      const loc = escapeHtml(s.location || (s.latitude != null ? `${Number(s.latitude).toFixed(4)}, ${Number(s.longitude).toFixed(4)}` : 'No location'));
      const removeBtn = isSaved
        ? `<button type="button" class="farm-draft-remove-btn" data-remove-draft="${escapeHtml(s.id)}" style="margin-left:8px;border:none;background:transparent;color:#b91c1c;font-size:12px;font-weight:600;cursor:pointer;">Remove</button>`
        : '';
      return `<li class="jp-draft-farm-item">
        <div class="jp-draft-farm-top">
          <strong>${escapeHtml(s.name)}</strong>
          <span style="font-size:11px;color:#64748b;">${badge}${removeBtn}</span>
        </div>
        <div class="jp-draft-farm-loc">${loc}</div>
        <div class="jp-draft-farm-meta">${s.workersNeeded || 0} worker${s.workersNeeded === 1 ? '' : 's'}</div>
      </li>`;
    }).join('')
    : '<li class="jp-draft-farm-item" style="color:#64748b;">No farm details entered yet.</li>';

  Swal.fire({
    title: 'Request Summary',
    width: 580,
    confirmButtonText: 'Close',
    confirmButtonColor: '#1f7b3e',
    html: `<div class="jp-draft-summary">
      <div class="jp-draft-grid">
        <div class="jp-draft-cell is-full"><span>Title</span><strong>${escapeHtml(title)}</strong></div>
        <div class="jp-draft-cell"><span>Type of work</span><strong>${escapeHtml(workType)}</strong></div>
        <div class="jp-draft-cell"><span>Farm category</span><strong>${escapeHtml(category)}</strong></div>
        <div class="jp-draft-cell is-full"><span>Skills</span><strong>${escapeHtml(state.selectedSkills.length ? state.selectedSkills.join(', ') : 'None selected')}</strong></div>
        <div class="jp-draft-cell"><span>Daily rate</span><strong>₱${escapeHtml(rate)} / day</strong></div>
        <div class="jp-draft-cell"><span>Experience</span><strong>${escapeHtml(String(expYears))} yrs</strong></div>
        <div class="jp-draft-cell"><span>Total workers</span><strong>${totalWorkers}</strong></div>
        <div class="jp-draft-cell"><span>Schedule</span><strong>${escapeHtml(startDate)} – ${escapeHtml(endDate)} (${escapeHtml(startTime)}–${escapeHtml(endTime)})</strong></div>
        ${notesVal ? `<div class="jp-draft-cell is-full"><span>Notes</span><strong>${escapeHtml(notesVal)}</strong></div>` : ''}
      </div>
      <div class="jp-draft-farms-title">Farms (${sites.length})</div>
      <ul class="jp-draft-farms">${farmsHtml}</ul>
    </div>`,
    didOpen: (popup) => {
      popup.querySelectorAll('[data-remove-draft]').forEach((btn) => {
        btn.addEventListener('click', () => {
          removeFarmSiteRow(btn.getAttribute('data-remove-draft'));
          Swal.close();
          viewRequestDraft();
        });
      });
    },
  });
}


export function handleJobFormSubmit(e) {
  e.preventDefault();
  if (postingJob) return;
  const title = document.getElementById('jobTitle')?.value?.trim();
  if (!title) return Swal.fire('Required', 'Job title is required.', 'warning');
  addOtherWorkType();
  const workType = document.getElementById('clientWorkType')?.value || '';
  if (!workType) return Swal.fire('Required', 'Choose the type of work you need.', 'warning');
  if (!state.selectedSkills.length) return Swal.fire('Required', 'Choose the skills this job needs.', 'warning');

  const clientId = getClientId();
  if (!clientId) {
    return Swal.fire(
      'Sign in required',
      'Your session is missing a client account ID. Please sign in again before posting a job.',
      'error'
    );
  }

  const farmSites = collectFarmSitesFromForm();
  if (!farmSites.length) {
    return Swal.fire('Farms required', 'Add at least one farm or work location.', 'warning');
  }
  for (let i = 0; i < farmSites.length; i += 1) {
    const site = farmSites[i];
    if (!site.name) {
      return Swal.fire('Farm name', `Enter a name for farm ${i + 1}.`, 'warning');
    }
    if (!site.location && (site.latitude == null || site.longitude == null)) {
      return Swal.fire('Farm location', `Enter a location (or pin the map) for “${site.name}”.`, 'warning');
    }
    if (!Number.isFinite(site.workersNeeded) || site.workersNeeded < 1) {
      return Swal.fire('Workers per farm', `Enter how many workers “${site.name}” needs (at least 1).`, 'warning');
    }
  }
  // REVIEW DEFAULT: per_farm_quota — total crew is the sum of each farm's worker count.
  const workerDistributionMode = document.getElementById('workerDistributionMode')?.value || 'per_farm_quota';
  const workersNeeded = farmSites.reduce((sum, site) => sum + (Number(site.workersNeeded) || 0), 0);
  const primary = farmSites[0];
  let location = primary.location
    || (primary.latitude != null && primary.longitude != null ? '' : 'Negros Occidental');
  const lat = primary.latitude;
  const lng = primary.longitude;

  const startDate = document.getElementById('startDate')?.value || '';
  const endDate = document.getElementById('endDate')?.value || '';
  if (!startDate || !endDate) {
    return Swal.fire('Required', 'Please choose both a preferred start date and preferred end date.', 'warning');
  }
  if (new Date(endDate) < new Date(startDate)) {
    return Swal.fire('Invalid dates', 'Preferred end date must be on or after the start date.', 'warning');
  }
  const startTime = document.getElementById('startTime')?.value || '';
  const endTime = document.getElementById('endTime')?.value || '';
  if (!startTime || !endTime) {
    return Swal.fire('Required', 'Please choose a start time and an end time.', 'warning');
  }
  if (startDate === endDate && endTime <= startTime) {
    return Swal.fire('Invalid time', 'On the same day, the end time must be after the start time.', 'warning');
  }
  const durationWeeks = deriveDurationWeeks(startDate, endDate);

  const rateText = String(document.getElementById('hourlyRate')?.value || '').replace(/,/g, '').trim();
  const rateRaw = /^\d+(\.\d+)?$/.test(rateText) ? Number(rateText) : NaN;
  if (!Number.isFinite(rateRaw) || rateRaw < 450) {
    return Swal.fire('Daily rate', 'The daily rate has to be at least ₱450. There is no maximum.', 'warning');
  }
  if (!Number.isFinite(workersNeeded) || workersNeeded < 1) {
    return Swal.fire('Workers', 'Enter how many workers each farm needs. Total must be at least 1.', 'warning');
  }
  const experienceYears = parseInt(document.getElementById('experienceYears')?.value, 10);
  if (!Number.isFinite(experienceYears) || experienceYears < 0) {
    return Swal.fire('Years of experience', 'Enter the years of experience. Use 0 if any experience is fine.', 'warning');
  }

  const payload = {
    client_id: clientId,
    clientId,
    title,
    workType,
    skills: [...state.selectedSkills],
    farmCategory: document.getElementById('farmCategory')?.value || 'General Agriculture',
    workersNeeded,
    experienceYears,
    location,
    farmSites,
    workerDistributionMode,
    startDate,
    endDate,
    startTime,
    endTime,
    durationWeeks,
    hourlyRate: rateRaw,
    notes: document.getElementById('notes')?.value?.trim() || '',
    latitude: lat != null && !Number.isNaN(lat) ? lat : null,
    longitude: lng != null && !Number.isNaN(lng) ? lng : null,
  };

  function finishSubmit(job, matches, matchNote) {
    state.jobs.unshift(job);
    state.matches[job.id] = matches || [];
    state.viewingMatchJobId = job.id;
    state.activeJobId = job.id;
    state.matchShowAll = false;
    state.otherAgencyQuery = '';
    persistAll();
    addActivity(`Job request "${title}" posted`, 'fa-clipboard-list');
    const N = notifyApi();
    const notifyClientId = resolveClientRecipientId();
    if (N && matches && matches.length) {
      N.notifyMatch('client', notifyClientId, 'Agencies matched', `We found top agency matches for "${title}". Review them on this job posting.`, job.id);
    }

    const legacyPostModal = document.getElementById('postJobModal');
    if (legacyPostModal) legacyPostModal.style.display = 'none';
    document.getElementById('jobRequestForm')?.reset();
    state.selectedSkills = [];
    const otherWork = document.getElementById('workTypeOther');
    if (otherWork) otherWork.value = '';
    draftFarmSites = [];
    clearCurrentFarmFields();
    updateFarmStepUI();
    renderSkillTags();
    window.refreshPostJobTabs?.();

    renderAll();
    openMatchedAgenciesScreen(job, state.matches[job.id], { resetSelection: true });
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'Job posted — Top match agency selected',
      showConfirmButton: false,
      timer: 2600,
    });
  }

  const submitBtn = e.target?.querySelector('[type="submit"]') || document.getElementById('postJobConfirmBtn');
  _set_postingJob(true);
  if (submitBtn) submitBtn.disabled = true;
  setIdleLoader(true, 'Please wait while we load the agencies…');

  (async () => {
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const Places = flowApi();
      for (let i = 0; i < farmSites.length; i += 1) {
        const site = farmSites[i];
        const siteLat = site.latitude;
        const siteLng = site.longitude;
        if (Places?.locationLooksLikeCoords?.(site.location) || (!site.location && siteLat != null && siteLng != null)) {
          const coords = Places?.coordsFromRecord?.({
            location: site.location,
            latitude: siteLat,
            longitude: siteLng,
          });
          const city = coords && Places?.cityForCoordinates
            ? await Places.cityForCoordinates(coords.lat, coords.lng)
            : '';
          site.location = city || site.location || 'Pinned city';
        }
      }
      location = farmSites[0]?.location || location || 'Negros Occidental';
      payload.location = location;
      payload.farmSites = farmSites;
      payload.latitude = farmSites[0]?.latitude ?? payload.latitude;
      payload.longitude = farmSites[0]?.longitude ?? payload.longitude;
      const display = document.getElementById('selectedCoordsDisplay');
      if (display && location) display.innerHTML = `<i class="fas fa-map-pin"></i> ${escapeHtml(location)}`;

      const vm = getJobPostingVM();
      let requestId;
      const applyDssMatches = (dbMatches) => {
        if (!Array.isArray(dbMatches) || !dbMatches.length) return;
        state.matches[requestId] = dbMatches.map((m) => ({
          id: m.agency_id || m.agencyId || m.id,
          agencyId: m.agency_id || m.agencyId || m.id,
          name: m.agency_name || m.name || 'Matched Agency',
          score: toMatchPercent(m.score ?? m.compatibility_score ?? 0),
          distanceKm: m.distance_km ?? m.distanceKm ?? null,
          breakdown: m.breakdown || {},
          verified: true,
          fromFirebase: true,
        }));
        const posted = state.jobs.find((item) => item.id === requestId);
        if (posted) posted.status = 'Matched Agencies Found';
        persistAll();
        renderAll();
        if (document.getElementById('matchedAgenciesView')?.classList.contains('is-active') && state.viewingMatchJobId === requestId) {
          renderMatchedAgenciesScreen();
        }
      };

      if (vm) {
        const created = await vm.createJobPost(payload, { onDssMatches: applyDssMatches });
        requestId = created.id;
      } else {
        if (typeof farmezAPI === 'undefined' || typeof farmezAPI.createLaborRequest !== 'function') {
          throw new Error('FarmEZ API is not available. Refresh the page and try again.');
        }
        requestId = await farmezAPI.createLaborRequest(payload);
      }

      state.useDatabase = true;
      const job = {
        id: requestId,
        title,
        workType: payload.workType,
        skills: payload.skills,
        farmCategory: payload.farmCategory,
        workersNeeded: payload.workersNeeded,
        workersAssigned: 0,
        deploymentStatus: 'Not Yet Assigned',
        location,
        farmSites: payload.farmSites,
        workerDistributionMode: payload.workerDistributionMode,
        startDate: payload.startDate,
        endDate: payload.endDate,
        startTime: payload.startTime,
        endTime: payload.endTime,
        durationWeeks: payload.durationWeeks,
        hourlyRate: payload.hourlyRate,
        experienceYears: payload.experienceYears,
        notes: payload.notes,
        status: 'Matching Agencies',
        agencyId: null,
        agencyName: '—',
        datePosted: new Date().toISOString(),
        lat: payload.latitude,
        lng: payload.longitude,
        latitude: payload.latitude,
        longitude: payload.longitude,
        profile: (window.FarmEZLaborTypes && window.FarmEZLaborTypes.profileLaborSkills)
          ? window.FarmEZLaborTypes.profileLaborSkills(payload.skills)
          : null,
      };
      const localMatches = matchAgenciesForJob(job);
      job.status = localMatches.length ? 'Matched Agencies Found' : 'Matching Agencies';
      setIdleLoader(false);
      finishSubmit(job, localMatches, null);

      if (!vm) {
        if (typeof farmezAPI.matchRequestToAgencies === 'function') {
          farmezAPI.matchRequestToAgencies(
            requestId,
            (window.FarmEZMatchingConfig?.getActiveWeights?.() || farmezAPI.DEFAULT_WEIGHTS),
            (window.FarmEZMatchingConfig?.TOP_N || 10)
          ).then(applyDssMatches).catch((matchErr) => {
            console.warn('Firebase matching fallback:', matchErr);
          });
        }

        try {
          if (typeof farmezAPI.recordUnrecognizedServices === 'function') {
            await farmezAPI.recordUnrecognizedServices(payload.skills);
          }
        } catch (recErr) {
          console.warn('Unrecognized service recording skipped:', recErr);
        }
      }
    } catch (err) {
      setIdleLoader(false);
      Swal.fire('Error', err.message || 'Network error while posting the job', 'error');
    } finally {
      _set_postingJob(false);
      if (submitBtn) submitBtn.disabled = false;
    }
  })();
}


export async function refreshFromDatabase() {
  if (!getClientId()) return false;
  const ok = await loadJobsFromDatabase();
  if (ok) {
    syncJobsFromFlow();
    syncAdminJobOverrides();
  }
  return ok;
}
