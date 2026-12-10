import { guarded, json } from '../../_shared/owner-auth.js';
import { getDb } from '../../_shared/owner-db.js';

// POST /api/owner/import  (body = CSV text)  columns: date, category, description, amount
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
function toIso(s) {
  s = (s || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

export const onRequestPost = guarded(async ({ request, env }) => {
  const db = getDb(env); if (!db) throw new Error('Database not connected');
  const rows = parseCsv(await request.text());
  if (rows.length < 2) throw new Error('CSV needs a header row and at least one expense');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const [iD, iC, iDe, iA] = [col('date'), col('category'), col('description'), col('amount')];
  if (iD < 0 || iC < 0 || iA < 0) throw new Error('CSV header must include: date, category, amount (description optional)');
  const stmts = [], errors = [];
  rows.slice(1, 2001).forEach((r, n) => {
    const date = toIso(r[iD]); const amt = Number(String(r[iA] || '').replace(/[$,\s]/g, ''));
    if (!date || !r[iC]?.trim() || !Number.isFinite(amt) || amt === 0) { errors.push(`Row ${n + 2}: skipped (need valid date, category, amount)`); return; }
    stmts.push(db.prepare("INSERT INTO owner_expenses (date, category, description, amount_cents, source) VALUES (?,?,?,?,'csv')").bind(date, r[iC].trim().slice(0, 60), (r[iDe] || '').slice(0, 200), Math.round(amt * 100)));
  });
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return json({ imported: stmts.length, skipped: errors.length, errors: errors.slice(0, 10) });
});
