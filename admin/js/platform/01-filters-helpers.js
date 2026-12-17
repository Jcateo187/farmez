/**
 * FarmEZ Admin Platform UI — Filters, Badges & Record Utilities
 * Modular slice extracted from admin/js/platform.js
 */

export const REG = () => window.FarmEZMockRegistry;


export const NOTIF = () => window.FarmEZNotifications;


export function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}




export function slugStatus(s) {

  return String(s || '').toLowerCase().replace(/\s+/g, '-').replace(/_/g, '-');

}




export function pillStatus(label) {

  return `<span class="status-pill status-${slugStatus(label)}">${escapeHtml(label)}</span>`;

}




export function ticketTypePill(type) {

  const cls = type === 'Help Ticket' ? 'status-help-ticket' : 'status-complaint';

  return `<span class="status-pill ${cls}">${escapeHtml(type)}</span>`;

}




export function filterToolbarHtml(options) {

  const id = options.id || 'adminFilterBar';

  const fields = options.fields || [

    { value: 'all', label: 'All fields' },

    { value: 'id', label: 'ID' },

    { value: 'name', label: 'Name' },

    { value: 'email', label: 'Email' },

    { value: 'phone', label: 'Phone' },

    { value: 'status', label: 'Status' },

    { value: 'declined', label: 'Decline reason' },

    { value: 'registered', label: 'Registered date' },

  ];

  const fieldOptions = fields.map((f) => `<option value="${escapeHtml(f.value)}">${escapeHtml(f.label)}</option>`).join('');

  return `

    <div class="filter-toolbar" id="${id}">

      <input type="search" class="search-box filter-search" id="${id}Search" placeholder="Search by keyword, name, email, ID…" aria-label="Search">

      <select class="filter-select" id="${id}Field" aria-label="Filter field">${fieldOptions}</select>

      <select class="filter-select" id="${id}Sort" aria-label="Sort">

        <option value="recent">Most recent</option>

        <option value="oldest">Oldest first</option>

        <option value="name">Name A–Z</option>

      </select>

      <div class="filter-date-range" aria-label="Date range filter">

        <label class="filter-date-label" for="${id}DateFrom">From</label>

        <input type="date" class="filter-date" id="${id}DateFrom" aria-label="From date" title="From date">

        <label class="filter-date-label" for="${id}DateTo">To</label>

        <input type="date" class="filter-date" id="${id}DateTo" aria-label="To date" title="To date">

      </div>

      <button type="button" class="btn btn-secondary btn-small filter-clear" data-filter-clear="${id}"><i class="fas fa-times"></i> Clear</button>

    </div>`;

}




export function parseDate(val) {

  if (!val) return null;

  const d = new Date(val);

  return Number.isNaN(d.getTime()) ? null : d;

}




export function recordField(record, field) {

  switch (field) {

    case 'id': return String(record.id ?? '');

    case 'name': return String(record.name ?? record.client ?? record.reportedBy ?? '');

    case 'email': return String(record.email ?? '');

    case 'phone': return String(record.phone ?? '');

    case 'status': return String(record.status ?? listStatusLabel(record));

    case 'declined': return String(record.rejection_reason ?? '');

    case 'registered': return String(record.created_at ?? record.posted ?? record.submitted ?? '');

    default: return '';

  }

}




export function listStatusLabel(record) {

  if (typeof window.accountStatus === 'function') {

    const st = window.accountStatus(record);

    if (st === 'needs_resubmission') return 'needs resubmission';

    if (st === 'application_failed') return 'application failed';

    return st;

  }

  return String(record.status || '');

}




export function filterRecords(records, barId, extraSearchText) {

  const search = (document.getElementById(`${barId}Search`)?.value || '').trim().toLowerCase();

  const field = document.getElementById(`${barId}Field`)?.value || 'all';

  const sort = document.getElementById(`${barId}Sort`)?.value || 'recent';

  const from = document.getElementById(`${barId}DateFrom`)?.value || '';

  const to = document.getElementById(`${barId}DateTo`)?.value || '';

  const fromDate = parseDate(from);

  const toDate = parseDate(to);

  if (toDate) toDate.setHours(23, 59, 59, 999);



  let rows = records.slice();



  if (search) {

    rows = rows.filter((r) => {

      const hay = extraSearchText ? extraSearchText(r) : [

        r.id, r.name, r.email, r.phone, r.status, r.rejection_reason, r.created_at,

        r.client, r.matchedAgency, r.title, r.reportedBy, r.issueType, r.subject,

      ].join(' ');

      return String(hay).toLowerCase().includes(search);

    });

  }



  if (field !== 'all' && (from || to)) {

    rows = rows.filter((r) => {

      const raw = recordField(r, field === 'registered' ? 'registered' : field);

      const d = parseDate(raw);

      if (!d) return !from && !to;

      if (fromDate && d < fromDate) return false;

      if (toDate && d > toDate) return false;

      return true;

    });

  } else if (from || to) {

    rows = rows.filter((r) => {

      const d = parseDate(r.created_at || r.posted || r.submitted);

      if (!d) return false;

      if (fromDate && d < fromDate) return false;

      if (toDate && d > toDate) return false;

      return true;

    });

  }



  rows.sort((a, b) => {

    if (sort === 'name') return String(a.name || a.client || a.title || '').localeCompare(String(b.name || b.client || b.title || ''));

    const da = parseDate(a.created_at || a.posted || a.submitted)?.getTime() || 0;

    const db = parseDate(b.created_at || b.posted || b.submitted)?.getTime() || 0;

    return sort === 'oldest' ? da - db : db - da;

  });



  return rows;

}




export function bindFilterBar(barId, onChange) {

  const bar = document.getElementById(barId);

  if (!bar) return;

  const handler = () => { if (onChange) onChange(); };

  bar.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', handler));

  bar.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', handler));

  bar.querySelector(`[data-filter-clear="${barId}"]`)?.addEventListener('click', () => {

    document.getElementById(`${barId}Search`).value = '';

    document.getElementById(`${barId}Field`).value = 'all';

    document.getElementById(`${barId}Sort`).value = 'recent';

    document.getElementById(`${barId}DateFrom`).value = '';

    document.getElementById(`${barId}DateTo`).value = '';

    handler();

  });

}
