import { loadSummary } from '../../_shared/owner-service.js';
import { getDb, getCache, setCache } from '../../_shared/owner-db.js';
import { urgentFromSummary, failedEmailAlerts, sendUrgent, alertRecipient } from '../../_shared/owner-alerts.js';
import { todayEastern } from '../../_shared/owner-calc.js';

// POST /api/cron/owner-alerts (Bearer CRON_SECRET) — every ~30 min. Emails only when something is
// newly urgent; each alert is sent once. Reads Hospitable with a 45-minute cache; never writes to it.
export async function onRequestPost({ request, env }) {
  if (request.headers.get('Authorization') !== `Bearer ${env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  if (!alertRecipient(env)) return Response.json({ error: 'OWNER_ALERT_EMAIL is not set' }, { status: 500 });
  const db = getDb(env);
  if (!db) return Response.json({ error: 'database not bound' }, { status: 500 });
  const alerts = [];
  try {
    alerts.push(...urgentFromSummary(await loadSummary(env, { maxAgeMs: 45 * 60_000 })));
  } catch (e) {
    alerts.push({ id: `hospitable:${todayEastern()}`, text: `The dashboard could not load data from Hospitable: ${String(e.message || e).slice(0, 200)}` });
  }
  const mark = await getCache(db, 'email_fail_checked').catch(() => null);
  const since = mark ? mark.data.at : new Date(Date.now() - 2 * 86400_000).toISOString();
  try { alerts.push(...(await failedEmailAlerts(db, since))); } catch { /* massage tables unavailable: skip */ }
  const res = await sendUrgent(env, db, alerts);
  await setCache(db, 'email_fail_checked', { at: new Date().toISOString() }).catch(() => {});
  return Response.json({ checked: alerts.length, ...res });
}
