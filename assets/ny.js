/* Säkerkoll: gemensamt för den nya designen. Bygger hamburgarmenyn (kryss, cirkel, numrerade länkar) av
   länkarna som redan finns i menyn, och ger sidornas knappar vätskefyllningen. Körs på alla sidor utom startsidan. */
(function () {
  var app = /^\/(community|agarpanel)/.test(location.pathname);

  // Knappar: .btn blir .liq, sekundära blir .liq-ghost (inte inne i chattappen)
  if (!app) {
    document.querySelectorAll('.btn').forEach(function (b) {
      if (b.classList.contains('liq') || b.classList.contains('liq-ghost')) return;
      var sekundar = /(^|\s)(secondary|ghost|btn-ghost|btn-secondary|btn-line)(\s|$)/.test(b.className);
      b.classList.add(sekundar ? 'liq-ghost' : 'liq');
    });
  }

  // Inloggningsknappen i toppen får också vätskefyllningen
  var li0 = document.getElementById('nav-login');
  if (li0) li0.classList.add('liq');

  // Menyn
  var nav = document.querySelector('nav.top'), lankar = document.getElementById('nav-links');
  if (!nav || !lankar || document.getElementById('menu-btn')) return;
  var inre = nav.querySelector('.nav-inner') || nav;
  var btn = document.createElement('button');
  btn.id = 'menu-btn'; btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'menu'); btn.setAttribute('aria-label', 'Meny');
  btn.innerHTML = '<span class="hb"><span></span><span></span><span></span></span>';
  inre.appendChild(btn);

  var menu = document.createElement('div');
  menu.id = 'menu'; menu.setAttribute('aria-hidden', 'true');
  var ul = document.createElement('ul'), n = 0, sedda = {};
  lankar.querySelectorAll('a[href]').forEach(function (a) {
    var text = (a.textContent || '').trim(), href = a.getAttribute('href');
    if (!text || a.id === 'nav-login' || a.classList.contains('nav-login') || sedda[href] || n >= 9) return;
    sedda[href] = 1;
    var li = document.createElement('li'); li.className = 'm-item'; li.style.setProperty('--i', n);
    var l = document.createElement('a'); l.href = href;
    var nr = document.createElement('span'); nr.textContent = (n + 1 < 10 ? '0' : '') + (n + 1);
    l.appendChild(nr); l.appendChild(document.createTextNode(text.length > 16 ? text.replace(/^Lösenordsgenerator$/, 'Lösenord').replace(/^Säkerhetsquiz$/, 'Quiz') : text));
    li.appendChild(l); ul.appendChild(li); n++;
  });
  menu.appendChild(ul);
  var fot = document.createElement('div'); fot.className = 'm-fot m-item'; fot.style.setProperty('--i', n);
  var login = document.getElementById('nav-login');
  if (login) { var li2 = document.createElement('a'); li2.className = 'knapp liten liq'; li2.href = login.getAttribute('href'); li2.textContent = (login.textContent || 'Logga in').trim(); fot.appendChild(li2); }
  var tema = document.createElement('button'); tema.type = 'button'; tema.className = 'knapp liten liq-ghost'; tema.textContent = 'Mörkt eller ljust';
  tema.addEventListener('click', function () { var t = document.getElementById('nav-theme'); if (t) t.click(); });
  fot.appendChild(tema); menu.appendChild(fot);
  nav.parentNode.insertBefore(menu, nav.nextSibling);   // utanför nav: backdrop-filter på nav gör annars fixed relativ till den

  function set(open) {
    var r = btn.getBoundingClientRect();
    menu.style.setProperty('--cx', (r.left + r.width / 2) + 'px');
    menu.style.setProperty('--cy', (r.top + r.height / 2) + 'px');
    btn.classList.toggle('open', open); menu.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open); menu.setAttribute('aria-hidden', !open);
    document.body.style.overflow = open ? 'hidden' : '';
  }
  btn.addEventListener('click', function () { set(!menu.classList.contains('open')); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
})();

// Öppen källkod: en tunn textrad ovanför menyn på alla sidor (inte i ägarpanelen)
(function () {
  var navTop = document.querySelector('nav.top') || document.querySelector('nav');
  if (!navTop || document.querySelector('.oss') || /^\/agarpanel/.test(location.pathname)) return;
  var oss = document.createElement('div'); oss.className = 'oss';
  oss.innerHTML = '<div class="oss-in">Säkerkoll är öppen källkod. <a class="nav-link" href="https://github.com/northcrafto/sakerkoll">Läs koden på GitHub</a></div>';
  navTop.parentNode.insertBefore(oss, navTop);
})();
