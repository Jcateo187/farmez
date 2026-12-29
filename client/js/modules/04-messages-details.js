/**
 * FarmEZ Client Portal — Client-Agency Inbox, Job Detail Modal & Extensions
 * Modular slice extracted from client/js/portal.js
 */

import { addActivity, buildJobsByServiceSeries, buildRequestsOverTimeSeries, chosenAgencyId, computeJobKpis, escapeHtml, farmSitesSummary, flowApi, formatDate, formatPeso, formatTime, getAgency, getClientId, getClientInfo, inclusiveDayCount, nameInitials, normalizeFarmSites, notifyApi, persistAll, previewText, renderOrUpdateChart, resolveAgencyRecipientId, resolveClientRecipientId, save, scheduleLines, showRequestPane, state, storageKeys, syncJobsFromFlow, yearsInServiceLabel } from './01-state-sync.js?v=20261217s';
import { flowsForJob, getActionsForStatus, getMatchedAgenciesList, matchAgenciesForJob, mergeCatalogAgency, normalizeAgencyCard } from './02-matching.js?v=20261217s';
import { contractUploadPartyLabel, experienceLabel, jobActionButtons, openSettlement, promptClientUploadContract } from './03-requests-contracts.js?v=20261217s';
import { clampProgress, renderAll, workersForFlow } from './07-assigned-workers.js?v=20261217s';
import { chartScaleOptions, existingJobRating, jobRatesAllowed, openRateAgency, profileRateLabel, providerTransactionsFor, ratingLine, yourRatingHtml } from './05-analytics-ratings.js?v=20261217s';
import { openMatchResultsModal } from './06-post-job-matches.js?v=20261217s';

export function getConversationAgencies() {
  const ids = new Set(Object.keys(state.chats).filter((id) => state.chats[id]?.length));
  state.jobs.filter((j) => j.agencyId).forEach((j) => ids.add(j.agencyId));
  getMatchedAgenciesList().slice(0, 5).forEach((a) => ids.add(a.id));
  return Array.from(ids).map(getAgency).filter(Boolean);
}


export function messageReadKey() {
  return `farmez_client_${getClientId() || 'session'}_message_reads`;
}


export function loadMessageReads() {
  try { return JSON.parse(localStorage.getItem(messageReadKey()) || '{}'); } catch (e) { return {}; }
}


export function latestIncomingTime(messages, selfSender) {
  let latest = 0;
  (messages || []).forEach((message) => {
    if (!message || message.sender === selfSender || message.sender === 'system') return;
    const time = Date.parse(message.time || '') || 0;
    if (time > latest) latest = time;
  });
  return latest;
}


export function conversationUnread(id, messages, selfSender) {
  const latest = latestIncomingTime(messages, selfSender);
  if (!latest) return false;
  return latest > Number(loadMessageReads()[id] || 0);
}


export function ensureReadBaseline(entries) {
  if (localStorage.getItem(messageReadKey()) != null) return;
  if (!entries.length) return;
  const map = {};
  entries.forEach((entry) => {
    let latest = 0;
    (entry.messages || []).forEach((message) => {
      const time = Date.parse(message && message.time) || 0;
      if (time > latest) latest = time;
    });
    if (entry.id) map[entry.id] = Math.max(latest, Date.now());
  });
  localStorage.setItem(messageReadKey(), JSON.stringify(map));
}


export function markConversationRead(id, messages) {
  if (!id) return;
  const map = loadMessageReads();
  let latest = 0;
  (messages || []).forEach((message) => {
    const time = Date.parse(message && message.time) || 0;
    if (time > latest) latest = time;
  });
  map[id] = Math.max(latest, Date.now());
  localStorage.setItem(messageReadKey(), JSON.stringify(map));
}


export function messagesPaneOpen() {
  const view = document.getElementById('messagesView');
  return !!view && view.style.display !== 'none';
}


export function syncMessagesNav(unreadCount) {
  document.querySelector('.nav-links li[data-tab="messages"]')?.classList.toggle('has-unread', unreadCount > 0);
}


export function acknowledgeOpenClientThread() {
  if (!messagesPaneOpen()) return;
  const Flow = flowApi();
  if (state.activeChatFlowId && Flow) {
    const flow = Flow.getFlowById(state.activeChatFlowId);
    if (flow) markConversationRead(flow.id, flow.messages);
    return;
  }
  if (!state.activeChatAgencyId || getConversationFlows().length) return;
  const agencyId = state.activeChatAgencyId;
  const key = Flow && state.activeJobId ? Flow.chatKey(state.activeJobId, agencyId) : agencyId;
  markConversationRead(`agency:${agencyId}`, state.chats[key] || state.chats[agencyId] || []);
}


export function renderMessagesView() {
  const openFlows = getConversationFlows();
  if (openFlows.length) {
    ensureReadBaseline(openFlows.map((flow) => ({ id: flow.id, messages: flow.messages })));
  } else {
    ensureReadBaseline(getConversationAgencies().map((agency) => ({
      id: `agency:${agency.id}`,
      messages: state.chats[agency.id] || [],
    })));
  }
  acknowledgeOpenClientThread();
  renderConversationList();
  if (!state.activeChatAgencyId && getConversationAgencies().length) {
    state.activeChatAgencyId = getConversationAgencies()[0].id;
  }
  renderActiveChat();
}


export function getConversationFlows() {
  const Flow = flowApi();
  if (!Flow) return [];
  const client = getClientInfo();
  return Flow.getFlowsForClient(client.id, client.name).filter((f) => f.flowStatus !== Flow.FLOW.RATED_ARCHIVED);
}


export function messageSearchText() {
  return (document.getElementById('clientMessagesSearch')?.value || '').trim().toLowerCase();
}


export function bindClientMessageClear() {
  const box = document.getElementById('clientMessagesSearch');
  if (!box || box.dataset.bound === '1') return;
  box.dataset.bound = '1';
  box.addEventListener('input', () => renderConversationList());
}


export function latestMessageTime(flow) {
  let latest = Date.parse(flow?.updatedAt || '') || 0;
  (flow?.messages || []).forEach((message) => {
    const time = Date.parse(message && message.time) || 0;
    if (time > latest) latest = time;
  });
  return latest;
}


export function renderConversationList() {
  const el = document.getElementById('conversationList');
  if (!el) return;
  bindClientMessageClear();
  const search = messageSearchText();
  const allFlows = getConversationFlows().slice().sort((a, b) => latestMessageTime(b) - latestMessageTime(a));
  let flows = allFlows;
  if (search) {
    flows = flows.filter((flow) => [flow.agencyName, flow.jobTitle, flow.id, ...(flow.messages || []).map((item) => item.text)].join(' ').toLowerCase().includes(search));
  }
  if (allFlows.length) {
    syncMessagesNav(allFlows.filter((flow) => conversationUnread(flow.id, flow.messages, 'client')).length);
    el.innerHTML = flows.length ? flows.map((f) => {
      const last = (f.messages || []).slice(-1)[0];
      const active = state.activeChatFlowId === f.id ? ' active' : '';
      const unread = conversationUnread(f.id, f.messages, 'client');
      return `
        <button type="button" class="conv-item${active}${unread ? ' unread' : ''}" data-flow-id="${escapeHtml(f.id)}" data-agency-id="${escapeHtml(f.agencyId)}" data-job-id="${escapeHtml(f.jobId)}">
          <span class="ig-avatar">${escapeHtml(nameInitials(f.agencyName))}</span>
          <span class="ig-conv-copy">
            <strong>${escapeHtml(f.agencyName)}</strong>
            <small>${escapeHtml(previewText(last?.text || f.jobTitle))}</small>
          </span>
          ${unread ? '<span class="unread-dot" aria-label="New message"></span>' : ''}
        </button>`;
    }).join('') : '<p class="empty-note">No messages match this search.</p>';
    return;
  }
  const agencies = getConversationAgencies().slice().sort((a, b) => {
    const stamp = (id) => (state.chats[id] || []).reduce((latest, message) => Math.max(latest, Date.parse(message && message.time) || 0), 0);
    return stamp(b.id) - stamp(a.id);
  });
  syncMessagesNav(agencies.filter((agency) => conversationUnread(`agency:${agency.id}`, state.chats[agency.id] || [], 'client')).length);
  el.innerHTML = agencies.length
    ? agencies.map((a) => {
      const msgs = state.chats[a.id] || [];
      const last = msgs[msgs.length - 1];
      const active = a.id === state.activeChatAgencyId ? ' active' : '';
      const unread = conversationUnread(`agency:${a.id}`, msgs, 'client');
      return `
        <button type="button" class="conv-item${active}${unread ? ' unread' : ''}" data-agency-id="${a.id}">
          <span class="ig-avatar">${escapeHtml(nameInitials(a.name))}</span>
          <span class="ig-conv-copy">
            <strong>${escapeHtml(a.name)}</strong>
            <small>${escapeHtml(previewText(last?.text || a.serviceArea))}</small>
          </span>
          ${unread ? '<span class="unread-dot" aria-label="New message"></span>' : ''}
        </button>`;
    }).join('')
    : '<p class="empty-note">Chat with matched agencies after posting a job.</p>';
}


