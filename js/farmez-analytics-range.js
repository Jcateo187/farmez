/**
 * Shared date-range helpers for Client and Agency descriptive analytics.
 */
(function (global) {
  'use strict';

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function toYmd(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function endOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  }

  function parseIso(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function resolveRange(preset, fromStr, toStr) {
    const today = startOfDay(new Date());
    let from = today;
    let to = endOfDay(new Date());
    const p = preset || 'month';

    if (p === '7d') {
      from = new Date(today);
      from.setDate(from.getDate() - 6);
    } else if (p === 'month') {
      from = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (p === '6m') {
      from = new Date(today.getFullYear(), today.getMonth() - 5, 1);
    } else if (p === '12m') {
      from = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    } else if (p === '24m') {
      from = new Date(today.getFullYear(), today.getMonth() - 23, 1);
    } else if (p === 'year') {
      from = new Date(today.getFullYear(), 0, 1);
    } else if (p === 'all') {
      from = new Date(2000, 0, 1);
    } else if (p === 'custom') {
      from = fromStr ? startOfDay(new Date(fromStr)) : new Date(2000, 0, 1);
      to = toStr ? endOfDay(new Date(toStr)) : endOfDay(new Date());
    }

    if (Number.isNaN(from.getTime())) from = new Date(2000, 0, 1);
    if (Number.isNaN(to.getTime())) to = endOfDay(new Date());
    if (from > to) {
      const tmp = from;
      from = startOfDay(to);
      to = endOfDay(tmp);
    }
    return { from: from.getTime(), to: to.getTime(), fromYmd: toYmd(from), toYmd: toYmd(to), preset: p };
  }

  function previousRange(range) {
    const span = Math.max(1, range.to - range.from);
    const to = range.from - 1;
    const from = to - span;
    return { from, to };
  }

  function inRange(iso, range) {
    const d = parseIso(iso);
    if (!d) return false;
    const t = d.getTime();
    return t >= range.from && t <= range.to;
  }

  function percentDelta(current, previous) {
    if (previous === 0) return current === 0 ? 'No change vs prior period' : 'New vs prior period';
    const diff = current - previous;
    const pct = Math.round((diff / previous) * 100);
    const sign = pct > 0 ? '+' : '';
    return sign + pct + '% vs prior period';
  }

  global.FarmEZAnalyticsRange = {
    resolveRange,
    previousRange,
    inRange,
    percentDelta,
    parseIso,
  };
})(window);
