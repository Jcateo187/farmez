/**
 * FarmEZ account verification routing (agency & client)
 */
function normalizeAccountStatus(status, isVerified) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'verified' || Number(isVerified) === 1 || isVerified === true) return 'approved';
  if (s === 'application_failed') return 'application_failed';
  if (s === 'needs_resubmission' || s === 'rejected') return 'needs_resubmission';
  return 'pending';
}

function farmezAppRootPrefix() {
  const p = String((window.location && window.location.pathname) || '').replace(/\\/g, '/');
  return /\/(client|agency|admin|super-admin|tools)\/[^/]*$/i.test(p) ? '../' : '';
}

function getAgencyDashboardUrl(status, isVerified) {
  const acct = status !== undefined
    ? normalizeAccountStatus(status, isVerified)
    : (parseStoredAgency()?.status || 'pending');
  return farmezAppRootPrefix() + (acct === 'approved' ? 'agency/dashboard.html' : 'agency/pending.html');
}

function getClientDashboardUrl(status, isVerified) {
  const acct = status !== undefined
    ? normalizeAccountStatus(status, isVerified)
    : (parseStoredClient()?.status || 'pending');
  return farmezAppRootPrefix() + (acct === 'approved' ? 'client/dashboard.html' : 'client/pending.html');
}

function parseStoredClient() {
  const raw = localStorage.getItem('farmez_user');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.role === 'agency' && localStorage.getItem('farmez_role') !== 'client') return null;
    const status = normalizeAccountStatus(parsed.status, parsed.is_verified);
    return {
      id: parsed.id,
      name: parsed.fullName || parsed.name || parsed.full_name,
      email: parsed.email || '',
      is_verified: parsed.is_verified,
      status
    };
  } catch (e) {
    return null;
  }
}

function isClientApprovedInStorage() {
  const client = parseStoredClient();
  return client ? client.status === 'approved' : false;
}

function isClientLoggedIn() {
  if (window.FarmEZSession && !FarmEZSession.isActive('client')) return false;
  return localStorage.getItem('farmez_logged_in') === 'true' || !!parseStoredClient();
}

/** Read agency session from localStorage; prefers approved record if keys disagree */
function parseStoredAgency() {
  let best = null;
  let bestRank = -1;
  ['farmez_agency', 'farmez_current_agency'].forEach((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const status = normalizeAccountStatus(parsed.status, parsed.is_verified);
      const rank = status === 'approved' ? 2 : status === 'pending' ? 1 : 0;
      if (rank > bestRank) {
        bestRank = rank;
        best = {
          id: parsed.id,
          name: parsed.agencyName || parsed.name || parsed.agency_name,
          agencyName: parsed.agencyName || parsed.name || parsed.agency_name,
          email: parsed.email || '',
          is_verified: parsed.is_verified,
          status,
          _sourceKey: key
        };
      }
    } catch (e) { /* ignore */ }
  });
  if (!best && localStorage.getItem('farmez_role') === 'agency') {
    const raw = localStorage.getItem('farmez_user');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        const status = normalizeAccountStatus(parsed.status, parsed.is_verified);
        best = {
          id: parsed.id,
          name: parsed.agencyName || parsed.name || parsed.agency_name,
          agencyName: parsed.agencyName || parsed.name || parsed.agency_name,
          email: parsed.email || '',
          is_verified: parsed.is_verified,
          status,
          _sourceKey: 'farmez_user'
        };
      } catch (e) { /* ignore */ }
    }
  }
  return best;
}

function isAgencyApprovedInStorage() {
  const agency = parseStoredAgency();
  return agency ? agency.status === 'approved' : false;
}

function isAgencyLoggedIn() {
  if (window.FarmEZSession && !FarmEZSession.isActive('agency')) return false;
  return localStorage.getItem('farmez_agency_logged_in') === 'true'
    || !!parseStoredAgency();
}

function listFromUser(user, keys) {
  for (let i = 0; i < keys.length; i += 1) {
    const value = user[keys[i]];
    if (Array.isArray(value)) {
      const items = value.map((item) => String(item || '').trim()).filter(Boolean);
      if (items.length) return items;
    } else if (typeof value === 'string' && value.trim()) {
      return [value.trim()];
    }
  }
  return [];
}