export function renderActiveChat() {
  const Flow = flowApi();
  const flow = state.activeChatFlowId && Flow ? Flow.getFlowById(state.activeChatFlowId) : null;
  const agency = flow ? getAgency(flow.agencyId) : (state.activeChatAgencyId ? getAgency(state.activeChatAgencyId) : null);
  const header = document.getElementById('chatAgencyHeader');
  const messages = document.getElementById('chatMessagesArea');
  const inputWrap = document.getElementById('chatInputWrap');
  if (!agency && !flow) {
    if (header) header.innerHTML = '<p>Select a conversation</p>';
    if (messages) messages.innerHTML = '';
    if (inputWrap) inputWrap.style.display = 'none';
    return;
  }
  if (inputWrap) inputWrap.style.display = '';
  const job = flow
    ? state.jobs.find((j) => j.id === flow.jobId)
    : (state.jobs.find((j) => j.agencyId === agency.id) || state.jobs.find((j) => ['Posted', 'Matched Agencies Found', 'Matching Agencies', 'Agency Selected', 'Draft'].includes(j.status)) || state.jobs[0]);
  if (flow) {
    state.activeJobId = flow.jobId;
    state.activeChatAgencyId = flow.agencyId;
  } else {
    state.activeJobId = job?.id || null;
  }
  const submitRow = document.querySelector('#chatInputWrap .chat-submit-row');
  if (submitRow) submitRow.style.display = requestAlreadyWithAgency(flow, job, agency?.id) ? 'none' : '';

  if (header) {
    const showBack = !!(state.viewingMatchJobId && state.matches[state.viewingMatchJobId]?.length);
    const subtitle = flow?.jobTitle || agency.serviceArea || 'Agency';
    header.innerHTML = `
      <div class="ig-chat-head">
        ${showBack ? `<button type="button" id="backToMatchesBtn" class="ig-icon-btn" aria-label="Back to matches"><i class="fas fa-arrow-left"></i></button>` : ''}
        <span class="ig-avatar">${escapeHtml(nameInitials(agency.name))}</span>
        <div class="ig-chat-id">
          <h3>${escapeHtml(agency.name)}</h3>
          <p>${escapeHtml(subtitle)}</p>
        </div>
        <div class="chat-header-actions">
          <button type="button" class="ig-icon-btn" id="reportAgencyUserBtn" aria-label="Report user" data-agency-id="${escapeHtml(agency.id)}" data-agency-name="${escapeHtml(agency.name)}" data-flow-id="${escapeHtml(flow?.id || '')}" data-job-id="${escapeHtml(flow?.jobId || state.activeJobId || '')}"><i class="fas fa-flag"></i></button>
          <button type="button" class="ig-icon-btn" data-action="delete-conversation" data-flow-id="${escapeHtml(flow?.id || '')}" data-chat-key="${escapeHtml((!flow && agency) ? ((Flow && state.activeJobId ? Flow.chatKey(state.activeJobId, agency.id) : agency.id) || '') : '')}" aria-label="Delete conversation"><i class="fas fa-trash"></i></button>
        </div>
      </div>`;
  }

  let msgs = [];
  if (flow) msgs = flow.messages || [];
  else if (agency) {
    const key = Flow && state.activeJobId ? Flow.chatKey(state.activeJobId, agency.id) : agency.id;
    msgs = state.chats[key] || state.chats[agency.id] || [];
  }

  if (messages) {
    messages.innerHTML = msgs.length
      ? msgs.map((m) => {
        const cls = m.sender === 'client' ? 'outgoing' : (m.sender === 'system' ? 'system' : 'incoming');
        return `<div class="chat-msg ${cls}"><div class="chat-bubble">${escapeHtml(m.text)}</div></div>`;
      }).join('')
      : '<div class="chat-empty">Send a message</div>';
    messages.scrollTop = messages.scrollHeight;
  }
}


export function askDeleteClientMessage(flowId, chatKey) {
  if (!flowId && !chatKey) return;
  Swal.fire({
    title: 'Delete conversation?',
    showCancelButton: true,
    confirmButtonText: 'Delete',
    cancelButtonText: 'Cancel',
    buttonsStyling: false,
    customClass: {
      popup: 'schedule-sheet',
      title: 'schedule-sheet-title',
      actions: 'schedule-sheet-actions',
      confirmButton: 'ig-delete-btn',
      cancelButton: 'schedule-sheet-cancel',
    },
  }).then((res) => {
    if (!res.isConfirmed) return;
    const Flow = flowApi();
    if (flowId && Flow?.clearMessages) {
      const flow = Flow.getFlowById(flowId);
      if (flow) {
        const saved = Flow.clearMessages(flow);
        if (saved?.jobId && saved?.agencyId) {
          state.chats[Flow.chatKey(saved.jobId, saved.agencyId)] = [];
          save(storageKeys().chats, state.chats);
        }
      }
    } else if (chatKey) {
      state.chats[chatKey] = [];
      save(storageKeys().chats, state.chats);
    }
    renderMessagesView();
  });
}


export function notifyChatMessage(recipientType, recipientId, title, text, refId) {
  const N = notifyApi();
  if (!N || !recipientId) return;
  const preview = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (typeof N.notifyMessage === 'function') N.notifyMessage(recipientType, recipientId, title, preview, refId);
  else N.notifyJob(recipientType, recipientId, title, preview, refId);
}


export function sendChatMessage(text) {
  const Flow = flowApi();
  const agencyId = state.activeChatAgencyId;
  const body = text.trim();
  if (!agencyId || !body) return;

  if (!state.activeChatFlowId && Flow) {
    const client = getClientInfo();
    const matched = Flow.getFlowsForClient(client.id, client.name)
      .find((flow) => String(flow.agencyId) === String(agencyId));
    if (matched) state.activeChatFlowId = matched.id;
  }

  if (!state.activeChatFlowId && Flow && state.activeJobId) {
    const job = state.jobs.find((item) => item.id === state.activeJobId);
    const agency = getAgency(agencyId);
    if (job && agency) {
      const existing = Flow.getFlow(job.id, agencyId) || Flow.createFlowFromJob(job, agency, getClientInfo());
      state.activeChatFlowId = existing.id;
    }
  }

  if (state.activeChatFlowId && Flow) {
    const flow = Flow.getFlowById(state.activeChatFlowId);
    if (flow) {
      const saved = Flow.addMessage(flow, 'client', body);
      const key = Flow.chatKey(saved.jobId, saved.agencyId);
      state.chats[key] = saved.messages;
      save(storageKeys().chats, state.chats);
      notifyChatMessage('agency', saved.agencyId, `Message from ${getClientInfo().name}`, body, saved.id);
      renderActiveChat();
      renderConversationList();
      return;
    }
  }

  const key = Flow && state.activeJobId ? Flow.chatKey(state.activeJobId, agencyId) : agencyId;
  if (!state.chats[key]) state.chats[key] = [];
  state.chats[key].push({
    id: 'msg_' + Date.now(),
    sender: 'client',
    text: text.trim(),
    time: new Date().toISOString(),
  });
  save(storageKeys().chats, state.chats);
  renderActiveChat();
  renderConversationList();
}


