/**
 * FarmEZ Client Portal — Job Postings List, Contract Vault & Off-App Settlement
 * Modular slice extracted from client/js/portal.js
 */

import { addActivity, dedupeJobs, escapeHtml, flowApi, formatDate, formatPeso, formatTime, getAgencyCatalog, getClientInfo, getMatchedListForView, notifyApi, persistAll, resolveAgencyRecipientId, scheduleCardHtml, state, syncJobsFromFlow } from './01-state-sync.js?v=20261217s';
import { MATCH_TOP_N, approvedAgenciesLine, flowsForJob, getActionsForStatus, normalizeAgencyCard, renderAgencyCard, statusClass } from './02-matching.js?v=20261217s';
import { existingJobRating, jobRatesAllowed, payPeso, yourRatingHtml } from './05-analytics-ratings.js?v=20261217s';
import { agreementFlows, fillCityLabels, successPopup } from './04-messages-details.js?v=20261217s';
import { renderAll } from './07-assigned-workers.js?v=20261217s';

/** Show which agency received each sent request on the list card (no need to open details). */
export function sentAgenciesLine(job) {
  const Flow = flowApi();
  const flows = flowsForJob(job).filter((f) => f.agencyName || f.agencyId);
  if (flows.length) {
    const lines = flows.map((f) => {
      const name = f.agencyName || 'Agency';
      const label = Flow?.getClientLabel ? Flow.getClientLabel(f.flowStatus) : (f.flowStatus || 'Sent');
      return `${name} · ${label}`;
    });
    const heading = flows.length === 1 ? 'Sent to' : 'Sent to agencies';
    return `<p class="request-agency-line" style="font-size:13px;color:#86efac;margin-top:6px;"><strong>${heading}:</strong> ${escapeHtml(lines.join(', '))}</p>`;
  }
  const fallback = String(job.agencyName || '').trim();
  if (fallback && fallback !== '—' && job.agencyId) {
    return `<p class="request-agency-line" style="font-size:13px;color:#86efac;margin-top:6px;"><strong>Sent to:</strong> ${escapeHtml(fallback)}</p>`;
  }
  return '';
}


export function jobMatchesPostingFilter(job) {
  const filter = state.jobPostingFilter || {};
  const search = String(filter.search || '').trim().toLowerCase();
  if (search) {
    const flowAgencies = flowsForJob(job).map((f) => f.agencyName || '').join(' ');
    const hay = [job.title, job.location, job.workType, job.agencyName, flowAgencies, job.status, job.farmCategory, ...(job.skills || [])]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(search)) return false;
  }
  if (filter.status && job.status !== filter.status) return false;
  if (filter.from && job.startDate && job.startDate < filter.from) return false;
  if (filter.to && job.startDate && job.startDate > filter.to) return false;
  const tab = state.postingStatusTab || 'all';
  if (tab === 'all') return true;
  const status = String(job.status || '');
  const flows = flowsForJob(job).map((flow) => String(flow.flowStatus || ''));
  const has = (...keys) => flows.some((item) => keys.includes(item));
  if (tab === 'done') {
    return has('job_completed', 'rated_archived', 'terminated_by_parties') || /completed|rated|ended|cancelled/i.test(status);
  }
  if (tab === 'active') {
    return has('job_in_progress', 'workers_deployed', 'extension_pending', 'agreement_confirmed')
      || /job in progress|^active$|workers deployed|assigned workers|agreement confirmed|extension pending/i.test(status);
  }
  if (tab === 'approved') {
    return has('agency_approved', 'offer_confirmed', 'workers_confirmed', 'contract_pending_review', 'revision_requested', 'agreement_confirmed', 'workers_deployed', 'job_in_progress', 'extension_pending', 'job_completed', 'rated_archived')
      || /approved|offer confirmed|workers confirmed|contract|agreement|deployed|assigned workers|in progress|^active$|completed/i.test(status);
  }
  if (tab === 'sent') return has('request_sent', 'waiting', 'offer_pending') || /sent|selected|waiting|offer pending/i.test(status);
  if (tab === 'matching') return has('request_posted', 'matched_agencies_found') || /match|posted/i.test(status);
  return true;
}


export function syncJobStatusFilter() {
  const sel = document.getElementById('jobFilterStatus');
  if (!sel) return;
  const current = state.jobPostingFilter.status || '';
  const statuses = [...new Set(state.jobs.map((job) => job.status).filter(Boolean))].sort();
  const html = `<option value="">All statuses</option>${statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join('')}`;
  if (sel.dataset.built !== html) {
    sel.innerHTML = html;
    sel.dataset.built = html;
  }
  sel.value = !current || statuses.includes(current) ? current : '';
  state.jobPostingFilter.status = sel.value;
}


export function contractFlowForJob(job) {
  const flows = flowsForJob(job);
  const mine = flows.find((flow) => job.agencyId && String(flow.agencyId) === String(job.agencyId) && flow.contract?.fileName);
  return mine || flows.find((flow) => flow.contract?.fileName) || null;
}


