/**
 * Pin a place on a street map. Tiles keep loading while the map is dragged.
 * Google Maps is used only when that map actually draws; a failed Google
 * image is never left on screen.
 */
(function (global) {
  'use strict';

  const GOOGLE_KEY = 'AIzaSyC8inUbse5nMJGXCSpWvEO70L4Goy2cFK4';
  const DEFAULT = { lat: 10.6765, lng: 122.9509 };

  function setHidden(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value == null ? '' : String(value);
  }

  function loadGoogle() {
    if (global.__farmezGoogleAuthFailed) return Promise.resolve(false);
    if (global.google && global.google.maps && !global.__farmezGoogleAuthFailed) return Promise.resolve(true);
    if (global.__farmezGoogleMapsPromise) return global.__farmezGoogleMapsPromise;
    global.gm_authFailure = () => { global.__farmezGoogleAuthFailed = true; };
    global.__farmezGoogleMapsPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_KEY}&v=weekly`;
      script.async = true;
      script.onload = () => resolve(!!(global.google && global.google.maps) && !global.__farmezGoogleAuthFailed);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
      setTimeout(() => resolve(!!(global.google && global.google.maps) && !global.__farmezGoogleAuthFailed), 8000);
    });
    return global.__farmezGoogleMapsPromise;
  }

  function nominatimAddress(lat, lng) {
    return fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`)
      .then((res) => res.json())
      .then((data) => data.display_name || '')
      .catch(() => '');
  }

  function reverseGeocode(lat, lng) {
    if (!global.__farmezGoogleAuthFailed && global.google && global.google.maps && global.google.maps.Geocoder) {
      return new Promise((resolve) => {
        new global.google.maps.Geocoder().geocode({ location: { lat, lng } }, (results, status) => {
          if (status === 'OK' && results && results[0]) resolve(results[0].formatted_address);
          else resolve('');
        });
      }).then((address) => address || nominatimAddress(lat, lng));
    }
    return nominatimAddress(lat, lng);
  }

  async function publish(lat, lng, addressInputId, labelId) {
    setHidden('latitude', lat);
    setHidden('longitude', lng);
    const address = await reverseGeocode(lat, lng);
    const exact = address || `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
    if (addressInputId) setHidden(addressInputId, exact);
    const label = document.getElementById(labelId);
    if (label) label.textContent = exact;
    document.getElementById('mapError')?.classList.remove('show');
    return exact;
  }

  function addStreetLayer(map) {
    const streets = global.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      subdomains: 'abc',
      maxZoom: 19,
      updateWhenIdle: false,
      updateWhenZooming: true,
      keepBuffer: 8,
      attribution: '&copy; OpenStreetMap',
    });
    const backup = global.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      updateWhenIdle: false,
      updateWhenZooming: true,
      keepBuffer: 8,
      attribution: '&copy; Esri',
    });
    streets.addTo(map);
    let errors = 0;
    streets.on('tileerror', () => {
      errors += 1;
      if (errors < 3 || !map.hasLayer(streets)) return;
      map.removeLayer(streets);
      if (!map.hasLayer(backup)) backup.addTo(map);
    });
  }

  function mountLeaflet(elementId, addressInputId, labelId, requireUserPin) {
    if (!global.L) return null;
    const host = document.getElementById(elementId);
    if (host && host._leaflet_id) {
      host.replaceChildren();
      host.className = '';
    }
    const map = global.L.map(elementId, { zoomControl: true }).setView([DEFAULT.lat, DEFAULT.lng], 14);
    addStreetLayer(map);
    const refresh = () => map.invalidateSize();
    setTimeout(refresh, 80);
    setTimeout(refresh, 400);
    let marker = null;
    function ensureMarker(lat, lng) {
      if (!marker) {
        marker = global.L.marker([lat, lng], { draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          publish(p.lat, p.lng, addressInputId, labelId);
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
    }
    function move(lat, lng) {
      ensureMarker(lat, lng);
      map.setView([lat, lng], 15);
      publish(lat, lng, addressInputId, labelId);
    }
    map.on('click', (e) => move(e.latlng.lat, e.latlng.lng));
    if (!requireUserPin) {
      ensureMarker(DEFAULT.lat, DEFAULT.lng);
      publish(DEFAULT.lat, DEFAULT.lng, addressInputId, labelId);
    }
    return { setLocation: move, invalidate() { map.invalidateSize(); } };
  }

  function mountGoogle(elementId, addressInputId, labelId, requireUserPin) {
    const el = document.getElementById(elementId);
    const map = new global.google.maps.Map(el, {
      center: DEFAULT,
      zoom: 12,
      mapTypeId: 'roadmap',
      mapTypeControl: true,
      mapTypeControlOptions: {
        style: global.google.maps.MapTypeControlStyle.DROPDOWN_MENU,
        position: global.google.maps.ControlPosition.TOP_RIGHT,
        mapTypeIds: ['roadmap', 'satellite', 'hybrid', 'terrain'],
      },
      streetViewControl: false,
      fullscreenControl: false,
    });
    setTimeout(() => global.google.maps.event.trigger(map, 'resize'), 200);
    const marker = new global.google.maps.Marker({
      position: DEFAULT,
      map: requireUserPin ? null : map,
      draggable: true,
    });
    function move(lat, lng) {
      const pos = { lat, lng };
      marker.setMap(map);
      marker.setPosition(pos);
      map.setCenter(pos);
      map.setZoom(16);
      publish(lat, lng, addressInputId, labelId);
    }
    marker.addListener('dragend', () => {
      const p = marker.getPosition();
      publish(p.lat(), p.lng(), addressInputId, labelId);
    });
    map.addListener('click', (e) => move(e.latLng.lat(), e.latLng.lng()));
    if (!requireUserPin) publish(DEFAULT.lat, DEFAULT.lng, addressInputId, labelId);
    return { setLocation: move, invalidate() { global.google.maps.event.trigger(map, 'resize'); } };
  }

  function googleMapFailed(elementId) {
    if (global.__farmezGoogleAuthFailed) return true;
    const el = document.getElementById(elementId);
    if (!el) return true;
    if (el.querySelector('.gm-err-container, .gm-err-message, img[src*="icon_error"]')) return true;
    return /didn.?t load Google Maps correctly/i.test(el.innerText || '');
  }

  function waitForGoogleError(elementId) {
    return new Promise((resolve) => {
      const start = Date.now();
      const tick = () => {
        if (googleMapFailed(elementId)) {
          resolve(true);
          return;
        }
        if (Date.now() - start > 2500) resolve(false);
        else setTimeout(tick, 200);
      };
      tick();
    });
  }

  function openLeafletPicker(elementId, start, hooks) {
    if (!global.L) return null;
    const el = document.getElementById(elementId);
    if (!el) return null;
    const map = global.L.map(elementId, { zoomControl: true }).setView([start.lat, start.lng], 14);
    addStreetLayer(map);
    const marker = global.L.marker([start.lat, start.lng], { draggable: true }).addTo(map);
    function read() {
      const p = marker.getLatLng();
      return { lat: p.lat, lng: p.lng };
    }
    marker.on('dragend', () => { if (hooks && hooks.onChange) hooks.onChange(read()); });
    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      if (hooks && hooks.onChange) hooks.onChange({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    setTimeout(() => map.invalidateSize(), 200);
    return {
      setLocation(lat, lng, zoom) {
        marker.setLatLng([lat, lng]);
        map.setView([lat, lng], zoom || map.getZoom());
      },
      invalidate() { map.invalidateSize(); },
      getPosition: read,
    };
  }

  function openPicker(elementId, center, hooks) {
    return Promise.resolve(openLeafletPicker(elementId, center || DEFAULT, hooks));
  }

  async function mount(options) {
    const addressInputId = options.addressInputId || 'exactLocation';
    const labelId = options.labelId || 'exactLocationLabel';
    const requireUserPin = !!options.requireUserPin;
    const api = mountLeaflet(options.elementId, addressInputId, labelId, requireUserPin);
    const gps = document.getElementById(options.gpsButtonId || 'gpsBtn');
    if (gps && api && !gps.dataset.farmezGpsBound) {
      gps.dataset.farmezGpsBound = '1';
      gps.addEventListener('click', () => {
        if (!navigator.geolocation) return;
        gps.disabled = true;
        navigator.geolocation.getCurrentPosition((pos) => {
          api.setLocation(pos.coords.latitude, pos.coords.longitude);
          gps.disabled = false;
        }, () => {
          alert('Could not get your location. Pin it on the map.');
          gps.disabled = false;
        }, { enableHighAccuracy: true });
      });
    }
    return api;
  }

  global.FarmEZPlaceMap = { mount, reverseGeocode, openPicker };
})(window);