export function requestAlreadyWithAgency(flow, job, agencyId) {
  if (flow?.flowStatus) return true;
  if (job?.agencyId && String(job.agencyId) === String(agencyId || '')) return true;
  return /accepted|approved|confirmed|sent|waiting|contract|agreement|deploy|active|progress|completed/i.test(String(job?.status || ''));
}


export function agencyForSelection(agencyId, job) {
  const listed = (job && (state.matches[job.id] || []).find((item) => String(item.id || item.agencyId) === String(agencyId))) || null;
  return getAgency(agencyId) || (listed ? (normalizeAgencyCard(mergeCatalogAgency(listed)) || listed) : null);
}


export function submitRequestToAgency(agencyId) {
  const Flow = flowApi();
  const job = state.activeJobId ? state.jobs.find((j) => j.id === state.activeJobId) : state.jobs.find((j) => !['Job Completed', 'Completed', 'Cancelled', 'Rated / Archived'].includes(j.status));
  if (!job) {
    Swal.fire({ icon: 'warning', title: 'No job posting', text: 'Post a job before sending it to an agency.', confirmButtonColor: '#1f7b3e' });
    return;
  }
  const agency = agencyForSelection(agencyId, job);
  if (!agency) {
    Swal.fire({ icon: 'warning', title: 'Agency not found', text: 'That agency is not available right now. Refresh and try again.', confirmButtonColor: '#1f7b3e' });
    return;
  }
  const chosen = chosenAgencyId(job);
  if (chosen) {
    Swal.fire({
      icon: 'info',
      title: 'Agency selected',
      text: String(chosen) === String(agencyId)
        ? 'Agency selected'
        : 'Agency selected. The other matches are closed for this posting.',
      confirmButtonColor: '#1f7b3e',
    });
    return;
  }

  job.status = Flow ? Flow.getClientLabel(Flow.FLOW.REQUEST_SENT) : 'Request Sent to Agency';
  job.agencyId = agency.id || agencyId;
  job.agencyName = agency.name;
  job.deploymentStatus = 'Awaiting agency response';

  let flow = null;
  if (Flow) {
    flow = Flow.createFlowFromJob(job, agency, getClientInfo());
    Flow.addMessage(flow, 'client', `[Job Request Submitted]\nTitle: ${job.title}\nType of work: ${job.workType}\nWorkers: ${job.workersNeeded}\nFarms: ${farmSitesSummary(job.farmSites) || job.location}\nDistribution: ${job.workerDistributionMode || 'per_farm_quota'}\nDaily rate: ${formatPeso(job.hourlyRate)}\nYears of experience: ${experienceLabel(job.experienceYears)}\nSkills: ${(job.skills || []).join(', ')}`);
    state.activeChatFlowId = flow.id;
    const chatKey = Flow.chatKey(job.id, agency.id || agencyId);
    state.chats[chatKey] = flow.messages;
  } else {
    if (!state.chats[agencyId]) state.chats[agencyId] = [];
    state.chats[agencyId].push({
      id: 'msg_' + Date.now(),
      sender: 'client',
      text: `[Job Request Submitted]\nTitle: ${job.title}`,
      time: new Date().toISOString(),
    });
  }

  persistAll();
  save(storageKeys().chats, state.chats);
  addActivity(`Request sent to ${agency.name} for review`, 'fa-paper-plane');
  const N = notifyApi();
  const clientId = resolveClientRecipientId();
  const agencyRecipientId = resolveAgencyRecipientId(agency);
  if (N) {
    N.notifyJob('client', clientId, 'Request sent to agency', `Your job "${job.title}" was sent to ${agency.name} for review.`, job.id);
    N.notifyJob('agency', agencyRecipientId, 'New client request', `${getClientInfo().name} submitted "${job.title}" for your review.`, job.id);
  }
  successPopup('Request Sent', `Request sent to ${agency.name} for review.`);
  renderAll();
}


export function openChatWithAgency(agencyId, jobId, fromMatchedPage) {
  const Flow = flowApi();
  state.activeChatAgencyId = agencyId;
  if (jobId) state.activeJobId = jobId;
  if (Flow && jobId) {
    const flow = Flow.getFlow(jobId, agencyId);
    if (flow) state.activeChatFlowId = flow.id;
    else state.activeChatFlowId = null;
  }
  if (fromMatchedPage) {
    state.chatFromMatchedFlow = true;
    if (jobId) state.viewingMatchJobId = jobId;
    else if (state.viewingMatchJobId) state.activeJobId = state.viewingMatchJobId;
  }
  if (window.clientPortalShowView) window.clientPortalShowView('messages');
  renderMessagesView();
}


export function successPopup(title, text) {
  return Swal.fire({
    title,
    text,
    iconHtml: '<i class="fas fa-check"></i>',
    customClass: { icon: 'worker-created-mark' },
    confirmButtonText: 'OK',
    confirmButtonColor: '#1f7b3e',
  });
}


export function looksLikeCoords(text) {
  return /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.test(String(text || '').trim());
}


export function cityLabel(text) {
  const raw = String(text || '').trim();
  if (!raw || looksLikeCoords(raw)) return '';
  const parts = raw.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1) return raw;
  const skip = (part) => (
    /^(philippines|ph)$/i.test(part)
    || /^\d{3,6}$/.test(part)
    || /\b(region|province|island)\b/i.test(part)
    || /^(negros|cebu|iloilo|bohol|panay|mindanao|luzon|visayas|metro manila)\b/i.test(part)
  );
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (!skip(parts[i])) return parts[i].replace(/-\d+$/, '');
  }
  return parts[0];
}


export function locationHtml(record) {
  const Places = flowApi();
  const text = String(record?.location || record?.serviceArea || '').trim();
  const city = cityLabel(text);
  if (city) return escapeHtml(city);
  const coords = Places?.coordsFromRecord?.(record) || Places?.coordsFromRecord?.({ location: text });
  if (!coords) return '—';
  const cached = Places.peekCity?.(coords.lat, coords.lng);
  if (cached) return escapeHtml(cached);
  return `<span data-place-lat="${coords.lat}" data-place-lng="${coords.lng}">Looking up the city…</span>`;
}


export function fillCityLabels(root) {
  const Places = flowApi();
  (root || document).querySelectorAll('[data-place-lat]').forEach((el) => {
    const lat = el.getAttribute('data-place-lat');
    const lng = el.getAttribute('data-place-lng');
    el.removeAttribute('data-place-lat');
    if (!Places?.cityForCoordinates) return;
    Places.cityForCoordinates(lat, lng).then((city) => {
      if (city) el.textContent = city;
    });
  });
}


export function agreementFlows() {
  const Flow = flowApi();
  if (!Flow) return [];
  const client = getClientInfo();
  return Flow.getFlowsForClient(client.id, client.name).filter((flow) => !!flow.contract?.fileName);
}


