/**
 * FarmEZ shared labor / skill catalog
 * Used by registration, job posting, worker profiling, and matching.
 */
(function (global) {
  'use strict';

  const CROP_LABOR = [
    'Tilling',
    'Plowing',
    'Soil evaluation',
    'Fertilizer application',
    'Land Preparation',
    'Planting',
    'Rice Planting',
    'Corn Planting',
    'Weeding',
    'Fertilizing',
    'Irrigation Support',
    'Seedling Preparation',
    'Crop Maintenance',
    'Cropping',
    'Harvesting',
    'Sugarcane Harvesting',
    'Field Burning (Pre-Harvest)',
    'Cane Cutting',
    'Topping and Detrashening',
    'Bundling',
    'Loading',
    'Harvester Operation',
    'In-field Hauling',
    'Transloading',
    'Pest and disease management',
    'Pesticide or Spraying Assistance',
    'Post-Harvest Handling',
    'Loading and Hauling',
    'Scrappers / Gleaners',
    'Stubble Management',
    'Processing',
    'Logistics',
    'Logistics Coordinating',
  ];

  const LIVESTOCK_LABOR = [
    'Cattle support',
    'Sheep herding',
    'Goat / Sheep Care',
    'Breeding',
    'Animal health monitoring',
    'Herd Health Monitoring',
    'Livestock Handling',
    'Animal Feeding',
    'Cattle Care',
    'Poultry Care',
    'Swine Care',
    'Dairy Assistance',
    'Milking Assistance',
    'Cleaning Livestock Areas',
    'Pasture Maintenance',
    'Livestock Transport',
    'Barn / Pen Maintenance',
  ];

  const ALL_LABOR_TYPES = [...CROP_LABOR, ...LIVESTOCK_LABOR];

  const SKILL_GROUPS = [
    {
      label: 'Crop and soil',
      options: [
        'Tilling',
        'Plowing',
        'Soil evaluation',
        'Fertilizer application',
        'Land Preparation',
        'Planting',
        'Rice Planting',
        'Corn Planting',
        'Weeding',
        'Fertilizing',
        'Irrigation Support',
        'Seedling Preparation',
        'Crop Maintenance',
        'Cropping',
      ],
    },
    {
      label: 'Harvest',
      options: [
        'Harvesting',
        'Sugarcane Harvesting',
        'Field Burning (Pre-Harvest)',
        'Cane Cutting',
        'Topping and Detrashening',
        'Bundling',
        'Loading',
        'Harvester Operation',
        'In-field Hauling',
        'Transloading',
      ],
    },
    {
      label: 'Animal husbandry',
      options: [
        'Cattle support',
        'Sheep herding',
        'Goat / Sheep Care',
        'Breeding',
        'Animal health monitoring',
        'Herd Health Monitoring',
        'Livestock Handling',
        'Animal Feeding',
        'Cattle Care',
        'Poultry Care',
        'Swine Care',
        'Dairy Assistance',
        'Milking Assistance',
        'Cleaning Livestock Areas',
        'Pasture Maintenance',
        'Livestock Transport',
        'Barn / Pen Maintenance',
      ],
    },
    {
      label: 'Pest and disease',
      options: [
        'Pest and disease management',
        'Pesticide or Spraying Assistance',
      ],
    },
    {
      label: 'Post-harvest and logistics',
      options: [
        'Post-Harvest Handling',
        'Loading and Hauling',
        'Scrappers / Gleaners',
        'Stubble Management',
        'Processing',
        'Logistics',
        'Logistics Coordinating',
      ],
    },
  ];

  const WORK_TYPE_GROUPS = [
    {
      label: 'Type of work',
      options: [
        'Crop and soil management',
        'Harvest operations',
        'Animal husbandry',
        'Pest and disease management',
        'Post-harvest and logistics',
      ],
    },
  ];

  const WORK_TYPE_OPTIONS = WORK_TYPE_GROUPS.flatMap((group) => group.options);

  /** Maps client "type of work" options → SKILL_GROUPS labels for UI filtering. */
  const WORK_TYPE_SKILL_GROUP = {
    'Crop and soil management': 'Crop and soil',
    'Harvest operations': 'Harvest',
    'Animal husbandry': 'Animal husbandry',
    'Pest and disease management': 'Pest and disease',
    'Post-harvest and logistics': 'Post-harvest and logistics',
  };

  function skillGroupsForWorkType(workType) {
    const label = WORK_TYPE_SKILL_GROUP[String(workType || '').trim()];
    if (!label) return SKILL_GROUPS.slice();
    const matched = SKILL_GROUPS.filter((group) => group.label === label);
    return matched.length ? matched : SKILL_GROUPS.slice();
  }

  function skillsForWorkType(workType) {
    return skillGroupsForWorkType(workType).flatMap((group) => group.options || []);
  }

  function workTypeOptionsHtml(selected) {
    const chosen = new Set(selected || []);
    const groups = WORK_TYPE_GROUPS.map((group) => {
      const options = group.options.map((name) => {
        const hide = chosen.has(name) ? ' hidden disabled' : '';
        return `<option value="${name}"${hide}>${name}</option>`;
      }).join('');
      return `<optgroup label="${group.label}">${options}</optgroup>`;
    }).join('');
    return `<option value="">Select a type of work</option>${groups}`;
  }

  /** Agency registration / service profile tags */
  const AGENCY_JOB_TYPES = [
    'Harvesting',
    'Processing',
    'Irrigation',
    'Logistics',
    'Planting',
    'Land Preparation',
    'Post-Harvest Handling',
    'Livestock Handling',
    'Animal Feeding',
    'Cleaning Livestock Areas',
    'Cattle Care',
    'Poultry Care',
    'Dairy Assistance',
    'Pasture Maintenance',
  ];

  const FARM_CATEGORIES = [
    'Grain Crops',
    'Sugar Crops',
    'Vegetables',
    'Fruits',
    'Livestock',
    'Poultry',
    'Dairy',
    'Mixed Agriculture',
    'General Agriculture',
  ];

  /**
   * Simple profiling helper: classify a skill list for UI badges.
   */
  function profileLaborSkills(skills) {
    const list = (skills || []).map((s) => String(s));
    const crop = list.filter((s) => CROP_LABOR.includes(s));
    const livestock = list.filter((s) => LIVESTOCK_LABOR.includes(s));
    let focus = 'General';
    if (livestock.length && !crop.length) focus = 'Livestock';
    else if (crop.length && !livestock.length) focus = 'Crops';
    else if (crop.length && livestock.length) focus = 'Mixed (Crops + Livestock)';
    return { crop, livestock, focus, total: list.length };
  }

  function renderJobTypeCheckboxes(container, selected) {
    renderJobTypePicker(container, selected);
  }

  /**
   * Neat multi-select: dropdown to add jobs + removable chips.
   * Selected values live in hidden inputs.job-type-value
   */
  function renderJobTypePicker(container, selected) {
    if (!container) return;
    const selectedList = Array.isArray(selected) ? [...selected] : [];

    container.classList.add('job-type-picker');
    container.innerHTML = `
      <div class="job-picker-chips" id="jobPickerChips"></div>
      <div class="job-picker-add">
        <select id="jobPickerSelect" aria-label="Job type">
          <option value="">Select</option>
          ${AGENCY_JOB_TYPES.map((job) => `<option value="${job}">${job}</option>`).join('')}
        </select>
      </div>
      <p class="job-picker-hint">Choose a job type. A button appears only after you select one.</p>
    `;

    const chipsEl = container.querySelector('#jobPickerChips');
    const selectEl = container.querySelector('#jobPickerSelect');
    function syncSelectOptions() {
      Array.from(selectEl.options).forEach((opt) => {
        if (!opt.value) return;
        opt.disabled = selectedList.includes(opt.value);
        opt.hidden = selectedList.includes(opt.value);
      });
      selectEl.value = '';
    }

    function renderChips() {
      if (!selectedList.length) {
        chipsEl.innerHTML = '';
        chipsEl.hidden = true;
      } else {
        chipsEl.hidden = false;
        chipsEl.innerHTML = selectedList.map((job) => `
          <span class="job-chip">
            ${job}
            <button type="button" class="job-chip-remove" data-job="${job}" aria-label="Remove ${job}">&times;</button>
            <input type="hidden" class="job-type-value" value="${job}">
          </span>
        `).join('');
      }
      syncSelectOptions();
    }

    function addJob(job) {
      if (!job || selectedList.includes(job)) return;
      selectedList.push(job);
      renderChips();
    }

    function removeJob(job) {
      const idx = selectedList.indexOf(job);
      if (idx >= 0) selectedList.splice(idx, 1);
      renderChips();
    }

    selectEl.addEventListener('change', () => {
      if (selectEl.value) addJob(selectEl.value);
    });
    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.job-chip-remove');
      if (!btn) return;
      removeJob(btn.dataset.job);
    });

    renderChips();
  }

  function getSelectedJobTypes(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll('.job-type-value')).map((el) => el.value);
  }

  /** Older labor tags and the harvest-role list name the same work differently. */
  const SKILL_EQUIV = {
    'cane cutting': ['sugarcane harvesting', 'harvesting', 'cane harvest', 'cane harvesting'],
    'field burning pre harvest': ['sugarcane harvesting', 'harvesting'],
    'topping and detrashening': ['sugarcane harvesting', 'harvesting'],
    'bundling': ['post harvest handling', 'harvesting'],
    'loading': ['loading and hauling'],
    'harvester operation': ['sugarcane harvesting', 'harvesting'],
    'in field hauling': ['loading and hauling', 'logistics'],
    'transloading': ['loading and hauling', 'logistics'],
    'scrappers gleaners': ['harvesting', 'sugarcane harvesting'],
    'stubble management': ['crop maintenance', 'land preparation'],
    'logistics coordinating': ['logistics'],
    'sugarcane harvesting': ['cane cutting', 'harvesting', 'cane harvest', 'cane harvesting'],
    'harvesting': ['cane cutting', 'sugarcane harvesting'],
    'loading and hauling': ['loading', 'in field hauling'],
    'planting': ['rice planting', 'corn planting'],
    'rice planting': ['planting'],
    'corn planting': ['planting'],
    'irrigation': ['irrigation support'],
    'irrigation support': ['irrigation'],
    'post harvest handling': ['bundling'],
    'crop maintenance': ['stubble management'],
    'land preparation': ['stubble management'],
    'logistics': ['logistics coordinating', 'in field hauling'],
    'crop and soil management': ['tilling', 'plowing', 'soil evaluation', 'fertilizer application', 'land preparation', 'planting', 'fertilizing', 'weeding', 'irrigation support', 'crop maintenance'],
    'tilling': ['land preparation', 'plowing'],
    'plowing': ['land preparation', 'tilling'],
    'soil evaluation': ['land preparation'],
    'fertilizer application': ['fertilizing'],
    'fertilizing': ['fertilizer application'],
    'harvest operations': ['harvesting', 'sugarcane harvesting', 'cane cutting', 'loading', 'harvester operation'],
    'animal husbandry': ['cattle support', 'cattle care', 'sheep herding', 'goat sheep care', 'breeding', 'animal health monitoring', 'herd health monitoring', 'livestock handling', 'animal feeding', 'poultry care', 'swine care', 'dairy assistance', 'milking assistance'],
    'cattle support': ['cattle care'],
    'cattle care': ['cattle support'],
    'sheep herding': ['goat sheep care'],
    'goat sheep care': ['sheep herding'],
    'animal health monitoring': ['herd health monitoring'],
    'herd health monitoring': ['animal health monitoring'],
    'pest and disease management': ['pesticide or spraying assistance'],
    'pesticide or spraying assistance': ['pest and disease management'],
    'post harvest and logistics': ['post harvest handling', 'loading and hauling', 'processing', 'logistics', 'logistics coordinating'],
  };

  function skillLabel(value) {
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (typeof value === 'object') {
      return skillLabel(value.name || value.label || value.skill || value.value || value.display_name || '');
    }
    return '';
  }

  function skillList(value) {
    if (value == null || value === '') return [];
    if (Array.isArray(value)) return value.flatMap(skillList);
    const text = skillLabel(value).trim();
    if (!text) return [];
    if (/[;,]/.test(text) && !/scrappers\s*\/\s*gleaners|goat\s*\/\s*sheep/i.test(text)) {
      return text.split(/[;,]/).map((part) => part.trim()).filter(Boolean);
    }
    return [text];
  }

  function skillKey(value) {
    return skillLabel(value)
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function expandSkillKeys(value) {
    const keys = new Set();
    skillList(value).forEach((item) => {
      const key = skillKey(item);
      if (!key) return;
      keys.add(key);
      (SKILL_EQUIV[key] || []).forEach((alt) => keys.add(alt));
    });
    return keys;
  }

  /** True when the worker already covers at least one skill the client asked for. */
  function skillsOverlap(workerSkills, requestSkills) {
    const needed = expandSkillKeys(requestSkills);
    if (!needed.size) return true;
    const have = expandSkillKeys(workerSkills);
    if (!have.size) return false;
    for (const skill of needed) {
      if (have.has(skill)) return true;
      for (const own of have) {
        if (own.length >= 4 && skill.length >= 4 && (own.includes(skill) || skill.includes(own))) return true;
      }
    }
    return false;
  }

  global.FarmEZLaborTypes = {
    CROP_LABOR,
    LIVESTOCK_LABOR,
    ALL_LABOR_TYPES,
    AGENCY_JOB_TYPES,
    FARM_CATEGORIES,
    SKILL_TAGS: ALL_LABOR_TYPES,
    SKILL_GROUPS,
    WORK_TYPE_GROUPS,
    WORK_TYPE_OPTIONS,
    WORK_TYPE_SKILL_GROUP,
    workTypeOptionsHtml,
    skillGroupsForWorkType,
    skillsForWorkType,
    SERVICE_TAGS: AGENCY_JOB_TYPES,
    profileLaborSkills,
    renderJobTypeCheckboxes,
    renderJobTypePicker,
    getSelectedJobTypes,
    skillLabel,
    skillList,
    skillKey,
    skillsOverlap,
  };
})(typeof window !== 'undefined' ? window : globalThis);