export function jobActionButtons(j) {
  let actions = getActionsForStatus(j.status);
  const signedFlow = contractFlowForJob(j);
  const Flow = flowApi();
  const canUploadScan = !!(j.agencyId && Flow?.getFlow?.(j.id, j.agencyId) && Flow.contractUploadAllowed?.(Flow.getFlow(j.id, j.agencyId)));
  if (signedFlow?.contract?.fileName && !actions.includes('Review Agreement')) actions = ['Review Agreement', ...actions];
  if (canUploadScan && !actions.includes('Upload Signed Scan')) actions = ['Upload Signed Scan', ...actions];
  actions = actions.filter((a) => a !== 'Accept Agreement' && a !== 'Confirm Agreement');
  const canRate = jobRatesAllowed(j, j.agencyId);
  const priorRating = canRate ? existingJobRating(j, j.agencyId) : null;
  if (!canRate || priorRating) actions = actions.filter((a) => a !== 'Rate Agency');
  const agreed = agreementFlows().some((flow) => flow.jobId === j.id);
  return `
    <button type="button" class="btn-outline-sm" data-action="view-matches" data-job-id="${j.id}">View Matches</button>
    <button type="button" class="btn-outline-sm" data-action="compare-costs" data-job-id="${j.id}">Compare and confirm</button>
    <button type="button" class="btn-primary-sm" data-action="chat-job" data-job-id="${j.id}">Message Agency</button>
    ${actions.includes('Confirm Agency') ? `<button type="button" class="btn-primary-sm" data-action="confirm-agency" data-job-id="${j.id}">Confirm agency</button>` : ''}
    ${actions.includes('Confirm Offer') ? `<button type="button" class="btn-primary-sm" data-action="confirm-offer" data-job-id="${j.id}">Confirm Offer</button>` : ''}
    ${signedFlow?.contract?.fileName ? `<p class="request-status-msg" style="font-size:13px;color:#86efac;margin-top:8px;"><strong>Signed scan:</strong> ${escapeHtml(signedFlow.contract.fileName)}${signedFlow.contract.fileOmitted ? ` — ${escapeHtml(signedFlow.contract.omitReason || 'The file was too large to open. Ask the agency for a smaller PDF.')}` : ''}</p>` : (canUploadScan ? '<span class="wait-contract">Sign face to face, then upload the signed scan in Contract Vault</span>' : '')}
    ${actions.includes('Review Agreement') ? `<button type="button" class="btn-outline-sm" data-action="review-contract" data-job-id="${j.id}">Review Agreement</button>` : ''}
    ${actions.includes('Upload Signed Scan') ? `<button type="button" class="btn-primary-sm" data-action="upload-signed-scan" data-job-id="${j.id}">Upload signed scan</button>` : ''}
    ${agreed ? `<button type="button" class="btn-outline-sm" data-action="open-agreement" data-job-id="${escapeHtml(j.id)}" data-agency-id="${escapeHtml(j.agencyId || '')}">Agreement</button>` : ''}
    ${actions.includes('View Assignment') || actions.includes('View Deployment Details') ? `<button type="button" class="btn-outline-sm" data-action="view-deployment" data-job-id="${j.id}">Assigned workers</button>` : ''}
    ${actions.includes('End Arrangement') ? `<button type="button" class="btn-outline-sm" data-action="end-arrangement" data-job-id="${j.id}">End Arrangement</button>` : ''}
    ${j.proposedWorkersNeeded ? `<button type="button" class="btn-outline-sm" data-action="accept-workers" data-job-id="${j.id}">Accept ${j.proposedWorkersNeeded} workers</button>` : ''}
    ${actions.includes('Request Extension') ? `<button type="button" class="btn-outline-sm" data-action="request-extension" data-job-id="${j.id}">Request Extension</button>` : ''}
    ${actions.includes('Confirm Extension') ? `<button type="button" class="btn-primary-sm" data-action="confirm-extension" data-job-id="${j.id}">Confirm Extension</button>` : ''}
    ${actions.includes('Decline Extension') ? `<button type="button" class="btn-outline-sm" data-action="decline-extension" data-job-id="${j.id}">Decline Extension</button>` : ''}
    ${canRate && !priorRating ? `<button type="button" class="btn-outline-sm" data-action="rate-agency" data-agency-id="${escapeHtml(j.agencyId)}" data-agency-name="${escapeHtml(j.agencyName || '')}" data-job-id="${escapeHtml(j.id)}">Rate agency</button>` : ''}
    ${settlementActionButton(j)}`;
}


export function renderRequestsView() {
  syncJobsFromFlow();
  const el = document.getElementById('requestsList');
  if (!el) return;
  if (state.initialLoading && !(state.jobs || []).length) {
    el.innerHTML = window.FarmEZSkeleton?.cardsHtml(3) || '';
    return;
  }
  syncJobStatusFilter();
  const visibleJobs = dedupeJobs(state.jobs).filter(jobMatchesPostingFilter);
  el.innerHTML = visibleJobs.length
    ? visibleJobs.map((j) => {
      const msg = j.clientMessage ? `<p class="request-status-msg" style="font-size:13px;color:#fde68a;background:rgba(245,158,11,0.16);border:1px solid rgba(251,191,36,0.32);padding:8px 12px;border-radius:10px;margin-top:8px;">${escapeHtml(j.clientMessage)}</p>` : '';
      const canRate = jobRatesAllowed(j, j.agencyId);
      const priorRating = canRate ? existingJobRating(j, j.agencyId) : null;
      const ratingNote = priorRating
        ? `<p style="font-size:13px;color:#86efac;margin-top:6px;"><strong>Your rating:</strong> ${yourRatingHtml(priorRating)}</p>`
        : '';
      const agreed = agreementFlows().some((flow) => flow.jobId === j.id);
      const agreedNote = agreed
        ? '<p style="font-size:12px;color:#86efac;margin-top:6px;"><strong>Agreement in place</strong> with this agency.</p>'
        : '';
      return `
      <div class="request-card confirm-row" role="button" tabindex="0" data-action="open-job" data-job-id="${escapeHtml(j.id)}" aria-label="Review ${escapeHtml(j.title)}">
        <div><h4>${escapeHtml(j.title)}</h4>${jobNeedLine(j)}${scheduleCardHtml(j)}<p style="font-size:12px;color:rgba(196,224,210,0.75);">Posted ${escapeHtml(formatTime(j.datePosted) || formatDate(j.datePosted))}</p>${sentAgenciesLine(j)}${approvedAgenciesLine(j)}${agreedNote}${ratingNote}${msg}</div>
        <span class="status-badge ${statusClass(j.status)}">${escapeHtml(j.status)}</span>
        <div class="request-card-actions">${jobActionButtons(j)}</div>
      </div>`;
    }).join('')
    : (state.jobs.length
      ? '<p class="empty-note">No job postings match this filter.</p>'
      : '<p class="empty-note">No job postings yet. Post your first job to get started.</p>');
  fillCityLabels(el);
}


