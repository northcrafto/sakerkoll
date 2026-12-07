// Säkerkoll Akademi — anonymt kontonummer (client-side, single-device)
// Storage: localStorage key 'sakerkoll-akademi'
// Shape: { account: "4837290155738164", createdAt: 1234567890, lessons: { "1": 1234567890 } }
//
// Designnotering: ingen backend i denna version. Kontonumret är ett lokalt id
// som hänger ihop framsteg på den här enheten. Backend (riktig sync mellan
// enheter) kan pluggas in senare utan att rita om gränssnittet — då blir
// detta object bara en cache och numret blir ett auth-token mot servern.

(function () {
  const KEY = 'sakerkoll-akademi';
  // Använder Vercel-rewrite så frontend och API delar origin —
  // löser CORS, döljer Tailscale-domänen, och funkar på nätverk som
  // blockerar .ts.net.
  const API_BASE = '/api/sakerkoll';

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !data.account) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function write(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  function generateNumber() {
    // 16 digits, drawn from a cryptographic RNG.
    // We use rejection sampling on bytes so each digit is uniform 0–9.
    const out = [];
    while (out.length < 16) {
      const buf = new Uint8Array(32);
      crypto.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < 16; i++) {
        const b = buf[i];
        if (b < 250) out.push(b % 10);
      }
    }
    return out.join('');
  }

  function formatNumber(n) {
    if (!n) return '';
    const s = String(n).replace(/\D/g, '');
    return s.replace(/(.{4})/g, '$1 ').trim();
  }

  function isValidNumber(n) {
    if (typeof n !== 'string') return false;
    const stripped = n.replace(/\D/g, '');
    return stripped.length === 16;
  }

  function normalize(n) {
    return String(n || '').replace(/\D/g, '');
  }

  // ---- public API ----
  const Auth = {
    get() {
      return read();
    },
    isLoggedIn() {
      return !!read();
    },
    async create() {
      // Mullvad-modell: servern är auktoritet för kontonummer.
      // Vi anropar /account/create, server genererar och lagrar, vi cachar.
      const result = await this.preview();
      if (!result.ok) return null;
      const ok = this.commit(result.account);
      if (!ok) return null;
      return read();
    },
    async preview() {
      // Anropar servern för att skapa ett nytt nummer. Returneras till
      // användaren — om hen genererar om så skapas ett nytt på servern.
      // Det är OK; rate-limits på servern (fingerprint + IP) håller koll.
      let fingerprint = null;
      try {
        if (window.SakerkollFingerprint) {
          fingerprint = await window.SakerkollFingerprint.get();
        }
      } catch (e) { /* fingerprint är best-effort */ }
      try {
        const res = await fetch(API_BASE + '/account/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fingerprint }),
        });
        const json = await res.json();
        if (json.ok && json.account) {
          return { ok: true, account: json.account };
        }
        return { ok: false, error: json.error, message: json.message };
      } catch (e) {
        return { ok: false, error: 'network', message: 'Kunde inte nå servern. Prova igen.' };
      }
    },
    commit(account) {
      // Spara ett previewat nummer som det aktiva kontot.
      const num = normalize(account);
      if (!isValidNumber(num)) return false;
      const data = {
        account: num,
        createdAt: Date.now(),
        lessons: {},
      };
      write(data);
      return true;
    },
    async loginWith(number) {
      const num = normalize(number);
      if (!isValidNumber(num)) {
        return { ok: false, error: 'Numret måste vara exakt 16 siffror.' };
      }
      // Validera mot servern — vi accepterar inte vilket nummer som helst.
      try {
        const res = await fetch(API_BASE + '/account/exists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: num }),
        });
        const json = await res.json();
        if (!json.ok) {
          return { ok: false, error: 'Kunde inte verifiera kontot just nu. Prova igen.' };
        }
        if (!json.exists) {
          return { ok: false, error: 'Kontonumret finns inte. Kontrollera siffrorna eller skapa ett nytt konto.' };
        }
      } catch (e) {
        return { ok: false, error: 'Kunde inte nå servern. Prova igen.' };
      }
      const existing = read();
      const data = {
        account: num,
        createdAt: existing && existing.account === num ? existing.createdAt : Date.now(),
        lessons: existing && existing.account === num ? (existing.lessons || {}) : {},
      };
      write(data);
      return { ok: true, data };
    },
    logout() {
      try {
        localStorage.removeItem(KEY);
      } catch (e) {}
    },
    markLessonComplete(id) {
      const data = read();
      if (!data) return false;
      data.lessons = data.lessons || {};
      if (!data.lessons[id]) {
        data.lessons[id] = Date.now();
        write(data);
      }
      return true;
    },
    isLessonComplete(id) {
      const data = read();
      if (!data || !data.lessons) return false;
      return !!data.lessons[id];
    },
    completedCount() {
      const data = read();
      if (!data || !data.lessons) return 0;
      return Object.keys(data.lessons).length;
    },

    format: formatNumber,
    normalize,
    isValid: isValidNumber,
  };

  window.SakerkollAuth = Auth;
})();
