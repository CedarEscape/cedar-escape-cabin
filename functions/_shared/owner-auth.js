// Defense in depth for the owner dashboard's data endpoints.
// Cloudflare Access already gates the pages at the edge; this ALSO verifies the
// signed Access token (Cf-Access-Jwt-Assertion) so the financial data can never be
// read or changed if Access ever fails to cover an /api/owner/* path.
//
// Needs two (non-secret) settings: ACCESS_TEAM_DOMAIN (e.g. "yourteam.cloudflareaccess.com")
// and ACCESS_AUD (the Access application's "Audience (AUD) tag"). If either is missing,
// the endpoints FAIL CLOSED. Local development can set OWNER_DEV=1 in .dev.vars.

let certCache = { at: 0, keys: null };

const b64urlToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const b64urlToJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function getKeys(team) {
  if (certCache.keys && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('could not load Access certs');
  const { keys } = await res.json();
  certCache = { at: Date.now(), keys };
  return keys;
}

export async function requireOwner(request, env) {
  // Local-development bypass: only ever honored when the request really is to localhost.
  const host = new URL(request.url).hostname;
  if (env.OWNER_DEV === '1' && (host === 'localhost' || host === '127.0.0.1')) return { ok: true, email: 'dev@localhost' };
  const team = env.ACCESS_TEAM_DOMAIN, aud = env.ACCESS_AUD;
  if (!team || !aud) return { ok: false, status: 503, error: 'Owner dashboard is not configured yet (ACCESS_TEAM_DOMAIN / ACCESS_AUD missing).' };
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return { ok: false, status: 401, error: 'Sign in through Cloudflare Access to view the dashboard.' };
  try {
    const [h, p, sig] = token.split('.');
    const header = b64urlToJson(h), payload = b64urlToJson(p);
    const jwk = (await getKeys(team)).find((k) => k.kid === header.kid);
    if (!jwk) throw new Error('unknown key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
    const audOk = Array.isArray(payload.aud) ? payload.aud.includes(aud) : payload.aud === aud;
    if (!valid || !audOk || payload.exp * 1000 < Date.now() || payload.iss !== `https://${team}`) throw new Error('invalid token');
    return { ok: true, email: payload.email || '' };
  } catch {
    return { ok: false, status: 403, error: 'Access token could not be verified.' };
  }
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Wrap a handler: verify the owner first, then run it. Errors become clean JSON.
export const guarded = (fn) => async (ctx) => {
  const who = await requireOwner(ctx.request, ctx.env);
  if (!who.ok) return json({ error: who.error }, who.status);
  try { return await fn(ctx, who); } catch (e) { return json({ error: String(e.message || e) }, 500); }
};
