// Orchestrates the owner dashboard: settings + expenses (D1) + Hospitable (cached).
import { buildSummary, DEFAULTS, todayEastern } from './owner-calc.js';
import { fetchHospitableSnapshot, reservationWindow } from './owner-hospitable.js';
import { getDb, getSettings, listExpenses, listRecurring, listPriceLog, getCache, setCache } from './owner-db.js';
import { demoHospitable, demoExpenses, demoPriceLog } from './owner-demo.js';

const MAX_AGE_MS = 6 * 3600_000; // page open after this long => refresh automatically

export async function loadHospitable(env, db, settings, { refresh = false, demo = false, maxAgeMs = MAX_AGE_MS } = {}) {
  const today = demo && env.OWNER_DEMO_TODAY ? env.OWNER_DEMO_TODAY : todayEastern();
  if (demo) return { data: demoHospitable(today), stale: false };
  const win = reservationWindow(today, settings);
  const cached = db ? await getCache(db, 'hospitable').catch(() => null) : null;
  const fresh = cached && cached.data.today === today.slice(0, 10) && cached.data.win.windowStart === win.windowStart && cached.data.win.windowEnd === win.windowEnd && Date.now() - Date.parse(cached.updatedAt) < maxAgeMs;
  if (!refresh && fresh) return { data: cached.data, stale: false };
  try {
    const snap = await fetchHospitableSnapshot(env, { today, ...win });
    const data = { ...snap, today, win };
    if (db) await setCache(db, 'hospitable', data).catch(() => {});
    return { data, stale: false };
  } catch (e) {
    if (cached) return { data: cached.data, stale: true, warning: `Hospitable could not be reached; showing data from ${cached.data.fetchedAt}. (${e.message})` };
    throw e;
  }
}

export async function loadSummary(env, opts = {}) {
  const db = getDb(env);
  let settings = DEFAULTS, expenses = [], recurring = [], priceLog = [], dbReady = false;
  if (db) {
    try { [settings, expenses, recurring, priceLog] = await Promise.all([getSettings(db), listExpenses(db), listRecurring(db), listPriceLog(db, 1)]); dbReady = true; } catch { /* tables not migrated yet */ }
  }
  // Demo mode fakes only the Hospitable side; saved settings/expenses still come from the database.
  if (opts.demo && !priceLog.length) priceLog = demoPriceLog();
  if (opts.demo && !db) { expenses = demoExpenses(); dbReady = true; }
  const { data: h, stale, warning } = await loadHospitable(env, dbReady ? db : null, settings, opts);
  const summary = buildSummary({
    reservations: h.reservations, calendarDays: h.calendarDays, reviews: h.reviews, unsignedAgreements: h.unsignedAgreements,
    settings, expenses, recurring, priceLog, today: h.today, fetchedAt: h.fetchedAt,
  });
  summary.meta = { dbReady, stale, warning: warning || null, errors: h.errors || {}, demo: !!opts.demo };
  return summary;
}

export async function lastFetchedAt(env) {
  const db = getDb(env);
  if (!db) return null;
  const c = await getCache(db, 'hospitable').catch(() => null);
  return c ? c.updatedAt : null;
}