export function renderMatchedView() {
  const listEl = document.getElementById('matchedAgenciesList') || document.getElementById('matchedAgenciesContainer');
  const hintEl = document.getElementById('matchedJobHint');
  if (!listEl) return;
  if (!state.jobs.length) {
    if (hintEl) {
      hintEl.textContent = 'Post a job first. Agency matches appear after you fill out the job request.';
      hintEl.style.display = 'block';
    }
    listEl.innerHTML = '<p class="empty-note">No agency recommendations yet.</p>';
    return;
  }
  let list = getMatchedListForView();
  const f = state.filterMatched;
  if (f.location) list = list.filter((a) => a.serviceArea.toLowerCase().includes(f.location.toLowerCase()));
  if (f.service) list = list.filter((a) => a.jobTypes.some((t) => t.toLowerCase().includes(f.service.toLowerCase())));
  if (f.rate) list = list.filter((a) => a.hourlyRate <= parseFloat(f.rate));
  if (f.rating) list = list.filter((a) => a.rating >= parseFloat(f.rating));
  if (f.verification === 'verified') list = list.filter((a) => a.verified);
  if (f.verification === 'unverified') list = list.filter((a) => !a.verified);

  const job = state.viewingMatchJobId ? state.jobs.find((j) => j.id === state.viewingMatchJobId) : null;
  if (hintEl) {
    if (job?.title) {
      hintEl.textContent = job.title;
      hintEl.hidden = false;
      hintEl.style.display = 'block';
    } else {
      hintEl.textContent = '';
      hintEl.hidden = true;
    }
  }

  const q = (document.getElementById('matchedOtherSearch')?.value || '').trim().toLowerCase();
  const ranked = list;
  const top = ranked.slice(0, Math.min(3, MATCH_TOP_N));
  const rest = ranked.slice(top.length, MATCH_TOP_N);
  let html = '';
  if (top.length) {
    html += '<div class="crew-fit-grid">';
    html += top.map((a) => renderAgencyCard({ ...a, compatibility: a.compatibility || a.score }, { jobId: state.viewingMatchJobId, job })).join('');
    html += '</div>';
  }
  if (state.matchShowAll && rest.length) {
    html += '<h3 class="match-section-title">More ranked agencies</h3>';
    html += `<div class="crew-fit-grid">${rest.map((a) => renderAgencyCard(a, { jobId: state.viewingMatchJobId, job })).join('')}</div>`;
  } else if (rest.length) {
    html += `<button type="button" class="btn-outline-sm" id="matchedSeeMoreBtn" style="margin:8px 0 16px;">See more (${rest.length})</button>`;
  }
  const catalog = getAgencyCatalog().map(normalizeAgencyCard).filter(Boolean);
  const rankedIds = new Set(ranked.map((a) => a.id));
  let others = catalog.filter((a) => !rankedIds.has(a.id) || q);
  if (q) others = catalog.filter((a) => [a.name, a.serviceArea, ...(a.jobTypes || [])].join(' ').toLowerCase().includes(q));
  html += `<h3 class="match-section-title" style="font-size:12px;margin:10px 0 4px;">Other / search agencies</h3>`;
  html += others.length
    ? `<div class="crew-fit-grid">${others.slice(0, 6).map((a) => renderAgencyCard(a, { jobId: state.viewingMatchJobId, job })).join('')}</div>`
    : (q ? '<p class="empty-note" style="padding:6px;margin:0;">No other agencies match that search.</p>' : '');
  if (!ranked.length && !others.length) {
    html = `<div class="no-match-panel"><p><strong>No agencies or workers currently satisfy this request.</strong> Your posting stays saved. Search Other agencies below (fallback), widen skills/location, or wait for more verified partners.</p></div>` + html;
  }
  listEl.innerHTML = html;
  document.getElementById('matchedSeeMoreBtn')?.addEventListener('click', () => {
    state.matchShowAll = true;
    renderMatchedView();
  });
}


export function experienceLabel(years) {
  const n = Number(years);
  if (!Number.isFinite(n) || n < 0) return '—';
  return `${n} ${n === 1 ? 'year' : 'years'}`;
}


export function scaleLabelClass(label) {
  const text = String(label || '').toLowerCase();
  if (/none|not listed|not set|not enough|no minimum/.test(text)) return 'is-none';
  if (text === 'low') return 'is-low';
  return '';
}


export function scaleOpenButton(action, attrs, title, summary, aside) {
  return `<button type="button" class="scale-open" data-action="${action}" ${attrs}>
    <span class="scale-open-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(summary)}</small></span>
    <em>${escapeHtml(aside)}</em>
  </button>`;
}


export function openScaleDetails(kicker, title, lead, cards) {
  const modal = document.getElementById('scaleDetailsModal');
  const kickerEl = document.getElementById('scaleDetailsKicker');
  const titleEl = document.getElementById('scaleDetailsTitle');
  const leadEl = document.getElementById('scaleDetailsLead');
  const body = document.getElementById('scaleDetailsBody');
  const pillEl = document.getElementById('scaleOverallPill');
  const trackEl = document.getElementById('scaleOverallTrack');
  const fillEl = document.getElementById('scaleOverallFill');
  if (!modal || !body) return;
  if (kickerEl) kickerEl.textContent = kicker;
  if (titleEl) titleEl.textContent = title;
  if (leadEl) leadEl.textContent = lead;

  const overallMatch = String(lead || '').match(/(\d{1,3})%/);
  const overallPct = overallMatch ? Math.max(0, Math.min(100, Number(overallMatch[1]))) : null;
  if (pillEl) {
    if (overallPct != null) {
      pillEl.hidden = false;
      pillEl.textContent = `${overallPct}% overall match`;
      pillEl.className = `scale-overall-pill${overallPct >= 70 ? ' is-high' : (overallPct >= 45 ? ' is-mid' : ' is-low')}`;
    } else {
      pillEl.hidden = true;
    }
  }
  if (trackEl && fillEl) {
    if (overallPct != null) {
      trackEl.hidden = false;
      fillEl.style.width = `${overallPct}%`;
    } else {
      trackEl.hidden = true;
    }
  }

  body.innerHTML = (cards || []).map((card) => {
    const pctMatch = String(card.value || '').match(/(\d{1,3})%/);
    const pctVal = pctMatch ? Math.max(0, Math.min(100, Number(pctMatch[1]))) : null;
    const toneClass = scaleLabelClass(card.label);
    return `
    <article class="scale-detail-card">
      <div class="scale-detail-top">
        <h3>${escapeHtml(card.name)}</h3>
        <span class="scale-detail-label ${toneClass}">${escapeHtml(card.label)}</span>
      </div>
      <div class="scale-detail-score-row">
        <p class="scale-detail-value">${escapeHtml(card.value)}</p>
        ${card.meta ? `<span class="scale-detail-meta">${escapeHtml(card.meta)}</span>` : ''}
      </div>
      ${pctVal != null ? `<div class="scale-factor-track" aria-hidden="true"><span class="scale-factor-fill ${toneClass}" style="width:${pctVal}%"></span></div>` : ''}
      ${card.note ? `<p class="scale-detail-note">${escapeHtml(card.note)}</p>` : ''}
    </article>`;
  }).join('');
  modal.style.display = 'flex';
  document.getElementById('closeScaleDetailsBtn')?.focus?.();
}


