import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb, listExpenses } from '../../_shared/owner-db.js';

export const cleanExpense = (b) => {
  const cents = Math.round(Number(b.amount) * 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) throw new Error('Date must be YYYY-MM-DD');
  if (!b.category || String(b.category).length > 60) throw new Error('Category is required');
  if (!Number.isFinite(cents) || cents === 0 || Math.abs(cents) > 1_000_000_00) throw new Error('Amount must be a non-zero number');
  return { date: b.date, category: String(b.category).trim(), description: String(b.description || '').slice(0, 200), cents };
};
const needDb = (env) => { const db = getDb(env); if (!db) throw new Error('Database not connected'); return db; };

export const onRequestGet = guarded(async ({ env }) => json({ expenses: await listExpenses(needDb(env)) }));

export const onRequestPost = guarded(async ({ request, env }) => {
  const e = cleanExpense(await request.json());
  await needDb(env).prepare('INSERT INTO owner_expenses (date, category, description, amount_cents) VALUES (?,?,?,?)').bind(e.date, e.category, e.description, e.cents).run();
  return json({ ok: true }, 201);
});

export const onRequestPut = guarded(async ({ request, env }) => {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!id) throw new Error('id required');
  const e = cleanExpense(await request.json());
  await needDb(env).prepare('UPDATE owner_expenses SET date=?, category=?, description=?, amount_cents=? WHERE id=?').bind(e.date, e.category, e.description, e.cents, id).run();
  return json({ ok: true });
});

export const onRequestDelete = guarded(async ({ request, env }) => {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!id) throw new Error('id required');
  await needDb(env).prepare('DELETE FROM owner_expenses WHERE id=?').bind(id).run();
  return json({ ok: true });
});
