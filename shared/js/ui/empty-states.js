/**
 * FarmEZ Design System — Custom SVG Spot Illustrations & Empty-State Renderer
 * Consistent 1.75px rounded-cap strokes in Deep Canopy (#0F4B2B), Harvest Leaf (#1B7B44),
 * Soft Lime (#C8E6B5), and Harvest Gold (#C98512).
 */
(function (global) {
  'use strict';

  const ART = {
    jobs: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="12" y="10" width="40" height="44" rx="8" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2"/>
      <rect x="22" y="6" width="20" height="8" rx="4" fill="#E8F5EC" stroke="#1B7B44" stroke-width="2"/>
      <path d="M21 26h22M21 34h16M21 42h12" stroke="#0F4B2B" stroke-width="2" stroke-linecap="round"/>
      <circle cx="46" cy="44" r="9" fill="#FEF6E4" stroke="#C98512" stroke-width="2"/>
      <path d="M46 40v8M42 44h8" stroke="#C98512" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

    workers: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="24" cy="23" r="8" fill="#E8F5EC" stroke="#1B7B44" stroke-width="2"/>
      <path d="M11 46c0-6.6 5.8-12 13-12s13 5.4 13 12" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2" stroke-linecap="round"/>
      <circle cx="44" cy="26" r="6" fill="#FEF6E4" stroke="#C98512" stroke-width="2"/>
      <path d="M36 46c0-4.8 3.6-8.8 8.2-9.5 4.8-.6 9.3 2.5 9.8 7.3V46" stroke="#C98512" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

    contracts: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M16 10h22l10 10v32a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4Z" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2" stroke-linejoin="round"/>
      <path d="M38 10v10h10" stroke="#1B7B44" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 30h20M20 38h14" stroke="#0F4B2B" stroke-width="2" stroke-linecap="round"/>
      <path d="M21 47c3-4 6 2 9-2s5 2 8-1" stroke="#C98512" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

    messages: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="10" y="14" width="36" height="26" rx="8" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2"/>
      <path d="M18 40l-4 8 10-4" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2" stroke-linejoin="round"/>
      <path d="M18 24h20M18 31h12" stroke="#0F4B2B" stroke-width="2" stroke-linecap="round"/>
      <circle cx="48" cy="18" r="7" fill="#E8F5EC" stroke="#1B7B44" stroke-width="2"/>
      <path d="M45 18l2 2 4-4" stroke="#1B7B44" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,

    search: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="28" cy="28" r="15" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2"/>
      <path d="M39 39l12 12" stroke="#0F4B2B" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M23 28c1.5-3.5 5-5.5 9-5" stroke="#C98512" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

    notifications: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M32 12c-8.8 0-14 6-14 14v10l-4 6h36l-4-6V26c0-8-5.2-14-14-14Z" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2" stroke-linejoin="round"/>
      <path d="M27 46a5 5 0 0 0 10 0" stroke="#0F4B2B" stroke-width="2" stroke-linecap="round"/>
      <circle cx="46" cy="16" r="5" fill="#FEF6E4" stroke="#C98512" stroke-width="2"/>
    </svg>`,

    analytics: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="10" y="12" width="44" height="38" rx="8" fill="#FFFFFF" stroke="#1B7B44" stroke-width="2"/>
      <path d="M18 40V31M27 40V25M36 40V29M45 40V20" stroke="#1B7B44" stroke-width="3" stroke-linecap="round"/>
      <path d="M18 24l9-5 9 4 9-7" stroke="#C98512" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  };

  const DEFAULTS = {
    jobs: {
      title: 'No job postings yet',
      body: 'Post your first farm labor request to get ranked agency matches based on skills, location, and daily rate.',
      ctaLabel: 'Post a job',
    },
    workers: {
      title: 'No assigned workers yet',
      body: 'Once an agency deploys a crew to your farm, you can track attendance, shifts, and progress here.',
    },
    contracts: {
      title: 'No signed agreements yet',
      body: 'After signing face to face with your agency, upload a clear photo or PDF scan to keep records in one place.',
      ctaLabel: 'Upload signed scan',
    },
    messages: {
      title: 'No conversations yet',
      body: 'Select a matched agency on a job posting to coordinate schedules, crew size, and field details.',
    },
    search: {
      title: 'No matching results',
      body: 'Try broadening your search terms or clearing active filters to see more options.',
      ctaLabel: 'Reset filters',
    },
    notifications: {
      title: 'You are all caught up',
      body: 'Updates about agency offers, contract uploads, and worker deployments will appear here.',
    },
    analytics: {
      title: 'Not enough activity yet',
      body: 'Charts and period comparisons will populate automatically as jobs move from posted to completed.',
    },
  };

  function escapeText(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderHtml(options) {
    const opts = options || {};
    const type = ART[opts.type] ? opts.type : 'jobs';
    const def = DEFAULTS[type] || DEFAULTS.jobs;
    const title = opts.title || def.title;
    const body = opts.body || def.body;
    const ctaLabel = opts.ctaLabel !== undefined ? opts.ctaLabel : '';
    const ctaAttr = opts.ctaId ? ` id="${escapeText(opts.ctaId)}"` : '';

    return `
      <div class="fz-empty-state" role="status">
        <div class="fz-empty-art">${ART[type]}</div>
        <h4 class="fz-empty-title">${escapeText(title)}</h4>
        <p class="fz-empty-body">${escapeText(body)}</p>
        ${ctaLabel ? `<div class="fz-empty-actions"><button type="button" class="fz-btn fz-btn-primary is-sm"${ctaAttr}>${escapeText(ctaLabel)}</button></div>` : ''}
      </div>
    `.trim();
  }

  global.FarmEZEmptyState = Object.freeze({
    ART,
    DEFAULTS,
    renderHtml,
  });
})(window);
