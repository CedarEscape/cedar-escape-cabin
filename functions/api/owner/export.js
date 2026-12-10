import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb, getSettings, listExpenses } from '../../_shared/owner-db.js';
import { loadHospitable } from '../../_shared/owner-service.js';
import { taxSummary, todayEastern, DEFAULTS } from '../../_shared/owner-calc.js';

const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows) => rows.map((r) => r.map(esc).join(',')).join('\n') + '\n';
const file = (name, body) => new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });

// GET /api/owner/export?kind=taxes|expenses&year=2027
export const onRequestGet = guarded(async ({ request, env }) => {
  const u = new URL(request.url);
  const kind = u.searchParams.get('kind') || 'taxes';
  const year = Number(u.searchParams.get('year')) || +todayEastern().slice(0, 4);
  const db = getDb(env);
  if (kind === 'expenses') {
    if (!db) return json({ error: 'Database not connected' }, 503);
    const rows = (await listExpenses(db)).filter((e) => e.date.startsWith(String(year)));
    return file(`cedar-escape-expenses-${year}.csv`, csv([['date', 'category', 'description', 'amount'], ...rows.map((e) => [e.date, e.category, e.description, (e.amount_cents / 100).toFixed(2)])]));
  }
  const settings = db ? await getSettings(db).catch(() => DEFAULTS) : DEFAULTS;
  const demo = env.OWNER_DEMO === '1' && u.searchParams.get('demo') === '1';
  const { data } = await loadHospitable(env, db, settings, { demo });
  const t = taxSummary(data.reservations, year, data.today);
  return file(`cedar-escape-lodging-tax-${year}.csv`, csv([
    ['check_in', 'check_out', 'nights', 'channel', 'confirmation_code', 'guest', 'net_revenue', 'lodging_tax_collected'],
    ...t.rows.map((r) => [r.checkIn, r.checkOut, r.nights, r.channel, r.code, r.guest, r.net.toFixed(2), r.tax.toFixed(2)]),
    [], ['Total lodging tax collected (you remit)', '', '', '', '', '', '', t.collected.toFixed(2)],
    ['Personal-use days', t.personalDays, 'limit', t.personalLimit, 'rental days', t.rentalDays],
  ]));
});
