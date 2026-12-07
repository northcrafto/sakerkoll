/* Säkerkoll service worker — MINIMAL.
   Endast för att appen ska vara installerbar. Medvetet UTAN fetch-handler:
   en service worker som inte fångar fetch fördröjer inte sidnavigeringen
   (webbläsaren behöver inte väcka den för varje sidladdning). Sajten är
   online-beroende (API), så offline-cache ger inget värde men kostar latens.
   Den här versionen rensar även bort gammal cache från tidigare SW. */
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

// Push-notis tas emot → visa den på skärmen.
self.addEventListener('push', function (e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) {}
  var title = data.title || 'Säkerkoll';
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: data.tag || 'sakerkoll',
    data: { url: data.url || '/lackbevakning' }
  }));
});

// Klick på notisen → öppna/fokusera appen.
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/lackbevakning';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf(url) >= 0 && 'focus' in list[i]) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
