import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb, listPriceLog } from '../../_shared/owner-db.js';

const needDb = (env) => { const db = getDb(env); if (!db) throw new Error('Database not connected'); return db; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

export const onRequestGet = guarded(async ({ env }) => json({ log: await listPriceLog(needDb(env), 50) }));

export const onRequestPost = guarded(async ({ request, env }) => {
  const b = await request.json();
  const mine = Math.round(Number(b.my_price) * 100), comp = Math.round(Number(b.comp_median) * 100);
  if (!isDate(b.stay_from) || !isDate(b.stay_to)) throw new Error('Stay dates must be YYYY-MM-DD');
  if (!(mine > 0) || !(comp > 0)) throw new Error('Both prices must be greater than 0');
  const logged = isDate(b.logged_on) ? b.logged_on : new Date().toISOString().slice(0, 10);
  await needDb(env).prepare('INSERT INTO owner_price_log (logged_on, stay_from, stay_to, my_price_cents, comp_median_cents, note) VALUES (?,?,?,?,?,?)').bind(logged, b.stay_from, b.stay_to, mine, comp, String(b.note || '').slice(0, 200)).run();
  return json({ ok: true }, 201);
});

export const onRequestDelete = guarded(async ({ request, env }) => {
  const id = Number(new URL(request.url).searchParams.get('id')); if (!id) throw new Error('id required');
  await needDb(env).prepare('DELETE FROM owner_price_log WHERE id=?').bind(id).run();
  return json({ ok: true });
});
