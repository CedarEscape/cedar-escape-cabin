// Morning summary + urgent alert emails for the owner. Read-only toward Hospitable: this only
// reads the dashboard summary and sends email to OWNER_ALERT_EMAIL (a secret, never in the repo).
import { renderShell, renderPanel, renderPanelRow, renderButton, sendEmail, HERO_IMAGES } from './email.js';
import { getCache, setCache } from './owner-db.js';
import { addDays, diffDays } from './owner-calc.js';

const SITE = 'https://cedarescapecabin.com';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dShort = (iso) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}`;
const dayName = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const isMonday = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay() === 1;
export const alertRecipient = (env) => (env.OWNER_ALERT_EMAIL || '').trim() || null;

const h3 = (t) => `<h3 style="font-family:Georgia,serif;font-size:17px;margin:22px 0 6px;color:#232D1D;">${t}</h3>`;
const ul = (items) => (items.length ? `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.6;color:#2B271F;">${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '');
const p = (t) => `<p style="font-size:14px;line-height:1.6;margin:6px 0;color:#2B271F;">${t}</p>`;

export function digestSubject(s) {
  return isMonday(s.today) ? `Cedar Escape weekly recap, ${dShort(s.today)}` : `Cedar Escape morning summary, ${dShort(s.today)}`;
}

export function renderDigest(s) {
  const monday = isMonday(s.today);
  const A = s.actions, K = s.kpis, W = s.watchlist;
  const act = A.map((a) => {
    if (a.id === 'pricing') return `Weekend ${dShort(a.pricing.stayFrom)}–${+a.pricing.stayTo.slice(8)} is priced ${money(a.pricing.mine)} vs similar homes ${money(a.pricing.comp)} (+${a.pricing.pct}%)`;
    if (a.id === 'open') return `${a.open} open night${a.open === 1 ? '' : 's'} in the next 60 days`;
    if (a.id === 'gaps') return `${a.nights} unbookable night${a.nights === 1 ? '' : 's'} (short gaps or blocked days)`;
    if (a.id === 'discounts') return `${money(a.discounts.total)} in discounts since ${dShort(a.since)}`;
    return '';
  }).filter(Boolean);

  let body = p(`Good morning. Here is ${esc(dayName(s.today))}.`);
  body += h3('Needs action') + (act.length ? ul(act.map(esc)) : p('All on target. Nothing needs your attention.'));
  body += renderPanel(
    renderPanelRow(`${s.pace.year} booked`, money(K.booked)) +
    renderPanelRow('Progress to goal', `${K.goalPct}% of ${money(K.goal)}`) +
    renderPanelRow('Next 60 days', `${K.next60.booked} booked, ${K.next60.open} open, ${K.next60.unbookable} unbookable`),
  );
  if (s.pace.behindLabel) body += p(`<b>${esc(s.pace.behindLabel)}</b>`);
  if (monday) {
    const R = s.recap;
    body += h3('Last 7 days');
    body += R.bookings
      ? p(`${R.bookings} new booking${R.bookings === 1 ? '' : 's'}, ${R.nights} nights, about ${money(R.net)} kept after fees and tax.`) + ul(R.stays.map((x) => `${esc(x.guest)}: ${dShort(x.checkIn)}, ${x.nights} night${x.nights === 1 ? '' : 's'} (${esc(x.channel)})`))
      : p('No new bookings this past week.');
  }
  body += h3(`Check-ins in the next ${s.settings.checkin_days || 14} days`) + (W.checkins.length ? ul(W.checkins.slice(0, 8).map((r) => `${dShort(r.checkIn)}: ${esc(r.guest)}, ${r.nights} night${r.nights === 1 ? '' : 's'}, ${r.guests} guests (${esc(r.channel)})`)) : p('None.'));
  body += h3('Unsigned guest paperwork') + (s.meta && s.meta.errors && s.meta.errors.agreements ? p('Paperwork check is unavailable right now.') : W.paperwork.length ? ul(W.paperwork.map((r) => `${esc(r.guest)}, checks in ${dShort(r.checkIn)}: ${esc(r.doc)}`)) : p('All upcoming guests have signed.'));
  if (s.meta && (s.meta.stale || s.meta.warning)) body += p(`<i>Note: ${esc(s.meta.warning || 'Hospitable data may be out of date.')}</i>`);
  body += `<div style="text-align:center;margin:26px 0 6px;">${renderButton({ href: `${SITE}/owner-dashboard`, label: 'OPEN DASHBOARD' })}</div>`;
  return renderShell({ title: digestSubject(s), heroEyebrow: monday ? 'WEEKLY RECAP' : 'MORNING SUMMARY', heroHeadline: monday ? 'Your week at a glance' : 'Your morning at a glance', heroImage: HERO_IMAGES.mountain, bodyHtml: body });
}

// ---- urgent checks ----
export function urgentFromSummary(s, { paperworkDays = 3 } = {}) {
  const out = [];
  for (const r of s.watchlist.paperwork) {
    const d = diffDays(s.today, r.checkIn);
    if (d <= paperworkDays) out.push({ id: `paperwork:${r.code}`, text: `${esc(r.guest)} arrives ${d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`} (${dShort(r.checkIn)}, ${esc(r.channel)}) and has not signed: ${esc(r.doc)}.` });
  }
  if (s.meta && s.meta.stale) out.push({ id: `hospitable:${s.today}`, text: `The dashboard could not reach Hospitable, so its numbers may be out of date. ${esc(s.meta.warning || '')}` });
  return out;
}

export async function failedEmailAlerts(db, sinceIso) {
  const rows = (await db.prepare("SELECT id, event_type, created_at FROM massage_events WHERE event_type LIKE '%email_failed' AND created_at > ? ORDER BY id LIMIT 20").bind(sinceIso).all()).results || [];
  return rows.map((r) => ({ id: `emailfail:${r.id}`, text: `A booking email failed to send (${esc(r.event_type.replace(/_/g, ' '))}) at ${esc(r.created_at.slice(0, 16).replace('T', ' '))} UTC. Check the booking and contact the guest or partner directly if needed.` }));
}

// Send each alert at most once (remembered in owner_cache), combined into one email.
export async function sendUrgent(env, db, alerts) {
  const to = alertRecipient(env);
  if (!to) throw new Error('OWNER_ALERT_EMAIL is not set');
  const fresh = [];
  for (const a of alerts) if (!(await getCache(db, `alert_sent:${a.id}`).catch(() => null))) fresh.push(a);
  if (!fresh.length) return { sent: 0 };
  const body = p('Something needs attention:') + ul(fresh.map((a) => a.text)) + `<div style="text-align:center;margin:26px 0 6px;">${renderButton({ href: `${SITE}/owner-dashboard`, label: 'OPEN DASHBOARD' })}</div>`;
  await sendEmail(env, { to, subject: `Cedar Escape alert: ${fresh.length === 1 ? 'needs attention' : `${fresh.length} things need attention`}`, html: renderShell({ title: 'Cedar Escape alert', heroEyebrow: 'URGENT', heroHeadline: 'Needs your attention', heroImage: HERO_IMAGES.mountain, bodyHtml: body }) });
  for (const a of fresh) await setCache(db, `alert_sent:${a.id}`, { at: new Date().toISOString() });
  return { sent: fresh.length };
}