export function renderAgreementsInPlace() {
  const bodies = [
    document.getElementById('agreementsInPlaceBody'),
    document.getElementById('signedAgreementsBody'),
  ].filter(Boolean);
  if (!bodies.length) return;
  const rows = agreementFlows();
  if ((state.initialLoading || state.flowsLoading) && !rows.length) {
    const skelHtml = window.FarmEZSkeleton?.tableRowsHtml(4, 2) || '';
    bodies.forEach((el) => { el.innerHTML = skelHtml; });
    return;
  }
  const html = rows.length
    ? rows.map((flow) => `
      <tr class="confirm-row" role="button" tabindex="0" data-action="open-agreement" data-job-id="${escapeHtml(flow.jobId)}" data-agency-id="${escapeHtml(flow.agencyId)}" aria-label="Open agreement for ${escapeHtml(flow.jobTitle || 'job')}">
        <td>${escapeHtml(flow.jobTitle || 'Job')}</td>
        <td>${escapeHtml(flow.agencyName || 'Agency')}</td>
        <td><span class="status-badge">Agreement in place</span></td>
        <td><span class="confirm-row-go">Review</span></td>
      </tr>`).join('')
    : '<tr><td colspan="4" class="empty-cell">Agreements appear here after a signed contract scan is uploaded.</td></tr>';
  bodies.forEach((el) => { el.innerHTML = html; });
}


export function openAgreementRecord(jobId, agencyId) {
  const Flow = flowApi();
  const flow = Flow?.getFlow(jobId, agencyId);
  const file = flow?.contract;
  if (!flow || !file) {
    Swal.fire('No agreement', 'This job does not have a signed agreement yet.', 'info');
    return;
  }
  Swal.fire({
    title: 'Signed contract scan',
    html: `<p style="text-align:left;">${escapeHtml(flow.jobTitle || 'Job')} with <strong>${escapeHtml(flow.agencyName || 'Agency')}</strong>.</p>
      ${file.fileName ? `<p style="text-align:left;font-size:13px;"><i class="fas fa-file-pdf"></i> ${escapeHtml(file.fileName)}</p>` : ''}
      <p style="text-align:left;font-size:13px;">Source: ${escapeHtml(contractUploadPartyLabel(file))}</p>
      <p style="text-align:left;font-size:13px;">Location: ${locationHtml(flow)}</p>
      ${file.notes ? `<p style="text-align:left;font-size:13px;">Notes: ${escapeHtml(file.notes)}</p>` : ''}
      ${Flow.contractFileHtml ? Flow.contractFileHtml(file) : ''}`,
    showCancelButton: !!file.fileData,
    cancelButtonText: 'Download',
    confirmButtonText: 'Close',
    confirmButtonColor: '#1f7b3e',
  }).then((res) => {
    if (res.dismiss === Swal.DismissReason.cancel) Flow.downloadContractFile?.(file);
  });
}


export function openJobDetail(jobId) {
  const job = state.jobs.find((item) => item.id === jobId);
  const modal = document.getElementById('jobDetailModal');
  if (!job || !modal) return;
  const title = document.getElementById('jobDetailTitle');
  const subtitle = document.getElementById('jobDetailSubtitle');
  const body = document.getElementById('jobDetailBody');
  const actions = document.getElementById('jobDetailActions');
  if (title) title.textContent = job.title || 'Job posting';
  if (subtitle) subtitle.textContent = job.status || '';
  if (body) {
    const sites = Array.isArray(job.farmSites) ? job.farmSites : normalizeFarmSites(job);
    const farmsHtml = sites.length > 1 || (sites[0] && sites[0].name !== 'Primary farm')
      ? sites.map((site) => {
        const workers = Number(site.workersNeeded) || 0;
        return `<div style="margin-bottom:6px;"><strong>${escapeHtml(site.name || 'Farm')}</strong> — ${escapeHtml(site.location || '—')} · ${workers} worker${workers === 1 ? '' : 's'}</div>`;
      }).join('')
      : locationHtml(job);
    body.innerHTML = `
      <div><dt>Agency</dt><dd>${escapeHtml(job.agencyName || 'Not selected yet')}</dd></div>
      <div><dt>Type of work</dt><dd>${escapeHtml(job.workType || '—')}</dd></div>
      <div><dt>Skills</dt><dd>${escapeHtml((job.skills || []).join(', ') || '—')}</dd></div>
      <div><dt>Farms / locations</dt><dd>${farmsHtml}</dd></div>
      <div><dt>Daily rate</dt><dd>${formatPeso(job.hourlyRate)}</dd></div>
      <div><dt>Years of experience</dt><dd>${escapeHtml(experienceLabel(job.experienceYears))}</dd></div>
      <div><dt>Workers (total)</dt><dd>${escapeHtml(String(job.workersNeeded || '—'))}</dd></div>
      <div><dt>Distribution</dt><dd>${escapeHtml(job.workerDistributionMode === 'per_farm_quota' ? 'Per-farm quotas (client-specified)' : (job.workerDistributionMode || 'Per-farm quotas'))}</dd></div>
      <div><dt>Dates</dt><dd>${escapeHtml(scheduleLines(job).dates)}</dd></div>
      <div><dt>Clock in</dt><dd>${escapeHtml(scheduleLines(job).clockIn)}</dd></div>
      <div><dt>Clock out</dt><dd>${escapeHtml(scheduleLines(job).clockOut)}</dd></div>
      <div><dt>Status</dt><dd>${escapeHtml(job.status || '—')}</dd></div>`;
  }
  if (actions) actions.innerHTML = jobActionButtons(job);
  modal.style.display = 'flex';
  fillCityLabels(modal);
}


export function closeJobDetail() {
  const modal = document.getElementById('jobDetailModal');
  if (modal) modal.style.display = 'none';
}


export function primaryFlowForJob(job) {
  const flows = flowsForJob(job);
  if (!flows.length) return null;
  if (job?.agencyId) {
    const matched = flows.find((flow) => String(flow.agencyId) === String(job.agencyId));
    if (matched) return matched;
  }
  return flows[0];
}


export function farmProgressRows(flow, job) {
  const dep = flow?.deployment || {};
  const details = job?.deploymentDetails || {};
  const assignments = Array.isArray(dep.siteAssignments) && dep.siteAssignments.length
    ? dep.siteAssignments
    : (Array.isArray(details.siteAssignments) ? details.siteAssignments : []);
  const tracks = Array.isArray(dep.workerTracks) && dep.workerTracks.length
    ? dep.workerTracks
    : (Array.isArray(details.workerTracks) ? details.workerTracks : []);
  const sites = Array.isArray(flow?.farmSites) && flow.farmSites.length
    ? flow.farmSites
    : (Array.isArray(job?.farmSites) && job.farmSites.length
      ? job.farmSites
      : (Array.isArray(details.farmSites) ? details.farmSites : []));
  const crew = flow ? workersForFlow(flow) : [];
  const crewById = new Map(crew.map((person) => [String(person.id), person]));

  const workerEntry = (row) => {
    const person = crewById.get(String(row.workerId || row.id || '')) || {};
    return {
      name: row.name || person.name || 'Worker',
      status: row.status || person.fieldStatus || person.availability || '',
      progress: clampProgress(person.progress != null && person.progress !== '' ? person.progress : row.progress),
      note: row.note || person.note || '',
      updatedAt: row.updatedAt || '',
    };
  };

  const avgOf = (workers) => {
    if (!workers.length) return 0;
    return Math.round(workers.reduce((sum, item) => sum + (Number(item.progress) || 0), 0) / workers.length);
  };

  if (assignments.length) {
    return assignments.map((site) => {
      const wanted = new Set((site.workerIds || []).map((id) => String(id)));
      const matched = tracks.filter((row) => wanted.has(String(row.workerId)) || String(row.siteId) === String(site.siteId));
      let workers = matched.map(workerEntry);
      if (!workers.length && wanted.size) {
        workers = [...wanted].map((id) => {
          const person = crewById.get(id);
          if (person) {
            return {
              name: person.name,
              status: person.fieldStatus || person.availability || '',
              progress: clampProgress(person.progress),
              note: person.note || '',
              updatedAt: '',
            };
          }
          return { name: id, status: '', progress: 0, note: '', updatedAt: '' };
        });
      }
      return {
        id: site.siteId || site.id || site.siteName || 'farm',
        name: site.siteName || site.name || 'Farm',
        location: site.location || '',
        needed: Math.max(0, Number(site.workersNeeded) || 0),
        assigned: workers.length || wanted.size,
        avgProgress: avgOf(workers),
        workers,
      };
    });
  }

  if (tracks.length) {
    const groups = new Map();
    tracks.forEach((row) => {
      const key = String(row.siteId || row.siteName || row.place || 'default');
      if (!groups.has(key)) {
        groups.set(key, {
          id: row.siteId || key,
          name: row.siteName || row.place || 'Farm',
          location: row.place || '',
          needed: 0,
          workers: [],
        });
      }
      groups.get(key).workers.push(workerEntry(row));
    });
    return [...groups.values()].map((group) => ({
      ...group,
      assigned: group.workers.length,
      avgProgress: avgOf(group.workers),
    }));
  }

  const fallbackSites = sites.length ? sites : normalizeFarmSites(job || flow || {});
  return fallbackSites.map((site, index) => ({
    id: site.id || `farm-${index + 1}`,
    name: site.name || `Farm ${index + 1}`,
    location: site.location || '',
    needed: Math.max(0, Number(site.workersNeeded) || 0),
    assigned: 0,
    avgProgress: 0,
    workers: [],
  }));
}