export function closeScaleDetails() {
  const modal = document.getElementById('scaleDetailsModal');
  if (modal) modal.style.display = 'none';
}


export function jobScaleCards(job) {
  const work = String(job?.workType || '').trim();
  const skills = (job?.skills || []).map((skill) => String(skill || '').trim()).filter(Boolean);
  const years = Number(job?.experienceYears) || 0;
  const rate = Number(job?.hourlyRate);
  const hasRate = Number.isFinite(rate) && rate > 0;
  return [
    {
      name: 'Type of work',
      label: work ? 'Task' : 'Not listed',
      value: work || 'Not added yet',
      note: 'The kind of farm work this posting is for.',
    },
    {
      name: 'Skills',
      label: skills.length ? `${skills.length} listed` : 'Not listed',
      value: skills.join(', ') || 'Not added yet',
      note: 'Agencies and workers are compared against these skills.',
    },
    {
      name: 'Daily rate',
      label: hasRate ? 'Per worker' : 'Not set',
      value: hasRate ? formatPeso(rate) : 'Not set',
      note: 'The amount offered for one worker for one day.',
    },
    {
      name: 'Experience',
      label: years ? 'Minimum' : 'No minimum',
      value: years ? experienceLabel(years) : 'Not set',
      note: years
        ? 'How many years you want the crew to have done this kind of work.'
        : 'This posting does not ask for a minimum number of years.',
    },
  ];
}


export function openJobScaleDetails(job) {
  if (!job) return;
  openScaleDetails(
    'Job scales',
    job.title || 'This posting',
    'Each part of the posting is listed on its own so you can read the work, skills, pay, and experience.',
    jobScaleCards(job)
  );
}


export function jobNeedLine(job) {
  const skills = (job?.skills || []).map((skill) => String(skill || '').trim()).filter(Boolean);
  const hint = skills[0] || job?.workType || 'Work, skills, pay';
  return scaleOpenButton(
    'view-job-scales',
    `data-job-id="${escapeHtml(job?.id || '')}"`,
    'Job scales',
    `${hint} · ${formatPeso(job?.hourlyRate)}`,
    'View'
  );
}


export function contractIcon(action, icon, label, attrs, extraClass) {
  return `<button type="button" class="btn-outline-sm btn-icon${extraClass ? ' ' + extraClass : ''}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${attrs}><i class="fas ${icon}" aria-hidden="true"></i></button>`;
}


export function contractUploadPartyLabel(contract) {
  const by = contract?.uploadedBy;
  if (by === 'client') return 'Your scan';
  if (by === 'agency') return 'Agency scan';
  if (contract?.fileName) return 'Signed scan on file';
  return 'No file yet';
}


export async function readContractFile(file) {
  const maxBytes = 5 * 1024 * 1024;
  const inlineFallbackMaxBytes = 900 * 1024;
  if (!file) throw new Error('Choose a signed contract photo or PDF.');
  if (file.size > maxBytes) throw new Error('File must be 5 MB or smaller.');

  if (window.farmezAPI && typeof window.farmezAPI.uploadFile === 'function') {
    try {
      const uploadedUrl = await window.farmezAPI.uploadFile(file, 'job_uploads');
      if (uploadedUrl && (/^https?:\/\//i.test(uploadedUrl) || uploadedUrl.startsWith('data:'))) {
        return {
          fileName: file.name,
          fileData: String(uploadedUrl),
          mimeType: file.type || '',
        };
      }
    } catch (uploadErr) {
      console.warn('Cloud file upload fallback:', uploadErr.message || uploadErr);
    }
  }

  if (file.size > inlineFallbackMaxBytes) {
    throw new Error('Cloud storage upload failed and file exceeds 900 KB inline fallback. Check Supabase Storage setup or choose a smaller file.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      fileName: file.name,
      fileData: String(reader.result || ''),
      mimeType: file.type || '',
    });
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}


export function openClientUploadContractPicker() {
  const Flow = flowApi();
  const targets = (state.jobs || []).filter((job) => {
    if (!job?.agencyId || !Flow) return false;
    const flow = Flow.getFlow(job.id, job.agencyId);
    return flow && Flow.contractUploadAllowed?.(flow);
  });
  if (!targets.length) {
    return Swal.fire('No jobs yet', 'Confirm an agency first. After face-to-face signing, upload the signed scan here.', 'info');
  }
  if (targets.length === 1) return promptClientUploadContract(targets[0]);
  Swal.fire({
    title: 'Choose a job',
    html: `<div style="display:flex;flex-direction:column;gap:8px;">${targets.map((job) => `<button type="button" class="swal-action-btn" data-job-id="${escapeHtml(job.id)}" style="padding:10px 12px;border:1px solid #d7ebda;border-radius:8px;background:#f4faf5;cursor:pointer;text-align:left;">${escapeHtml(job.agencyName || 'Agency')} — ${escapeHtml(job.title || 'Job')}</button>`).join('')}</div>`,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      document.querySelectorAll('.swal-action-btn').forEach((btn) => {
        btn.onclick = () => {
          const job = state.jobs.find((item) => item.id === btn.dataset.jobId);
          Swal.close();
          if (job) promptClientUploadContract(job);
        };
      });
    },
  });
}


