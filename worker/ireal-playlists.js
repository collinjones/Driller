// Cloudflare Worker: iReal Pro's main playlists page (Jazz 1460 and the rest) for Driller on GitHub Pages.
// irealpro.com sends no CORS header, so a browser can't read the page from another site; this fetches that one page
// and hands it back with CORS allowed for Driller's own origins. It fetches nothing else (not an open proxy) and keeps
// the page in Cloudflare's cache for a day. Deployed by hand: Cloudflare dashboard › Workers › Create › paste this.
const PAGE = 'https://www.irealpro.com/main-playlists/';
const ORIGINS = ['https://www.driller.cool', 'https://driller.cool', 'https://collinjones.github.io'];

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') ?? '';
    const cors = ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    if (request.method !== 'GET') return new Response('GET only', { status: 405, headers: cors });
    const page = await fetch(PAGE, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!page.ok) return new Response(`irealpro.com answered ${page.status}`, { status: 502, headers: cors });
    return new Response(page.body, {
      headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    });
  },
};