export function buildJobActivityFeed(flow, job) {
  const items = [];
  (flow?.messages || []).forEach((message) => {
    const sender = String(message.sender || '').toLowerCase();
    if (sender !== 'system' && sender !== 'agency') return;
    const text = String(message.text || '').trim();
    if (!text) return;
    items.push({ at: message.time || message.at || '', text, kind: sender });
  });

  const tracks = Array.isArray(flow?.deployment?.workerTracks) && flow.deployment.workerTracks.length
    ? flow.deployment.workerTracks
    : (Array.isArray(job?.deploymentDetails?.workerTracks) ? job.deploymentDetails.workerTracks : []);
  tracks.forEach((row) => {
    const name = row.name || 'Worker';
    (Array.isArray(row.dailyLog) ? row.dailyLog : []).forEach((entry) => {
      if (!entry) return;
      const bits = [];
      if (entry.place) bits.push(entry.place);
      if (entry.note) bits.push(entry.note);
      if (entry.progress != null && entry.progress !== '') bits.push(`${clampProgress(entry.progress)}%`);
      if (entry.attendance) bits.push(String(entry.attendance));
      items.push({
        at: entry.at || (entry.date ? `${entry.date}T12:00:00` : ''),
        text: `${name}: ${bits.join(' · ') || 'Logged field update'}`,
        kind: 'log',
      });
    });
    if (row.note && row.updatedAt) {
      items.push({
        at: row.updatedAt,
        text: `${name}: ${row.note}`,
        kind: 'track',
      });
    }
  });

  const extension = flow?.extension;
  if (extension && (extension.reason || extension.newEndDate || extension.status)) {
    const bits = [];
    if (extension.status) bits.push(String(extension.status));
    if (extension.newEndDate) bits.push(`new end ${extension.newEndDate}`);
    if (extension.reason) bits.push(extension.reason);
    items.push({
      at: extension.confirmedAt || extension.requestedAt || '',
      text: `Extension${bits.length ? `: ${bits.join(' · ')}` : ''}`,
      kind: 'extension',
    });
  }

  items.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  return items.slice(0, 12);
}


export function farmFillLine(flow, job) {
  const farms = farmProgressRows(flow, job).filter((farm) => farm.needed || farm.assigned);
  if (farms.length < 2) return '';
  return farms.map((farm) => `${farm.name} ${farm.assigned}/${farm.needed || '—'}`).join(' · ');
}


export function farmProgressBoardHtml(flow, job, options = {}) {
  const farms = farmProgressRows(flow, job);
  const activity = buildJobActivityFeed(flow, job).slice(0, options.activityLimit || 3);
  const Flow = flowApi();
  const rawLabel = flow && Flow?.getClientLabel ? Flow.getClientLabel(flow.flowStatus) : (job?.status || flow?.flowStatus || '');
  const label = rawLabel === flow?.flowStatus
    ? String(flow?.flowStatus || job?.status || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
    : (rawLabel || job?.status || '—');
  const showFarms = farms.length > 1
    || (Array.isArray(flow?.deployment?.siteAssignments) && flow.deployment.siteAssignments.length)
    || (Array.isArray(job?.deploymentDetails?.siteAssignments) && job.deploymentDetails.siteAssignments.length);
  const farmRows = showFarms && farms.length
    ? `<div class="farm-progress-list">${farms.map((farm) => `
        <div class="farm-progress-row">
          <div class="farm-progress-copy">
            <strong>${escapeHtml(farm.name)}</strong>
            <span>${escapeHtml(farm.location || '—')} · ${farm.assigned}/${farm.needed || '—'} workers · ${farm.avgProgress}%</span>
          </div>
          <div class="farm-progress-bar" aria-hidden="true"><span class="farm-progress-fill" style="width:${farm.avgProgress}%"></span></div>
        </div>`).join('')}</div>`
    : (farms.length === 1
      ? `<p class="job-progress-meta">${escapeHtml(farms[0].name)} · ${farms[0].assigned}/${farms[0].needed || '—'} workers · ${farms[0].avgProgress}%</p>`
      : '');
  const activityHtml = activity.length
    ? `<ul class="job-activity-list">${activity.map((item) => `<li><span>${escapeHtml(formatTime(item.at) || formatDate(item.at) || '')}</span> ${escapeHtml(item.text)}</li>`).join('')}</ul>`
    : '<p class="job-progress-meta">No recent updates yet.</p>';
  const jobId = job?.id || flow?.jobId || '';
  return `<div class="job-progress-board">
    <div class="job-progress-board-head">
      <div>
        <h4>${escapeHtml(job?.title || flow?.jobTitle || 'Job')}</h4>
        <p>${escapeHtml(flow?.agencyName || job?.agencyName || 'Agency')} · ${escapeHtml(label)}</p>
      </div>
      ${jobId ? `<button type="button" class="btn-outline-sm" data-action="job-progress" data-job-id="${escapeHtml(jobId)}">View progress</button>` : ''}
    </div>
    ${farmRows}
    <div class="job-progress-activity">
      <strong>Recent updates</strong>
      ${activityHtml}
    </div>
  </div>`;
}


export function showDeploymentDetails(job) {
  const flow = primaryFlowForJob(job);
  const d = job.deploymentDetails || flow?.deployment || {};
  const shift = scheduleLines(job);
  const farms = farmProgressRows(flow, job);
  const activity = buildJobActivityFeed(flow, job);
  const showFarms = farms.length > 1
    || (Array.isArray(d.siteAssignments) && d.siteAssignments.length)
    || (Array.isArray(flow?.deployment?.siteAssignments) && flow.deployment.siteAssignments.length);
  const assigned = d.workersAssigned || job.workersAssigned || (flow?.deployment?.workersAssigned) || 0;
  const farmHtml = showFarms && farms.length
    ? `<div style="margin-top:12px;"><strong>Per farm</strong>${farms.map((farm) => `
        <div class="farm-progress-row" style="margin-top:8px;">
          <div class="farm-progress-copy">
            <strong>${escapeHtml(farm.name)}</strong>
            <span>${escapeHtml(farm.location || '—')}</span>
            <span>${farm.assigned}/${farm.needed || '—'} assigned · avg ${farm.avgProgress}%</span>
          </div>
          <div class="farm-progress-bar" aria-hidden="true"><span class="farm-progress-fill" style="width:${farm.avgProgress}%"></span></div>
          ${farm.workers.length ? `<ul style="margin:6px 0 0 16px;padding:0;">${farm.workers.map((worker) =>
      `<li>${escapeHtml(worker.name)} — ${escapeHtml(worker.status || 'Scheduled')} · ${worker.progress}%${worker.note ? ` · ${escapeHtml(worker.note)}` : ''}</li>`
    ).join('')}</ul>` : ''}
        </div>`).join('')}</div>`
    : '';
  const activityHtml = activity.length
    ? `<div style="margin-top:14px;"><strong>Recent updates</strong>
        <ul class="job-activity-list" style="margin-top:6px;">${activity.map((item) =>
      `<li><span>${escapeHtml(formatTime(item.at) || formatDate(item.at) || '')}</span> ${escapeHtml(item.text)}</li>`
    ).join('')}</ul></div>`
    : '';
  Swal.fire({
    title: 'Job progress',
    html: `<div style="text-align:left;font-size:14px;line-height:1.7;">
      <ul style="margin:0;padding-left:18px;">
        <li><strong>Workers assigned:</strong> ${assigned}</li>
        <li><strong>Status:</strong> ${escapeHtml(d.deploymentStatus || job.deploymentStatus || job.status || '—')}</li>
        <li><strong>Dates:</strong> ${escapeHtml(shift.dates)}</li>
        <li><strong>Clock in:</strong> ${escapeHtml(shift.clockIn)}</li>
        <li><strong>Clock out:</strong> ${escapeHtml(shift.clockOut)}</li>
        <li><strong>Agency contact:</strong> ${escapeHtml(d.agencyContactPerson || job.agencyName || '—')}</li>
        <li><strong>Contact phone:</strong> ${escapeHtml(d.agencyContactPhone || '—')}</li>
      </ul>
      ${farmHtml}
      ${activityHtml}
    </div>`,
    confirmButtonColor: '#1f7b3e',
    width: 560,
  });
}


export function showAgencyProfile(agencyId) {
  const a = normalizeAgencyCard(getAgency(agencyId));
  if (!a) return;
  const row = (label, value) => `<div class="agency-detail-row"><span>${label}</span><strong>${value}</strong></div>`;
  Swal.fire({
    title: a.name,
    html: `<div class="agency-detail-list" style="text-align:left;">
        ${row('Description', escapeHtml(a.description || 'Not added yet'))}
        ${row('Service area', escapeHtml(a.serviceArea || 'Not added yet'))}
        ${row('Years in service', escapeHtml(yearsInServiceLabel(a.yearsInBusiness)))}
        ${row('Provider transactions', escapeHtml(providerTransactionsFor(a)))}
        ${row('Daily rate', escapeHtml(profileRateLabel(a)))}
        ${row('Rating', ratingLine(a))}
        ${row('Services', escapeHtml((a.jobTypes || []).join(', ') || 'Not added yet'))}
        ${row('Verification', a.verified ? 'Verified Agency' : 'Pending Verification')}
      </div>`,
    confirmButtonColor: '#1f7b3e',
    showCancelButton: true,
    cancelButtonText: 'Close',
    confirmButtonText: 'Chat Now',
  }).then((r) => { if (r.isConfirmed) openChatWithAgency(agencyId); });
}


export function bindActionMenus() {
  document.querySelectorAll('.action-menu-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const job = state.jobs.find((j) => j.id === btn.dataset.jobId);
      if (!job) return;
      const priorRating = existingJobRating(job, job.agencyId);
      const actions = getActionsForStatus(job.status).filter((name) => name !== 'Rate Agency' || (jobRatesAllowed(job, job.agencyId) && !priorRating));
      const scoreNote = priorRating ? `<p style="margin:0 0 10px;text-align:left;">Your rating: ${yourRatingHtml(priorRating)}</p>` : '';
      Swal.fire({
        title: 'Actions',
        html: `${scoreNote}<div class="action-list">${actions.map((a) => `<button type="button" class="swal-action-btn" data-act="${escapeHtml(a)}">${escapeHtml(a)}</button>`).join('')}</div>`,
        showConfirmButton: false,
        showCloseButton: true,
        didOpen: () => {
          document.querySelectorAll('.swal-action-btn').forEach((b) => {
            b.onclick = () => {
              Swal.close();
              handleJobAction(job, b.dataset.act);
            };
          });
        },
      });
    };
  });
}


