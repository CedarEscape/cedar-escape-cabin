import { loadSummary } from '../../_shared/owner-service.js';
import { getDb, getCache, setCache } from '../../_shared/owner-db.js';
import { renderDigest, digestSubject, alertRecipient } from '../../_shared/owner-alerts.js';
import { sendEmail } from '../../_shared/email.js';

// POST /api/cron/owner-digest (Bearer CRON_SECRET) — weekday morning summary (Monday = weekly recap).
// Called twice (two UTC slots cover daylight-saving); only the first one each day sends. ?force=1 resends.
export async function onRequestPost({ request, env }) {
  if (request.headers.get('Authorization') !== `Bearer ${env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const to = alertRecipient(env);
  if (!to) return Response.json({ error: 'OWNER_ALERT_EMAIL is not set' }, { status: 500 });
  const db = getDb(env);
  const force = new URL(request.url).searchParams.get('force') === '1';
  const s = await loadSummary(env, { refresh: true });
  const done = db ? await getCache(db, 'digest_sent').catch(() => null) : null;
  if (!force && done && done.data.date === s.today) return Response.json({ skipped: true, reason: 'already sent today' });
  await sendEmail(env, { to, subject: digestSubject(s), html: renderDigest(s) });
  if (db) await setCache(db, 'digest_sent', { date: s.today }).catch(() => {});
  return Response.json({ sent: true, date: s.today });
}
