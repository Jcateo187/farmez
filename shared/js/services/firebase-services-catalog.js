/*  FarmEZ — Labor service catalog (Firestore)
 *  Collections:
 *    labor_services          — official autocomplete catalog (Admin-managed)
 *    unrecognized_services   — custom values from successful job posts (Admin review)
 */

import { db } from "./firebase-config.js?v=20261217s";
import {
  addDocument, getDocument, updateDocument, queryDocuments,
} from "./firebase-db-service.js?v=20261217s";
import {
  doc, serverTimestamp, increment, runTransaction, updateDoc,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

function normalizeName(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function seedNames() {
  const LT = (typeof window !== 'undefined' && window.FarmEZLaborTypes) || {};
  return LT.ALL_LABOR_TYPES || LT.SKILL_TAGS || [];
}

function defaultAliasesFor(name) {
  const Search = (typeof window !== 'undefined' && window.FarmEZServiceSearch) || {};
  const map = Search.DEFAULT_ALIASES || {};
  return map[normalizeName(name)] || [];
}

/** Ensure labor_services has at least the built-in catalog (idempotent). */
async function ensureLaborServicesSeeded() {
  const existing = await queryDocuments('labor_services', [], null, 1);
  if (existing && existing.length) return false;

  const names = seedNames();
  for (const name of names) {
    const normalized = normalizeName(name);
    if (!normalized) continue;
    // Prefer normalized_name as doc id to avoid duplicates on race
    const ref = doc(db, 'labor_services', normalized.replace(/[/\\]/g, '_').slice(0, 120) || normalized);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) return;
      tx.set(ref, {
        name,
        normalized_name: normalized,
        aliases: defaultAliasesFor(name),
        active: true,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    });
  }
  return true;
}

async function getLaborServices(includeInactive = false) {
  try {
    await ensureLaborServicesSeeded().catch(() => false);
    const all = await queryDocuments('labor_services');
    const list = (all || []).filter((s) => includeInactive || s.active !== false);
    if (list.length) {
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      return list;
    }
  } catch (err) {
    console.warn('[FarmEZ] labor_services read fell back to built-in catalog:', err && err.message ? err.message : err);
  }
  return seedNames()
    .map((name) => ({
      id: normalizeName(name).replace(/[/\\]/g, '_'),
      name,
      normalized_name: normalizeName(name),
      aliases: defaultAliasesFor(name),
      active: true,
    }))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

async function addLaborService({ name, aliases }) {
  const display = String(name || '').trim().replace(/\s+/g, ' ');
  if (!display) throw new Error('Service name is required');
  const normalized = normalizeName(display);
  const aliasList = (Array.isArray(aliases) ? aliases : String(aliases || '').split(/[,;\n]/))
    .map((a) => normalizeName(a))
    .filter(Boolean);

  // Deduplicate by normalized_name
  const existing = await queryDocuments('labor_services', [
    { field: 'normalized_name', op: '==', value: normalized },
  ]);
  if (existing && existing.length) {
    const id = existing[0].id;
    await updateDocument('labor_services', id, {
      name: display,
      aliases: [...new Set([...(existing[0].aliases || []), ...aliasList])],
      active: true,
    });
    return id;
  }

  return addDocument('labor_services', {
    name: display,
    normalized_name: normalized,
    aliases: [...new Set(aliasList)],
    active: true,
  });
}

async function updateLaborService(id, data) {
  const patch = { ...data };
  if (patch.name) {
    patch.name = String(patch.name).trim().replace(/\s+/g, ' ');
    patch.normalized_name = normalizeName(patch.name);
  }
  if (typeof patch.aliases === 'string') {
    patch.aliases = patch.aliases.split(/[,;\n]/).map((a) => normalizeName(a)).filter(Boolean);
  }
  await updateDocument('labor_services', id, patch);
  return { success: true };
}

async function deactivateLaborService(id) {
  await updateDocument('labor_services', id, { active: false });
  return { success: true };
}

/**
 * Record custom services after a successful job request submit.
 * Only increments / creates for names NOT in the registered catalog.
 * Does nothing while the user is merely typing.
 */
async function recordUnrecognizedServices(skillNames) {
  const names = Array.isArray(skillNames) ? skillNames : [];
  if (!names.length) return { recorded: 0 };

  const catalog = await getLaborServices(false);
  const registeredNorms = new Set(catalog.map((s) => normalizeName(s.name)));
  catalog.forEach((s) => {
    (s.aliases || []).forEach((a) => registeredNorms.add(normalizeName(a)));
  });

  // Also treat built-in resolve as registered when possible
  const Search = (typeof window !== 'undefined' && window.FarmEZServiceSearch) || {};
  const entries = Search.buildCatalogEntries
    ? Search.buildCatalogEntries(catalog)
    : catalog.map((s) => ({ name: s.name, normalized_name: normalizeName(s.name), aliases: s.aliases || [] }));

  let recorded = 0;
  for (const raw of names) {
    const resolved = Search.resolveServiceInput
      ? Search.resolveServiceInput(raw, entries)
      : { registered: registeredNorms.has(normalizeName(raw)), name: String(raw || '').trim() };

    if (!resolved || resolved.registered) continue;

    const display = resolved.name;
    const normalized = normalizeName(display);
    if (!normalized) continue;

    const hits = await queryDocuments('unrecognized_services', [
      { field: 'normalized_name', op: '==', value: normalized },
    ]);

    if (hits && hits.length) {
      const row = hits[0];
      // Skip if already dismissed/approved — still count usage for dismissed? Spec: usage for prioritization.
      // Increment even if dismissed so Admin can see demand; approved ones shouldn't reappear in queue.
      await updateDoc(doc(db, 'unrecognized_services', row.id), {
        usage_count: increment(1),
        last_used_at: serverTimestamp(),
        display_name: row.display_name || display,
      });
      recorded += 1;
    } else {
      await addDocument('unrecognized_services', {
        display_name: display,
        normalized_name: normalized,
        usage_count: 1,
        status: 'unreviewed',
        first_used_at: serverTimestamp(),
        last_used_at: serverTimestamp(),
      });
      recorded += 1;
    }
  }

  return { recorded };
}

async function getUnrecognizedServices(statusFilter = 'unreviewed') {
  const all = await queryDocuments('unrecognized_services');
  let list = all || [];
  if (statusFilter) {
    list = list.filter((r) => (r.status || 'unreviewed') === statusFilter);
  }
  list.sort((a, b) => (Number(b.usage_count) || 0) - (Number(a.usage_count) || 0));
  return list;
}

async function approveUnrecognizedService(id, { name, aliases } = {}) {
  const row = await getDocument('unrecognized_services', id);
  if (!row) throw new Error('Unrecognized service not found');

  const serviceName = (name || row.display_name || '').trim();
  await addLaborService({ name: serviceName, aliases: aliases || [] });
  await updateDocument('unrecognized_services', id, {
    status: 'approved',
    resolved_at: serverTimestamp(),
  });
  return { success: true };
}

async function dismissUnrecognizedService(id) {
  await updateDocument('unrecognized_services', id, {
    status: 'dismissed',
    resolved_at: serverTimestamp(),
  });
  return { success: true };
}

export {
  ensureLaborServicesSeeded,
  getLaborServices,
  addLaborService,
  updateLaborService,
  deactivateLaborService,
  recordUnrecognizedServices,
  getUnrecognizedServices,
  approveUnrecognizedService,
  dismissUnrecognizedService,
};
