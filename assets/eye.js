/* Säkerkoll — delad öga-komponent.
   Bygger samma animerade ögonglob som helskärms-loadern i pro-nav.js (brun
   iris med gradient + fibrer, glansdager, ögonfransar, iris som tittar omkring
   och blinkar). Här exponeras bara SVG-markupen + animations-CSS:en så ögat
   kan återanvändas i litet format — t.ex. som "Krypto tänker"-indikator i
   chatten, där ögat redan är öppet och bara lever medan Krypto tänker.
   Klass-/keyframe-namnen (skl-iris, skl-lid-t/b, sklGaze/sklBlinkT/B) är
   identiska med loaderns, så håll dem i synk om ögat justeras. */
(function () {
  if (window.SakerkollEye) return;

  var CX = 110, CY = 70, PR = 16, IR = 40, BG = '#f6f1e7', INK = '#0e2a47';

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

  function svg() {
    return '<svg viewBox="0 0 220 140" aria-hidden="true" focusable="false">' +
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
  }

  // Bara iris-blick + blinkning. Lock-bakgrunden (BG) fyller lockrektanglarna,
  // så sätt en matchande bakgrund bakom ögat där det används.
  var animCss =
    '.skl-iris{animation:sklGaze 7s ease-in-out infinite;}' +
    '.skl-lid-t{transform:translateY(-60px);animation:sklBlinkT 4.2s ease-in-out infinite;}' +
    '.skl-lid-b{transform:translateY(60px);animation:sklBlinkB 4.2s ease-in-out infinite;}' +
    '@keyframes sklGaze{0%,8%{transform:translate(0,0);}14%,26%{transform:translate(-26px,6px);}32%,44%{transform:translate(26px,6px);}50%,58%{transform:translate(0,0);}64%,74%{transform:translate(-16px,-12px);}80%,90%{transform:translate(18px,10px);}96%,100%{transform:translate(0,0);}}' +
    '@keyframes sklBlinkT{0%,88%,100%{transform:translateY(-60px);}93%{transform:translateY(2px);}}' +
    '@keyframes sklBlinkB{0%,88%,100%{transform:translateY(60px);}93%{transform:translateY(-2px);}}' +
    '@media (prefers-reduced-motion:reduce){.skl-iris,.skl-lid-t,.skl-lid-b{animation:none;}}';

  window.SakerkollEye = { svg: svg, animCss: animCss, BG: BG, INK: INK };
})();
