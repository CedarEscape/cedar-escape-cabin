import { guarded, json } from '../../_shared/owner-auth.js';
import { loadSummary, lastFetchedAt } from '../../_shared/owner-service.js';

// POST /api/owner/refresh -> "Refresh now". Re-reads Hospitable (GET only). Throttled to 1 per 20s.
export const onRequestPost = guarded(async ({ request, env }) => {
  const demo = env.OWNER_DEMO === '1' && new URL(request.url).searchParams.get('demo') === '1';
  const last = await lastFetchedAt(env);
  const recent = last && Date.now() - Date.parse(last) < 20_000;
  return json(await loadSummary(env, { demo, refresh: !recent }));
});