export function handleJobAction(job, action) {
  const Flow = flowApi();
  if (action === 'View Matches' || action === 'Select Another Agency') {
    state.viewingMatchJobId = job.id;
    state.activeJobId = job.id;
    if (window.clientPortalShowView) window.clientPortalShowView('requests');
    showRequestPane('matches');
    openMatchResultsModal(job, state.matches[job.id] || matchAgenciesForJob(job));
    return;
  }
  if ((action === 'Open Chat' || action === 'Message Agency') && job.agencyId) {
    openChatWithAgency(job.agencyId, job.id);
    return;
  }
  if (action === 'View Agency Profile' && job.agencyId) {
    showAgencyProfile(job.agencyId);
    return;
  }
  if (action === 'Review Agreement' || action === 'View Contract') {
    if (window.clientPortalShowView) window.clientPortalShowView('contracts');
    return;
  }
  if (action === 'Confirm Agency') {
    const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
    if (!flow || !Flow?.confirmClientApproval) {
      return Swal.fire('Not ready', 'The agency has not approved this request yet.', 'info');
    }
    try {
      Flow.confirmClientApproval(flow);
    } catch (err) {
      return Swal.fire('Not ready', err.message || 'The agency has not approved this request yet.', 'info');
    }
    syncJobsFromFlow();
    persistAll();
    renderAll();
    successPopup('Confirmed', 'You confirmed this agency. Sign face to face, then upload the signed scan in Contract Vault. Deployment does not wait on the upload.');
    return;
  }
  if (action === 'View Deployment Details' || action === 'View Assignment') {
    showDeploymentDetails(job);
    return;
  }
  if (action === 'View History' || action === 'Wait for Deployment Update') {
    showDeploymentDetails(job);
    return;
  }
  if (action === 'Request Update') {
    const flow = primaryFlowForJob(job) || (Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null);
    const agencyId = resolveAgencyRecipientId({ name: job.agencyName, id: job.agencyId || flow?.agencyId });
    if (flow && Flow?.addMessage) {
      Flow.addMessage(flow, 'client', 'Client requested a progress update.');
    }
    const N = notifyApi();
    if (N && agencyId) {
      N.notifyJob('agency', agencyId, 'Progress update requested', `${getClientInfo().name} requested a progress update for "${job.title}".`, job.id);
    }
    if (agencyId || flow?.agencyId) {
      openChatWithAgency(agencyId || flow.agencyId, job.id);
    }
    successPopup('Update requested', 'The agency was notified that you want a progress update.');
    return;
  }
  if (action === 'End Arrangement') {
    promptEndArrangement(job);
    return;
  }
  if (action === 'Request Extension') {
    promptClientExtension(job);
    return;
  }
  if (action === 'Confirm Extension') {
    applyClientExtensionDecision(job, true);
    return;
  }
  if (action === 'Decline Extension') {
    applyClientExtensionDecision(job, false);
    return;
  }
  if (action === 'Accept Proposed Workers') {
    const Flow = flowApi();
    const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
    if (flow && Flow.acceptProposedWorkerCount) {
      Flow.acceptProposedWorkerCount(flow);
      Flow.syncClientJob(job, flow);
      persistAll();
      syncJobsFromFlow();
      renderAll();
      successPopup('Updated', `Worker count is now ${job.workersNeeded || flow.workersNeeded}.`);
    }
    return;
  }
  if (action === 'Cancel Request') {
    job.status = 'Cancelled';
    if (Flow && job.agencyId) {
      const flow = Flow.getFlow(job.id, job.agencyId);
      if (flow) Flow.cancelClientRequest(flow);
    }
    persistAll();
    syncJobsFromFlow();
    addActivity(`Request "${job.title}" cancelled`, 'fa-ban');
    renderAll();
    Swal.fire('Cancelled', 'The job posting has been cancelled.', 'info');
    return;
  }
  if (action === 'Accept Agreement' || action === 'Confirm Agreement' || action === 'Upload Signed Scan') {
    promptClientUploadContract(job);
    return;
  }
  if (action === 'Request Revision') {
    const con = state.contracts.find((c) => c.jobId === job.id);
    const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
    if (flow) Flow.requestRevision(flow);
    if (con) con.status = 'Revision Requested';
    persistAll();
    syncJobsFromFlow();
    addActivity('Revision requested for ' + job.title, 'fa-edit');
    const N = notifyApi();
    const agencyId = resolveAgencyRecipientId({ name: job.agencyName, id: job.agencyId });
    if (N) {
      N.notifyJob('agency', agencyId, 'Revision requested', `${getClientInfo().name} requested a revision for "${job.title}".`, job.id);
    }
    renderAll();
    successPopup('Requested', 'Revision request sent to agency.');
    return;
  }
  if (action === 'Rate Agency') {
    if (!jobRatesAllowed(job, job.agencyId)) return;
    const prior = existingJobRating(job, job.agencyId);
    if (prior) {
      Swal.fire({ title: 'Your rating', html: yourRatingHtml(prior), icon: 'info' });
      return;
    }
    openRateAgency(job.agencyId, job.agencyName, job);
    return;
  }
  if (action === 'Confirm Completion') {
    openSettlement(job);
    return;
  }
  if (action === 'Report Issue') {
    const reg = window.FarmEZMockRegistry;
    const adminJob = reg?.getJobRequests().find((j) => j.jobId === job.id);
    window.FarmEZSupportTickets?.openTicketModal({
      reporterType: 'client',
      ticketType: 'Complaint',
      issueType: 'Job completion issue',
      subject: `Issue with job: ${job.title}`,
      reportedParty: job.agencyName || '',
      relatedJobId: adminJob?.id || job.id,
      jobTitle: job.title,
      description: '',
      titleHtml: '<i class="fas fa-flag"></i> Report issue',
    });
    return;
  }
  Swal.fire(action, `Action "${action}" recorded for "${job.title}".`, 'info');
}


