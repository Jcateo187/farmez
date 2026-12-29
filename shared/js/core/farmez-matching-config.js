/**
 * FarmEZ — shared rule-based matching config (not AI / not ML).
 *
 * Weights must sum to 1.00. Each factor is scored 0–1, then weighted into 0–100%.
 *
 * Agency ratings ARE a matching criterion:
 *   weight = 15% (DEFAULT_WEIGHTS.rating)
 *   factor = (average client stars / 5)  →  5★ = 100% of the rating factor
 *
 * REVIEW DEFAULT — client customization of matching conditions:
 *   ALLOW_CLIENT_CUSTOM_WEIGHTS = false
 *   Clients use platform defaults. Do not expose weight sliders until product
 *   explicitly opts in by setting this flag true.
 */
(function (global) {
  'use strict';

  const DEFAULT_WEIGHTS = Object.freeze({
    skillMatch: 0.30,         // 30%
    locationProximity: 0.20,  // 20%
    workerCapacity: 0.15,     // 15%
    rateMatch: 0.10,          // 10%
    experience: 0.10,         // 10%
    rating: 0.15,             // 15% — agency client ratings (explicit)
  });

  const WEIGHT_LABELS = Object.freeze({
    skillMatch: 'Skills',
    locationProximity: 'Location',
    workerCapacity: 'Worker capacity',
    rateMatch: 'Daily rate',
    experience: 'Worker experience',
    rating: 'Agency ratings',
  });

  /** How many closest matches to return for a job request. */
  const TOP_N = 10;

  /** Acceptable match floor (percent). Below this is still ranked as a soft fallback. */
  const MATCH_MIN = 50;
  const MATCH_STRONG = 75;

  /**
   * Clients can optionally customize matching priority weights (auto-normalized to 100%)
   * or reset back to the platform's standardized defaults (30/20/15/10/10/15).
   */
  const ALLOW_CLIENT_CUSTOM_WEIGHTS = true;

  const STORAGE_KEY = 'farmez_client_match_weights';

  function clampWeight(value, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return fallback;
    return n;
  }

  function normalizeWeights(raw) {
    const base = { ...DEFAULT_WEIGHTS, ...(raw || {}) };
    const keys = Object.keys(DEFAULT_WEIGHTS);
    const cleaned = {};
    let sum = 0;
    keys.forEach((key) => {
      cleaned[key] = clampWeight(base[key], DEFAULT_WEIGHTS[key]);
      sum += cleaned[key];
    });
    if (sum <= 0) return { ...DEFAULT_WEIGHTS };
    keys.forEach((key) => {
      cleaned[key] = cleaned[key] / sum;
    });
    return cleaned;
  }

  function saveClientWeights(raw) {
    const normalized = normalizeWeights(raw);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (e) { /* ignore quota */ }
    return normalized;
  }

  function resetClientWeights() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* ignore */ }
    return { ...DEFAULT_WEIGHTS };
  }

  function readClientWeightOverrides() {
    if (!ALLOW_CLIENT_CUSTOM_WEIGHTS) return null;
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return null;
      return normalizeWeights(raw);
    } catch (e) {
      return null;
    }
  }

  function getActiveWeights() {
    return readClientWeightOverrides() || { ...DEFAULT_WEIGHTS };
  }

  function weightPercent(key, weights) {
    const w = (weights || getActiveWeights())[key];
    return Math.round((Number(w) || 0) * 100);
  }

  function weightsSummary(weights) {
    const active = weights || getActiveWeights();
    return Object.keys(DEFAULT_WEIGHTS)
      .map((key) => `${WEIGHT_LABELS[key] || key} ${weightPercent(key, active)}%`)
      .join(' · ');
  }

  function matchGate(scorePercent) {
    const n = Math.round(Number(scorePercent) || 0);
    if (n >= MATCH_STRONG) return { ok: true, label: 'Strong match', soft: false };
    if (n >= MATCH_MIN) return { ok: true, label: 'Acceptable match', soft: false };
    return { ok: false, label: 'Below threshold', soft: true };
  }

  global.FarmEZMatchingConfig = {
    DEFAULT_WEIGHTS,
    WEIGHT_LABELS,
    TOP_N,
    MATCH_MIN,
    MATCH_STRONG,
    ALLOW_CLIENT_CUSTOM_WEIGHTS,
    STORAGE_KEY,
    normalizeWeights,
    saveClientWeights,
    resetClientWeights,
    getActiveWeights,
    weightPercent,
    weightsSummary,
    matchGate,
  };
})(typeof window !== 'undefined' ? window : globalThis);
