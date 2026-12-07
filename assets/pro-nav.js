/* Säkerkoll — delad meny-logik.
   Samlar Pro-verktygen i EN "Pro ▾"-dropdown när man är inloggad som BETALD Pro
   (ersätter säljsektions-länken "Pro"), uppdaterar "Logga in"-knappen till en
   kontopill, och sköter Verktyg-dropdownen. Laddas på alla sidor med <script defer>. */
(function () {
  var API = '/api/sakerkoll';
  var nav = document.getElementById('nav-links');

  /* --- markera nuvarande sida som aktiv --- */
  if (nav) {
    var path = location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '') || '/';
    var best = null, bestLen = -1;
    nav.querySelectorAll('a[href]').forEach(function (a) {
      var href = (a.getAttribute('href') || '').split('#')[0].replace(/\/$/, '');
      if (!href || href.charAt(0) !== '/') return;
      if ((href === '/' ? path === '/' : (path === href || path.indexOf(href + '/') === 0)) && href.length > bestLen) {
        best = a; bestLen = href.length;
      }
    });
    if (best && !best.classList.contains('nav-login')) best.classList.add('active');
  }

  /* --- konto ur localStorage --- */
  var acct = null;
  try { var d = JSON.parse(localStorage.getItem('sakerkoll-akademi')); acct = d && d.account; } catch (e) {}

  /* --- Bli Pro-länkar: skicka med kontonumret automatiskt (client_reference_id)
     så det följer med till Stripe-kassan → kunden slipper skriva in det för hand,
     och servern aktiverar rätt konto direkt. Custom-fältet i kassan finns kvar
     som reserv för den som inte är inloggad. --- */
  if (acct) {
    document.querySelectorAll('a[href^="https://buy.stripe.com"]').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (href.indexOf('client_reference_id=') !== -1) return;
      a.setAttribute('href', href + (href.indexOf('?') === -1 ? '?' : '&') + 'client_reference_id=' + encodeURIComponent(acct));
    });
  }

  /* "Logga in" → kontopill när man är inloggad. Klick öppnar kontoprofilen.
     Inloggad = akademi-konto (kontonummer) ELLER community-konto (användarnamn,
     'sakerkoll-community'). Community-only visar användarnamnet och länkar till
     /community. window.skNavRefresh() låter community-sidan uppdatera pillen
     direkt efter in-/utloggning utan omladdning. */
  var lb = document.getElementById('nav-login');
  var lbOrig = lb ? { html: lb.innerHTML, href: lb.getAttribute('href') } : null;
  var lbHandler = null;
  function communityUser() {
    try { var c = JSON.parse(localStorage.getItem('sakerkoll-community')); return c && c.username ? c.username : null; } catch (e) { return null; }
  }
  function renderNavPill() {
    if (!lb) return;
    try { var d2 = JSON.parse(localStorage.getItem('sakerkoll-akademi')); acct = d2 && d2.account; } catch (e) { acct = null; }
    var cu = communityUser();
    if (lbHandler) { lb.removeEventListener('click', lbHandler); lbHandler = null; }
    if (acct) {
      lb.classList.add('logged');
      lb.innerHTML = '<span class="nl-dot"></span><span class="nl-pill">' + (cu ? escAttr(cu) : '•••• ' + acct.slice(-4)) + '</span>';
      lb.setAttribute('href', '/akademi/logga-in');
      lbHandler = function (e) { e.preventDefault(); openAcctProfile(acct); };
      lb.addEventListener('click', lbHandler);
    } else if (cu) {
      lb.classList.add('logged');
      lb.innerHTML = '<span class="nl-dot"></span><span class="nl-pill">' + escAttr(cu) + '</span>';
      lb.setAttribute('href', '/community');
    } else {
      lb.classList.remove('logged');
      lb.innerHTML = lbOrig.html;
      lb.setAttribute('href', lbOrig.href);
    }
  }
  renderNavPill();
  window.skNavRefresh = renderNavPill;

  /* --- Mörkt läge: sol/måne-knapp i menyn. Ljust är standard; valet sparas i
     localStorage 'sk-theme' och sätts tidigt av head-snutten på varje sida
     (html[data-theme=dark]) så det inte blinkar. Stilar i /assets/theme.css. --- */
  if (nav && !document.getElementById('nav-theme')) {
    var tb = document.createElement('button');
    tb.type = 'button'; tb.id = 'nav-theme'; tb.className = 'nav-theme';
    tb.setAttribute('aria-label', 'Växla mörkt läge'); tb.title = 'Mörkt / ljust läge';
    tb.innerHTML =
      '<svg class="ic-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
      '<svg class="ic-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' +
      '<span class="nt-label">' + (document.documentElement.getAttribute('data-theme') === 'dark' ? 'Ljust läge' : 'Mörkt läge') + '</span>';
    tb.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') !== 'dark';
      if (dark) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('sk-theme', dark ? 'dark' : 'light'); } catch (e) {}
      tb.querySelector('.nt-label').textContent = dark ? 'Ljust läge' : 'Mörkt läge';
    });
    var loginEl = document.getElementById('nav-login');
    if (loginEl && loginEl.parentNode === nav) nav.insertBefore(tb, loginEl); else nav.appendChild(tb);
  }

  /* ===== Kontoprofil (öppnas från kontopillen, finns på alla sidor) ===== */
  function acctDuration(ts) {
    if (!ts) return 'okänt';
    var days = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
    if (days < 1) return 'sedan idag';
    if (days === 1) return '1 dag';
    if (days < 30) return days + ' dagar';
    var months = Math.floor(days / 30);
    if (months < 12) return months + (months === 1 ? ' månad' : ' månader');
    var years = Math.floor(days / 365);
    return years + ' år';
  }
  function acctInitials(name, account) {
    if (name) return name.slice(0, 2).toUpperCase();
    return (account || '').slice(-2);
  }
  function escAttr(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var acctModal = null;
  function buildAcctModal() {
    if (acctModal) return acctModal;
    var style = document.createElement('style');
    style.textContent = [
      '.sk-acct-ov{position:fixed;inset:0;background:rgba(0,0,0,.5);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;z-index:3000;padding:16px}',
      '.sk-acct-ov.open{display:flex}',
      ".sk-acct-card{width:100%;max-width:460px;background:#faf6ed;border-radius:18px;overflow:hidden;box-shadow:0 30px 70px -20px rgba(0,0,0,.5);font-family:var(--sans,'Geist',sans-serif)}",
      '.sk-acct-band{position:relative;height:80px;background:linear-gradient(135deg,#2e5643,#a04e2e,#c2643f)}',
      '.sk-acct-x{position:absolute;right:12px;top:12px;width:32px;height:32px;border-radius:50%;border:none;background:rgba(0,0,0,.25);color:#fff;font-size:1.2rem;line-height:1;cursor:pointer;display:grid;place-items:center}',
      '.sk-acct-x:hover{background:rgba(0,0,0,.4)}',
      '.sk-acct-in{padding:0 26px 26px;margin-top:-40px}',
      '.sk-acct-head{position:relative;z-index:2;display:flex;align-items:flex-end;gap:16px}',
      ".sk-acct-av{position:relative;z-index:2;width:88px;height:88px;border-radius:50%;border:4px solid #faf6ed;background:#0e2a47;color:#faf6ed;display:grid;place-items:center;font-family:var(--serif,'Fraunces',serif);font-size:1.9rem;overflow:hidden;flex-shrink:0}",
      '.sk-acct-av img{width:100%;height:100%;object-fit:cover}',
      '.sk-acct-ht{padding-bottom:6px;min-width:0}',
      ".sk-acct-name{font-family:var(--serif,'Fraunces',serif);font-size:1.5rem;color:#0e2a47;line-height:1.1;word-break:break-word}",
      ".sk-acct-badge{display:inline-block;margin-top:7px;font-family:var(--mono,'Geist Mono',monospace);font-size:.6rem;letter-spacing:.12em;text-transform:uppercase;padding:4px 10px;border-radius:999px}",
      '.sk-acct-badge.pro{background:#f2e4c4;color:#7c5d17}',
      '.sk-acct-badge.free{background:#efe7d6;color:#6b7a8f}',
      '.sk-acct-box{margin-top:16px;background:#efe7d6;border-radius:12px;padding:14px 16px}',
      ".sk-acct-lbl{font-family:var(--mono,'Geist Mono',monospace);font-size:.6rem;letter-spacing:.14em;text-transform:uppercase;color:#6b7a8f}",
      ".sk-acct-num{margin-top:6px;font-family:var(--mono,'Geist Mono',monospace);font-size:1.15rem;letter-spacing:.14em;color:#0e2a47}",
      ".sk-acct-val{margin-top:6px;font-family:var(--serif,'Fraunces',serif);font-size:1.2rem;color:#0e2a47}",
      '.sk-acct-foot{margin-top:20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}','.sk-acct-cta{font-size:.9rem;font-weight:600;color:#a04e2e;text-decoration:none}','.sk-acct-logout{background:none;border:1px solid rgba(178,59,59,.45);color:#b23b3b;border-radius:6px;padding:8px 16px;font-size:.85rem;font-weight:600;cursor:pointer;font-family:inherit}','.sk-acct-logout:hover{background:#b23b3b;color:#fff}',
      '.sk-acct-cta:hover{text-decoration:underline}',
      '.sk-acct-numrow{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      ".sk-acct-eye{flex-shrink:0;margin-top:6px;background:none;border:1px solid rgba(14,42,71,.25);color:#0e2a47;border-radius:6px;padding:5px 12px;font:600 .78rem var(--sans,'Geist',sans-serif);cursor:pointer}",
      '.sk-acct-eye:hover{background:#0e2a47;color:#faf6ed}'
    ].join('');
    document.head.appendChild(style);
    var ov = document.createElement('div');
    ov.className = 'sk-acct-ov';
    ov.innerHTML =
      '<div class="sk-acct-card" role="dialog" aria-label="Mitt konto">' +
        '<div class="sk-acct-band"><button class="sk-acct-x" type="button" aria-label="Stäng">\u00d7</button></div>' +
        '<div class="sk-acct-in">' +
          '<div class="sk-acct-head">' +
            '<div class="sk-acct-av" id="sk-acct-av">?</div>' +
            '<div class="sk-acct-ht"><div class="sk-acct-name" id="sk-acct-name">Mitt konto</div>' +
            '<span class="sk-acct-badge free" id="sk-acct-badge">\u2014</span></div>' +
          '</div>' +
          '<div class="sk-acct-box"><div class="sk-acct-lbl">Kontonummer</div><div class="sk-acct-numrow"><div class="sk-acct-num" id="sk-acct-num">\u2022\u2022\u2022\u2022</div><button class="sk-acct-eye" id="sk-acct-eye" type="button">Visa</button></div></div>' +
          '<div class="sk-acct-box"><div class="sk-acct-lbl">Använt Säkerkoll</div><div class="sk-acct-val" id="sk-acct-since">\u2014</div></div>' +
          '<div class="sk-acct-foot">' +'<a class="sk-acct-cta" id="sk-acct-cta" href="/community">Öppna community \u2192</a>' +'<a class="sk-acct-cta" href="/installningar">Inställningar</a>' +'<button class="sk-acct-logout" id="sk-acct-logout" type="button">Logga ut</button>' +'</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    function close() { ov.classList.remove('open'); }
    ov.querySelector('.sk-acct-x').addEventListener('click', close);
    ov.querySelector('#sk-acct-logout').addEventListener('click', function () {
      if (!confirm('Logga ut? Har du sparat ditt kontonummer kan du logga in igen \u2014 annars \u00e4r framsteget borta.')) return;
      try { localStorage.removeItem('sakerkoll-akademi'); } catch (e) {}
      try { localStorage.removeItem('sakerkoll-community'); } catch (e) {}
      location.reload();
    });
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    acctModal = ov;
    return ov;
  }

  function openAcctProfile(account) {
    var ov = buildAcctModal();
    ov.classList.add('open');
    // Numret: visa fyra första + fyra sista (halva), resten maskerat.
    var numEl = document.getElementById('sk-acct-num'), eyeEl = document.getElementById('sk-acct-eye');
    var maskedNum = account.slice(0, 4) + ' •••• •••• ' + account.slice(-4);
    numEl.textContent = maskedNum; eyeEl.textContent = 'Visa';
    eyeEl.onclick = function () {
      var show = eyeEl.textContent === 'Visa';
      numEl.textContent = show ? account.replace(/(.{4})/g, '$1 ').trim() : maskedNum;
      eyeEl.textContent = show ? 'Dölj' : 'Visa';
    };
    var nameEl = document.getElementById('sk-acct-name');
    var badgeEl = document.getElementById('sk-acct-badge');
    var avEl = document.getElementById('sk-acct-av');
    var sinceEl = document.getElementById('sk-acct-since');
    nameEl.textContent = 'Mitt konto';
    badgeEl.textContent = '…'; badgeEl.className = 'sk-acct-badge free';
    avEl.textContent = acctInitials(null, account);
    sinceEl.textContent = '…';
    // Numret är inloggningsuppgiften → POST-body, aldrig query-sträng (loggar/historik).
    fetch(API + '/account/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: account }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok || d.exists === false) { badgeEl.textContent = 'Gratis'; sinceEl.textContent = 'okänt'; return; }
        nameEl.textContent = d.username || 'Mitt konto';
        avEl.innerHTML = d.avatar ? '<img alt="" src="' + escAttr(d.avatar) + '">' : acctInitials(d.username, account);
        badgeEl.textContent = d.pro ? 'Pro' : 'Gratis';
        badgeEl.className = 'sk-acct-badge ' + (d.pro ? 'pro' : 'free');
        sinceEl.textContent = acctDuration(d.created_at);
      })
      .catch(function () { badgeEl.textContent = 'Gratis'; sinceEl.textContent = 'okänt'; });
  }

  /* --- Pro-meny (bara om inloggad + betald prenumeration) ---
     Förr injicerades varje Pro-verktyg som en EGEN toppnivå-länk → menyn blev
     ohållbart stökig med 5+ flikar. Nu samlas de i EN dropdown: den befintliga
     "Pro"-länken (som annars går till säljsektionen /#pro) görs om till en
     "Pro ▾"-meny med verktygen. Inga nya toppnivå-element. Återanvänder
     dropdown-stilen (.nav-dd/.nav-dd-menu) + eget öppna/stäng-beteende. */
  if (nav && acct) {
    fetch(API + '/trial/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: acct }) })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        if (!s || !s.has_subscription || nav.querySelector('.nav-prodd')) return;
        var tools = [['/assistent', 'Krypto'], ['/bluffkoll', 'Bluffkoll'], ['/dokumentkoll', 'Dokumentkoll'], ['/lackbevakning', 'Läckbevakning'], ['/rapport', 'Månadsrapport']];

        // "Ny"-markering på verktyg kunden ännu inte öppnat. Försvinner per verktyg
        // när man besökt sidan (sparas i localStorage).
        var seen = {};
        try { seen = JSON.parse(localStorage.getItem('sakerkoll-pro-seen')) || {}; } catch (e) {}
        var here = location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');
        tools.forEach(function (t) { if (here === t[0]) seen[t[0]] = 1; });
        try { localStorage.setItem('sakerkoll-pro-seen', JSON.stringify(seen)); } catch (e) {}
        var anyNew = tools.some(function (t) { return !seen[t[0]]; });

        // Bygg dropdownen.
        var dd = document.createElement('div');
        dd.className = 'nav-dd nav-prodd' + (anyNew ? ' has-new' : '');
        dd.id = 'nav-prodd';
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'nav-dd-btn'; btn.id = 'nav-prodd-btn';
        btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-haspopup', 'true');
        btn.innerHTML = 'Pro-verktygen <span class="dd-caret" aria-hidden="true">▾</span>';
        var menu = document.createElement('div');
        menu.className = 'nav-dd-menu';
        tools.forEach(function (t) {
          var a = document.createElement('a');
          a.href = t[0];
          a.appendChild(document.createTextNode(t[1]));
          if (here === t[0]) a.className = 'active';
          if (!seen[t[0]]) { var b = document.createElement('span'); b.className = 'nav-new'; b.textContent = 'Ny'; a.appendChild(b); }
          menu.appendChild(a);
        });
        dd.appendChild(btn); dd.appendChild(menu);

        // Ersätt den statiska "Pro"-länken; annars lägg före Verktyg/Logga in.
        var proLink = null;
        nav.querySelectorAll('a').forEach(function (a) { if (!proLink && (a.textContent || '').trim() === 'Pro') proLink = a; });
        if (proLink && proLink.parentNode === nav) { nav.replaceChild(dd, proLink); }
        else { var ref = document.getElementById('nav-dd') || document.getElementById('nav-login'); if (ref) nav.insertBefore(dd, ref); else nav.appendChild(dd); }

        // Öppna/stäng (samma mönster som Verktyg-dropdownen).
        btn.addEventListener('click', function (e) { e.stopPropagation(); var o = dd.classList.toggle('open'); btn.setAttribute('aria-expanded', o ? 'true' : 'false'); });
        document.addEventListener('click', function (e) { if (!dd.contains(e.target)) { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); } });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); } });
      })
      .catch(function () {});
  }

  /* --- Mobil-hamburgare: en enda handler på alla sidor.
     Klonar knappen så ev. inline-lyssnare på undersidorna stryps (annars
     dubbel-toggle som öppnar+stänger direkt). pro-nav.js körs (defer) efter
     sidans egna script, så klonen tar över rent. --- */
  var tgl = document.getElementById('nav-toggle');
  if (tgl && nav && tgl.parentNode) {
    var fresh = tgl.cloneNode(true);
    tgl.parentNode.replaceChild(fresh, tgl);
    function setMenu(open) {
      nav.classList.toggle('open', open);
      fresh.classList.toggle('open', open);
      fresh.setAttribute('aria-expanded', open ? 'true' : 'false');
      // Lås/lås upp bakgrundsscroll medan menyn är öppen.
      document.documentElement.classList.toggle('sk-menu-open', open);
      document.body.classList.toggle('sk-menu-open', open);
    }
    fresh.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
    // Klick på en menylänk stänger menyn (och låser upp scroll) — viktigt för
    // ankarlänkar (#pro) som annars lämnar menyn öppen och bakgrunden låst.
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  }

  /* --- Verktyg-dropdown: öppna/stäng (bara där #nav-dd finns) --- */
  var dd = document.getElementById('nav-dd'), btn = document.getElementById('nav-dd-btn');
  if (dd && btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var o = dd.classList.toggle('open');
      btn.setAttribute('aria-expanded', o ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (!dd.contains(e.target)) { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
  }

  /* --- Service worker — registreras BARA för push-notiser (Läckbevakning).
     Ingen manifest, ingen install, ingen "Installera appen"-länk: sajten är
     inte längre installerbar som app, men SW behövs för Web Push. --- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }
})();

/* --- Ögon-loader ---------------------------------------------------------
   Visas vid sidladdning (refresh) och tonar bort när sidan är klar. En
   detaljerad ögonglob: brun iris (radiell gradient + fibrer + limbal ring),
   glansdager och ögonfransar. Irisen tittar omkring och blinkar. Samma öga
   som i appen. Allt injiceras härifrån så bara denna fil behöver ändras, och
   det failar säkert: går något fel, eller dröjer sidan, försvinner ögat ändå. */
(function () {
  try {
    if (window.self !== window.top) return;                 // inte i iframes
    if (document.getElementById('skl-eye')) return;         // bara en

    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var CX = 110, CY = 70, PR = 16, IR = 40, BG = isDark ? '#0f1a27' : '#f6f1e7', INK = isDark ? '#ebe6db' : '#0e2a47';

    // Irisfibrer: ljusa och mörka strån ut från pupillen mot kanten.
    var fibers = '';
    for (var i = 0; i < 56; i++) {
      var a = (i / 56) * Math.PI * 2 + (i % 2) * 0.05;
      var r1 = PR + 2 + (i % 3), r2 = IR - 2 - (i % 4) * 2;
      var x1 = (CX + Math.cos(a) * r1).toFixed(1), y1 = (CY + Math.sin(a) * r1).toFixed(1);
      var x2 = (CX + Math.cos(a) * r2).toFixed(1), y2 = (CY + Math.sin(a) * r2).toFixed(1);
      fibers += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
        '" stroke="' + (i % 2 ? '#2e1c0e' : '#d9a259') + '" stroke-width="0.8" stroke-opacity="' +
        (0.18 + (i % 5) * 0.07).toFixed(2) + '" stroke-linecap="round"/>';
    }

    var eyePath = 'M12,70 C46,16 174,16 208,70 C174,124 46,124 12,70 Z';

    function lashes(arr, w, op) {
      return arr.map(function (l) {
        return '<path d="M' + l[0] + ',' + l[1] + ' q' + (l[2] * 0.5) + ',' + (l[3] * 0.7) +
          ' ' + l[2] + ',' + l[3] + '" stroke="' + INK + '" stroke-width="' + w +
          '" stroke-linecap="round" fill="none" stroke-opacity="' + op + '"/>';
      }).join('');
    }
    var lashTop = lashes([[40,30,-10,-20],[65,21,-7,-24],[92,16,-3,-26],[120,15,2,-26],[148,18,8,-25],[172,26,13,-21],[192,40,18,-15]], 2.4, 1);
    var lashBot = lashes([[70,118,-6,15],[110,124,0,18],[150,117,7,14]], 1.8, 0.8);

    var svg =
      '<svg viewBox="0 0 220 140" aria-hidden="true" focusable="false">' +
        '<defs>' +
          '<clipPath id="skl-eyeclip"><path d="' + eyePath + '"/></clipPath>' +
          '<radialGradient id="skl-sclera" cx="45%" cy="38%" r="75%">' +
            '<stop offset="0%" stop-color="#ffffff"/><stop offset="70%" stop-color="#f4efe6"/><stop offset="100%" stop-color="#d9cfbc"/>' +
          '</radialGradient>' +
          '<radialGradient id="skl-iris" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="#c68a3e"/><stop offset="35%" stop-color="#9c6528"/><stop offset="72%" stop-color="#6b4423"/><stop offset="100%" stop-color="#3c2714"/>' +
          '</radialGradient>' +
          '<radialGradient id="skl-pupil" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="#140b05"/><stop offset="100%" stop-color="#000000"/>' +
          '</radialGradient>' +
        '</defs>' +
        '<path d="' + eyePath + '" fill="url(#skl-sclera)"/>' +
        '<g clip-path="url(#skl-eyeclip)"><g class="skl-iris">' +
          '<circle cx="110" cy="70" r="40" fill="url(#skl-iris)"/>' + fibers +
          '<circle cx="110" cy="70" r="40" fill="none" stroke="#241408" stroke-width="2.5" stroke-opacity="0.7"/>' +
          '<circle cx="110" cy="70" r="16" fill="url(#skl-pupil)"/>' +
          '<circle cx="97" cy="56" r="7.5" fill="#fff" fill-opacity="0.9"/>' +
          '<circle cx="116" cy="66" r="2.6" fill="#fff" fill-opacity="0.65"/>' +
        '</g></g>' +
        '<g clip-path="url(#skl-eyeclip)">' +
          '<rect class="skl-lid-t" x="0" y="-140" width="220" height="210" fill="' + BG + '"/>' +
          '<rect class="skl-lid-b" x="0" y="70" width="220" height="210" fill="' + BG + '"/>' +
        '</g>' +
        '<path d="M12,70 C46,16 174,16 208,70 C174,40 46,40 12,70 Z" fill="' + INK + '" fill-opacity="0.08"/>' +
        '<path d="' + eyePath + '" fill="none" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
        lashTop + lashBot +
      '</svg>';

    var css =
      '#skl-eye{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:' + BG + ';opacity:1;transition:opacity .5s ease;}' +
      '#skl-eye.hide{opacity:0;pointer-events:none;}' +
      '#skl-eye svg{width:150px;height:auto;}' +
      '.skl-iris{animation:sklGaze 7s ease-in-out infinite;}' +
      '.skl-lid-t{transform:translateY(-60px);animation:sklBlinkT 4.2s ease-in-out infinite;}' +
      '.skl-lid-b{transform:translateY(60px);animation:sklBlinkB 4.2s ease-in-out infinite;}' +
      '@keyframes sklGaze{0%,8%{transform:translate(0,0);}14%,26%{transform:translate(-26px,6px);}32%,44%{transform:translate(26px,6px);}50%,58%{transform:translate(0,0);}64%,74%{transform:translate(-16px,-12px);}80%,90%{transform:translate(18px,10px);}96%,100%{transform:translate(0,0);}}' +
      '@keyframes sklBlinkT{0%,88%,100%{transform:translateY(-60px);}93%{transform:translateY(2px);}}' +
      '@keyframes sklBlinkB{0%,88%,100%{transform:translateY(60px);}93%{transform:translateY(-2px);}}' +
      '@media (prefers-reduced-motion:reduce){.skl-iris,.skl-lid-t,.skl-lid-b{animation:none;}}';

    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    var el = document.createElement('div');
    el.id = 'skl-eye';
    el.setAttribute('role', 'presentation');
    el.innerHTML = svg;
    (document.body || document.documentElement).appendChild(el);

    var start = Date.now(), done = false;
    function hide() {
      if (done) return; done = true;
      var wait = Math.max(0, 550 - (Date.now() - start)); // låt ögat hinna synas
      setTimeout(function () {
        el.classList.add('hide');
        setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 600);
      }, wait);
    }
    if (document.readyState === 'complete') hide();
    else window.addEventListener('load', hide);
    setTimeout(hide, 2200); // failsafe: fastnar aldrig
  } catch (e) { /* loadern får aldrig sänka sidan */ }
})();
