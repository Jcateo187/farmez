/**
 * Client Verified Dashboard boot — UI routing, profile, Leaflet map
 */
(function () {
  'use strict';

  function clientSessionReady() {
    if (typeof isClientLoggedIn === 'function' && isClientLoggedIn()) return true;
    try {
      if (sessionStorage.getItem('farmez_just_logged_in_client') === '1') {
        sessionStorage.removeItem('farmez_just_logged_in_client');
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  if (!clientSessionReady()) {
    try { sessionStorage.setItem('farmez_resume_reload', '1'); } catch (e) { /* ignore */ }
    var clientBootLeft = false;
    function leaveOrReloadClient() {
      if (clientBootLeft) return;
      clientBootLeft = true;
      if (clientSessionReady()) {
        window.location.reload();
        return;
      }
      try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }
      let invalidToken = false;
      try { invalidToken = Boolean(sessionStorage.getItem('farmez_token_invalid_reason')); } catch (e) { /* ignore */ }
      window.location.replace(invalidToken ? 'login.html?ended=token_expired' : 'login.html');
    }
    window.addEventListener('farmez-auth-resume', leaveOrReloadClient);
    window.setTimeout(leaveOrReloadClient, 4500);
    return;
  }
  try { sessionStorage.removeItem('farmez_resume_reload'); } catch (e) { /* ignore */ }

  const isApproved = typeof isClientApprovedInStorage === 'function' && isClientApprovedInStorage();
  if (!isApproved) {
    let tries = 0;
    const timer = setInterval(() => {
      const api = window.farmezAPI;
      if (!api || typeof api.checkStatus !== 'function') {
        tries += 1;
        if (tries > 30) {
          clearInterval(timer);
          window.location.replace('pending.html');
        }
        return;
      }
      clearInterval(timer);
      const stored = typeof parseStoredClient === 'function' ? parseStoredClient() : null;
      if (!stored || !stored.id) {
        window.location.replace('pending.html');
        return;
      }
      api.checkStatus(stored.id, 'client').then((data) => {
        const status = typeof normalizeAccountStatus === 'function'
          ? normalizeAccountStatus(data && data.status, data && data.is_verified)
          : 'pending';
        if (status !== 'approved') {
          window.location.replace('pending.html');
          return;
        }
        let raw = {};
        try { raw = JSON.parse(localStorage.getItem('farmez_user') || '{}'); } catch (e) { raw = {}; }
        if (typeof persistClientSession === 'function') {
          persistClientSession(Object.assign({}, raw, data, { status: 'approved', is_verified: true }), raw.email);
        }
        window.location.reload();
      }).catch(() => {
        window.location.replace('pending.html');
      });
    }, 100);
    return;
  }

  if (!window.FarmEZShell) {
    document.getElementById('sidebar')?.classList.remove('close');
  }

  const VIEW_TITLES = {
    dashboard: 'Dashboard',
    requests: 'Job Postings',
    crew: 'Assigned Workers',
    contracts: 'Contracts',
    messages: 'Messages',
    analytics: 'Analytics',
    profile: 'Client Profile',
    help: 'Help Center',
    postJob: 'Post a Job',
    matchedAgencies: 'Matched Agencies',
  };

  const homeSection = document.querySelector('.home-section');
  const postJobView = document.getElementById('postJobView');
  const matchedAgenciesView = document.getElementById('matchedAgenciesView');
  let lastViewBeforePostJob = 'dashboard';

  const views = {
    dashboard: document.getElementById('dashboardView'),
    requests: document.getElementById('requestsView'),
    crew: document.getElementById('crewView'),
    contracts: document.getElementById('contractsView'),
    messages: document.getElementById('messagesView'),
    analytics: document.getElementById('analyticsView'),
    profile: document.getElementById('profileView'),
    help: document.getElementById('helpView'),
    postJob: postJobView,
    matchedAgencies: matchedAgenciesView,
  };

  function setWorkspaceScreenState(activeView) {
    const isPostJob = activeView === 'postJob';
    const isMatched = activeView === 'matchedAgencies';
    const isWorkspace = isPostJob || isMatched;
    if (postJobView) {
      postJobView.classList.toggle('is-active', isPostJob);
      postJobView.style.display = isPostJob ? 'block' : 'none';
    }
    if (matchedAgenciesView) {
      matchedAgenciesView.classList.toggle('is-active', isMatched);
      matchedAgenciesView.style.display = isMatched ? 'block' : 'none';
    }
    if (homeSection) {
      homeSection.classList.toggle('is-post-job-open', isPostJob);
      homeSection.classList.toggle('is-workspace-open', isWorkspace);
    }
    document.body.classList.toggle('post-job-screen-active', isWorkspace);
  }

  function showView(viewId) {
    const isPostJob = viewId === 'postJob';
    const isMatched = viewId === 'matchedAgencies';
    const isWorkspace = isPostJob || isMatched;
    if (!isWorkspace && views[viewId]) {
      lastViewBeforePostJob = viewId;
    }
    Object.keys(views).forEach((key) => {
      if (key === 'postJob' || key === 'matchedAgencies') return;
      if (views[key]) views[key].style.display = 'none';
    });
    const lockedView = document.getElementById('featureLockedView');
    if (lockedView) lockedView.style.display = 'none';
    setWorkspaceScreenState(viewId);
    if (!isWorkspace && views[viewId]) views[viewId].style.display = 'block';

    document.querySelectorAll('.nav-links li[data-tab]').forEach((li) => li.classList.remove('active'));
    const navKey = isWorkspace ? 'requests' : viewId;
    document.querySelector(`.nav-links li[data-tab="${navKey}"]`)?.classList.add('active');
    if (VIEW_TITLES[viewId]) {
      window.FarmEZShell?.setHeaderTitle(VIEW_TITLES[viewId]);
    }
    if (window.FarmEZShell?.isMobileViewport?.()) {
      window.FarmEZShell.closeMobileDrawer();
    }

    if (viewId === 'profile') loadProfileData(true);
    if (isPostJob) {
      activatePostJobWorkspace();
    } else if (isMatched) {
      if (homeSection) homeSection.scrollTop = 0;
      window.ClientVerifiedPortal?.renderMatchedAgenciesScreen?.();
    } else if (homeSection) {
      homeSection.scrollTop = 0;
    }

    try { sessionStorage.setItem('farmez_client_active_view', viewId); } catch (e) { /* ignore */ }
    const refreshViews = ['dashboard', 'requests', 'crew', 'contracts', 'messages', 'analytics'];
    if (window.clientPortalRefresh && refreshViews.includes(viewId)) {
      Promise.resolve(window.clientPortalRefresh());
    }
  }

  const featureLock = window.FarmEZFeatureLock?.init({
    role: 'client',
    isApproved,
    views,
    showViewFn: showView,
    lockedActionSelectors: [
      '#floatingPostBtn',
      '#requestsPostBtn',
      '#postJobConfirmBtn',
      '#viewAllLink',
      '#viewMatchedLink',
      '#editProfileBtn',
      '#updateDocsBtn',
      '.agency-card-select',
      '.btn-primary-modal',
    ],
  }) || { isLocked: false, showView };

  const routeShowView = featureLock.showView;
  const requestedView = new URLSearchParams(window.location.search).get('view');
  window.clientPortalShowView = routeShowView;

  document.getElementById('sidebarLogo')?.addEventListener('click', () => {
    routeShowView('dashboard');
  });

  document.querySelectorAll('.nav-links li[data-tab]').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      routeShowView(tab.getAttribute('data-tab'));
    });
  });

  document.getElementById('lockedBackDashboardBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    routeShowView('dashboard');
  });

  let clientProfile = {
    fullName: '',
    phone: '',
    email: '',
    farmLocation: '',
    idStatus: 'Verified',
    verificationStatus: 'Approved',
  };

  function firstFilled(values) {
    const found = (values || []).find((value) => value != null && String(value).trim() !== '');
    return found == null ? '' : String(found).trim();
  }

  function profileFromUser(user) {
    const record = user || {};
    return {
      fullName: firstFilled([record.full_name, record.fullName, record.name]),
      phone: firstFilled([record.contact, record.contact_number, record.phone]),
      email: firstFilled([record.email]),
      farmLocation: firstFilled([record.farm_location, record.farmLocation, record.location]),
    };
  }

  async function loadProfileData(fetchRemote = false) {
    let user = {};
    try { user = JSON.parse(localStorage.getItem('farmez_user') || '{}'); } catch (e) { user = {}; }
    let profile = profileFromUser(user);
    if (fetchRemote && user.id && window.farmezAPI?.getClient && (!profile.phone || !profile.farmLocation || !profile.fullName)) {
      try {
        const remote = await window.farmezAPI.getClient(String(user.id));
        if (remote) {
          profile = profileFromUser({ ...user, ...remote, id: user.id });
          if (typeof persistClientSession === 'function') persistClientSession({ ...user, ...remote, id: user.id }, profile.email || user.email);
        }
      } catch (e) { /* keep the saved session */ }
    }
    clientProfile.fullName = profile.fullName;
    clientProfile.phone = profile.phone;
    clientProfile.email = profile.email;
    clientProfile.farmLocation = profile.farmLocation;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '—'; };
    set('profileFullName', clientProfile.fullName);
    set('profilePhone', clientProfile.phone);
    set('profileEmail', clientProfile.email);
    set('profileFarmLocation', clientProfile.farmLocation);
    const initials = clientProfile.fullName.split(' ').map((n) => n[0]).join('').toUpperCase();
    set('profileAvatar', initials);
    const idBadge = document.getElementById('idStatusBadge');
    const verifBadge = document.getElementById('verifStatusBadge');
    const clientStatus = typeof parseStoredClient === 'function' ? parseStoredClient()?.status : 'approved';
    const isApproved = clientStatus === 'approved' || (typeof isClientApprovedInStorage === 'function' && isClientApprovedInStorage());
    if (idBadge) {
      idBadge.innerHTML = isApproved
        ? '<i class="fas fa-check-circle"></i> Verified'
        : '<i class="fas fa-clock"></i> Pending';
    }
    if (verifBadge) {
      verifBadge.innerHTML = isApproved
        ? '<i class="fas fa-check-circle"></i> Verified'
        : '<i class="fas fa-clock"></i> Pending Approval';
    }
  }

  const editModal = document.getElementById('editProfileModal');
  document.getElementById('editProfileBtn')?.addEventListener('click', () => {
    document.getElementById('editFullName').value = clientProfile.fullName;
    document.getElementById('editPhone').value = clientProfile.phone;
    document.getElementById('editEmail').value = clientProfile.email;
    document.getElementById('editFarmLocation').value = clientProfile.farmLocation;
    if (editModal) editModal.style.display = 'flex';
  });

  document.getElementById('editProfileForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    clientProfile.fullName = document.getElementById('editFullName').value;
    clientProfile.phone = document.getElementById('editPhone').value;
    clientProfile.email = document.getElementById('editEmail').value;
    clientProfile.farmLocation = document.getElementById('editFarmLocation').value;
    const user = JSON.parse(localStorage.getItem('farmez_user') || '{}');
    user.fullName = clientProfile.fullName;
    user.contact = clientProfile.phone;
    user.email = clientProfile.email;
    user.farmLocation = clientProfile.farmLocation;
    try { localStorage.setItem('farmez_user', JSON.stringify(user)); } catch (err) { /* quota */ }
    loadProfileData(false);
    if (editModal) editModal.style.display = 'none';
    successPopup('Updated', 'Profile information updated successfully');
  });

  document.getElementById('updateDocsBtn')?.addEventListener('click', () => {
    Swal.fire({
      title: 'Update Documents',
      html: '<input type="file" id="docUpload" accept="image/*,application/pdf" class="swal2-file">',
      preConfirm: () => {
        const file = document.getElementById('docUpload')?.files?.[0];
        if (!file) Swal.showValidationMessage('Please select a file');
        return file;
      },
    }).then((res) => { if (res.isConfirmed) successPopup('Updated', 'Your documents have been updated successfully.'); });
  });

  let jobMap = null;
  let marker = null;
  let selectedLat = null;
  let selectedLng = null;
  let mapInitialized = false;

  function composeAddressParts(parts) {
    return [parts.street, parts.barangay, parts.city, parts.province]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  function syncStructuredWorkLocation() {
    const parts = {
      street: document.getElementById('farmStreet')?.value || '',
      barangay: document.getElementById('farmBarangay')?.value || '',
      city: document.getElementById('farmCity')?.value || '',
      province: document.getElementById('farmProvince')?.value || '',
    };
    const combined = composeAddressParts(parts);
    const locEl = document.getElementById('workLocation');
    if (locEl) locEl.value = combined;
    return { ...parts, combined };
  }

  function fillStructuredAddressInputs(parts) {
    const streetEl = document.getElementById('farmStreet');
    const brgyEl = document.getElementById('farmBarangay');
    const cityEl = document.getElementById('farmCity');
    const provEl = document.getElementById('farmProvince');
    if (streetEl) streetEl.value = parts.street || '';
    if (brgyEl) brgyEl.value = parts.barangay || '';
    if (cityEl) cityEl.value = parts.city || '';
    if (provEl) provEl.value = parts.province || '';
    return syncStructuredWorkLocation();
  }

  function parseNominatimAddress(data, fallbackCoords) {
    const a = (data && data.address) || {};
    const road = [a.house_number, a.road || a.street || a.pedestrian || a.residential || a.path].filter(Boolean).join(' ').trim();
    const barangay = a.suburb || a.quarter || a.neighbourhood || a.village || a.hamlet || '';
    const city = a.city || a.town || a.municipality || a.city_district || '';
    const province = a.province || a.state || a.county || a.region || '';
    let street = road;
    if (!street) {
      const firstPiece = String(data?.display_name || '').split(',')[0]?.trim() || '';
      if (firstPiece && firstPiece !== barangay && firstPiece !== city && firstPiece !== province) {
        street = firstPiece;
      } else {
        street = barangay || fallbackCoords;
      }
    }
    const full = composeAddressParts({ street, barangay, city, province }) || data?.display_name || fallbackCoords;
    return { street, barangay, city, province, full };
  }

  function resolveStructuredAddress(lat, lng) {
    const fallbackCoords = `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    return fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && (data.address || data.display_name)) {
          return parseNominatimAddress(data, fallbackCoords);
        }
        return { street: fallbackCoords, barangay: '', city: '', province: '', full: fallbackCoords };
      })
      .catch(() => ({ street: fallbackCoords, barangay: '', city: '', province: '', full: fallbackCoords }))
      .finally(() => clearTimeout(timer));
  }

  function updateMapCoords(options) {
    const fillInput = !options || options.fillInput !== false;
    const latEl = document.getElementById('latitude');
    const lngEl = document.getElementById('longitude');
    const display = document.getElementById('selectedCoordsDisplay');
    if (selectedLat == null || selectedLng == null) return;
    if (latEl) latEl.value = selectedLat;
    if (lngEl) lngEl.value = selectedLng;
    const lat = selectedLat;
    const lng = selectedLng;
    if (display) {
      display.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Finding address…';
    }
    resolveStructuredAddress(lat, lng).then((parsed) => {
      if (selectedLat !== lat || selectedLng !== lng) return;
      let label = parsed.full;
      if (fillInput) {
        const synced = fillStructuredAddressInputs(parsed);
        label = synced.combined || parsed.full;
      }
      if (display) {
        display.innerHTML = `<i class="fas fa-map-pin"></i> ${label}`;
      }
      window.ClientVerifiedPortal?.applyPinToActiveFarm?.(lat, lng, label);
      window.refreshPostJobTabs?.();
    });
  }

  window.resetJobModalMap = function resetJobModalMap() {
    selectedLat = null;
    selectedLng = null;
    const latEl = document.getElementById('latitude');
    const lngEl = document.getElementById('longitude');
    if (latEl) latEl.value = '';
    if (lngEl) lngEl.value = '';
    window.refreshPostJobTabs?.();
  };

  function successPopup(title, text) {
    return Swal.fire({
      title,
      text,
      iconHtml: '<i class="fas fa-check"></i>',
      customClass: { icon: 'worker-created-mark' },
      confirmButtonText: 'OK',
      confirmButtonColor: '#1f7b3e',
    });
  }

  let mapOpening = false;

  function initModalMap() {
    if (jobMap) {
      jobMap.invalidate();
      return;
    }
    if (mapOpening || !window.FarmEZPlaceMap || typeof window.FarmEZPlaceMap.openPicker !== 'function') return;
    mapOpening = true;
    const defaultCenter = { lat: 10.645, lng: 122.948 };
    window.FarmEZPlaceMap.openPicker('jobMap', defaultCenter, {
      onChange(pos) {
        selectedLat = pos.lat;
        selectedLng = pos.lng;
        updateMapCoords({ fillInput: true });
      },
    }).then((api) => {
      mapOpening = false;
      if (!api) return;
      jobMap = api;
      marker = api;
      mapInitialized = true;
    });
  }

  document.getElementById('gpsBtnModal')?.addEventListener('click', function gpsLocate() {
    const btn = this;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Locating…';
    btn.disabled = true;
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser.');
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-crosshairs"></i> Current Location';
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        selectedLat = lat;
        selectedLng = lng;
        if (jobMap) {
          jobMap.setLocation(lat, lng, 16);
        }
        updateMapCoords({ fillInput: true });
        btn.innerHTML = '<i class="fas fa-check"></i> Filled';
        setTimeout(() => {
          btn.innerHTML = '<i class="fas fa-crosshairs"></i> Current Location';
          btn.disabled = false;
        }, 1600);
      },
      () => {
        alert('Could not get your current location. Please allow location access, type your address, or tap on the map.');
        btn.innerHTML = '<i class="fas fa-crosshairs"></i> Current Location';
        btn.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  // Sync structured address inputs and pin typed address on map
  (function bindStructuredLocationFields() {
    const fieldIds = ['farmStreet', 'farmBarangay', 'farmCity', 'farmProvince'];
    const fields = fieldIds.map((id) => document.getElementById(id)).filter(Boolean);
    const searchBtn = document.getElementById('searchLocationBtn');
    if (!fields.length) return;

    async function geocodeTypedAddress() {
      const { combined } = syncStructuredWorkLocation();
      if (!combined) return;
      if (searchBtn) {
        searchBtn.disabled = true;
        searchBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Pinning…';
      }
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=ph&limit=1&q=${encodeURIComponent(combined)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, { signal: controller.signal });
        const data = res.ok ? await res.json() : [];
        const match = Array.isArray(data) && data[0] ? data[0] : null;
        if (match) {
          const lat = Number(match.lat);
          const lng = Number(match.lon);
          if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
            selectedLat = lat;
            selectedLng = lng;
            const latEl = document.getElementById('latitude');
            const lngEl = document.getElementById('longitude');
            if (latEl) latEl.value = String(lat);
            if (lngEl) lngEl.value = String(lng);
            if (jobMap) jobMap.setLocation(lat, lng, 16);
            // Fill any blank structured fields from match without overwriting user input
            const parsed = parseNominatimAddress(match, combined);
            const brgyEl = document.getElementById('farmBarangay');
            const cityEl = document.getElementById('farmCity');
            const provEl = document.getElementById('farmProvince');
            if (brgyEl && !brgyEl.value.trim() && parsed.barangay) brgyEl.value = parsed.barangay;
            if (cityEl && !cityEl.value.trim() && parsed.city) cityEl.value = parsed.city;
            if (provEl && !provEl.value.trim() && parsed.province) provEl.value = parsed.province;
            const synced = syncStructuredWorkLocation();
            const display = document.getElementById('selectedCoordsDisplay');
            if (display) display.innerHTML = `<i class="fas fa-map-pin"></i> ${synced.combined || combined}`;
            window.ClientVerifiedPortal?.applyPinToActiveFarm?.(lat, lng, synced.combined || combined);
          }
        } else if (typeof Swal !== 'undefined') {
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'info',
            title: 'Address not found — tap the map directly to pin it.',
            showConfirmButton: false,
            timer: 2600,
          });
        }
      } catch (e) {
        // Keep typed address even if network lookup fails
      } finally {
        clearTimeout(timer);
        if (searchBtn) {
          searchBtn.disabled = false;
          searchBtn.innerHTML = '<i class="fas fa-map-pin"></i> Pin typed address';
        }
      }
    }

    fields.forEach((el) => {
      el.addEventListener('input', syncStructuredWorkLocation);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          geocodeTypedAddress();
        }
      });
    });

    searchBtn?.addEventListener('click', geocodeTypedAddress);
  })();

  function stopNumberWheel(id) {
    const el = document.getElementById(id);
    if (!el || el.dataset.wheelLock === '1') return;
    el.dataset.wheelLock = '1';
    el.addEventListener('wheel', (event) => {
      event.preventDefault();
    }, { passive: false });
  }

  /* Scroll-synced tabs for the full-screen Job Posting workspace */
  const jpTabsTrack = document.getElementById('jpTabsTrack');
  const jpTabButtons = Array.from(document.querySelectorAll('#jpTabsTrack .jp-tab-btn[data-jp-tab]'));
  const jpSections = Array.from(document.querySelectorAll('#postJobView [data-jp-section]'));
  let jpActiveTabKey = 'role-details';
  let jpScrollLockUntil = 0;
  let jpScrollRaf = 0;

  function setActiveJpTab(key, options) {
    if (!key) return;
    const centerTab = !options || options.centerTab !== false;
    jpActiveTabKey = key;
    jpTabButtons.forEach((btn) => {
      const isMatch = btn.dataset.jpTab === key;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      if (isMatch && centerTab && jpTabsTrack) {
        const trackRect = jpTabsTrack.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        const targetLeft = jpTabsTrack.scrollLeft
          + (btnRect.left - trackRect.left)
          - (trackRect.width / 2)
          + (btnRect.width / 2);
        jpTabsTrack.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      }
    });
    jpSections.forEach((sec) => {
      sec.classList.toggle('is-current-section', sec.dataset.jpSection === key);
    });
  }

  function scrollToJpSection(key) {
    const target = jpSections.find((sec) => sec.dataset.jpSection === key);
    if (!target || !homeSection) return;
    jpScrollLockUntil = Date.now() + 650;
    setActiveJpTab(key, { centerTab: true });
    const chromeH = document.getElementById('jpStickyChrome')?.offsetHeight || 118;
    const containerRect = homeSection.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = homeSection.scrollTop + (targetRect.top - containerRect.top) - chromeH - 12;
    homeSection.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  }

  function syncJpTabOnScroll() {
    jpScrollRaf = 0;
    if (!postJobView?.classList.contains('is-active') || !homeSection || !jpSections.length) return;
    if (Date.now() < jpScrollLockUntil) return;

    const chromeH = document.getElementById('jpStickyChrome')?.offsetHeight || 118;
    const containerRect = homeSection.getBoundingClientRect();
    const maxScroll = homeSection.scrollHeight - homeSection.clientHeight;

    let nextKey = jpSections[0].dataset.jpSection;
    if (homeSection.scrollTop <= 12) {
      nextKey = jpSections[0].dataset.jpSection;
    } else if (maxScroll > 20 && homeSection.scrollTop >= maxScroll - 24) {
      nextKey = jpSections[jpSections.length - 1].dataset.jpSection;
    } else {
      const activationY = chromeH + 54;
      for (let i = 0; i < jpSections.length; i += 1) {
        const sec = jpSections[i];
        const relTop = sec.getBoundingClientRect().top - containerRect.top;
        if (relTop <= activationY) {
          nextKey = sec.dataset.jpSection;
        } else {
          break;
        }
      }
    }

    if (nextKey && nextKey !== jpActiveTabKey) {
      setActiveJpTab(nextKey, { centerTab: true });
    }
  }

  function refreshJpTabDots() {
    if (!jpTabButtons.length) return;
    const hasTitle = Boolean(document.getElementById('jobTitle')?.value?.trim());
    const hasWorkType = Boolean(document.getElementById('clientWorkType')?.value);
    const hasSkills = document.querySelectorAll('#workTypePicker .svc-chip').length > 0;
    const rateVal = Number(String(document.getElementById('hourlyRate')?.value || '').replace(/,/g, '').trim());
    const workersVal = parseInt(document.getElementById('workersNeeded')?.value || '', 10);
    const hasStreet = Boolean(document.getElementById('farmStreet')?.value?.trim());
    const hasCity = Boolean(document.getElementById('farmCity')?.value?.trim());
    const hasCoords = Boolean(document.getElementById('latitude')?.value && document.getElementById('longitude')?.value);
    const hasSchedule = Boolean(
      document.getElementById('startDate')?.value
      && document.getElementById('endDate')?.value
      && document.getElementById('startTime')?.value
      && document.getElementById('endTime')?.value
    );
    const filledMap = {
      'role-details': hasTitle && hasWorkType && hasSkills,
      'pay-crew': Number.isFinite(rateVal) && rateVal >= 450 && Number.isFinite(workersVal) && workersVal >= 1,
      'location-schedule': ((hasStreet && hasCity) || hasCoords) && hasSchedule,
      notes: Boolean(document.getElementById('notes')?.value?.trim()),
    };
    jpTabButtons.forEach((btn) => {
      const key = btn.dataset.jpTab;
      btn.classList.toggle('is-filled', Boolean(filledMap[key]));
    });
  }

  jpTabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      scrollToJpSection(btn.dataset.jpTab);
    });
  });

  homeSection?.addEventListener('scroll', () => {
    if (!postJobView?.classList.contains('is-active')) return;
    if (!jpScrollRaf) {
      jpScrollRaf = requestAnimationFrame(syncJpTabOnScroll);
    }
  }, { passive: true });

  const jobFormEl = document.getElementById('jobRequestForm');
  jobFormEl?.addEventListener('input', refreshJpTabDots);
  jobFormEl?.addEventListener('change', refreshJpTabDots);
  const pickerHost = document.getElementById('workTypePicker');
  if (pickerHost && typeof MutationObserver !== 'undefined') {
    new MutationObserver(refreshJpTabDots).observe(pickerHost, { childList: true, subtree: true });
  }

  function activatePostJobWorkspace() {
    stopNumberWheel('experienceYears');
    stopNumberWheel('workersNeeded');
    window.ClientVerifiedPortal?.renderFarmSites?.();
    if (homeSection) homeSection.scrollTop = 0;
    setActiveJpTab('role-details', { centerTab: false });
    refreshJpTabDots();
    requestAnimationFrame(() => {
      if (!mapInitialized) initModalMap();
      else if (jobMap) jobMap.invalidate();
      setTimeout(() => {
        if (jobMap) jobMap.invalidate();
      }, 220);
    });
  }

  function openPostJobView() {
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Post Job');
      return;
    }
    routeShowView('postJob');
  }

  function closePostJobView(targetView) {
    routeShowView(targetView || lastViewBeforePostJob || 'dashboard');
  }

  window.openPostJobView = openPostJobView;
  window.closePostJobView = closePostJobView;
  window.scrollPostJobToSection = scrollToJpSection;
  window.refreshPostJobTabs = refreshJpTabDots;

  document.querySelectorAll('#floatingPostBtn, #requestsPostBtn').forEach((btn) => {
    btn?.addEventListener('click', openPostJobView);
  });

  document.getElementById('postJobBackBtn')?.addEventListener('click', () => {
    closePostJobView();
  });

  document.getElementById('matchedViewBackBtn')?.addEventListener('click', () => {
    routeShowView('requests');
  });

  window.addEventListener('click', (e) => {
    if (e.target === editModal) editModal.style.display = 'none';
  });

  document.getElementById('jobRequestForm')?.addEventListener('submit', (e) => {
    if (featureLock.isLocked) {
      e.preventDefault();
      featureLock.showLockToast?.('Post Job');
      return;
    }
    if (window.ClientVerifiedPortal) {
      ClientVerifiedPortal.handleJobSubmit(e);
    }
  });

  // Dashboard trend chart is owned by ClientVerifiedPortal (requests over time).
  // Avoid creating a placeholder Chart here — portal.init → renderAll binds #spendingChart.

  const clientName = (() => {
    try {
      const u = JSON.parse(localStorage.getItem('farmez_user') || '{}');
      const resolved = u.fullName || u.name || u.full_name || 'Client';
      return resolved;
    } catch (e) {
      return 'Client';
    }
  })();

  const firstName = clientName.split(' ')[0];
  const initials = clientName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  document.getElementById('userName').textContent = firstName;
  document.getElementById('welcomeName').textContent = firstName;
  document.getElementById('userAvatar').textContent = initials;

  const userDropdown = document.getElementById('userDropdown');
  const userInfoBtn = document.getElementById('userInfoBtn');
  function closeUserMenu() {
    userDropdown?.classList.remove('open');
    userInfoBtn?.setAttribute('aria-expanded', 'false');
  }
  userInfoBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = userDropdown?.classList.toggle('open');
    userInfoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.getElementById('userMenuProfile')?.addEventListener('click', () => {
    closeUserMenu();
    routeShowView('profile');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#userMenu')) closeUserMenu();
  });
  document.getElementById('viewAllLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Requests');
      return;
    }
    routeShowView('requests');
  });
  document.getElementById('viewMatchedLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (featureLock.isLocked) {
      featureLock.showLockToast?.('Job Postings');
      return;
    }
    routeShowView('requests');
    window.ClientVerifiedPortal?.openLatestMatches?.();
  });
  function logoutClientSession(e) {
    e?.preventDefault();
    if (window.FarmEZSession) {
      FarmEZSession.end('login.html', 'logout');
      return;
    }
    window.location.replace('login.html');
  }
  document.getElementById('userMenuLogout')?.addEventListener('click', logoutClientSession);
  document.getElementById('profileLogoutBtn')?.addEventListener('click', logoutClientSession);
  function mountClientNotificationBell() {
    window.FarmEZNotifications?.mountBell({
      recipientType: 'client',
      getRecipientId: () => {
        try {
          const user = JSON.parse(localStorage.getItem('farmez_user') || '{}');
          if (user.id) return String(user.id);
        } catch (e) { /* ignore */ }
        return window.FarmEZNotifications?.resolveClientRecipient()?.id || null;
      },
      onOpen: (note) => window.ClientVerifiedPortal?.openNotification?.(note),
    });
  }

  loadProfileData(false);
  mountClientNotificationBell();
  window.FarmEZPendingPortal?.init({ role: 'client', isApproved });
  let savedClientView = '';
  try { savedClientView = sessionStorage.getItem('farmez_client_active_view') || ''; } catch (e) { /* ignore */ }
  const openingView = (requestedView && views[requestedView])
    ? requestedView
    : (savedClientView && views[savedClientView] ? savedClientView : 'dashboard');
  let portalBooted = false;
  const startClientPortal = () => {
    if (portalBooted || !window.ClientVerifiedPortal) return false;
    portalBooted = true;
    ClientVerifiedPortal.init()
      .catch((err) => console.error('ClientVerifiedPortal.init error:', err))
      .finally(() => {
        const loader = document.getElementById('pageIdleLoader');
        if (loader) loader.hidden = true;
        routeShowView(openingView);
      });
    return true;
  };

  if (!startClientPortal()) {
    // Self-healing fallback if portal.js ES module finished slightly late or hit a stale SW cache
    window.addEventListener('farmez:client-portal-ready', () => startClientPortal(), { once: true });
    const ver = (window.FarmEZApp && window.FarmEZApp.VERSION) || '20261217s';
    import(`./portal.js?v=${ver}`)
      .then(() => startClientPortal())
      .catch((err) => {
        console.error('ClientVerifiedPortal fallback import failed:', err);
        const loader = document.getElementById('pageIdleLoader');
        if (loader) loader.hidden = true;
        routeShowView(openingView);
        window.FarmEZLoadQueue?.showCloudNotice?.({
          message: 'A cached script was out of date in this browser. Click Retry to clear cache and reload fresh data.',
        });
      });
  }
})();
