import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb, getSettings, saveSettings } from '../../_shared/owner-db.js';

const num = (v, lo, hi) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error('Invalid number in settings'); return n; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isUrl = (s) => /^https:\/\/[^\s]+$/.test(s);

export const onRequestGet = guarded(async ({ env }) => {
  const db = getDb(env); if (!db) return json({ error: 'Database not connected' }, 503);
  return json(await getSettings(db));
});

export const onRequestPut = guarded(async ({ request, env }) => {
  const db = getDb(env); if (!db) return json({ error: 'Database not connected' }, 503);
  const b = await request.json();
  const out = {};
  if (b.goal_year !== undefined) out.goal_year = num(b.goal_year, 2024, 2040);
  if (b.goal !== undefined) out.goal = num(b.goal, 0, 10_000_000);
  if (b.stretch !== undefined) out.stretch = num(b.stretch, 0, 10_000_000);
  if (b.comp_threshold_pct !== undefined) out.comp_threshold_pct = num(b.comp_threshold_pct, 1, 100);
  if (b.cleaning_cost !== undefined) out.cleaning_cost = num(b.cleaning_cost, 0, 10_000);
  if (b.targets !== undefined) { if (!Array.isArray(b.targets) || b.targets.length !== 12) throw new Error('Targets need 12 months'); out.targets = b.targets.map((t) => num(t, 0, 10_000_000)); }
  for (const k of ['channel_since', 'discount_since']) if (b[k] !== undefined) { if (!isDate(b[k])) throw new Error(`${k} must be YYYY-MM-DD`); out[k] = b[k]; }
  if (b.links) { out.links = {}; for (const k of ['calendar', 'pricing', 'discounts']) if (b.links[k]) { if (!isUrl(b.links[k])) throw new Error(`${k} link must be https://`); out.links[k] = b.links[k]; } }
  await saveSettings(db, out);
  return json(await getSettings(db));
});