export function promptEndArrangement(job) {
  const Flow = flowApi();
  const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
  if (!flow || !Flow.canTerminateArrangement(flow)) {
    return Swal.fire(
      'Not available',
      'There is no active Client–Agency arrangement to end, or it has already been closed.',
      'info'
    );
  }
  Swal.fire({
    title: 'End this arrangement?',
    html: `<p style="text-align:left;">You and the agency can end this partnership directly. FarmEZ admin will <strong>not</strong> investigate fault or decide the outcome.</p>
      <p style="text-align:left;font-size:13px;color:#5a7f6a;">Optional note for the other party (not a complaint ticket):</p>`,
    input: 'textarea',
    inputPlaceholder: 'e.g. Work finished early / schedule no longer works',
    showCancelButton: true,
    confirmButtonText: 'End arrangement',
    confirmButtonColor: '#c0392b',
  }).then((res) => {
    if (!res.isConfirmed) return;
    try {
      Flow.terminateArrangement(flow, { by: 'client', reason: res.value || '' });
      Flow.syncClientJob(job, flow);
      const con = state.contracts.find((c) => c.jobId === job.id && c.agencyId === job.agencyId);
      if (con) con.status = 'Ended';
      persistAll();
      syncJobsFromFlow();
      addActivity(`Ended arrangement for "${job.title}"`, 'fa-handshake-slash');
      const N = notifyApi();
      const agencyId = resolveAgencyRecipientId({ name: job.agencyName, id: job.agencyId });
      if (N) {
        N.notifyJob('agency', agencyId, 'Arrangement ended', `${getClientInfo().name} ended the arrangement for "${job.title}".`, job.id);
      }
      renderAll();
      successPopup('Ended', 'The Client–Agency arrangement is closed. Admin was not asked to decide fault.');
    } catch (err) {
      Swal.fire('Could not end', err.message || 'Try again from Contract Vault.', 'error');
    }
  });
}


export function promptClientExtension(job) {
  const Flow = flowApi();
  const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
  if (!flow) return Swal.fire('No partnership', 'Select an agency first.', 'info');
  Swal.fire({
    title: 'Request a job extension',
    html: `<p style="text-align:left;font-size:13px;">Use this when a typhoon, a holiday, or another delay keeps the job from finishing. The agency must confirm the new end date.</p>
      <input id="swalExtDate" type="date" class="swal2-input">
      <textarea id="swalExtReason" class="swal2-textarea" placeholder="Reason (typhoon, holiday, unfinished work…)"></textarea>`,
    showCancelButton: true,
    confirmButtonColor: '#1f7b3e',
    preConfirm: () => {
      const newEndDate = document.getElementById('swalExtDate')?.value;
      const reason = document.getElementById('swalExtReason')?.value?.trim() || '';
      if (!newEndDate) {
        Swal.showValidationMessage('Choose a new end date');
        return false;
      }
      return { newEndDate, reason };
    },
  }).then((res) => {
    if (!res.isConfirmed) return;
    try {
      Flow.requestExtension(flow, { ...res.value, by: 'client' });
      persistAll();
      syncJobsFromFlow();
      renderAll();
      successPopup('Sent', 'The agency must confirm this extension.');
    } catch (err) {
      Swal.fire('Could not request', err.message || 'Try again.', 'error');
    }
  });
}


export function applyClientExtensionDecision(job, accept) {
  const Flow = flowApi();
  const flow = Flow && job.agencyId ? Flow.getFlow(job.id, job.agencyId) : null;
  if (!flow || !flow.extension || flow.extension.status !== 'pending') {
    return Swal.fire('No pending extension', 'There is no extension waiting for confirmation.', 'info');
  }
  try {
    if (accept) Flow.confirmExtension(flow, { by: 'client' });
    else Flow.declineExtension(flow);
    Flow.syncClientJob(job, flow);
    persistAll();
    syncJobsFromFlow();
    renderAll();
    successPopup(accept ? 'Extended' : 'Declined', accept ? `New end date: ${flow.endDate}.` : 'Original end date still applies.');
  } catch (err) {
    Swal.fire('Could not update', err.message || 'Try again.', 'error');
  }
}


export function jobsInAnalyticsRange(jobs) {
  const Range = window.FarmEZAnalyticsRange;
  const preset = document.getElementById('anRangePreset')?.value || 'all';
  const from = document.getElementById('anRangeFrom')?.value || '';
  const to = document.getElementById('anRangeTo')?.value || '';
  if (!Range) return { current: jobs || [], previous: [], rangeLabel: 'All time', compare: null };
  const range = Range.resolveRange(preset, from, to);
  const prior = Range.previousRange(range);
  const current = (jobs || []).filter((j) => Range.inRange(j.datePosted || j.startDate, range));
  const previous = (jobs || []).filter((j) => Range.inRange(j.datePosted || j.startDate, prior));
  const label = preset === 'all'
    ? 'All time'
    : (preset === 'custom' ? `${range.fromYmd} to ${range.toYmd}` : document.getElementById('anRangePreset')?.selectedOptions?.[0]?.text || 'Selected range');
  return { current, previous, rangeLabel: label, compare: Range.percentDelta };
}


