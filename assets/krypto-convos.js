/* Säkerkoll — delad lagring för Krypto-samtal.
   Alla samtal för ETT kontonummer ligger under nyckeln
   'sk-krypto-convos:<account>' som { items: { <id>: convo } }.
   Ett convo: { id, title, updated, history, view }.
   - history: API-historiken (för kontext) — { role, content }[]
   - view: renderbara meddelanden — { t:'u'|'a', text, file?, hist? }[]
   Både /assistent och /resume använder denna modul så formatet hålls i synk. */
(function () {
  if (window.KryptoConvos) return;
  var MAX_CONVOS = 30;

  function key(account) { return 'sk-krypto-convos:' + account; }
  function read(account) {
    try { var o = JSON.parse(localStorage.getItem(key(account))); return (o && o.items) ? o : { items: {} }; }
    catch (e) { return { items: {} }; }
  }
  function write(account, o) {
    try { localStorage.setItem(key(account), JSON.stringify(o)); } catch (e) {}
  }
  function sortedIds(o) {
    return Object.keys(o.items).sort(function (a, b) { return (o.items[b].updated || 0) - (o.items[a].updated || 0); });
  }

  window.KryptoConvos = {
    // Nyaste först.
    list: function (account) {
      if (!account) return [];
      var o = read(account);
      return sortedIds(o).map(function (id) { return o.items[id]; });
    },
    get: function (account, id) {
      if (!account || !id) return null;
      return read(account).items[id] || null;
    },
    save: function (account, id, data) {
      if (!account || !id) return;
      var o = read(account);
      data.id = id;
      o.items[id] = data;
      o.active = id;                       // senast använda samtalet
      var ids = sortedIds(o);
      if (ids.length > MAX_CONVOS) ids.slice(MAX_CONVOS).forEach(function (x) { delete o.items[x]; });
      write(account, o);
    },
    remove: function (account, id) {
      if (!account || !id) return;
      var o = read(account); delete o.items[id];
      if (o.active === id) delete o.active;
      write(account, o);
    },
    setActive: function (account, id) {
      if (!account || !id) return;
      var o = read(account); o.active = id; write(account, o);
    },
    getActive: function (account) {
      if (!account) return null;
      var o = read(account);
      return (o.active && o.items[o.active]) ? o.active : null;
    },
    newId: function () {
      return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    },
    // Engångsmigrering av det gamla enskilda samtalet
    // ('sk-krypto-convo:<account>') → nya flersamtals-formatet.
    migrateLegacy: function (account) {
      if (!account) return null;
      var legKey = 'sk-krypto-convo:' + account;
      var raw = null;
      try { raw = localStorage.getItem(legKey); } catch (e) {}
      if (!raw) return null;
      try {
        var obj = JSON.parse(raw);
        if (obj && obj.view && obj.view.length) {
          var id = this.newId();
          this.save(account, id, {
            history: obj.history || [], view: obj.view,
            updated: Date.now(), title: this.deriveTitle(obj.view),
          });
          try { localStorage.removeItem(legKey); } catch (e) {}
          return id;
        }
      } catch (e) {}
      try { localStorage.removeItem(legKey); } catch (e) {}
      return null;
    },
    deriveTitle: function (view) {
      var first = (view || []).find(function (m) { return m.t === 'u' && m.text; });
      var s = first ? first.text.trim().replace(/\s+/g, ' ') : 'Nytt samtal';
      return s.length > 48 ? s.slice(0, 47) + '…' : s;
    },
  };
})();
