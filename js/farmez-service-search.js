/**
 * FarmEZ — Labor service helpers (normalize, aliases, rules-based search).
 * No AI / LLM — exact, normalized, partial, alias, then conservative fuzzy only.
 */
(function (global) {
  'use strict';

  const LT = global.FarmEZLaborTypes || {};

  /** Official name (lowercase) → search aliases */
  const DEFAULT_ALIASES = {
    'harvesting': ['harvest', 'harvest work', 'crop harvest'],
    'planting': ['plant', 'planting work', 'sow', 'sowing'],
    'land preparation': ['land prep', 'soil prep', 'plowing', 'ploughing', 'tilling'],
    'weeding': ['weed', 'weed control'],
    'fertilizing': ['fertilizer', 'fertilisation', 'fertilization'],
    'irrigation support': ['irrigation', 'watering', 'irrigate'],
    'crop maintenance': ['crop care', 'field maintenance'],
    'post-harvest handling': ['post harvest', 'postharvest', 'post-harvest'],
    'loading and hauling': ['loading', 'hauling', 'hauling and loading', 'transport harvest'],
    'pesticide or spraying assistance': [
      'pesticide', 'spray', 'spraying', 'crop spraying', 'pesticide application', 'sprayer',
    ],
    'sugarcane harvesting': ['sugarcane', 'cane harvest', 'cane harvesting', 'sugar cane'],
    'rice planting': ['rice plant', 'paddy planting'],
    'corn planting': ['maize planting', 'corn plant'],
    'livestock handling': ['livestock', 'animal handling', 'livestock care'],
    'animal feeding': ['feeding', 'feed animals'],
    'cleaning livestock areas': ['barn cleaning', 'pen cleaning', 'livestock cleaning'],
    'cattle care': ['cattle', 'cow care', 'cows'],
    'goat / sheep care': ['goat care', 'sheep care', 'goats', 'sheep'],
    'poultry care': ['poultry', 'chicken care', 'chickens'],
    'swine care': ['swine', 'pig care', 'pigs'],
    'dairy assistance': ['dairy', 'dairy work'],
    'milking assistance': ['milking', 'milk'],
    'pasture maintenance': ['pasture', 'grazing'],
    'livestock transport': ['animal transport'],
    'barn / pen maintenance': ['barn maintenance', 'pen maintenance'],
    'seedling preparation': ['seedling', 'seedlings', 'nursery'],
    'processing': ['process', 'crop processing'],
    'logistics': ['logistic', 'farm logistics'],
  };

  function normalizeServiceName(value) {
    return String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function levenshtein(a, b) {
    const s = String(a);
    const t = String(b);
    const m = s.length;
    const n = t.length;
    if (!m) return n;
    if (!n) return m;
    const row = new Array(n + 1);
    for (let j = 0; j <= n; j++) row[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = i - 1;
      row[0] = i;
      for (let j = 1; j <= n; j++) {
        const tmp = row[j];
        const cost = s[i - 1] === t[j - 1] ? 0 : 1;
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
        prev = tmp;
      }
    }
    return row[n];
  }

  function fuzzyAllowed(query, candidate) {
    const q = normalizeServiceName(query);
    const c = normalizeServiceName(candidate);
    if (q.length < 4 || c.length < 4) return false;
    const maxDist = q.length <= 5 ? 1 : 2;
    if (Math.abs(q.length - c.length) > maxDist) return false;
    return levenshtein(q, c) <= maxDist;
  }

  function buildCatalogEntries(services) {
    const list = Array.isArray(services) && services.length
      ? services
      : (LT.ALL_LABOR_TYPES || LT.SKILL_TAGS || []);

    return list.map((item) => {
      if (typeof item === 'string') {
        const name = item;
        const norm = normalizeServiceName(name);
        return {
          id: null,
          name,
          normalized_name: norm,
          aliases: DEFAULT_ALIASES[norm] || [],
          active: true,
        };
      }
      const name = item.name || item.display_name || '';
      const norm = item.normalized_name || normalizeServiceName(name);
      const aliases = Array.isArray(item.aliases) ? item.aliases : (DEFAULT_ALIASES[norm] || []);
      return {
        id: item.id || null,
        name,
        normalized_name: norm,
        aliases: aliases.map((a) => normalizeServiceName(a)).filter(Boolean),
        active: item.active !== false,
      };
    }).filter((e) => e.name && e.active !== false);
  }

  /**
   * Resolve typed text to a registered service (or null if custom).
   * Returns { registered: true, name } or { registered: false, name: trimmed display }.
   */
  function resolveServiceInput(rawInput, catalogEntries) {
    const display = String(rawInput ?? '').trim().replace(/\s+/g, ' ');
    if (!display) return null;
    const q = normalizeServiceName(display);
    const entries = catalogEntries || buildCatalogEntries();

    const exact = entries.find((e) => e.normalized_name === q);
    if (exact) return { registered: true, name: exact.name, entry: exact };

    for (const e of entries) {
      if ((e.aliases || []).some((a) => normalizeServiceName(a) === q)) {
        return { registered: true, name: e.name, entry: e };
      }
    }

    // Confident fuzzy only when unique winner
    const fuzzyHits = entries.filter((e) =>
      fuzzyAllowed(q, e.normalized_name)
      || (e.aliases || []).some((a) => fuzzyAllowed(q, a))
    );
    if (fuzzyHits.length === 1) {
      return { registered: true, name: fuzzyHits[0].name, entry: fuzzyHits[0] };
    }

    return { registered: false, name: display, entry: null };
  }

  /**
   * Ranked suggestions for autocomplete. Empty query → [].
   */
  function searchLaborServices(rawQuery, catalogEntries, limit) {
    const q = normalizeServiceName(rawQuery);
    if (!q) return [];
    const max = limit || 8;
    const entries = catalogEntries || buildCatalogEntries();
    const scored = [];

    entries.forEach((e) => {
      const nameN = e.normalized_name;
      const aliasHit = (e.aliases || []).find((a) => {
        const an = normalizeServiceName(a);
        return an === q || an.includes(q) || q.includes(an);
      });

      let score = 0;
      if (nameN === q) score = 100;
      else if (nameN.startsWith(q)) score = 90;
      else if (nameN.includes(q)) score = 75;
      else if (aliasHit && normalizeServiceName(aliasHit) === q) score = 85;
      else if (aliasHit) score = 65;
      else if (fuzzyAllowed(q, nameN)) score = 40;
      else if ((e.aliases || []).some((a) => fuzzyAllowed(q, a))) score = 35;

      if (score > 0) scored.push({ ...e, score });
    });

    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    // Drop weak fuzzy when stronger matches exist
    const hasStrong = scored.some((s) => s.score >= 65);
    const filtered = hasStrong ? scored.filter((s) => s.score >= 65) : scored.filter((s) => s.score >= 40);
    return filtered.slice(0, max);
  }

  function isDuplicateSelection(name, selected) {
    const n = normalizeServiceName(name);
    return (selected || []).some((s) => normalizeServiceName(s) === n);
  }

  // Attach onto FarmEZLaborTypes if present
  if (LT && typeof LT === 'object') {
    LT.DEFAULT_ALIASES = DEFAULT_ALIASES;
    LT.normalizeServiceName = normalizeServiceName;
    LT.buildCatalogEntries = buildCatalogEntries;
    LT.resolveServiceInput = resolveServiceInput;
    LT.searchLaborServices = searchLaborServices;
    LT.isDuplicateSelection = isDuplicateSelection;
  }

  global.FarmEZServiceSearch = {
    DEFAULT_ALIASES,
    normalizeServiceName,
    buildCatalogEntries,
    resolveServiceInput,
    searchLaborServices,
    isDuplicateSelection,
  };
})(typeof window !== 'undefined' ? window : globalThis);