export function promptClientUploadContract(job) {
  const Flow = flowApi();
  const flow = job?.agencyId ? Flow?.getFlow?.(job.id, job.agencyId) : null;
  if (!flow || !Flow) return Swal.fire('No agency yet', 'Confirm an agency for this job first.', 'info');
  if (!Flow.contractUploadAllowed(flow)) {
    return Swal.fire('Not yet', 'Wait until the agency has approved this request. Then sign face to face and upload the scan.', 'info');
  }
  const replacing = !!flow.contract?.fileName;
  Swal.fire({
    title: replacing ? 'Replace signed scan' : 'Upload signed contract',
    html: `
      <div class="agreement-upload">
        <p class="agreement-upload-kicker">Face-to-face signing only</p>
        <p class="agreement-upload-note">Sign with the agency in person, then upload a photo or PDF of the signed paperwork. This does not block worker deployment.</p>
        <label class="agreement-file-btn" for="swalContractFile"><i class="fas fa-file-upload"></i> Choose photo or PDF</label>
        <input type="file" id="swalContractFile" class="agreement-file-input" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
        <p id="swalContractFileName" class="agreement-file-name">No file chosen</p>
        <label for="swalContractNotes">Notes</label>
        <textarea id="swalContractNotes" rows="2" placeholder="Optional note about this signed document"></textarea>
      </div>`,
    showCancelButton: true,
    showCloseButton: true,
    confirmButtonText: 'Upload scan',
    confirmButtonColor: '#1f7b3e',
    width: 460,
    didOpen: () => {
      const input = document.getElementById('swalContractFile');
      const name = document.getElementById('swalContractFileName');
      input?.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (name) name.textContent = file ? file.name : 'No file chosen';
      });
    },
    preConfirm: () => {
      const file = document.getElementById('swalContractFile')?.files?.[0];
      return readContractFile(file).then((read) => ({
        ...read,
        contractType: 'Client-Agency Agreement',
        notes: document.getElementById('swalContractNotes')?.value?.trim() || '',
        uploadedBy: 'client',
      })).catch((err) => {
        Swal.showValidationMessage(err.message || 'Choose a signed contract file');
      });
    },
  }).then((res) => {
    if (!res.isConfirmed) return;
    try {
      Flow.uploadContract(flow, res.value);
      Flow.syncClientJob?.(job, flow);
      persistAll();
      syncJobsFromFlow();
      addActivity(`Uploaded signed contract for ${job.title || job.jobTitle || 'job'}`, 'fa-file-upload');
      const N = notifyApi();
      const agencyId = resolveAgencyRecipientId({ name: job.agencyName, id: job.agencyId });
      if (N) {
        N.notifyMatch('agency', agencyId, 'Signed contract uploaded', `${getClientInfo().name} uploaded a signed contract scan for "${job.title || job.jobTitle}".`, job.id);
      }
      renderAll();
      successPopup('Uploaded', 'Signed contract scan is in Contract Vault.');
    } catch (err) {
      Swal.fire('Could not upload', err.message || 'Try again.', 'warning');
    }
  });
}


export function renderContractsView() {
  syncJobsFromFlow();
  const el = document.getElementById('contractsTableBody');
  if (!el) return;
  el.innerHTML = state.contracts.length
    ? state.contracts.map((c) => `
    <tr>
      <td><strong>With ${escapeHtml(c.agencyName || 'Agency')}</strong></td>
      <td>${escapeHtml(c.jobTitle)}</td>
      <td><span class="status-badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
      <td>${escapeHtml(contractUploadPartyLabel(c))}</td>
      <td>${c.uploadedDate ? formatDate(c.uploadedDate) : '—'}</td>
      <td>
        ${c.fileName ? contractIcon('view', 'fa-eye', 'View', `data-contract-action="view" data-contract-id="${c.id}"`) : ''}
        ${contractIcon('upload', c.fileName ? 'fa-sync-alt' : 'fa-upload', c.fileName ? 'Replace scan' : 'Upload scan', `data-contract-action="upload" data-contract-id="${c.id}"`, 'btn-primary-sm')}
        ${['Ended', 'Ended by Parties', 'Completed', 'Job Completed'].includes(c.status) ? '' : contractIcon('extend', 'fa-calendar-plus', 'Extend contract', `data-contract-action="extend" data-contract-id="${c.id}"`)}
        ${['Ended', 'Ended by Parties'].includes(c.status) ? '' : contractIcon('end', 'fa-ban', 'End arrangement', `data-contract-action="end" data-contract-id="${c.id}"`)}
        ${c.fileName ? contractIcon('download', 'fa-download', 'Download', `data-contract-action="download" data-contract-id="${c.id}"`) : ''}
      </td>
    </tr>`).join('')
    : '<tr><td colspan="6" class="empty-cell">No contracts yet. After the agency approves and you confirm, sign face to face and upload the signed scan here.</td></tr>';
  renderClientPaymentHistory();
  renderDashboardContractsPreview();
}


export function settlementStatusLabel(status) {
  if (status === 'paid') return 'Verified & released';
  if (status === 'confirmed') return 'Verified';
  if (status === 'awaiting_agency') return 'Proof submitted — awaiting verify';
  if (status === 'summary') return 'Awaiting your payment';
  return 'Awaiting payment';
}


