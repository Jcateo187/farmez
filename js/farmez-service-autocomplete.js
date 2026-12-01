/**
 * FarmEZ — searchable multi-select labor service autocomplete (rules-based, no AI).
 */
(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function Search() {
    return global.FarmEZServiceSearch || {};
  }

  /**
   * @param {HTMLElement} container
   * @param {object} options
   * @param {string[]} [options.initial]
   * @param {function} [options.onChange]
   */
  function mount(container, options) {
    if (!container) return null;
    const opts = options || {};
    let fixedCatalog = Array.isArray(opts.catalog) ? opts.catalog.map((item) => (
      typeof item === 'string' ? { name: item, group: '' } : { name: item.name, group: item.group || '' }
    )) : null;
    const openOnFocus = !!opts.openOnFocus;
    let allowCustom = opts.allowCustom !== false && !fixedCatalog;
    let selected = Array.isArray(opts.initial) ? [...opts.initial] : [];
    let catalogEntries = fixedCatalog || (Search().buildCatalogEntries
      ? Search().buildCatalogEntries()
      : []);
    let highlightIdx = -1;
    let suggestions = [];

    const workIcons = {
      'Field Burning (Pre-Harvest)': 'fa-fire',
      'Cane Cutting': 'fa-cut',
      'Topping and Detrashening': 'fa-leaf',
      'Bundling': 'fa-boxes',
      'Loading': 'fa-dolly',
      'Harvester Operation': 'fa-cogs',
      'In-field Hauling': 'fa-truck',
      'Transloading': 'fa-exchange-alt',
      'Scrappers / Gleaners': 'fa-user',
      'Stubble Management': 'fa-seedling',
      'Logistics Coordinating': 'fa-route',
    };

    container.innerHTML = `
      <div class="svc-autocomplete" role="group" aria-label="${escapeHtml(opts.label || 'Labor services')}">
        <div class="svc-chips"></div>
        <div class="svc-input-wrap">
          <span class="svc-trigger-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          <input type="text" class="svc-search-input"
            placeholder="${escapeHtml(opts.placeholder || 'Search labor service...')}" autocomplete="off" aria-autocomplete="list"
            aria-expanded="false">
          <ul class="svc-suggestions" role="listbox" hidden></ul>
        </div>
      </div>
    `;

    const chipsEl = container.querySelector('.svc-chips');
    const inputEl = container.querySelector('.svc-search-input');
    const listEl = container.querySelector('.svc-suggestions');

    function notify() {
      if (typeof opts.onChange === 'function') opts.onChange([...selected]);
    }

    function renderChips() {
      if (!selected.length) {
        chipsEl.innerHTML = '';
        chipsEl.hidden = true;
        return;
      }
      chipsEl.hidden = false;
      chipsEl.innerHTML = selected.map((name) => `
        <span class="svc-chip">
          ${escapeHtml(name)}
          <button type="button" class="svc-chip-remove" data-svc="${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)}">&times;</button>
        </span>
      `).join('');
    }

    function hideSuggestions() {
      suggestions = [];
      highlightIdx = -1;
      listEl.hidden = true;
      listEl.innerHTML = '';
      inputEl.setAttribute('aria-expanded', 'false');
    }

    function placeSuggestions() {
      const rect = inputEl.getBoundingClientRect();
      const gap = 8;
      const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
      const openUp = spaceBelow < 200 && rect.top > spaceBelow;
      const room = Math.max(180, Math.min(420, openUp ? rect.top - gap - 12 : spaceBelow));
      listEl.style.left = `${Math.round(rect.left)}px`;
      listEl.style.width = `${Math.round(rect.width)}px`;
      listEl.style.maxHeight = `${Math.round(room)}px`;
      if (openUp) {
        listEl.style.top = 'auto';
        listEl.style.bottom = `${Math.round(window.innerHeight - rect.top + gap)}px`;
      } else {
        listEl.style.bottom = 'auto';
        listEl.style.top = `${Math.round(rect.bottom + gap)}px`;
      }
    }

    function showSuggestions(items) {
      suggestions = items || [];
      highlightIdx = -1;
      if (!suggestions.length) {
        hideSuggestions();
        return;
      }
      listEl.hidden = false;
      inputEl.setAttribute('aria-expanded', 'true');
      highlightIdx = -1;
      placeSuggestions();
      let lastGroup = '';
      listEl.innerHTML = suggestions.map((s, i) => {
        const group = s.group && s.group !== lastGroup
          ? `<li class="svc-suggestion-group" role="presentation">${escapeHtml(s.group)}</li>`
          : '';
        if (s.group) lastGroup = s.group;
        const icon = workIcons[s.name] || 'fa-briefcase';
        return `${group}<li role="option" class="svc-suggestion${i === highlightIdx ? ' active' : ''}" data-idx="${i}"
          aria-selected="${i === highlightIdx ? 'true' : 'false'}">
          <span class="svc-suggestion-icon" aria-hidden="true"><i class="fas ${icon}"></i></span>
          <span class="svc-suggestion-label">${escapeHtml(s.name)}</span>
          <i class="fas fa-chevron-right svc-suggestion-go" aria-hidden="true"></i>
        </li>`;
      }).join('');
    }

    function paintHighlight() {
      listEl.querySelectorAll('.svc-suggestion').forEach((li, i) => {
        li.classList.toggle('active', i === highlightIdx);
        li.setAttribute('aria-selected', i === highlightIdx ? 'true' : 'false');
      });
    }

    function addService(name) {
      const S = Search();
      const typed = String(name || '').trim();
      const known = fixedCatalog
        ? fixedCatalog.find((item) => item.name.toLowerCase() === typed.toLowerCase())
        : null;
      const resolved = known
        ? { name: known.name }
        : (fixedCatalog
          ? (allowCustom && typed ? { name: typed } : null)
          : (S.resolveServiceInput
            ? S.resolveServiceInput(name, catalogEntries)
            : { name: typed, registered: false }));
      if (!resolved || !resolved.name) return false;
      if (S.isDuplicateSelection && S.isDuplicateSelection(resolved.name, selected)) {
        inputEl.value = '';
        hideSuggestions();
        return false;
      }
      if (selected.some((s) => (S.normalizeServiceName || ((x) => x))(s) === (S.normalizeServiceName || ((x) => x))(resolved.name))) {
        inputEl.value = '';
        hideSuggestions();
        return false;
      }
      selected.push(resolved.name);
      inputEl.value = '';
      hideSuggestions();
      renderChips();
      notify();
      return true;
    }

    function removeService(name) {
      const S = Search();
      const n = (S.normalizeServiceName || ((x) => String(x).toLowerCase()))(name);
      selected = selected.filter((s) => (S.normalizeServiceName || ((x) => String(x).toLowerCase()))(s) !== n);
      renderChips();
      notify();
    }

    function refreshSuggestions() {
      const q = String(inputEl.value || '').trim().toLowerCase();
      if (fixedCatalog) {
        showSuggestions(fixedCatalog.filter((item) => {
          if (selected.some((skill) => skill.toLowerCase() === item.name.toLowerCase())) return false;
          return !q || item.name.toLowerCase().includes(q);
        }));
        return;
      }
      if (!q) {
        hideSuggestions();
        return;
      }
      const S = Search();
      const results = S.searchLaborServices
        ? S.searchLaborServices(inputEl.value, catalogEntries, 8)
        : [];
      showSuggestions(results);
    }

    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.svc-chip-remove');
      if (!btn) return;
      e.preventDefault();
      removeService(btn.getAttribute('data-svc'));
    });

    inputEl.addEventListener('input', () => {
      refreshSuggestions();
    });

    inputEl.addEventListener('focus', () => {
      if (openOnFocus) refreshSuggestions();
    });

    inputEl.addEventListener('click', () => {
      if (openOnFocus) refreshSuggestions();
    });

    window.addEventListener('scroll', () => {
      if (!listEl.hidden) placeSuggestions();
    }, true);
    window.addEventListener('resize', () => {
      if (!listEl.hidden) placeSuggestions();
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        if (listEl.hidden || !suggestions.length) return;
        e.preventDefault();
        highlightIdx = Math.min(suggestions.length - 1, highlightIdx + 1);
        paintHighlight();
        return;
      }
      if (e.key === 'ArrowUp') {
        if (listEl.hidden || !suggestions.length) return;
        e.preventDefault();
        highlightIdx = Math.max(0, highlightIdx - 1);
        paintHighlight();
        return;
      }
      if (e.key === 'Escape') {
        hideSuggestions();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault(); // never submit the Post Job form
        e.stopPropagation();
        if (!listEl.hidden && highlightIdx >= 0 && suggestions[highlightIdx]) {
          addService(suggestions[highlightIdx].name);
        } else if (allowCustom && inputEl.value.trim()) {
          addService(inputEl.value);
        }
        return;
      }
      if (e.key === 'Backspace' && !inputEl.value && selected.length) {
        removeService(selected[selected.length - 1]);
      }
    });

    listEl.addEventListener('mousedown', (e) => {
      // mousedown so selection happens before blur
      const li = e.target.closest('.svc-suggestion');
      if (!li) return;
      e.preventDefault();
      const idx = parseInt(li.dataset.idx, 10);
      if (suggestions[idx]) addService(suggestions[idx].name);
    });

    inputEl.addEventListener('blur', () => {
      setTimeout(() => hideSuggestions(), 150);
    });

    async function loadCatalog() {
      if (fixedCatalog) return;
      try {
        if (global.farmezAPI?.getLaborServices) {
          const remote = await global.farmezAPI.getLaborServices();
          if (Array.isArray(remote) && remote.length) {
            catalogEntries = Search().buildCatalogEntries
              ? Search().buildCatalogEntries(remote)
              : remote;
            return;
          }
        }
      } catch (err) {
        console.warn('Labor service catalog load failed; using built-in list', err);
      }
      catalogEntries = Search().buildCatalogEntries
        ? Search().buildCatalogEntries()
        : [];
    }

    renderChips();
    loadCatalog();

    return {
      getSelected: () => [...selected],
      setSelected: (list) => {
        selected = Array.isArray(list) ? [...list] : [];
        renderChips();
        notify();
      },
      setCatalog: (list, options) => {
        const next = Array.isArray(list) ? list.map((item) => (
          typeof item === 'string' ? { name: item, group: '' } : { name: item.name, group: item.group || '' }
        )) : null;
        fixedCatalog = next;
        catalogEntries = next || catalogEntries;
        allowCustom = options && Object.prototype.hasOwnProperty.call(options, 'allowCustom')
          ? !!options.allowCustom
          : (!!next ? false : allowCustom);
        hideSuggestions();
        renderChips();
      },
      clear: () => {
        selected = [];
        inputEl.value = '';
        hideSuggestions();
        renderChips();
        notify();
      },
      reloadCatalog: loadCatalog,
    };
  }

  global.FarmEZServiceAutocomplete = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
