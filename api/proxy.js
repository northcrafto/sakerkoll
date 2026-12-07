// Hemlig proxy: rewriten /api/sakerkoll/:path* → /api/proxy?path=:path* skickar
// hit. Vi vidarebefordrar till Tailscale-funneln på mrrobot med en hemlig header
// (x-sakerkoll-proxy, från Vercel-env PROXY_SECRET) + den RIKTIGA klient-IP:n
// (x-sakerkoll-client-ip). mrrobot litar bara på IP:n när hemligheten stämmer och
// kan avvisa direkt-access mot funneln. Ersätter den rena rewriten (som inte
// kunde injicera headers).
// Publik ingång till API:t via Cloudflare-tunnel på doxing (pålitlig; ersatte den
// flaky tailscale-funneln på mrrobot 2026-08-12). Tunneln: se doxing ~/.cloudflared.
const FUNNEL = 'https://sk-api.skribia.com/sakerkoll-api/api/';

module.exports = async function handler(req, res) {
  // På doxing delar flera sajter samma server: Säkerkolls hemlighet har ett eget namn där.
  const SECRET = process.env.SAKERKOLL_PROXY_SECRET || process.env.PROXY_SECRET || '';

  // path-segmentet kommer från rewriten; resten av query:n är de riktiga params.
  const q = Object.assign({}, req.query);
  const subPath = String(q.path || '');
  delete q.path;

  // Honeypot-loggningen får ALDRIG gå via den publika proxyn: den lägger på
  // proxyhemligheten, och servern litar då på body.ip. Annars kunde vem som
  // helst banna valfri IP från hela API:t. honeypot.js anropar servern direkt.
  if (/^honeypot(\/|$)/i.test(subPath.replace(/^\/+/, ''))) {
    return res.status(404).json({ error: 'not_found' });
  }
  const params = new URLSearchParams(q).toString();
  const target =
    FUNNEL +
    subPath.split('/').filter(Boolean).map(encodeURIComponent).join('/') +
    (params ? '?' + params : '');

  const clientIp =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.headers['x-real-ip'] || '';

  const headers = {
    'x-sakerkoll-proxy': SECRET,
    'x-sakerkoll-client-ip': clientIp,
  };
  if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
  if (req.headers['authorization']) headers['authorization'] = req.headers['authorization'];
  if (req.headers['user-agent']) headers['user-agent'] = req.headers['user-agent'];
  // Vidarebefordra sessionskakan så cookie-baserad inloggning fungerar.
  if (req.headers['cookie']) headers['cookie'] = req.headers['cookie'];

  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined && req.body !== null) {
    body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (!headers['content-type']) headers['content-type'] = 'application/json';
  }

  try {
    const r = await fetch(target, { method: req.method, headers, body });
    const buf = Buffer.from(await r.arrayBuffer());
    res.status(r.status);
    const ct = r.headers.get('content-type');
    if (ct) res.setHeader('content-type', ct);
    const ra = r.headers.get('retry-after');
    if (ra) res.setHeader('retry-after', ra);
    // Skicka tillbaka Set-Cookie (httpOnly-sessionskakan) till webbläsaren.
    const setCookie =
      typeof r.headers.getSetCookie === 'function'
        ? r.headers.getSetCookie()
        : r.headers.get('set-cookie')
          ? [r.headers.get('set-cookie')]
          : [];
    if (setCookie.length) res.setHeader('set-cookie', setCookie);
    res.send(buf);
  } catch (e) {
    res.status(502).json({ error: 'proxy_error', message: 'Kunde inte nå servern. Prova igen.' });
  }
};
