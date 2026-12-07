/* ===========================================================================
   Säkerkoll E2E — delad krypto-modul (window.SakerkollE2E)
   ---------------------------------------------------------------------------
   Exakt samma härledning som community/index.html använder inline, så ett
   konto skapat via /akademi/logga-in kan logga in på /community med samma
   användarnamn + nummer (numret är "koden"). RÖR INTE härledningen utan att
   ändra community också — annars kan befintliga users inte logga in.

   Kod (16 siffror) -> PBKDF2(300k, salt = sha256("skll-v1:"+username_lower))
   -> 512 bitar -> [0..32) = login_hash (skickas till servern)
                   [32..64) = wrapKey (AES-256-GCM, stannar i klienten)
   Nyckelpar: ECDH P-256. Privat nyckel wrappas med wrapKey (AES-GCM).
   =========================================================================== */
(function () {
  const PBKDF2_ITERS = 300000;
  const enc = new TextEncoder();

  function b64(buf) {
    const b = new Uint8Array(buf); let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function fromB64(str) {
    const bin = atob(str); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function sha256(str) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(str)));
  }

  // Härled login_hash + wrapKey ur koden (= kontonumret) och användarnamnet.
  async function deriveSecrets(code, usernameLower) {
    const salt = await sha256('skll-v1:' + usernameLower);
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, baseKey, 512));
    const loginHash = b64(bits.slice(0, 32));
    const wrapKey = await crypto.subtle.importKey('raw', bits.slice(32, 64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    return { loginHash, wrapKey };
  }

  async function genKeypair() {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
    const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
    return { publicKeyB64: b64(pubRaw), pkcs8 };
  }
  async function wrapPrivate(pkcs8, wrapKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, pkcs8));
    const blob = new Uint8Array(12 + ct.length); blob.set(iv, 0); blob.set(ct, 12);
    return b64(blob);
  }
  async function unwrapPrivate(encPrivB64, wrapKey) {
    const blob = fromB64(encPrivB64);
    const iv = blob.slice(0, 12), ct = blob.slice(12);
    const pkcs8 = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrapKey, ct));
    return crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey', 'deriveBits']);
  }

  // IndexedDB — samma databas/store/nyckel som community ('sakerkoll-e2e' / 'keys' / 'priv').
  function idbOpen() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('sakerkoll-e2e', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('keys');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbSet(k, v) { const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction('keys', 'readwrite'); t.objectStore('keys').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
  async function idbGet(k) { const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction('keys', 'readonly'); const q = t.objectStore('keys').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }

  // Användarnamn: samma regel som servern (validUsername).
  function validUsername(u) { return typeof u === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(u); }

  window.SakerkollE2E = {
    PBKDF2_ITERS, b64, fromB64, sha256,
    deriveSecrets, genKeypair, wrapPrivate, unwrapPrivate,
    idbSet, idbGet, validUsername,
  };
})();