export function renderClientPaymentHistory() {
  const body = document.getElementById('clientPaymentHistoryBody');
  if (!body) return;
  const Flow = flowApi();
  const client = getClientInfo();
  const flows = Flow ? Flow.getFlowsForClient(client.id, client.name).filter((flow) => flow.settlement?.ownerConfirmedAt) : [];
  body.innerHTML = flows.length
    ? flows.map((flow) => {
      const settlement = flow.settlement;
      return `<tr>
        <td>${escapeHtml(formatDate(settlement.paidAt || settlement.ownerConfirmedAt) || '—')}</td>
        <td>${escapeHtml(flow.jobTitle || 'Job')}</td>
        <td>${escapeHtml(flow.agencyName || '—')}</td>
        <td>${payPeso(settlement.total)}</td>
        <td>${escapeHtml(settlement.methodLabel || '—')}</td>
        <td>${escapeHtml(settlementStatusLabel(settlement.status))}</td>
        <td>${escapeHtml(settlement.receipt?.id || '—')}</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="7" class="empty-cell">No payments yet. Confirm a completed job to generate the summary.</td></tr>';
}


export function jobStubForPayment(jobId) {
  const Flow = flowApi();
  const client = getClientInfo();
  const flow = Flow?.getFlowsForClient(client.id, client.name).find((item) => item.jobId === jobId);
  if (!flow) return null;
  return { id: flow.jobId, agencyId: flow.agencyId, title: flow.jobTitle, agencyName: flow.agencyName };
}


export function crewPayButton(flow, job, hasCrew) {
  if (!flow) return '';
  const tracks = Array.isArray(flow.deployment?.workerTracks) ? flow.deployment.workerTracks.length : 0;
  const ids = Array.isArray(flow.deployment?.workerIds) ? flow.deployment.workerIds.length : 0;
  const status = String(flow.flowStatus || '').toLowerCase();
  const onAJob = hasCrew || tracks > 0 || ids > 0 || /deploy|progress|complete|active|agreement/.test(status);
  if (!onAJob) return '';
  return `<button type="button" class="btn-primary-sm" data-action="confirm-completion" data-job-id="${escapeHtml(job?.id || flow.jobId)}">Payment</button>`;
}


export function settlementActionButton(job) {
  const Flow = flowApi();
  const flow = Flow && job?.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
  if (!flow || !['job_completed', 'rated_archived'].includes(flow.flowStatus)) return '';
  return `<button type="button" class="btn-primary-sm" data-action="confirm-completion" data-job-id="${job.id}">Payment</button>`;
}


export const SETTLE_METHODS = [
  { id: 'external_transfer', name: 'External transfer', note: 'Pay FarmEZ via your GCash / bank app using the details below', mark: '↗', color: '#1f7b3e' },
  { id: 'pay_in_person', name: 'Pay at agency', note: 'Pay in person at the agency office, then upload proof', mark: '₱', color: '#0f4b2b' },
];

export let settleDraft = null;


export function settleMethodFromFlow(flow) {
  const raw = String(flow?.clientPayment?.method || flow?.settlement?.method || 'external_transfer');
  if (raw === 'pay_in_person' || raw === 'cash') return 'pay_in_person';
  if (
    raw === 'external_transfer'
    || raw === 'gcash'
    || raw === 'maya'
    || raw === 'bank'
    || raw === 'bdo'
    || raw === 'bpi'
    || raw === 'pnb'
    || raw === 'metrobank'
  ) return 'external_transfer';
  return 'external_transfer';
}


export function settleStepsHtml(step) {
  const item = (number, label) => {
    const done = number < step;
    const on = number === step;
    const mark = done ? '<i class="fas fa-check"></i>' : String(number);
    return `<div class="settle-step${done ? ' is-done' : ''}${on ? ' is-on' : ''}"><span class="settle-num">${mark}</span>${label}</div>`;
  };
  const line = (done) => `<span class="settle-line${done ? ' is-done' : ''}"></span>`;
  return `${item(1, 'Review')}${line(step > 1)}${item(2, 'Pay & proof')}${line(step > 2)}${item(3, 'Done')}`;
}


export function settlePaymentDetails(flow) {
  const Flow = flowApi();
  return flow?.settlement?.paymentDetails || Flow?.FARMEZ_PAYMENT_DETAILS || {
    accountName: 'FarmEZ Platform',
    gcashName: 'FarmEZ Payments',
    gcashNumber: '0917 000 0000',
    bankName: 'BDO',
    bankAccountName: 'FarmEZ Inc.',
    bankAccountNumber: '0012 3456 7890',
    instructions: 'Pay the full amount to FarmEZ using your own GCash, Maya, or bank app. After you pay, upload a photo or screenshot of the receipt with the transaction reference.',
  };
}


export function settleAgencyContact(flow, job) {
  const dep = flow?.deployment || {};
  const reg = window.FarmEZMockRegistry;
  const catalog = reg?.getAgencyById?.(flow?.agencyId) || reg?.getAgencyByName?.(flow?.agencyName || job?.agencyName) || null;
  const person = dep.agencyContactPerson || job?.agencyContactPerson || catalog?.repName || flow?.agencyName || 'Agency office';
  const phone = dep.agencyContactPhone || job?.agencyContactPhone || catalog?.phone || '';
  const address = dep.agencyOfficeAddress || catalog?.officeAddress || catalog?.address || '';
  const notes = dep.agencyPayoutNotes || catalog?.payoutNotes || '';
  return { person, phone, address, notes };
}


export function settleInstructionsHtml(methodId, flow, job) {
  if (methodId === 'pay_in_person') {
    const contact = settleAgencyContact(flow, job);
    return `
      <p><strong>Pay at ${escapeHtml(flow?.agencyName || job?.agencyName || 'the agency')}</strong></p>
      <p>Bring the full amount due (wages + FarmEZ fee). The agency collects for FarmEZ; after verification FarmEZ keeps its fee and releases wages to the agency.</p>
      ${contact.address ? `<p>Address: ${escapeHtml(contact.address)}</p>` : '<p>Ask the agency for their office address in chat if it is not listed.</p>'}
      <p>Contact: ${escapeHtml(contact.person)}${contact.phone ? ` · ${escapeHtml(contact.phone)}` : ''}</p>
      ${contact.notes ? `<p>${escapeHtml(contact.notes)}</p>` : ''}
      <p class="settle-instructions-note">After you pay, enter the reference and upload a photo of the proof below.</p>`;
  }
  const details = settlePaymentDetails(flow);
  return `
    <p><strong>Pay FarmEZ outside the app</strong></p>
    <p>${escapeHtml(details.instructions || '')}</p>
    <ul>
      <li>GCash: ${escapeHtml(details.gcashName || details.accountName || 'FarmEZ')} · ${escapeHtml(details.gcashNumber || '—')}</li>
      <li>Bank: ${escapeHtml(details.bankName || '—')} · ${escapeHtml(details.bankAccountName || '')} · ${escapeHtml(details.bankAccountNumber || '—')}</li>
    </ul>
    <p class="settle-instructions-note">Then enter the transaction reference and upload your receipt screenshot.</p>`;
}


export function closeSettlement() {
  const modal = document.getElementById('settlePayModal');
  if (modal) modal.style.display = 'none';
}


export function showSettlePayError(message) {
  const error = document.getElementById('settlePayError');
  if (!error) return;
  error.hidden = !message;
  error.textContent = message || '';
}


export function renderSettlement() {
  if (!settleDraft) return;
  const step = settleDraft.step;
  const settlement = settleDraft.flow.settlement || {};
  const method = SETTLE_METHODS.find((item) => item.id === settleDraft.method) || SETTLE_METHODS[0];
  const agreed = settleMethodFromFlow(settleDraft.flow);
  const platformShare = settlement.platformShare ?? settlement.fee;
  const agencyNet = settlement.agencyNet ?? settlement.wages;
  document.getElementById('settleStep1').hidden = step !== 1;
  document.getElementById('settleStep2').hidden = step !== 2;
  document.getElementById('settleStep3').hidden = step !== 3;
  const invoiceStep = document.getElementById('settleStep4');
  if (invoiceStep) invoiceStep.hidden = step !== 4;
  ['settleSteps1', 'settleSteps2', 'settleSteps3'].forEach((id) => {
    const node = document.getElementById(id);
    if (node) node.innerHTML = settleStepsHtml(step);
  });
  const review = document.getElementById('settleReview');
  if (review && step === 1) {
    const days = settlement.days === 1 ? 'day' : 'days';
    review.innerHTML = `
      <div class="settle-jobline"><strong>${escapeHtml(settleDraft.title)}</strong><span class="settle-agency">${escapeHtml(settleDraft.agency)}</span></div>
      <div class="settle-row"><span>Worker wages<small>${settlement.workers} workers × ${payPeso(settlement.daily)} × ${settlement.days} ${days}</small></span><b>${payPeso(settlement.wages)}</b></div>
      <div class="settle-row"><span>FarmEZ fee (platform share)</span><b>${payPeso(platformShare)}</b></div>
      <div class="settle-row"><span>Agency net (after verify)</span><b>${payPeso(agencyNet)}</b></div>
      <div class="settle-due"><span>Amount due</span><span>${payPeso(settlement.total)}</span></div>
      <p class="settle-role-line">You pay FarmEZ → FarmEZ keeps fee → Agency receives wages after verify</p>`;
  }
  const lead = document.getElementById('settlePayLead');
  if (lead) {
    lead.textContent = method.id === 'pay_in_person'
      ? `Pay at ${settleDraft.agency}, then upload proof`
      : 'Pay FarmEZ outside the app, then upload proof';
  }
  const instructions = document.getElementById('settleInstructions');
  if (instructions && step === 2) {
    instructions.innerHTML = settleInstructionsHtml(method.id, settleDraft.flow, settleDraft.job);
  }
  const methods = document.getElementById('settleMethods');
  if (methods && step === 2) {
    methods.innerHTML = SETTLE_METHODS.map((item) => `
      <button type="button" class="settle-method${item.id === settleDraft.method ? ' is-selected' : ''}" data-settle-method="${item.id}">
        <span class="settle-mark" style="background:${item.color}">${escapeHtml(item.mark)}</span>
        <span class="settle-method-copy"><strong>${escapeHtml(item.name)}${item.id === agreed ? '<em class="settle-agreed">Agreed method</em>' : ''}</strong><small>${escapeHtml(item.note)}</small></span>
        <span class="settle-radio"></span>
      </button>`).join('');
  }
  const total = document.getElementById('settleTotal');
  if (total) total.innerHTML = `<span>Total to pay</span><strong>${payPeso(settlement.total)}</strong>`;
  const payBtn = document.getElementById('settlePay');
  if (payBtn) payBtn.textContent = 'Submit proof';
  const sent = document.getElementById('settleSentLead');
  if (sent) {
    sent.textContent = settlement.status === 'paid'
      ? `Agency verified this payment. Receipt is available below.`
      : `Proof submitted — waiting for ${settleDraft.agency} to verify & release.`;
  }
  const receipt = document.getElementById('settleReceipt');
  if (receipt && step === 3) {
    const methodLabel = settlement.methodLabel || method.name;
    const ref = settlement.transactionRef || '—';
    receipt.innerHTML = `
      <div class="settle-row"><span>Job</span><b>${escapeHtml(settleDraft.title)}</b></div>
      <div class="settle-row"><span>Method</span><b>${escapeHtml(methodLabel)}</b></div>
      <div class="settle-row"><span>Reference</span><b>${escapeHtml(ref)}</b></div>
      <div class="settle-row"><span>FarmEZ fee</span><b>${payPeso(platformShare)}</b></div>
      <div class="settle-row"><span>Agency net</span><b>${payPeso(agencyNet)}</b></div>
      <div class="settle-due"><span>Total</span><span>${payPeso(settlement.total)}</span></div>`;
  }
  const receiptBtn = document.getElementById('settleReceiptBtn');
  if (receiptBtn) {
    const hasReceipt = !!settlement.receipt;
    receiptBtn.hidden = !hasReceipt;
    receiptBtn.textContent = hasReceipt ? 'View receipt' : 'View status';
  }
  const invoice = document.getElementById('settleInvoice');
  if (invoice && step === 4) {
    const saved = settlement.receipt || {};
    const client = getClientInfo();
    const days = settlement.days === 1 ? 'day' : 'days';
    const meta = document.getElementById('settleInvoiceMeta');
    if (meta) meta.textContent = `${saved.id || 'Receipt'} · ${formatDate(saved.issuedAt)}`;
    invoice.innerHTML = `
      <p class="settle-brand">FARMEZ</p>
      <div class="settle-jobline"><strong>${escapeHtml(settleDraft.title)}</strong><span class="settle-agency">${escapeHtml(settleDraft.agency)}</span></div>
      <div class="settle-row"><span>Bill to</span><b>${escapeHtml(client.name || flowClientName(settleDraft.flow))}</b></div>
      <div class="settle-row"><span>Agency</span><b>${escapeHtml(settleDraft.agency)}</b></div>
      <div class="settle-row"><span>Method</span><b>${escapeHtml(saved.methodLabel || method.name)}</b></div>
      <div class="settle-row"><span>Transaction ref</span><b>${escapeHtml(saved.transactionRef || settlement.transactionRef || '—')}</b></div>
      <div class="settle-row"><span>Worker wages<small>${settlement.workers} workers × ${payPeso(settlement.daily)} × ${settlement.days} ${days}</small></span><b>${payPeso(saved.wages ?? settlement.wages)}</b></div>
      <div class="settle-row"><span>FarmEZ fee</span><b>${payPeso(saved.platformShare ?? platformShare)}</b></div>
      <div class="settle-row"><span>Agency net</span><b>${payPeso(saved.agencyNet ?? agencyNet)}</b></div>
      <div class="settle-due"><span>Total paid</span><span>${payPeso(saved.total ?? settlement.total)}</span></div>`;
  }
}


export function flowClientName(flow) {
  return flow?.clientName || 'Farm owner';
}


export function openSettlement(job) {
  const Flow = flowApi();
  const flow = Flow && job?.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
  if (!Flow || !flow) return Swal.fire('No job', 'This job is not with an agency yet.', 'info');
  try {
    Flow.confirmOwnerCompletion(flow);
  } catch (err) {
    return Swal.fire('Not ready', err.message || 'Deploy workers before opening payment.', 'info');
  }
  const status = String(flow.settlement?.status || '');
  let step = 1;
  if (status === 'awaiting_agency' || status === 'paid' || status === 'confirmed' || flow.settlement?.paidAt) {
    step = (status === 'paid' || status === 'confirmed') && flow.settlement?.receipt ? 4 : 3;
  }
  settleDraft = {
    flow,
    job,
    title: flow.jobTitle || job.title || 'Job',
    agency: flow.agencyName || job.agencyName || 'the agency',
    method: settleMethodFromFlow(flow) || 'external_transfer',
    step,
  };
  showSettlePayError('');
  const proofName = document.getElementById('settleProofFileName');
  if (proofName && step === 1) proofName.textContent = 'No file chosen';
  const proofFile = document.getElementById('settleProofFile');
  if (proofFile && step === 1) proofFile.value = '';
  renderSettlement();
  const modal = document.getElementById('settlePayModal');
  if (modal) modal.style.display = 'flex';
}


export async function submitSettlementPayment() {
  if (!settleDraft?.flow) return;
  const Flow = flowApi();
  const method = SETTLE_METHODS.find((item) => item.id === settleDraft.method) || SETTLE_METHODS[0];
  const transactionRef = document.getElementById('settleTxnRef')?.value.trim() || '';
  const payerName = document.getElementById('settlePayerName')?.value.trim() || '';
  const notes = document.getElementById('settlePayNotes')?.value.trim() || '';
  const file = document.getElementById('settleProofFile')?.files?.[0];
  showSettlePayError('');
  if (transactionRef.length < 4) {
    showSettlePayError('Enter the transaction reference number from your receipt.');
    return;
  }
  if (!file) {
    showSettlePayError('Upload a photo or screenshot of your payment receipt.');
    return;
  }
  let proof;
  try {
    proof = await readContractFile(file);
  } catch (err) {
    showSettlePayError(err.message || 'Could not read that file.');
    return;
  }
  try {
    Flow.recordOwnerPayment(settleDraft.flow, {
      method: method.id,
      methodLabel: method.name,
      transactionRef,
      payerName,
      notes,
      proof: {
        fileName: proof.fileName,
        fileData: proof.fileData,
        mimeType: proof.mimeType,
      },
    });
  } catch (err) {
    showSettlePayError(err.message || 'Could not submit proof.');
    return;
  }
  settleDraft.step = 3;
  renderSettlement();
  syncJobsFromFlow();
  persistAll();
  renderAll();
  addActivity(`Submitted payment proof for "${settleDraft.title}"`, 'fa-receipt');
  const N = notifyApi();
  const agencyId = settleDraft.flow.agencyId || settleDraft.job?.agencyId;
  if (N && agencyId) {
    N.notifyJob(
      'agency',
      agencyId,
      'Payment proof submitted',
      `${getClientInfo().name} submitted payment proof for "${settleDraft.title}". Verify to release wages.`,
      settleDraft.job?.id || settleDraft.flow.jobId
    );
  }
}


export function revertPreviewPayment() {
  const flag = 'farmez_revert_payment_ui_20261110x';
  try {
    if (localStorage.getItem(flag)) return;
  } catch (e) { return; }
  const Flow = flowApi();
  if (!Flow?.load || !Flow.upsertFlow) return;
  (Flow.load() || []).forEach((flow) => {
    if (!flow?.settlement) return;
    delete flow.settlement;
    Flow.upsertFlow(flow);
  });
  try { localStorage.setItem(flag, '1'); } catch (e) { /* ignore */ }
}


export function renderDashboardContractsPreview() {
  const el = document.getElementById('dashboardContractsPreview');
  if (!el) return;
  const pending = state.contracts.filter((c) => c.fileName || ['Pending Review', 'Pending Client Review', 'Pending Upload', 'Client Agreed'].includes(c.status)).slice(0, 3);
  el.innerHTML = pending.length
    ? pending.map((c) => `
      <tr>
        <td>${escapeHtml(c.jobTitle)}</td>
        <td>${escapeHtml(c.agencyName)}</td>
        <td><span class="status-badge ${statusClass(c.status)}">${escapeHtml(c.status)}</span></td>
        <td>${c.uploadedDate ? formatDate(c.uploadedDate) : '—'}</td>
        <td>${contractIcon('view', 'fa-eye', 'View', `data-contract-action="view" data-contract-id="${c.id}"`)}</td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="empty-cell">No contracts awaiting review.</td></tr>';
}


export function renderRecentActivity() {
  const el = document.getElementById('recentActivityList');
  if (!el) return;
  if (state.initialLoading && !state.activity.length && !(state.jobs || []).length) {
    el.innerHTML = window.FarmEZSkeleton?.listItemsHtml(3, 'li') || '';
    return;
  }
  el.innerHTML = state.activity.length
    ? state.activity.slice(0, 6).map((a) => `
    <li><i class="fas ${a.icon}"></i><span>${escapeHtml(a.text)}</span><time>${formatDate(a.time)}</time></li>`).join('')
    : '<li class="empty-note">No recent activity yet.</li>';
}