function persistAgencySession(user, email) {
  const displayName = user.agency_name || user.agencyName || user.name || 'Agency';
  const status = normalizeAccountStatus(user.status, user.is_verified);
  let previous = {};
  try {
    previous = JSON.parse(localStorage.getItem('farmez_agency') || '{}');
  } catch (e) { /* ignore */ }
  const sameAccount = !previous.id || !user.id || String(previous.id) === String(user.id);
  const kept = sameAccount ? previous : {};
  const phone = user.contact_number || user.contact || user.phone || kept.contact_number || kept.phone || '';
  const serviceAreas = listFromUser(user, ['service_areas', 'serviceAreas', 'serviceArea']);
  const jobTypes = listFromUser(user, ['job_types', 'jobTypes', 'services']);
  const years = user.years_in_service ?? user.yearsInService ?? user.yearsInBusiness ?? kept.years_in_service;
  const rateMin = user.rate_min ?? user.rateMin ?? kept.rate_min;
  const rateMax = user.rate_max ?? user.rateMax ?? kept.rate_max;
  const transactions = user.provider_transactions ?? user.providerTransactions ?? kept.provider_transactions;
  const record = {
    id: user.id,
    name: displayName,
    agencyName: displayName,
    agency_name: displayName,
    email: email || user.email || kept.email || '',
    contact_number: phone,
    phone,
    description: user.description || kept.description || '',
    serviceArea: serviceAreas[0] || user.serviceArea || kept.serviceArea || '',
    service_areas: serviceAreas.length ? serviceAreas : (kept.service_areas || []),
    job_types: jobTypes.length ? jobTypes : (kept.job_types || []),
    years_in_service: years == null || years === '' ? kept.years_in_service : years,
    rate_min: rateMin == null || rateMin === '' ? kept.rate_min : rateMin,
    rate_max: rateMax == null || rateMax === '' ? kept.rate_max : rateMax,
    provider_transactions: transactions == null || transactions === '' ? kept.provider_transactions : transactions,
    latitude: user.latitude || kept.latitude || null,
    longitude: user.longitude || kept.longitude || null,
    is_verified: status === 'approved' ? true : (user.is_verified || false),
    status
  };
  localStorage.setItem('farmez_role', 'agency');
  localStorage.setItem('farmez_agency_logged_in', 'true');
  localStorage.setItem('farmez_agency', JSON.stringify(record));
  localStorage.setItem('farmez_current_agency', JSON.stringify(record));
  if (window.FarmEZSession) FarmEZSession.stamp('agency');
  return record;
}

function stripBase64Docs(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  ['id_document', 'selfie_document', 'title_document', 'clearance_document', 'idDocument', 'selfieDocument', 'titleDocument', 'clearanceDocument'].forEach((k) => {
    if (typeof copy[k] === 'string' && copy[k].startsWith('data:') && copy[k].length > 512) {
      copy[k] = 'uploaded';
    }
  });
  return copy;
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    // Evict large disposable caches so session persistence never crashes on Chrome's 5 MB quota
    try {
      ['farmez_agency_catalog_cache_v1', 'farmez_job_flow'].forEach((k) => localStorage.removeItem(k));
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const k = localStorage.key(i);
        if (k && (/_matches$/.test(k) || /_chats$/.test(k))) localStorage.removeItem(k);
      }
      localStorage.setItem(key, value);
      return true;
    } catch (e2) {
      console.warn('[FarmEZ] Storage quota full, keeping session in memory:', key);
      return false;
    }
  }
}

function persistClientSession(user, email) {
  const status = normalizeAccountStatus(user.status, user.is_verified);
  const name = user.full_name || user.fullName || user.name || 'Client';
  const phone = user.contact || user.contact_number || user.phone || '';
  const residential = user.residential_address || user.residentialAddress || '';
  // farm_location is for farm/job sites only — never copy residential address into it
  const farm = user.farm_location || user.farmLocation || '';
  const rawTitle = user.title_document || user.titleDocument || '';
  const safeTitle = (typeof rawTitle === 'string' && rawTitle.startsWith('data:') && rawTitle.length > 512) ? 'uploaded' : rawTitle;
  const record = stripBase64Docs({
    id: user.id,
    name,
    full_name: name,
    fullName: name,
    email: email || user.email || '',
    contact: phone,
    contact_number: phone,
    residential_address: residential,
    residentialAddress: residential,
    farm_location: farm,
    farmLocation: farm,
    title_document: safeTitle,
    is_verified: status === 'approved' ? true : (user.is_verified || false),
    status
  });
  safeSetStorage('farmez_role', 'client');
  safeSetStorage('farmez_logged_in', 'true');
  safeSetStorage('farmez_user_role', 'client');
  safeSetStorage('farmez_user', JSON.stringify(record));
  if (window.FarmEZSession) FarmEZSession.stamp('client');
  return record;
}
