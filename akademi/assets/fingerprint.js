// Säkerkoll Akademi — browser fingerprint för fuskskydd
// Samlar signaler som tillsammans är unika per dator/webbläsare och hashar
// dem till en string. Skickas med vid /trial/start så att servern kan
// blockera samma enhet från att starta flera trials (även om localStorage
// rensas via devtools).
//
// Fingerprinten är inte 100% stabil (incognito → annan canvas, byter du
// webbläsare räknas som ny enhet). Den är en spärr mot enkel abuse, inte
// ett identitetsbevis. Riktig fraud-detection kommer via Stripe Radar när
// kort-upfront är på plats.

(function () {
  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  function canvasSignature() {
    return safe(() => {
      const c = document.createElement('canvas');
      c.width = 280;
      c.height = 60;
      const ctx = c.getContext('2d');
      if (!ctx) return 'no-2d';
      // Mix av text, font, blend, emoji, gradient — varje GPU/driver renderar
      // detta lite olika på pixelnivå.
      ctx.textBaseline = 'top';
      ctx.font = '14px "Arial"';
      ctx.fillStyle = '#f60';
      ctx.fillRect(0, 0, 100, 40);
      ctx.fillStyle = '#069';
      ctx.fillText('säkerkoll-fp🔒', 2, 2);
      ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
      ctx.fillText('säkerkoll-fp🔒', 4, 17);
      ctx.beginPath();
      ctx.arc(60, 30, 20, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 0, 255, 0.5)';
      ctx.fill();
      return c.toDataURL();
    }, 'no-canvas');
  }

  function webglSignature() {
    return safe(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return 'no-webgl';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      const params = [
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        gl.getParameter(gl.MAX_VIEWPORT_DIMS)?.join('x'),
        gl.getParameter(gl.MAX_VERTEX_ATTRIBS),
        gl.getParameter(gl.MAX_VARYING_VECTORS),
      ];
      return [vendor, renderer, params.join(',')].join('|');
    }, 'no-webgl');
  }

  async function audioSignature() {
    return safe(async () => {
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!AC) return 'no-audio';
      const ctx = new AC(1, 44100, 44100);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 10000;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -50;
      comp.knee.value = 40;
      comp.ratio.value = 12;
      comp.attack.value = 0;
      comp.release.value = 0.25;
      osc.connect(comp);
      comp.connect(ctx.destination);
      osc.start(0);
      const buf = await ctx.startRendering();
      // Hashar en checksum av output-samples
      const data = buf.getChannelData(0).subarray(4500, 5000);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += Math.abs(data[i]);
      return sum.toString();
    }, 'no-audio') || 'no-audio';
  }

  function screenSignature() {
    return [
      screen.width,
      screen.height,
      screen.colorDepth,
      window.devicePixelRatio || 1,
      screen.availWidth,
      screen.availHeight,
    ].join('x');
  }

  function staticSignals() {
    return [
      navigator.userAgent || '',
      navigator.platform || '',
      navigator.language || '',
      (navigator.languages || []).join(','),
      safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone, ''),
      navigator.hardwareConcurrency || 0,
      navigator.deviceMemory || 0,
      navigator.maxTouchPoints || 0,
      safe(() => new Date().getTimezoneOffset(), 0),
    ].join('||');
  }

  async function sha256(str) {
    const buf = new TextEncoder().encode(str);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  let cached = null;

  async function get() {
    if (cached) return cached;
    const audio = await audioSignature();
    const parts = [
      'v1',
      canvasSignature(),
      webglSignature(),
      audio,
      screenSignature(),
      staticSignals(),
    ];
    cached = await sha256(parts.join('###'));
    return cached;
  }

  window.SakerkollFingerprint = { get };
})();
