/* Säkerkoll community: röst- och videosamtal, en-till-en och i grupper (2026-12-03). Knapparna sitter som i
 * AdRaze-chatten, själva samtalsskärmen är svart som i Discord: en ruta per person med profilbilden (eller
 * kameran), grön ring runt den som pratar och en mikrofon-av-ikon.
 *
 * Ljud och bild går direkt mellan webbläsarna (WebRTC, krypterat med DTLS-SRTP). Servern är bara en brevlåda i
 * minnet (/calls/send, /calls/inbox) för signalerna. Allt innehåll i signalerna (SDP med ICE-kandidater, läget
 * för mikrofon/kamera) krypteras: en-till-en med kontaktens delade nyckel, i grupper med gruppnyckeln.
 *
 * En-till-en:  offer {sdp} → answer {sdp}, state {mic,cam}, end / decline / busy
 * Grupp (group_id med i varje signal, nät där alla kopplas till alla, högst MAX_GRUPP personer):
 *   gring          till alla: "X ringer i gruppen"
 *   join           till alla: "jag går med". Var och en som redan är med skickar då en offer till den nya,
 *                  så den nya aldrig behöver ringa upp någon själv (ingen krock när två går med samtidigt).
 *   offer / answer till en person (to_id), state till alla, alive var 15:e sekund (så andra ser att samtalet
 *                  pågår och kan gå med senare), end till alla när man lägger på.
 *
 * Bara STUN, ingen TURN: går ingen direkt förbindelse att öppna (vissa mobil- och företagsnät) bryts samtalet
 * med ett tydligt fel. Använder sidans globala state, active, myPriv, sharedCache, contactsCache, groupsCache,
 * ensureGroupKey, decryptMsg/encryptMsg och api. */
