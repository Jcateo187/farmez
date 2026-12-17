/**
 * FarmEZ — Row & Column Grid-Based Panel Skeleton Utility
 * Renders frosted-glass row/column grids, card grids, and STI eLMS-style
 * independent per-panel loaders while cloud streams resolve.
 */
(function (global) {
  'use strict';

  const WIDTHS = ['w-lg', 'w-md', 'w-xl', 'w-sm', 'w-md', 'w-lg', 'w-sm', 'w-xs'];

  function kpiHtml(variant) {
    const cls = variant === 'badge'
      ? 'fz-skel-badge'
      : (variant === 'inline' ? 'fz-skel-inline-num' : 'fz-skel-kpi');
    return `<span class="fz-skel ${cls}" aria-busy="true" aria-label="Loading"></span>`;
  }

  /**
   * Column-aligned table skeleton rows (matches exact table column count).
   * Column 0 renders a 2-line title+meta stack; status/action columns render pills/buttons.
   */
  function tableRowsHtml(colCount, rowCount) {
    const cols = Math.max(1, Number(colCount) || 4);
    const rows = Math.max(1, Number(rowCount) || 4);
    const out = [];
    for (let r = 0; r < rows; r += 1) {
      const cells = [];
      for (let c = 0; c < cols; c += 1) {
        if (c === 0) {
          const w1 = r % 2 === 0 ? 'w-lg' : 'w-md';
          const w2 = r % 2 === 0 ? 'w-sm' : 'w-xs';
          cells.push(
            '<td><div class="fz-skel-cell-stack">' +
              `<span class="fz-skel fz-skel-line ${w1}"></span>` +
              `<span class="fz-skel fz-skel-line h-sm ${w2}"></span>` +
            '</div></td>'
          );
        } else if (c === cols - 1 && cols >= 4) {
          cells.push('<td><span class="fz-skel fz-skel-btn"></span></td>');
        } else if ((c === cols - 2 && cols >= 5) || (c === cols - 1 && cols === 3)) {
          cells.push('<td><span class="fz-skel fz-skel-pill"></span></td>');
        } else {
          const w = WIDTHS[(r * 3 + c) % WIDTHS.length];
          cells.push(`<td><span class="fz-skel fz-skel-line ${w}"></span></td>`);
        }
      }
      out.push(`<tr class="fz-skel-row" aria-busy="true">${cells.join('')}</tr>`);
    }
    return out.join('');
  }

  /** Compact list skeleton (Activity, Rail To-Do, Announcements) */
  function listItemsHtml(count, tagName) {
    const n = Math.max(1, Number(count) || 4);
    const tag = tagName === 'div' ? 'div' : 'li';
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const w1 = i % 2 === 0 ? 'w-lg' : 'w-md';
      const w2 = i % 2 === 0 ? 'w-sm' : 'w-xs';
      out.push(
        `<${tag} class="fz-skel-list-item" aria-busy="true">` +
          '<span class="fz-skel fz-skel-avatar"></span>' +
          '<div class="fz-skel-list-body">' +
            `<span class="fz-skel fz-skel-line ${w1}"></span>` +
            `<span class="fz-skel fz-skel-line h-sm ${w2}"></span>` +
          '</div>' +
        `</${tag}>`
      );
    }
    return out.join('');
  }

  /** Multi-column CSS Grid of card skeletons (cols: 2 | 3 | 4) */
  function gridCardsHtml(cols, count, withThumb) {
    const c = Math.min(4, Math.max(1, Number(cols) || 3));
    const n = Math.max(1, Number(count) || c);
    const items = [];
    for (let i = 0; i < n; i += 1) {
      items.push(
        '<div class="fz-skel-card" aria-busy="true">' +
          (withThumb ? '<span class="fz-skel fz-skel-thumb"></span>' : '') +
          '<div class="fz-skel-card-head">' +
            `<span class="fz-skel fz-skel-line h-lg ${i % 2 === 0 ? 'w-md' : 'w-lg'}"></span>` +
            '<span class="fz-skel fz-skel-pill"></span>' +
          '</div>' +
          '<span class="fz-skel fz-skel-line w-lg"></span>' +
          '<span class="fz-skel fz-skel-line h-sm w-sm"></span>' +
          '<span class="fz-skel fz-skel-bar"></span>' +
          '<div class="fz-skel-card-meta">' +
            '<span class="fz-skel fz-skel-pill"></span>' +
            '<span class="fz-skel fz-skel-btn"></span>' +
          '</div>' +
        '</div>'
      );
    }
    return `<div class="fz-skel-grid cols-${c}" aria-busy="true">${items.join('')}</div>`;
  }

  function cardsHtml(count) {
    return gridCardsHtml(2, count || 4, false);
  }

  /** STI eLMS-style centered frosted arc-spinner for compact rail panels */
  function panelRingHtml(label, small) {
    return (
      '<div class="fz-panel-ring-overlay" aria-busy="true">' +
        `<span class="fz-elms-ring${small ? ' is-sm' : ''}" aria-hidden="true"></span>` +
        (label ? `<span>${label}</span>` : '') +
      '</div>'
    );
  }

  function setPanelLoading(elOrId, loading) {
    const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!el) return;
    el.classList.toggle('is-panel-loading', Boolean(loading));
    if (loading) el.setAttribute('aria-busy', 'true');
    else el.removeAttribute('aria-busy');
  }

  function setKpiLoading(ids, variant) {
    (ids || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = kpiHtml(variant);
        el.setAttribute('aria-busy', 'true');
      }
    });
  }

  function setValue(id, value) {
    const el = document.getElementById(id);
    if (!el) return;
    const wasSkeleton = el.getAttribute('aria-busy') === 'true' || !!el.querySelector('.fz-skel');
    el.textContent = value;
    el.removeAttribute('aria-busy');
    if (wasSkeleton) {
      el.classList.remove('fz-loaded-fade');
      void el.offsetWidth;
      el.classList.add('fz-loaded-fade');
    }
  }

  global.FarmEZSkeleton = Object.freeze({
    kpiHtml,
    tableRowsHtml,
    listItemsHtml,
    gridCardsHtml,
    cardsHtml,
    panelRingHtml,
    setPanelLoading,
    setValue,
    setKpiLoading,
  });
})(typeof window !== 'undefined' ? window : globalThis);
