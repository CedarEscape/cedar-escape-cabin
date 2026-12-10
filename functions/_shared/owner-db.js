// Owner dashboard storage (Cloudflare D1). Uses the site's existing D1 binding
// (MASSAGE_DB) with new owner_* tables, so no new database is required.
import { DEFAULTS } from './owner-calc.js';

export const getDb = (env) => env.MASSAGE_DB || null;

export async function getSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM owner_settings').all();
  const stored = {};
  for (const r of results || []) { try { stored[r.key] = JSON.parse(r.value); } catch { /* ignore bad row */ } }
  return { ...DEFAULTS, ...stored, links: { ...DEFAULTS.links, ...(stored.links || {}) } };
}

const SETTING_KEYS = ['goal_year', 'goal', 'stretch', 'targets', 'comp_threshold_pct', 'cleaning_cost', 'channel_since', 'discount_since', 'links'];
export async function saveSettings(db, input) {
  const stmts = [];
  for (const k of SETTING_KEYS) {
    if (input[k] === undefined) continue;
    stmts.push(db.prepare('INSERT INTO owner_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(input[k])));
  }
  if (stmts.length) await db.batch(stmts);
}

export const listExpenses = async (db) => (await db.prepare('SELECT * FROM owner_expenses ORDER BY date DESC, id DESC LIMIT 2000').all()).results || [];
export const listRecurring = async (db) => (await db.prepare('SELECT * FROM owner_recurring ORDER BY active DESC, category, id').all()).results || [];
export const listPriceLog = async (db, limit = 50) => (await db.prepare('SELECT * FROM owner_price_log ORDER BY logged_on DESC, id DESC LIMIT ?').bind(limit).all()).results || [];

export async function getCache(db, key) {
  const row = await db.prepare('SELECT value, updated_at FROM owner_cache WHERE key = ?').bind(key).first();
  if (!row) return null;
  try { return { data: JSON.parse(row.value), updatedAt: row.updated_at }; } catch { return null; }
}
export async function setCache(db, key, data) {
  await db.prepare('INSERT INTO owner_cache (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(data), new Date().toISOString()).run();
}