(function () {
  'use strict';
  if (!document.getElementById('app-view')) return;

  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const RING_MS = 30000, GRUPP_RING_MS = 45000, ALIVE_MS = 15000, PAGAR_MS = 40000, MAX_GRUPP = 6;
  const S = (d, w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const SVG = {
    lur: S('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'),
    kamera: S('<rect x="2" y="6" width="14" height="12" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3"/>'),
    kameraAv: S('<path d="M16 16v.5a1.5 1.5 0 0 1-1.5 1.5h-10A2.5 2.5 0 0 1 2 15.5v-7A2.5 2.5 0 0 1 4.5 6H6m4 0h4a2 2 0 0 1 2 2v3.5l5-3v9"/><path d="M3 3l18 18"/>'),
    lagg: S('<path d="M3.4 13.6c5-4.5 12.2-4.5 17.2 0 .6.5.7 1.4.2 2l-1.4 1.7c-.4.5-1.2.6-1.7.3l-2.4-1.4c-.4-.2-.6-.7-.6-1.1v-1.6a12 12 0 0 0-5.4 0v1.6c0 .4-.2.9-.6 1.1l-2.4 1.4c-.5.3-1.3.2-1.7-.3l-1.4-1.7c-.5-.6-.4-1.5.2-2z"/>'),
    mik: S('<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/>'),
    mikAv: S('<path d="M15 9.3V5.5a3 3 0 0 0-5.9-.8M9 9v2.5a3 3 0 0 0 5.1 2.1M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 11.2 5.6M12 18v3.5M3 3l18 18"/>'),
    vand: S('<path d="M20 7h-3l-2-3H9L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2"/>'),
    las: S('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  };
  const nyttId = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const tid = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };
  const escH = (t) => (typeof esc === 'function' ? esc(t) : String(t));
  function insamlad(pc, ms) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((ok) => {
      const t = setTimeout(klar, ms || 3000);
      function klar() { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', kolla); ok(); }
      function kolla() { if (pc.iceGatheringState === 'complete') klar(); }
      pc.addEventListener('icegatheringstatechange', kolla);
    });
  }
  async function nyckelFor(id) {
    if (sharedCache[id]) return sharedCache[id];
    let pub = null;
    const c = (typeof contactsCache !== 'undefined' ? contactsCache : []).find(x => x.id === id);
    if (c && c.public_key) pub = c.public_key; else pub = await getPubKey(id);
    sharedCache[id] = await deriveSharedKey(myPriv, pub);
    return sharedCache[id];
  }
  async function gruppInfo(gid) {
    const g = (typeof groupsCache !== 'undefined' ? groupsCache : []).find(x => x.id === gid);
    if (!g) return null;
    const nyckel = await ensureGroupKey(g);
    let namn = 'Grupp'; try { namn = await decryptMsg(nyckel, g.name_enc); } catch {}
    return { id: gid, namn, nyckel };
  }
  // skicka till en person (to) och/eller hela gruppen (grupp-id utan to)
  const skicka = (o) => api('/calls/send', { method: 'POST', body: { to_id: o.to || null, group_id: o.grupp || null, call_id: o.id, kind: o.kind, data: o.data || null, video: !!o.video } });
  const sig = (sm, kind, to, data) => skicka({ to, grupp: sm.grupp ? sm.grupp.id : null, id: sm.id, kind, data, video: sm.video }).catch(() => {});
  const krypt = async (sm, obj) => encryptMsg(sm.nyckel, JSON.stringify(obj));

  // ===== Ljud (syntetiserat, inga filer) =====
  let ljudCtx = null, ljudT = null;
  function actx() { if (!ljudCtx) ljudCtx = new (window.AudioContext || window.webkitAudioContext)(); if (ljudCtx.state === 'suspended') ljudCtx.resume().catch(() => {}); return ljudCtx; }
  function ton(ctx, f, t0, len, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + len + 0.05);
  }
  function spela(typ) {
    if (typ !== 'in-kort' && typ !== 'ut-kort') tyst();
    let ctx; try { ctx = actx(); } catch { return; }
    const en = () => {
      const t = ctx.currentTime + 0.02;
      if (typ === 'in') { [659, 784, 988].forEach((f, i) => { ton(ctx, f, t + i * 0.16, 0.9, 0.11); ton(ctx, f, t + 0.9 + i * 0.16, 0.9, 0.11); }); }
      else if (typ === 'ut') { ton(ctx, 440, t, 1.1, 0.05); ton(ctx, 480, t, 1.1, 0.04); }
      else if (typ === 'slut' || typ === 'ut-kort') { ton(ctx, 523, t, 0.25, 0.07); ton(ctx, 392, t + 0.18, 0.4, 0.07); }
      else if (typ === 'in-kort') { ton(ctx, 392, t, 0.25, 0.07); ton(ctx, 523, t + 0.18, 0.4, 0.07); }
    };
    en();
    if (typ === 'in') ljudT = setInterval(en, 3000);
    if (typ === 'ut') ljudT = setInterval(en, 3500);
  }
  function tyst() { if (ljudT) { clearInterval(ljudT); ljudT = null; } }

  // ===== Stil =====
  const css = document.createElement('style');
  css.textContent = `
#app-view .head-btn { width: 34px; height: 34px; flex-shrink: 0; border-radius: 50%; border: none; background: transparent; color: var(--ink-soft); display: none; place-items: center; cursor: pointer; transition: background .15s, color .15s; padding: 0; }
#app-view .head-btn.show { display: grid; }
#app-view .head-btn:hover:not(:disabled) { background: var(--bg-alt); color: var(--accent-deep); }
#app-view .head-btn svg { width: 18px; height: 18px; }
#app-view .head-btn.first { margin-left: auto; }
#app-view .head-btn.first ~ .fs-btn, #app-view .head-btn.first ~ #chat-info { margin-left: 0; }
#app-view .join-btn { display: none; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; border: none; background: #23a55a; color: #fff; font: 650 12.5px var(--sans); cursor: pointer; flex-shrink: 0; animation: coPuls 1.7s ease-in-out infinite; }
#app-view .join-btn.show { display: inline-flex; }
#app-view .join-btn svg { width: 15px; height: 15px; }
#app-view .join-btn:hover { background: #2dc26b; }

.call-ov { position: fixed; inset: 0; z-index: 390; display: flex; flex-direction: column; background: #000; color: #f2f3f5; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; animation: coIn .3s cubic-bezier(.2,.7,.2,1); }
.call-ov[hidden] { display: none; }
.co-top { display: flex; align-items: center; gap: 10px; padding: 14px 18px; flex-shrink: 0; }
.co-top .co-title { font-weight: 700; font-size: 15px; max-width: 50vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.co-status { font: 500 12.5px ui-monospace, "SF Mono", Menlo, monospace; color: #b5bac1; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.co-lock { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #949ba4; flex-shrink: 0; }
.co-lock svg { width: 13px; height: 13px; }
.co-stage { flex: 1; min-height: 0; display: grid; justify-content: center; align-content: center; gap: 10px; padding: 4px 16px; }
.tile { position: relative; background: #2b2d31; border-radius: 12px; overflow: hidden; display: grid; place-items: center; transition: box-shadow .12s; }
.tile.talar { box-shadow: 0 0 0 3px #23a55a, 0 0 0 4px #000; }
.tile video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #000; display: none; }
.tile.kam video { display: block; }
.tile.jag video { transform: scaleX(-1); }
.tile.jag.bak video { transform: none; }
.t-av { width: clamp(56px, 32%, 112px); aspect-ratio: 1; border-radius: 50%; overflow: hidden; background: #5865f2; color: #fff; display: grid; place-items: center; font-size: clamp(20px, 3.4vw, 40px); font-weight: 700; transition: box-shadow .12s; }
.tile.kam .t-av { display: none; }
.tile.talar:not(.kam) .t-av { box-shadow: 0 0 0 4px #23a55a; }
.t-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
.t-namn { position: absolute; left: 10px; bottom: 10px; display: inline-flex; align-items: center; gap: 6px; max-width: calc(100% - 20px); padding: 4px 9px; border-radius: 6px; background: rgba(0,0,0,.6); font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-mute { display: none; width: 15px; height: 15px; color: #f23f43; flex-shrink: 0; }
.t-mute svg { width: 15px; height: 15px; }
.tile.tyst .t-mute { display: inline-flex; }
.tile.ringer .t-av { animation: coPulsAv 1.6s ease-in-out infinite; }
.tile.vantar .t-av { opacity: .45; }
@keyframes coPulsAv { 0%, 100% { box-shadow: 0 0 0 0 rgba(88,101,242,.55); } 50% { box-shadow: 0 0 0 14px rgba(88,101,242,0); } }
.co-ringvy { flex: 1; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 0 20px; }
.call-ov.in-ring .co-ringvy { display: flex; }
.call-ov.in-ring .co-stage { display: none; }
.co-ringvy .t-av { width: 132px; font-size: 48px; animation: coPulsAv 1.6s ease-in-out infinite; margin-bottom: 14px; }
.co-ringvy .t-av.grupp { background: #ff4b1f; }
.co-ringvy .rv-namn { font-size: 26px; font-weight: 700; max-width: 90vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.co-ringvy .rv-sub { font-size: 15px; color: #b5bac1; max-width: 90vw; }
.co-bar { display: flex; justify-content: center; align-items: center; gap: 12px; padding: 14px 16px calc(22px + env(safe-area-inset-bottom)); flex-shrink: 0; }
.co-btn { width: 56px; height: 56px; border-radius: 50%; border: none; display: grid; place-items: center; cursor: pointer; color: #f2f3f5; background: #2b2d31; transition: background .15s, transform .12s; }
.co-btn svg { width: 24px; height: 24px; }
.co-btn:hover { background: #3a3c42; }
.co-btn:active { transform: scale(.95); }
.co-btn:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.co-btn.av { background: #f2f3f5; color: #1e1f22; }
.co-btn.av:hover { background: #fff; }
.co-btn.rod { width: 72px; border-radius: 28px; background: #da373c; color: #fff; }
.co-btn.rod:hover { background: #e5484d; }
.co-btn.gron { width: 72px; border-radius: 28px; background: #23a55a; color: #fff; animation: coPuls 1.7s ease-in-out infinite; }
.co-btn.gron:hover { background: #2dc26b; }
@keyframes coPuls { 0%, 100% { box-shadow: 0 0 0 0 rgba(35,165,90,.55); } 50% { box-shadow: 0 0 0 12px rgba(35,165,90,0); } }
@keyframes coIn { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .call-ov, .co-btn.gron, .tile.ringer .t-av, .co-ringvy .t-av, #app-view .join-btn { animation: none !important; } }
@media (max-width: 700px) { .co-btn { width: 52px; height: 52px; } .co-stage { padding: 4px 8px; gap: 8px; } }
`;
  document.head.appendChild(css);

  // ===== Knappar i chattens topp =====
  const head = document.querySelector('#app-view .chat-head');
  const fs = document.getElementById('chat-fullscreen');
  const info = document.getElementById('chat-info');
  const mk = (cls, title, ikon) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = ikon; return b; };
  const knappRost = mk('head-btn first', 'Ring', SVG.lur);
  const knappVideo = mk('head-btn', 'Videosamtal', SVG.kamera);
  const knappGaMed = mk('join-btn', 'Gå med i samtalet', SVG.lur + '<span>Gå med</span>');
  if (head && fs) { const fore = info || fs; head.insertBefore(knappGaMed, fore); head.insertBefore(knappRost, fore); head.insertBefore(knappVideo, fore); }
  const pagaende = {};   // group_id -> { id, ts, video } (gruppsamtal som pågår, enligt gring/join/alive)
  function pagarI(gid) { const p = pagaende[gid]; return p && Date.now() - p.ts < PAGAR_MS ? p : null; }
  function visaKnappar() {
    const kind = active && active.kind;
    const ja = kind === 'contact' || kind === 'group';
    const p = kind === 'group' && !samtal ? pagarI(active.id) : null;
    knappRost.classList.toggle('show', ja && !p); knappVideo.classList.toggle('show', ja && !p);
    knappGaMed.classList.toggle('show', !!p);
    knappRost.title = kind === 'group' ? 'Ring gruppen' : 'Ring';
    knappVideo.title = kind === 'group' ? 'Videosamtal med gruppen' : 'Videosamtal';
  }
  if (typeof showChatUI === 'function') {
    const orig = showChatUI;
    showChatUI = function () { const r = orig.apply(this, arguments); setTimeout(visaKnappar, 0); return r; };   // eslint-disable-line no-global-assign
  }
  if (typeof closeChat === 'function') {
    const orig2 = closeChat;
    closeChat = function () { const r = orig2.apply(this, arguments); visaKnappar(); return r; };   // eslint-disable-line no-global-assign
  }
  knappRost.addEventListener('click', () => starta(false));
  knappVideo.addEventListener('click', () => starta(true));
  knappGaMed.addEventListener('click', () => { if (active && active.kind === 'group') { const p = pagarI(active.id); if (p) gaMed(active.id, p.id, p.video); } });

  // ===== Samtalsskärmen =====
  const ov = document.createElement('div');
  ov.className = 'call-ov'; ov.hidden = true; ov.setAttribute('translate', 'no');
  ov.innerHTML = '<div class="co-top"><span class="co-title"></span><span class="co-status"></span><span class="co-lock">' + SVG.las + 'Krypterat</span></div>' +
    '<div class="co-stage"></div>' +
    '<div class="co-ringvy"><span class="t-av"></span><div class="rv-namn"></div><div class="rv-sub"></div></div>' +
    '<div class="co-bar"></div>';
  document.body.appendChild(ov);
  const el = (s) => ov.querySelector(s);
  const stage = el('.co-stage');
  function nyRuta(cls) {
    const t = document.createElement('div');
    t.className = 'tile ' + cls;
    t.innerHTML = '<video autoplay playsinline muted></video><span class="t-av"></span><span class="t-namn"><span class="t-mute">' + SVG.mikAv + '</span><span class="t-txt"></span></span>';
    return t;
  }
  const tJag = nyRuta('jag');

  let samtal = null;
  /* samtal = { id, grupp: null | {id, namn, nyckel}, titel, video, ut, fas: ringer|ansluter|pagar|slut, lokal, nyckel,
       peers: Map(uid -> { id, namn, pc, tile, audio, deras, harBild, offerSdp, tappT }), start, timer, ringT, aliveT,
       meddelande, kameror, fram, avsandare } */
  function peer(sm, id, namn) {
    let p = sm.peers.get(id);
    if (!p) {
      p = { id, namn: namn || '?', deras: {}, tile: nyRuta('dem'), audio: document.createElement('audio') };
      p.audio.autoplay = true;
      p.tile.appendChild(p.audio);
      sm.peers.set(id, p);
    }
    if (namn) p.namn = namn;
    return p;
  }
  function slappPeer(sm, id) {
    const p = sm.peers.get(id); if (!p) return;
    clearTimeout(p.tappT);
    try { p.pc && p.pc.close(); } catch {}
    try { p.audio.srcObject = null; p.tile.querySelector('video').srcObject = null; } catch {}
    p.tile.dataset.borta = '1';
    p.tile.remove();
    sm.peers.delete(id);
  }

  function layout() {
    const rutor = stage.children.length; if (!rutor) return;
    const W = stage.clientWidth - 32, H = stage.clientHeight - 8, gap = 10;
    let bast = null;
    for (let cols = 1; cols <= rutor; cols++) {
      const rows = Math.ceil(rutor / cols);
      let w = (W - gap * (cols - 1)) / cols, h = w / 1.6;
      if (h * rows + gap * (rows - 1) > H) { h = (H - gap * (rows - 1)) / rows; w = Math.min(w, h * 1.6); }
      if (!bast || w * h > bast.w * bast.h) bast = { cols, w, h };
    }
    stage.style.gridTemplateColumns = 'repeat(' + bast.cols + ', ' + Math.floor(bast.w) + 'px)';
    stage.style.gridAutoRows = Math.floor(bast.h) + 'px';
  }
  window.addEventListener('resize', () => { if (samtal) layout(); });

  function rita() {
    const sm = samtal; if (!sm) { ov.hidden = true; return; }
    ov.hidden = false;
    const inRing = !sm.ut && sm.fas === 'ringer';
    ov.classList.toggle('in-ring', inRing);
    el('.co-title').textContent = sm.titel;
    if (inRing) {
      const av = el('.co-ringvy .t-av');
      av.classList.toggle('grupp', !!sm.grupp);
      av.innerHTML = sm.grupp ? '#' : avatarInner(sm.avsandare);
      el('.rv-namn').textContent = sm.grupp ? sm.grupp.namn : sm.avsandare;
      el('.rv-sub').textContent = sm.grupp ? sm.avsandare + (sm.video ? ' startade ett videosamtal' : ' ringer gruppen') : (sm.video ? 'Videosamtal' : 'Röstsamtal');
    }
    // rutorna: först de andra, sist jag
    const lokal = sm.lokal;
    const ljud = lokal && lokal.getAudioTracks()[0];
    const bild = lokal && lokal.getVideoTracks()[0];
    const mikPa = !!(ljud && ljud.enabled), kamPa = !!(bild && bild.enabled);
    const ordning = [];
    for (const p of sm.peers.values()) {
      p.tile.querySelector('.t-av').innerHTML = avatarInner(p.namn);
      p.tile.querySelector('.t-txt').textContent = p.namn;
      const ansluten = p.pc && p.pc.connectionState === 'connected';
      p.tile.classList.toggle('ringer', !sm.grupp && (sm.fas === 'ringer' || sm.fas === 'ansluter'));
      p.tile.classList.toggle('vantar', !!sm.grupp && !ansluten);
      p.tile.classList.toggle('tyst', p.deras.mic === false);
      p.tile.classList.toggle('kam', !!(ansluten && p.harBild && p.deras.cam !== false));
      ordning.push(p.tile);
    }
    tJag.querySelector('.t-av').innerHTML = avatarInner(state.username);
    tJag.querySelector('.t-txt').textContent = state.username + ' (du)';
    tJag.classList.toggle('tyst', !!ljud && !mikPa);
    tJag.classList.toggle('kam', kamPa);
    tJag.classList.toggle('bak', sm.fram === false);
    ordning.push(tJag);
    ordning.forEach((t, i) => { if (stage.children[i] !== t) stage.insertBefore(t, stage.children[i] || null); });
    while (stage.children.length > ordning.length) stage.lastChild.remove();
    layout();
    status();
    const bar = el('.co-bar'); bar.innerHTML = '';
    const knapp = (cls, ikon, text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'co-btn ' + cls; b.innerHTML = ikon; b.title = text; b.setAttribute('aria-label', text); b.addEventListener('click', fn); bar.appendChild(b); return b; };
    if (sm.fas === 'slut') return;
    if (inRing) {
      knapp('rod', SVG.lagg, 'Avböj', () => avboj());
      knapp('gron', sm.video ? SVG.kamera : SVG.lur, sm.grupp ? 'Gå med' : 'Svara', () => svara());
      return;
    }
    if (ljud) knapp(mikPa ? '' : 'av', mikPa ? SVG.mik : SVG.mikAv, mikPa ? 'Stäng av mikrofonen' : 'Slå på mikrofonen', () => { ljud.enabled = !ljud.enabled; skickaLage(); rita(); });
    if (bild) knapp(kamPa ? '' : 'av', kamPa ? SVG.kamera : SVG.kameraAv, kamPa ? 'Stäng av kameran' : 'Slå på kameran', () => { bild.enabled = !bild.enabled; skickaLage(); rita(); });
    if (bild && sm.kameror > 1) knapp('', SVG.vand, 'Vänd kameran', () => vandKamera());
    knapp('rod', SVG.lagg, 'Lägg på', () => laggPa());
  }
  function status() {
    const sm = samtal; if (!sm) return;
    let t = '';
    const n = [...sm.peers.values()].filter(p => p.pc && p.pc.connectionState === 'connected').length;
    if (sm.meddelande) t = sm.meddelande;
    else if (sm.fas === 'ringer') t = sm.ut ? (sm.grupp ? 'Ringer gruppen…' : 'Ringer…') : '';
    else if (sm.fas === 'ansluter') t = 'Ansluter…';
    else if (sm.fas === 'pagar') t = tid((Date.now() - sm.start) / 1000) + (sm.grupp ? ' · ' + (n + 1) + ' i samtalet' : '');
    el('.co-status').textContent = t;
  }
  async function skickaLage() {
    const sm = samtal; if (!sm || !sm.nyckel || !sm.lokal) return;
    const a = sm.lokal.getAudioTracks()[0], v = sm.lokal.getVideoTracks()[0];
    try {
      const data = await krypt(sm, { mic: !!(a && a.enabled), cam: !!(v && v.enabled) });
      if (sm.grupp) sig(sm, 'state', null, data);
      else for (const p of sm.peers.values()) sig(sm, 'state', p.id, data);
    } catch {}
  }

  // Vem pratar: ljudnivå från mikrofonen och från varje persons ström
  function lyssna(sm, strom, tile) {
    try {
      const ctx = actx();
      const src = ctx.createMediaStreamSource(strom), an = ctx.createAnalyser();
      an.fftSize = 512; src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let senast = 0;
      const id = setInterval(() => {
        if (samtal !== sm || tile.dataset.borta) { clearInterval(id); try { src.disconnect(); } catch {} tile.classList.remove('talar'); return; }
        an.getByteTimeDomainData(buf);
        let s = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; s += x * x; }
        if (Math.sqrt(s / buf.length) > 0.035 && !tile.classList.contains('tyst')) senast = Date.now();
        tile.classList.toggle('talar', Date.now() - senast < 300);
      }, 80);
    } catch {}
  }

  async function media(video) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Webbläsaren kan inte ringa. Prova en nyare webbläsare.');
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw new Error(video ? 'Du måste tillåta mikrofon och kamera för att ringa video.' : 'Du måste tillåta mikrofonen för att ringa.');
      if (e && e.name === 'NotFoundError') throw new Error(video ? 'Hittade ingen kamera eller mikrofon.' : 'Hittade ingen mikrofon.');
      throw new Error('Kunde inte starta ' + (video ? 'kameran' : 'mikrofonen') + '.');
    }
  }
  async function raknaKameror() { try { const d = await navigator.mediaDevices.enumerateDevices(); return d.filter(x => x.kind === 'videoinput').length; } catch { return 1; } }
  async function startaMedia(sm) {
    sm.lokal = await media(sm.video);
    if (samtal !== sm) { sm.lokal.getTracks().forEach(t => t.stop()); throw new Error(''); }
    tJag.querySelector('video').srcObject = sm.lokal;
    lyssna(sm, sm.lokal, tJag);
    if (sm.video) sm.kameror = await raknaKameror();
  }

  function nyPc(sm, p) {
    const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
    p.pc = pc;
    sm.lokal.getTracks().forEach(t => pc.addTrack(t, sm.lokal));
    pc.ontrack = (ev) => {
      const strom = ev.streams[0] || new MediaStream([ev.track]);
      if (ev.track.kind === 'audio') {
        p.audio.srcObject = strom; p.audio.play().catch(() => {});
        lyssna(sm, new MediaStream([ev.track]), p.tile);
      } else {
        const v = p.tile.querySelector('video'); v.srcObject = strom; v.play().catch(() => {});
        p.harBild = true; rita();
      }
    };
    pc.onconnectionstatechange = () => {
      if (samtal !== sm || p.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        clearTimeout(p.tappT); clearTimeout(sm.anslT);
        if (sm.fas !== 'pagar') { sm.fas = 'pagar'; sm.start = Date.now(); tyst(); clearTimeout(sm.ringT); sm.timer = setInterval(status, 1000); }
        else if (sm.grupp) spela('in-kort');
        rita(); skickaLage();
      } else if (s === 'failed' || s === 'disconnected') {
        clearTimeout(p.tappT);
        p.tappT = setTimeout(() => {
          if (samtal !== sm || p.pc !== pc || pc.connectionState === 'connected') return;
          if (sm.grupp) { slappPeer(sm, p.id); rita(); kollaEnsam(sm); }
          else { sig(sm, 'end', p.id); avsluta(s === 'failed' ? 'Samtalet gick inte att koppla upp. Nätet kanske blockerar direkta samtal.' : 'Samtalet bröts.', true); }
        }, s === 'failed' ? 1500 : 8000);
      }
    };
    return pc;
  }
  async function skickaOffer(sm, p) {
    const pc = nyPc(sm, p);
    await pc.setLocalDescription(await pc.createOffer());
    await insamlad(pc, 3000);
    if (samtal !== sm || p.pc !== pc) return;
    await sig(sm, 'offer', p.id, await krypt(sm, { sdp: pc.localDescription.sdp }));
  }
  async function svaraOffer(sm, p, sdp) {
    const pc = nyPc(sm, p);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await insamlad(pc, 3000);
    if (samtal !== sm || p.pc !== pc) return;
    await sig(sm, 'answer', p.id, await krypt(sm, { sdp: pc.localDescription.sdp }));
  }
  function startaAlive(sm) {
    clearInterval(sm.aliveT);
    if (sm.grupp) sm.aliveT = setInterval(() => { if (samtal === sm) sig(sm, 'alive'); }, ALIVE_MS);
  }
  function kollaEnsam(sm) {
    if (samtal === sm && sm.grupp && sm.fas === 'pagar' && sm.peers.size === 0) {
      sig(sm, 'end');
      avsluta('Alla andra har lagt på', true);
    }
  }

  // ===== Ringa, svara, gå med =====
  function starta(video) {
    if (samtal) { alert('Du är redan i ett samtal.'); return; }
    if (!active) return;
    if (active.kind === 'contact') return ringKontakt(active.id, active.name, video);
    if (active.kind === 'group') return ringGrupp(active.id, video);
  }
  async function ringKontakt(id, namn, video) {
    const sm = { id: nyttId(), titel: namn, video: !!video, ut: true, fas: 'ringer', peers: new Map(), grupp: null };
    samtal = sm;
    const p = peer(sm, id, namn);
    rita();
    try {
      await startaMedia(sm);
      rita(); spela('ut');
      sm.nyckel = await nyckelFor(id);
      const pc = nyPc(sm, p);
      await pc.setLocalDescription(await pc.createOffer());
      await insamlad(pc, 3000);
      if (samtal !== sm) return;
      const data = await krypt(sm, { sdp: pc.localDescription.sdp });
      await skicka({ to: id, id: sm.id, kind: 'offer', data, video });
      sm.ringT = setTimeout(() => { if (samtal === sm && sm.fas === 'ringer') { sig(sm, 'end', id); avsluta('Inget svar', true); } }, RING_MS);
    } catch (e) {
      if (samtal === sm) avsluta(e.message || 'Kunde inte ringa.', true);
    }
  }
  async function ringGrupp(gid, video) {
    const g = await gruppInfo(gid).catch(() => null);
    if (!g) { alert('Kunde inte öppna gruppen.'); return; }
    if (samtal) return;
    const sm = { id: nyttId(), titel: g.namn, grupp: g, nyckel: g.nyckel, video: !!video, ut: true, fas: 'ringer', peers: new Map() };
    samtal = sm;
    rita();
    try {
      await startaMedia(sm);
      rita(); spela('ut');
      await skicka({ grupp: gid, id: sm.id, kind: 'gring', video });
      pagaende[gid] = { id: sm.id, ts: Date.now(), video: sm.video };
      startaAlive(sm);
      sm.ringT = setTimeout(() => { if (samtal === sm && sm.peers.size === 0) { sig(sm, 'end'); avsluta('Ingen svarade', true); } }, GRUPP_RING_MS);
    } catch (e) {
      if (samtal === sm) avsluta(e.message || 'Kunde inte ringa.', true);
    }
  }
  async function gaMed(gid, callId, video) {
    if (samtal) return;
    const g = await gruppInfo(gid).catch(() => null);
    if (!g) return;
    const sm = { id: callId, titel: g.namn, grupp: g, nyckel: g.nyckel, video: !!video, ut: true, fas: 'ansluter', peers: new Map() };
    samtal = sm;
    await anslutGrupp(sm);
  }
  async function anslutGrupp(sm) {
    sm.ut = true; sm.fas = 'ansluter'; tyst(); clearTimeout(sm.ringT); rita();
    try {
      await startaMedia(sm);
      rita();
      await sig(sm, 'join');
      startaAlive(sm);
      sm.anslT = setTimeout(() => { if (samtal === sm && sm.fas !== 'pagar') { sig(sm, 'end'); avsluta(sm.peers.size ? 'Samtalet gick inte att koppla upp. Nätet kanske blockerar direkta samtal.' : 'Samtalet är redan slut', true); } }, 20000);
    } catch (e) {
      if (samtal === sm) avsluta(e.message || 'Kunde inte gå med.', true);
    }
  }
  async function svara() {
    const sm = samtal; if (!sm || sm.ut || sm.fas !== 'ringer') return;
    if (sm.grupp) return anslutGrupp(sm);
    tyst(); sm.fas = 'ansluter'; clearTimeout(sm.ringT); rita();
    const p = [...sm.peers.values()][0];
    try {
      await startaMedia(sm);
      rita();
      await svaraOffer(sm, p, p.offerSdp);
      sm.anslT = setTimeout(() => { if (samtal === sm && sm.fas !== 'pagar') { sig(sm, 'end', p.id); avsluta('Samtalet gick inte att koppla upp. Nätet kanske blockerar direkta samtal.', true); } }, 25000);
    } catch (e) {
      sig(sm, 'decline', p.id);
      if (samtal === sm) avsluta(e.message || 'Kunde inte svara.', true);
    }
  }
  function avboj() {
    const sm = samtal; if (!sm) return;
    if (!sm.grupp) sig(sm, 'decline', [...sm.peers.keys()][0]);
    avsluta('', false);
  }
  function laggPa() {
    const sm = samtal; if (!sm) return;
    if (sm.grupp) sig(sm, 'end'); else for (const id of sm.peers.keys()) sig(sm, 'end', id);
    avsluta('Du lade på', true);
  }

  async function vandKamera() {
    const sm = samtal; if (!sm) return;
    const fram = sm.fram === false;
    try {
      const ny = await navigator.mediaDevices.getUserMedia({ video: { facingMode: fram ? 'user' : 'environment' } });
      const spar = ny.getVideoTracks()[0];
      const gammal = sm.lokal.getVideoTracks()[0];
      spar.enabled = gammal ? gammal.enabled : true;
      for (const p of sm.peers.values()) {
        const sender = p.pc && p.pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender) await sender.replaceTrack(spar);
      }
      if (gammal) { sm.lokal.removeTrack(gammal); gammal.stop(); }
      sm.lokal.addTrack(spar);
      sm.fram = fram;
      tJag.querySelector('video').srcObject = sm.lokal;
      rita();
    } catch {}
  }

  function avsluta(text, visa) {
    const sm = samtal; if (!sm) return;
    tyst();
    clearTimeout(sm.ringT); clearTimeout(sm.anslT); clearInterval(sm.timer); clearInterval(sm.aliveT);
    for (const id of [...sm.peers.keys()]) { const p = sm.peers.get(id); clearTimeout(p.tappT); try { p.pc && p.pc.close(); } catch {} try { p.audio.srcObject = null; } catch {} }
    try { sm.lokal && sm.lokal.getTracks().forEach(t => t.stop()); } catch {}
    tJag.querySelector('video').srcObject = null;
    tJag.classList.remove('talar', 'kam', 'tyst');
    if (sm.grupp) delete pagaende[sm.grupp.id];
    if (visa && text) {
      sm.meddelande = text; sm.fas = 'slut';
      ov.classList.remove('in-ring');
      stage.querySelectorAll('.tile').forEach(t => t.classList.remove('talar'));
      status(); el('.co-bar').innerHTML = '';
      spela('slut');
      setTimeout(() => { if (samtal === sm) stang(); }, 1800);
    } else stang();
    function stang() { samtal = null; ov.hidden = true; stage.innerHTML = ''; visaKnappar(); }
  }

  // ===== Brevlådan =====
  async function hantera(p) {
    const sm = samtal;
    // --- grupp ---
    if (p.group_id) {
      if (p.kind === 'gring' || p.kind === 'join' || p.kind === 'alive') pagaende[p.group_id] = { id: p.call_id, ts: p.ts, video: !!p.video };
      if (p.kind === 'gring') {
        if (sm || Date.now() - p.ts > GRUPP_RING_MS) return;
        const g = await gruppInfo(p.group_id).catch(() => null);
        if (!g || samtal) return;
        const ny = { id: p.call_id, titel: g.namn, grupp: g, nyckel: g.nyckel, video: !!p.video, ut: false, fas: 'ringer', peers: new Map(), avsandare: p.from_name, ringerId: p.from_id };
        samtal = ny;
        ny.ringT = setTimeout(() => { if (samtal === ny && ny.fas === 'ringer') avsluta('', false); }, RING_MS);
        rita(); spela('in');
        notis(p.from_name + ' ringer i ' + g.namn);
        return;
      }
      if (!sm || !sm.grupp || sm.id !== p.call_id || sm.grupp.id !== p.group_id) return;
      if (sm.fas === 'ringer' && !sm.ut) {   // vi har inte svarat än
        if (p.kind === 'join') sm.joinSett = true;   // någon annan har gått med, samtalet lever även om den som ringde lägger på
        if (p.kind === 'end' && p.from_id === sm.ringerId && !sm.joinSett) avsluta('', false);
        return;
      }
      if (p.kind === 'join') {
        if (sm.peers.size >= MAX_GRUPP - 1) return;
        const gammal = sm.peers.get(p.from_id);
        if (gammal && gammal.pc && gammal.pc.connectionState === 'connected') return;
        if (gammal) slappPeer(sm, p.from_id);
        const pe = peer(sm, p.from_id, p.from_name);
        clearTimeout(sm.ringT);
        rita();
        skickaOffer(sm, pe).catch(() => { slappPeer(sm, p.from_id); rita(); });
      } else if (p.kind === 'offer') {
        let sdp; try { sdp = JSON.parse(await decryptMsg(sm.nyckel, p.data)).sdp; } catch { return; }
        const fore = sm.peers.get(p.from_id);
        if (fore && fore.pc) {
          // båda skickade offer samtidigt (gick med på samma gång): den med lägst id behåller sin
          if (fore.pc.signalingState === 'have-local-offer' && state.id < p.from_id) return;
          if (fore.pc.connectionState === 'connected') return;
        }
        if (fore) slappPeer(sm, p.from_id);
        const pe = peer(sm, p.from_id, p.from_name);
        rita();
        svaraOffer(sm, pe, sdp).catch(() => { slappPeer(sm, p.from_id); rita(); });
      } else if (p.kind === 'answer') {
        const pe = sm.peers.get(p.from_id); if (!pe || !pe.pc) return;
        try { const sdp = JSON.parse(await decryptMsg(sm.nyckel, p.data)).sdp; await pe.pc.setRemoteDescription({ type: 'answer', sdp }); } catch {}
      } else if (p.kind === 'state') {
        const pe = sm.peers.get(p.from_id); if (!pe) return;
        try { pe.deras = JSON.parse(await decryptMsg(sm.nyckel, p.data)) || {}; rita(); } catch {}
      } else if (p.kind === 'end') {
        if (sm.peers.has(p.from_id)) { slappPeer(sm, p.from_id); spela('ut-kort'); rita(); kollaEnsam(sm); }
      }
      return;
    }
    // --- en-till-en ---
    if (p.kind === 'offer') {
      if (Date.now() - p.ts > RING_MS) return;
      if (sm) { if (sm.id !== p.call_id) skicka({ to: p.from_id, id: p.call_id, kind: 'busy' }).catch(() => {}); return; }
      let nyckel, sdp;
      try { nyckel = await nyckelFor(p.from_id); sdp = JSON.parse(await decryptMsg(nyckel, p.data)).sdp; } catch { return; }
      if (samtal) return;
      const ny = { id: p.call_id, titel: p.from_name, grupp: null, video: !!p.video, ut: false, fas: 'ringer', nyckel, peers: new Map(), avsandare: p.from_name };
      samtal = ny;
      peer(ny, p.from_id, p.from_name).offerSdp = sdp;
      ny.ringT = setTimeout(() => { if (samtal === ny && ny.fas === 'ringer') avsluta('Missat samtal', true); }, RING_MS);
      rita(); spela('in');
      notis(p.from_name + (p.video ? ' ringer video' : ' ringer'));
      return;
    }
    if (!sm || sm.grupp || sm.id !== p.call_id || !sm.peers.has(p.from_id)) return;
    const pe = sm.peers.get(p.from_id);
    if (p.kind === 'answer' && sm.ut && pe.pc && sm.fas === 'ringer') {
      try {
        const sdp = JSON.parse(await decryptMsg(sm.nyckel, p.data)).sdp;
        clearTimeout(sm.ringT); tyst(); sm.fas = 'ansluter'; rita();
        await pe.pc.setRemoteDescription({ type: 'answer', sdp });
        sm.anslT = setTimeout(() => { if (samtal === sm && sm.fas !== 'pagar') { sig(sm, 'end', pe.id); avsluta('Samtalet gick inte att koppla upp. Nätet kanske blockerar direkta samtal.', true); } }, 25000);
      } catch { avsluta('Samtalet gick inte att koppla upp.', true); }
    } else if (p.kind === 'state') {
      try { pe.deras = JSON.parse(await decryptMsg(sm.nyckel, p.data)) || {}; rita(); } catch {}
    } else if (p.kind === 'decline') avsluta('Samtalet avböjdes', true);
    else if (p.kind === 'busy') avsluta('Upptaget', true);
    else if (p.kind === 'end') avsluta(sm.fas === 'ringer' && !sm.ut ? 'Missat samtal' : 'Samtalet avslutat', true);
  }
  function notis(text) {
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Säkerkoll', { body: text, tag: 'sk-samtal' }); } catch {}
  }
  let hamtar = false, varv = 0;
  async function hamta() {
    if (hamtar || typeof state === 'undefined' || !state || !myPriv) return;
    hamtar = true;
    try { const r = await api('/calls/inbox'); for (const p of (r.items || [])) await hantera(p); }
    catch {}
    finally { hamtar = false; visaKnappar(); }
  }
  // Varannan sekund när sidan syns eller ett samtal pågår, var sjätte när fliken ligger i bakgrunden
  setInterval(() => { varv++; if (!document.hidden || samtal || varv % 3 === 0) hamta(); }, 2000);

  window.addEventListener('pagehide', () => {
    const sm = samtal; if (!sm || sm.fas === 'slut') return;
    const send = (to) => { try { fetch(API_BASE + '/calls/send', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', ...(state && state.token ? { Authorization: 'Bearer ' + state.token } : {}) }, body: JSON.stringify({ to_id: to || null, group_id: sm.grupp ? sm.grupp.id : null, call_id: sm.id, kind: 'end' }) }); } catch {} };
    if (sm.grupp) send(null); else for (const id of sm.peers.keys()) send(id);
  });
})();
