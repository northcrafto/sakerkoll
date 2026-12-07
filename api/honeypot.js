// Honungsfälla — fångar scanners som letar /wp-admin, /.env, /phpmyadmin osv.
// Loggar IP + UA + ursprunglig sökväg till Vercel-loggen och svarar med en
// snäll men tydlig HTML-sida i säkerkolls stil. Status 200 så bot:en tror
// att den hittat något (gör fällan effektivare än 404).

module.exports = async function handler(req, res) {
  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.headers['x-real-ip'] ||
    req.connection?.remoteAddress ||
    'okänd';

  const ua = (req.headers['user-agent'] || 'okänd').slice(0, 240);
  const originalUrl =
    req.headers['x-vercel-original-url'] ||
    req.headers['x-forwarded-url'] ||
    req.url ||
    'okänd';
  const referer = req.headers['referer'] || '—';
  const method = req.method || 'GET';
  const time = new Date().toISOString();

  // Plocka ut event-typ om det är en beacon från ett formulärs honungsfält
  let reason = 'path_scan';
  let field = null;
  if (method === 'POST' && req.body && typeof req.body === 'object') {
    if (typeof req.body.reason === 'string') reason = req.body.reason.slice(0, 60);
    if (typeof req.body.field === 'string') field = req.body.field.slice(0, 60);
  }

  // Logga till Vercel-dashboard (backup)
  console.log(JSON.stringify({
    event: 'honeypot_hit',
    reason,
    field,
    ip,
    ua,
    method,
    path: originalUrl,
    referer,
    time,
  }));

  // Skicka vidare till mrrobot för persistent loggning + loggboken
  // Fire-and-await med kort timeout så funktionen inte hänger.
  // Samma hemliga header som api/proxy.js (x-sakerkoll-proxy = PROXY_SECRET) +
  // riktig klient-IP i x-sakerkoll-client-ip: servern litar bara på body.ip när
  // hemligheten stämmer — utan den attribueras träffen till Vercels egen IP.
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2000);
    await fetch('https://sk-api.skribia.com/sakerkoll-api/api/honeypot/log', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sakerkoll-proxy': process.env.SAKERKOLL_PROXY_SECRET || process.env.PROXY_SECRET || '',
        'x-sakerkoll-client-ip': ip,
      },
      body: JSON.stringify({ ip, ua, method, path: originalUrl, referer, reason, field }),
      signal: ctrl.signal,
    }).catch(() => {});
    clearTimeout(t);
  } catch {}

  // Aldrig cache:a — varje träff ska loggas
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  // Canary-header för honeypot-detektorer / forskare
  res.setHeader('X-Honeypot', 'sakerkoll');

  // Beacon från formulär-fälla → kort JSON, ingen HTML behövs
  if (method === 'POST' || method === 'OPTIONS') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(renderHtml({ ip, ua, originalUrl, referer, method, time }));
};

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHtml(d) {
  const ip = escapeHtml(d.ip);
  const ua = escapeHtml(d.ua);
  const path = escapeHtml(d.originalUrl);
  const referer = escapeHtml(d.referer);
  const method = escapeHtml(d.method);
  const time = escapeHtml(d.time);

  return `<!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Honeypot — Säkerkoll</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;1,9..144,400&family=Geist:wght@400;500&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root {
  --bg: #f4efe6; --ink: #0e2a47; --ink-soft: #3d5570; --ink-mute: #6b7a8f;
  --ink-faint: #a8b0bc; --line: rgba(14, 42, 71, 0.12); --paper: #faf6ed;
  --accent: #c76a4a; --accent-deep: #a85336;
  --serif: 'Fraunces', serif; --sans: 'Geist', -apple-system, sans-serif;
  --mono: 'Geist Mono', monospace;
}
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: var(--sans); background: var(--bg); color: var(--ink);
  font-size: 16px; line-height: 1.6; min-height: 100vh;
  display: flex; align-items: center; justify-content: center; padding: 60px 24px;
  position: relative; overflow-x: hidden;
}
body::before {
  content: ''; position: fixed; inset: 0; pointer-events: none;
  opacity: 0.35; z-index: 0; mix-blend-mode: multiply;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.055 0 0 0 0 0.165 0 0 0 0 0.28 0 0 0 0.15 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
}
main { max-width: 720px; width: 100%; position: relative; z-index: 1; }
.eyebrow {
  font-family: var(--mono); font-size: 0.72rem; letter-spacing: 0.18em;
  text-transform: uppercase; color: var(--accent-deep);
  display: inline-flex; align-items: center; gap: 10px;
}
.eyebrow::before { content: ''; width: 28px; height: 1px; background: var(--accent-deep); }
h1 {
  font-family: var(--serif); font-weight: 400;
  font-size: clamp(2.2rem, 5.5vw, 3.6rem);
  line-height: 1.02; letter-spacing: -0.03em;
  margin: 22px 0 24px; max-width: 18ch;
  font-variation-settings: 'opsz' 144;
}
h1 em { font-style: italic; color: var(--accent); }
.lead {
  color: var(--ink-soft); font-size: 1.1rem; max-width: 56ch;
  margin-bottom: 36px;
}
.lead strong { color: var(--ink); font-weight: 500; }
.log {
  background: var(--paper); border: 1px solid var(--line);
  border-left: 3px solid var(--accent);
  padding: 24px 26px; border-radius: 2px;
  font-family: var(--mono); font-size: 0.85rem;
  position: relative;
}
.log::before {
  content: 'din träff är loggad'; position: absolute;
  top: -10px; left: 20px; background: var(--bg);
  font-size: 0.62rem; letter-spacing: 0.18em; text-transform: uppercase;
  color: var(--accent-deep); padding: 0 10px;
}
.log dl { display: grid; grid-template-columns: 110px 1fr; gap: 10px 18px; }
.log dt { color: var(--ink-mute); font-size: 0.72rem; letter-spacing: 0.06em; text-transform: uppercase; padding-top: 2px; }
.log dd { color: var(--ink); word-break: break-all; line-height: 1.45; }
.log dd.dim { color: var(--ink-mute); }
.note {
  margin-top: 32px; font-style: italic; font-family: var(--serif);
  color: var(--ink-soft); font-size: 0.98rem;
  max-width: 54ch; line-height: 1.55;
}
.actions { margin-top: 36px; display: flex; gap: 14px; flex-wrap: wrap; }
.btn {
  font-family: var(--sans); font-size: 0.92rem; font-weight: 500;
  padding: 12px 22px; text-decoration: none; border-radius: 2px;
  transition: transform 0.15s, background 0.2s;
}
.btn-primary { background: var(--ink); color: var(--paper); }
.btn-primary:hover { background: var(--accent-deep); }
.btn-ghost { color: var(--ink); border: 1px solid var(--ink-soft); }
.btn-ghost:hover { background: var(--paper); }
.btn:active { transform: scale(0.98); }
.foot {
  margin-top: 48px; padding-top: 22px; border-top: 1px solid var(--line);
  font-family: var(--mono); font-size: 0.7rem; letter-spacing: 0.08em;
  color: var(--ink-mute);
}
.foot a { color: var(--ink-soft); text-decoration: none; }
.foot a:hover { color: var(--ink); }
@media (max-width: 560px) {
  .log dl { grid-template-columns: 1fr; gap: 4px 0; }
  .log dt { margin-top: 10px; }
}
</style>
</head>
<body>
<main>
  <div><span class="eyebrow">honeypot / vi ser dig</span></div>
  <h1>Vi ser <em>dig</em>.</h1>

  <div class="log">
    <dl>
      <dt>Tidpunkt</dt><dd>${time}</dd>
      <dt>IP</dt><dd>${ip}</dd>
      <dt>Metod</dt><dd>${method}</dd>
      <dt>Sökväg</dt><dd>${path}</dd>
      <dt>User-Agent</dt><dd class="dim">${ua}</dd>
      <dt>Referer</dt><dd class="dim">${referer}</dd>
    </dl>
  </div>

  <div class="foot">
    SÄKERKOLL · BATAK SOLUTIONS · <a href="/om">om sajten</a>
  </div>
</main>
</body>
</html>`;
}
