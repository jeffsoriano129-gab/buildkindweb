/**
 * BuildKind Web — edge Worker:
 *   - /ph          Philippines-only access
 *   - /api/views   blog post read counter (stored in the VIEWS KV namespace)
 *
 * The site is static files in ./public, served by Cloudflare's asset handler.
 * wrangler.jsonc ("assets.run_worker_first") sends ONLY /ph, /ph/* and /api/*
 * to this Worker; every other path is served straight from the static files
 * and never reaches this code.
 */

// ---- Config ----------------------------------------------------------------
const GATED_PREFIX = '/ph';                     // gates /ph and everything under /ph/
const ALLOWED_COUNTRY = 'PH';
const REDIRECT_TO = 'https://buildkindweb.com/'; // where non-PH visitors are sent
const UNKNOWN_COUNTRIES = ['XX', 'T1'];          // XX = unknown, T1 = Tor: let through
// Hosts that skip the country check (local dev and preview deployments).
const ALLOW_HOSTS = ['localhost', '127.0.0.1'];
const ALLOW_HOST_SUFFIXES = ['.pages.dev'];
// Note: this project deploys as a Worker, whose preview URLs end in
// ".workers.dev". It is deliberately NOT listed: if the workers.dev route is
// enabled, listing it would let anyone outside PH bypass the gate there.
// ----------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === VIEWS_PATH || url.pathname.startsWith(VIEWS_PATH + '/')) {
      return handleViews(request, env, url);
    }

    // Anything outside /ph passes through untouched (safety net; normally
    // run_worker_first keeps these requests from reaching the Worker at all).
    if (!isGated(url.pathname)) return env.ASSETS.fetch(request);

    // Non-PH visitor: temporary redirect to the main site, never cached or indexed.
    if (!isAllowed(request, url)) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: REDIRECT_TO,
          'Cache-Control': 'private, no-store',
          Vary: 'CF-IPCountry',
          'X-Robots-Tag': 'noindex',
        },
      });
    }

    // Allowed: serve the static file, but stop shared caches from reusing a
    // response across countries.
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', 'private, no-store');
    out.headers.append('Vary', 'CF-IPCountry');
    return out;
  },
};

// True for "/ph" and "/ph/..." (but not e.g. "/phone").
function isGated(path) {
  return path === GATED_PREFIX || path.startsWith(GATED_PREFIX + '/');
}

function isAllowHost(hostname) {
  return ALLOW_HOSTS.includes(hostname) || ALLOW_HOST_SUFFIXES.some(s => hostname.endsWith(s));
}

function isAllowed(request, url) {
  let country;

  if (isAllowHost(url.hostname)) {
    // Dev/preview hosts are always allowed. To try the gate locally, send an
    // "X-Test-Country" header (e.g. US); it is only read on these hosts.
    const test = request.headers.get('X-Test-Country');
    if (!test) return true;
    country = test.toUpperCase();
  } else {
    // Verified bots (e.g. Googlebot) may crawl /ph.
    // TODO: request.cf.botManagement only exists with Cloudflare Bot Management
    // (an Enterprise add-on). Without it this check never matches, so crawlers
    // outside PH are redirected like everyone else and /ph cannot be indexed
    // from them. Alternative on any plan: do the geo-redirect as a WAF/redirect
    // rule using the "Verified bot" field (cf.client.bot) instead of here.
    if (request.cf?.botManagement?.verifiedBot === true) return true;

    // Country from Cloudflare's geolocation, falling back to the header.
    country = (request.cf?.country || request.headers.get('CF-IPCountry') || '').toUpperCase();
  }

  // Unknown location: let through rather than block real visitors.
  if (!country || UNKNOWN_COUNTRIES.includes(country)) return true;

  return country === ALLOWED_COUNTRY;
}

// ---- Blog read counter -------------------------------------------------------
// POST /api/views/<slug>          count one read, returns {"slug":..., "views": n}
// GET  /api/views/<slug>          read the count without changing it
// GET  /api/views?slugs=a,b,c     counts for several posts: {"views": {"a": n, ...}}
// Counts live in the VIEWS KV namespace under "views:<slug>". If the namespace
// isn't bound yet, every call returns 503 and the pages simply hide the count.
// Browsers count a read at most once per post per day (see assets/blog.js).
const VIEWS_PATH = '/api/views';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUGS = 50;
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime/i;

async function handleViews(request, env, url) {
  if (!env.VIEWS) return json({ error: 'read counter not configured' }, 503);

  const slug = url.pathname.slice(VIEWS_PATH.length + 1).replace(/\/$/, '');

  if (request.method === 'GET' && !slug) {
    const slugs = [...new Set((url.searchParams.get('slugs') || '').split(','))]
      .filter(s => SLUG_RE.test(s)).slice(0, MAX_SLUGS);
    const counts = await Promise.all(slugs.map(s => readCount(env, s)));
    return json({ views: Object.fromEntries(slugs.map((s, i) => [s, counts[i]])) });
  }

  if (!SLUG_RE.test(slug) || slug.length > 100) return json({ error: 'bad slug' }, 400);

  if (request.method === 'GET') return json({ slug, views: await readCount(env, slug) });

  if (request.method === 'POST') {
    // Only count posts that exist, so nobody can fill KV with made-up keys.
    const page = await env.ASSETS.fetch(new Request(new URL(`/blog/${slug}/`, url), { method: 'HEAD' }));
    if (!page.ok) return json({ error: 'unknown post' }, 404);

    let views = await readCount(env, slug);
    if (!BOT_RE.test(request.headers.get('User-Agent') || '')) {
      views += 1;
      // KV has no atomic increment; at blog traffic levels a rare lost count is acceptable.
      await env.VIEWS.put(`views:${slug}`, String(views));
    }
    return json({ slug, views });
  }

  return json({ error: 'method not allowed' }, 405, { Allow: 'GET, POST' });
}

async function readCount(env, slug) {
  return parseInt(await env.VIEWS.get(`views:${slug}`), 10) || 0;
}

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra },
  });
}
