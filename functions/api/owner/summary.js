import { guarded, json } from '../../_shared/owner-auth.js';
import { loadSummary } from '../../_shared/owner-service.js';

// GET /api/owner/summary  -> everything the dashboard shows. Read-only toward Hospitable.
export const onRequestGet = guarded(async ({ request, env }) => {
  const demo = env.OWNER_DEMO === '1' && new URL(request.url).searchParams.get('demo') === '1';
  return json(await loadSummary(env, { demo }));
});
