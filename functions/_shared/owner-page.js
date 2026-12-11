// Serves the owner dashboard page ONLY to a request carrying a valid Cloudflare Access
// token. Cloudflare Access protects the cedarescapecabin.com address at the edge, but it
// does not cover the *.pages.dev addresses, so without this check the page itself
// (layout + the static Booking Targets numbers) was readable there. Fail closed.
//
// On the real domain, Cloudflare Access already gates this path at the edge, so we serve
// it there as normal and can never lock the owner out. On ANY other host (pages.dev,
// branch previews) the page requires a verified Access token, else 404.
import { requireOwner } from './owner-auth.js';

const REAL_HOSTS = new Set(['cedarescapecabin.com', 'www.cedarescapecabin.com']);

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const notFound = () => new Response('Not found', { status: 404, headers: { ...NO_STORE, 'Content-Type': 'text/plain' } });

export async function serveOwnerPage({ request, env }) {
  const url = new URL(request.url);
  if (!REAL_HOSTS.has(url.hostname)) {
    const who = await requireOwner(request, env);
    if (!who.ok) return notFound();
  }
  // /owner-dashboard.html -> the clean address, after the check above has passed.
  if (url.pathname.toLowerCase().endsWith('.html')) return Response.redirect(`${url.origin}/owner-dashboard${url.search}`, 302);
  const res = await env.ASSETS.fetch(request);
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', NO_STORE['Cache-Control']);
  return new Response(res.body, { status: res.status, headers });
}