export function renderAnalytics() {
  const { current: jobs, previous, rangeLabel, compare } = jobsInAnalyticsRange(state.jobs || []);
  const kpis = computeJobKpis(jobs);
  const prevKpis = computeJobKpis(previous);

  const skillCount = {};
  jobs.forEach((j) => {
    const tags = (j.skills && j.skills.length) ? j.skills : (j.workType ? [j.workType] : []);
    tags.forEach((s) => { skillCount[s] = (skillCount[s] || 0) + 1; });
  });
  const topSkill = Object.entries(skillCount).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  const agencyCount = {};
  jobs.filter((j) => j.agencyId).forEach((j) => {
    const name = j.agencyName || 'Agency';
    agencyCount[name] = (agencyCount[name] || 0) + 1;
  });
  const topAgency = Object.entries(agencyCount).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  const estCost = jobs.reduce((sum, j) => {
    const days = (j.startDate && j.endDate)
      ? inclusiveDayCount(j.startDate, j.endDate)
      : ((j.durationWeeks || 1) * 5);
    return sum + (j.hourlyRate || 0) * (j.workersNeeded || 0) * days;
  }, 0);

  const statusBreakdown = {};
  jobs.forEach((j) => { statusBreakdown[j.status || 'Unknown'] = (statusBreakdown[j.status || 'Unknown'] || 0) + 1; });

  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('anTotalRequests', kpis.total);
  set('anActiveOngoing', kpis.active);
  set('anCompletedTotal', kpis.completed);
  set('anWorkersHired', kpis.workersHired);
  set('anTopService', topSkill);
  set('anTopAgency', topAgency);
  set('anEstCost', estCost ? ('₱' + estCost.toLocaleString('en-PH')) : '—');
  set('anRangeCaption', rangeLabel);
  const delta = (cur, prev) => (compare && document.getElementById('anRangePreset')?.value !== 'all') ? compare(cur, prev) : 'Job-request activity in the selected range';
  set('anTotalRequestsSub', delta(kpis.total, prevKpis.total));
  set('anActiveOngoingSub', 'Open requests still active in this range');
  set('anCompletedTotalSub', delta(kpis.completed, prevKpis.completed));
  set('anWorkersHiredSub', 'Sum of workers assigned on requests in this range');

  // Compute live workforce attendance & worker performance rankings from confirmed daily logs (Objective 3)
  const Flow = flowApi();
  const clientInfo = getClientInfo();
  const clientFlows = Flow && typeof Flow.getFlowsForClient === 'function'
    ? Flow.getFlowsForClient(clientInfo.id, clientInfo.name)
    : [];
  let attPresent = 0; let attLate = 0; let attAbsent = 0; let confirmedShifts = 0;
  const workerPerfMap = new Map();
  clientFlows.forEach((f) => {
    const tracks = workersForFlow(f);
    tracks.forEach((t) => {
      const wid = String(t.id || t.workerId || t.name || '');
      if (!wid) return;
      const rec = workerPerfMap.get(wid) || {
        name: t.name || wid,
        agency: f.agencyName || 'Agency',
        present: 0,
        late: 0,
        absent: 0,
        confirmed: 0,
        progressSum: 0,
        jobs: 0,
      };
      rec.jobs += 1;
      rec.progressSum += Number(t.progress) || 0;
      const logs = Array.isArray(t.dailyLog) ? t.dailyLog : [];
      logs.forEach((d) => {
        const mark = String(d?.attendance || '').toLowerCase();
        if (mark === 'present') { attPresent += 1; rec.present += 1; }
        else if (mark === 'late') { attLate += 1; rec.late += 1; }
        else if (mark === 'absent') { attAbsent += 1; rec.absent += 1; }
        if (mark !== 'absent' && d?.clockIn && d?.clockOut) {
          confirmedShifts += 1;
          rec.confirmed += 1;
        }
      });
      workerPerfMap.set(wid, rec);
    });
  });
  const totalMarked = attPresent + attLate + attAbsent;
  const reliabilityPct = totalMarked ? Math.round(((attPresent + attLate) / totalMarked) * 100) : 0;
  const topWorkers = [...workerPerfMap.values()]
    .map((w) => {
      const marked = w.present + w.late + w.absent;
      const attRate = marked ? Math.round(((w.present + w.late) / marked) * 100) : 0;
      const avgProg = w.jobs ? Math.round(w.progressSum / w.jobs) : 0;
      return { ...w, attRate, avgProg, score: w.confirmed * 20 + attRate + avgProg };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const breakdownEl = document.getElementById('anStatusBreakdown');
  if (breakdownEl) {
    const statusRows = Object.entries(statusBreakdown).length
      ? Object.entries(statusBreakdown).map(([k, v]) =>
        `<div class="an-breakdown-row"><span>${escapeHtml(k)}</span><strong>${v}</strong></div>`).join('')
      : '<p class="empty-note">No job data yet.</p>';
    const rankingRows = topWorkers.length
      ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.09);">
          <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#86efac;margin-bottom:8px;">Top Worker Performance Rankings</div>
          ${topWorkers.map((w, idx) => `<div class="an-breakdown-row">
            <span>#${idx + 1} ${escapeHtml(w.name)} <small style="opacity:0.7;">· ${escapeHtml(w.agency)}</small></span>
            <strong>${w.confirmed} shift${w.confirmed === 1 ? '' : 's'} · ${w.attRate}% att · ${w.avgProg}%</strong>
          </div>`).join('')}
        </div>`
      : '';
    breakdownEl.innerHTML = statusRows + rankingRows;
  }

  const insights = [];
  if (!jobs.length) {
    insights.push('No job postings fall in this period — post a request or widen the date range.');
  } else {
    const needed = jobs.reduce((sum, j) => sum + (Number(j.workersNeeded) || 0), 0);
    insights.push(`${kpis.total} job posting(s) in range: ${kpis.active} active, ${kpis.completed} completed.`);
    if (needed) {
      const pct = Math.round((kpis.workersHired / needed) * 100);
      insights.push(`Workforce fill vs request: ${kpis.workersHired} of ${needed} workers assigned (${pct}%).`);
    }
    if (topSkill && topSkill !== '—') insights.push(`Most requested service/skill tag is “${topSkill}”.`);
    if (topAgency && topAgency !== '—') insights.push(`Most selected agency in this range is ${topAgency}.`);
    if (estCost) insights.push(`Estimated labor cost for ranged postings is ₱${estCost.toLocaleString('en-PH')} (workers × daily rate × days).`);
  }
  if (totalMarked > 0 || confirmedShifts > 0) {
    insights.push(`Field attendance & reliability: ${confirmedShifts} confirmed shift(s) (Clock In + Out), ${attPresent} Present, ${attLate} Late, ${attAbsent} Absent (${reliabilityPct}% attendance rate).`);
    if (topWorkers[0]) {
      insights.push(`Top-ranked worker on your farms: ${topWorkers[0].name} (${topWorkers[0].agency}) — ${topWorkers[0].confirmed} confirmed shift(s), ${topWorkers[0].avgProg}% Track Progress.`);
    }
  } else {
    insights.push('Confirm worker Clock In & Clock Out on Assigned Workers to populate live attendance reliability and worker performance rankings.');
  }
  const insightList = document.getElementById('anInsightList');
  if (insightList) {
    insightList.innerHTML = insights.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  }
  const coverage = document.getElementById('anDataCoverageNote');
  if (coverage) {
    coverage.textContent = `Data coverage: ${kpis.total} postings · ${workerPerfMap.size} tracked worker(s) · ${confirmedShifts} confirmed shift(s) · ${Object.keys(skillCount).length} service tags.`;
  }

  const byService = buildJobsByServiceSeries(jobs);
  const overTime = buildRequestsOverTimeSeries(jobs, 6);
  const palette = ['#1ed760', '#2dd4bf', '#38bdf8', '#fbbf24', '#a78bfa', '#fb7185', '#4ade80', '#94a3b8'];

  renderOrUpdateChart('jobsByService', 'anJobsByServiceChart', {
    type: 'doughnut',
    data: {
      labels: byService.labels.length ? byService.labels : ['No data'],
      datasets: [{
        data: byService.counts.length ? byService.counts : [1],
        backgroundColor: byService.counts.length ? palette.slice(0, byService.counts.length) : ['rgba(255,255,255,0.14)'],
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, color: '#cde7da', font: { size: 11 } } },
      },
    },
  });

  renderOrUpdateChart('requestsOverTime', 'anRequestsOverTimeChart', {
    type: 'line',
    data: {
      labels: overTime.labels,
      datasets: [{
        label: 'Requests posted',
        data: overTime.counts,
        borderColor: '#1ed760',
        backgroundColor: 'rgba(30,215,96,0.16)',
        fill: true,
        tension: 0.35,
        pointBackgroundColor: '#1ed760',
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
