import { loadSummary, lastFetchedAt } from '../../_shared/owner-service.js';

// POST /api/cron/owner-refresh  (Authorization: Bearer CRON_SECRET) — called by GitHub Actions
// on weekday mornings. Not behind Access (like the other cron endpoints); the secret protects it.
// Skips if the data was already refreshed in the last 3 hours, so the two UTC slots that cover
// daylight-saving time don't double-run.
export async function onRequestPost({ request, env }) {
  if (request.headers.get('Authorization') !== `Bearer ${env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const last = await lastFetchedAt(env);
  if (last && Date.now() - Date.parse(last) < 3 * 3600_000 && new URL(request.url).searchParams.get('force') !== '1') {
    return Response.json({ skipped: true, reason: 'refreshed recently', last });
  }
  const s = await loadSummary(env, { refresh: true });
  return Response.json({ refreshed: true, fetchedAt: s.fetchedAt, today: s.today });
}
