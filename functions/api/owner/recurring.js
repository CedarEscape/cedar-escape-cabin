import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb, listRecurring } from '../../_shared/owner-db.js';

const needDb = (env) => { const db = getDb(env); if (!db) throw new Error('Database not connected'); return db; };
const clean = (b) => {
  const cents = Math.round(Number(b.amount) * 100);
  const freq = b.frequency === 'annual' ? 'annual' : 'monthly';
  if (!b.category) throw new Error('Category is required');
  if (!Number.isFinite(cents) || cents <= 0) throw new Error('Amount must be greater than 0');
  const day = Math.min(28, Math.max(1, Number(b.day_of_month) || 1));
  const month = freq === 'annual' ? Math.min(12, Math.max(1, Number(b.month) || 1)) : null;
  const d = (s) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  return { category: String(b.category).trim().slice(0, 60), description: String(b.description || '').slice(0, 200), cents, freq, day, month, start: d(b.start_date), end: d(b.end_date), active: b.active === false || b.active === 0 ? 0 : 1 };
};

export const onRequestGet = guarded(async ({ env }) => json({ recurring: await listRecurring(needDb(env)) }));

export const onRequestPost = guarded(async ({ request, env }) => {
  const r = clean(await request.json());
  await needDb(env).prepare('INSERT INTO owner_recurring (category, description, amount_cents, frequency, day_of_month, month, start_date, end_date, active) VALUES (?,?,?,?,?,?,?,?,?)').bind(r.category, r.description, r.cents, r.freq, r.day, r.month, r.start, r.end, r.active).run();
  return json({ ok: true }, 201);
});

export const onRequestPut = guarded(async ({ request, env }) => {
  const id = Number(new URL(request.url).searchParams.get('id')); if (!id) throw new Error('id required');
  const r = clean(await request.json());
  await needDb(env).prepare('UPDATE owner_recurring SET category=?, description=?, amount_cents=?, frequency=?, day_of_month=?, month=?, start_date=?, end_date=?, active=? WHERE id=?').bind(r.category, r.description, r.cents, r.freq, r.day, r.month, r.start, r.end, r.active, id).run();
  return json({ ok: true });
});

export const onRequestDelete = guarded(async ({ request, env }) => {
  const id = Number(new URL(request.url).searchParams.get('id')); if (!id) throw new Error('id required');
  await needDb(env).prepare('DELETE FROM owner_recurring WHERE id=?').bind(id).run();
  return json({ ok: true });
});
