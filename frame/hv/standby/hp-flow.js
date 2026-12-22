/* HomeView standby face "Flow" — design ported from surfine/HomePlay
 * FlowFace.swift (GPL-3.0), reworked to match the original rendering:
 * pale lavender base with a pink/blue glow concentrated behind the
 * digits, and translucent glass digits with a thin white outline —
 * 0 is a solid rounded blob (no counter), 1 a capsule, 9/6 are
 * segmented (D-shaped bowl + vertical capsule stem, 6 = 9 rotated
 * 180°), 8/4 are blob constructions with filled counters, the rest
 * are weight-900 letterforms puffed by a same-fill stroke. A large
 * glass dot sits in the notch between the minute digits, as in the
 * original. No eyes capsule (Kenny's call). ES5. */
(function () {
  'use strict';
  var DAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  var uid = 0;

  function pad(n) {
    if (window.HV && HV.pad) return HV.pad(n);
    return n < 10 ? '0' + n : '' + n;
  }
  function localTime() {
    if (window.HV && HV.local) return HV.local();
    var n = new Date();
    return { y: n.getFullYear(), mo: n.getMonth() + 1, d: n.getDate(),
             h: n.getHours(), mi: n.getMinutes(), s: n.getSeconds(),
             dow: n.getDay() };
  }
  function r1(n) { return Math.round(n * 10) / 10; }

  /* Digit advance width as a fraction of digit height h, following
   * FlowFace.swift blobDigit: 0 = 0.86h, 1 = 0.33h capsule,
   * 9/6 = bowl 0.42h + gap 0.055h + stem 0.46h. */
  function digitW(ch, h) {
    if (ch === '0') return h * 0.86;
    if (ch === '1') return h * 0.36;
    if (ch === '9' || ch === '6') return h * 0.935;
    if (ch === '4') return h * 0.84;
    if (ch === '8') return h * 0.82;
    if (ch === '5') return h * 0.84;
    if (ch === '7') return h * 0.8;
    return h * 0.82;
  }

  /* Local-coords shape markup for one digit (box: width digitW, height h).
   * Returned twice by caller: white-outline underlay + glass fill. */
  function digitShape(ch, h) {
    var w = digitW(ch, h);
    if (ch === '0') {
      return '<rect x="3" y="3" width="' + r1(w - 6) + '" height="' + r1(h - 6) +
        '" rx="' + r1(w * 0.47) + '" ry="' + r1(h * 0.44) + '"/>';
    }
    if (ch === '1') {
      var cw = h * 0.33;
      return '<rect x="' + r1((w - cw) / 2) + '" y="' + r1(h * 0.02) +
        '" width="' + r1(cw) + '" height="' + r1(h * 0.96) +
        '" rx="' + r1(cw / 2) + '"/>';
    }
    if (ch === '9' || ch === '6') {
      /* Segmented per Swift: left D-bowl (flat right edge, semicircular
       * left), right stem with round right side. 6 is 9 rotated 180°. */
      var bw = h * 0.42, bh = h * 0.6, sw = h * 0.46, gap = h * 0.055;
      var rb = h * 0.06, rr = bh / 2; /* bowl left semicircle radius */
      var bowl = 'M' + r1(bw) + ' ' + r1(rb) +
        ' Q' + r1(bw) + ' 0 ' + r1(bw - rb) + ' 0' +
        ' L' + r1(rr) + ' 0' +
        ' A' + r1(rr) + ' ' + r1(rr) + ' 0 0 0 ' + r1(rr) + ' ' + r1(bh) +
        ' L' + r1(bw - rb) + ' ' + r1(bh) +
        ' Q' + r1(bw) + ' ' + r1(bh) + ' ' + r1(bw) + ' ' + r1(bh - rb) + ' Z';
      var sx = bw + gap, r0 = sw * 0.3, r1v = sw * 0.5;
      var stem = 'M' + r1(sx) + ' ' + r1(r0) +
        ' Q' + r1(sx) + ' 0 ' + r1(sx + r0) + ' 0' +
        ' L' + r1(sx + sw - r1v) + ' 0' +
        ' A' + r1(r1v) + ' ' + r1(r1v) + ' 0 0 1 ' + r1(sx + sw) + ' ' + r1(r1v) +
        ' L' + r1(sx + sw) + ' ' + r1(h - r1v) +
        ' A' + r1(r1v) + ' ' + r1(r1v) + ' 0 0 1 ' + r1(sx + sw - r1v) + ' ' + r1(h) +
        ' L' + r1(sx + r0) + ' ' + r1(h) +
        ' Q' + r1(sx) + ' ' + r1(h) + ' ' + r1(sx) + ' ' + r1(h - r0) + ' Z';
      var both = '<path d="' + bowl + '"/><path d="' + stem + '"/>';
      if (ch === '6') {
        both = '<g transform="translate(' + r1(w) + ' ' + r1(h) + ') rotate(180)">' +
          both + '</g>';
      }
      return both;
    }
    if (ch === '8') {
      /* Solid blob (counters filled): outline of two stacked circles,
       * smaller top — one path, no holes, no seam. */
      var cx8 = w / 2, rT = h * 0.30, rB = h * 0.36;
      var cyT = h * 0.31, cyB = h * 0.69, d8 = cyB - cyT;
      var a8 = (rT * rT - rB * rB + d8 * d8) / (2 * d8);
      var hc = Math.sqrt(Math.max(0, rT * rT - a8 * a8));
      var iy = cyT + a8;
      return '<path d="M' + r1(cx8 - hc) + ' ' + r1(iy) +
        ' A' + r1(rT) + ' ' + r1(rT) + ' 0 1 1 ' + r1(cx8 + hc) + ' ' + r1(iy) +
        ' A' + r1(rB) + ' ' + r1(rB) + ' 0 1 1 ' + r1(cx8 - hc) + ' ' + r1(iy) + ' Z"/>';
    }
    if (ch === '4') {
      /* Thick-stroke skeleton: diagonal, crossbar, full-height stem;
       * stroke width fills the triangular counter. */
      var s = h * 0.27;
      return '<path d="M' + r1(w * 0.62) + ' ' + r1(s / 2) +
        ' L' + r1(w * 0.16) + ' ' + r1(h * 0.62) +
        ' L' + r1(w - s / 2) + ' ' + r1(h * 0.62) +
        ' M' + r1(w * 0.62) + ' ' + r1(s / 2) +
        ' L' + r1(w * 0.62) + ' ' + r1(h - s / 2) +
        '" fill="none" stroke-width="' + r1(s) +
        '" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    /* 2 3 5 7: thick-stroke skeletons with round caps/joins, like the
     * Soft-1000 letterforms puffed in Swift — a font glyph reads too
     * angular (the 5 especially); stroke width 0.30h gives the same
     * inflated blob mass and the filled-counter look. */
    var s5 = h * 0.3, d = '';
    if (ch === '5') {
      d = 'M' + r1(w * 0.72) + ' ' + r1(h * 0.15) +
        ' L' + r1(w * 0.3) + ' ' + r1(h * 0.15) +
        ' L' + r1(w * 0.28) + ' ' + r1(h * 0.47) +
        ' C' + r1(w * 0.46) + ' ' + r1(h * 0.4) + ' ' + r1(w * 0.8) + ' ' +
        r1(h * 0.46) + ' ' + r1(w * 0.82) + ' ' + r1(h * 0.65) +
        ' C' + r1(w * 0.84) + ' ' + r1(h * 0.83) + ' ' + r1(w * 0.6) + ' ' +
        r1(h * 0.88) + ' ' + r1(w * 0.42) + ' ' + r1(h * 0.86) +
        ' C' + r1(w * 0.32) + ' ' + r1(h * 0.85) + ' ' + r1(w * 0.26) + ' ' +
        r1(h * 0.83) + ' ' + r1(w * 0.2) + ' ' + r1(h * 0.8);
    } else if (ch === '2') {
      d = 'M' + r1(w * 0.26) + ' ' + r1(h * 0.31) +
        ' C' + r1(w * 0.28) + ' ' + r1(h * 0.15) + ' ' + r1(w * 0.48) + ' ' +
        r1(h * 0.12) + ' ' + r1(w * 0.6) + ' ' + r1(h * 0.18) +
        ' C' + r1(w * 0.78) + ' ' + r1(h * 0.27) + ' ' + r1(w * 0.76) + ' ' +
        r1(h * 0.45) + ' ' + r1(w * 0.58) + ' ' + r1(h * 0.58) +
        ' L' + r1(w * 0.26) + ' ' + r1(h * 0.85) +
        ' L' + r1(w * 0.78) + ' ' + r1(h * 0.85);
    } else if (ch === '3') {
      d = 'M' + r1(w * 0.3) + ' ' + r1(h * 0.19) +
        ' C' + r1(w * 0.5) + ' ' + r1(h * 0.11) + ' ' + r1(w * 0.74) + ' ' +
        r1(h * 0.17) + ' ' + r1(w * 0.74) + ' ' + r1(h * 0.32) +
        ' C' + r1(w * 0.74) + ' ' + r1(h * 0.45) + ' ' + r1(w * 0.58) + ' ' +
        r1(h * 0.5) + ' ' + r1(w * 0.46) + ' ' + r1(h * 0.5) +
        ' C' + r1(w * 0.62) + ' ' + r1(h * 0.5) + ' ' + r1(w * 0.78) + ' ' +
        r1(h * 0.56) + ' ' + r1(w * 0.78) + ' ' + r1(h * 0.69) +
        ' C' + r1(w * 0.78) + ' ' + r1(h * 0.85) + ' ' + r1(w * 0.52) + ' ' +
        r1(h * 0.9) + ' ' + r1(w * 0.3) + ' ' + r1(h * 0.83);
    } else { /* 7 */
      d = 'M' + r1(w * 0.22) + ' ' + r1(h * 0.15) +
        ' L' + r1(w * 0.78) + ' ' + r1(h * 0.15) +
        ' L' + r1(w * 0.42) + ' ' + r1(h * 0.85);
    }
    return '<path d="' + d + '" fill="none" stroke-width="' + r1(s5) +
      '" stroke-linecap="round" stroke-linejoin="round"/>';
  }

  function isText(ch) { return false; }
  function isStroke(ch) { return '23457'.indexOf(ch) >= 0; }
  function strokeW(ch, h) { return h * (ch === '4' ? 0.27 : 0.3); }

  /* One digit at (x,y): white outline underlay, then translucent glass
   * fill so the colour field shows through like refraction. */
  function digitAt(ch, x, y, h, gid) {
    var shape = digitShape(ch, h);
    var under, top;
    if (isStroke(ch)) {
      /* Thin bright rim only (Swift flowBlob: no white outline, just a
       * converging bright edge) + a soft inner highlight core. */
      under = '<g fill="none" stroke="rgba(255,255,255,.55)" ' +
        'style="stroke-width:' + r1(strokeW(ch, h) + 4) + 'px">' +
        shape.replace('stroke-width="' + r1(strokeW(ch, h)) + '"', '') + '</g>';
      top = '<g fill="none" stroke="url(#' + gid + 'glass)">' + shape + '</g>' +
        '<g fill="none" stroke="rgba(255,255,255,.07)" ' +
        'style="stroke-width:' + r1(strokeW(ch, h) * 0.42) + 'px" ' +
        'transform="translate(0 ' + r1(-h * 0.035) + ')">' +
        shape.replace('stroke-width="' + r1(strokeW(ch, h)) + '"', '') + '</g>';
    } else {
      under = '<g fill="none" stroke="rgba(255,255,255,.55)" stroke-width="4" ' +
        'stroke-linejoin="round">' + shape + '</g>';
      top = '<g fill="url(#' + gid + 'glass)">' + shape + '</g>';
    }
    return '<g transform="translate(' + r1(x) + ' ' + r1(y) + ')">' +
      under + top + '</g>';
  }

  function rowWidth(str, h, gap) {
    var w = 0, i;
    for (i = 0; i < str.length; i++) w += digitW(str.charAt(i), h);
    return w + gap * (str.length - 1);
  }

  function renderSVG(hh, mm, gid) {
    var gap = 22;
    var hTop = 322, hBot = 340;
    var wTop = rowWidth(hh, hTop, gap), wBot = rowWidth(mm, hBot, gap);
    /* Original composition: hour row right of centre (left space was
     * the island's), minute row centred. No island here, so the hour
     * row sits only modestly right. */
    var xTop = 692 - wTop / 2, yTop = 14;
    var xBot = 640 - wBot / 2, yBot = 352;
    var out = '', clip = '', i, x;
    x = xTop;
    for (i = 0; i < hh.length; i++) {
      out += digitAt(hh.charAt(i), x, yTop, hTop, gid);
      clip += '<g transform="translate(' + r1(x) + ' ' + yTop + ')">' +
        digitShape(hh.charAt(i), hTop) + '</g>';
      x += digitW(hh.charAt(i), hTop) + gap;
    }
    var botEdges = [];
    x = xBot;
    for (i = 0; i < mm.length; i++) {
      out += digitAt(mm.charAt(i), x, yBot, hBot, gid);
      clip += '<g transform="translate(' + r1(x) + ' ' + yBot + ')">' +
        digitShape(mm.charAt(i), hBot) + '</g>';
      botEdges.push([x, x + digitW(mm.charAt(i), hBot)]);
      x += digitW(mm.charAt(i), hBot) + gap;
    }
    /* Large glass dot in the notch between the minute digits
     * (Swift: r = 0.135 * digit height, goal at row bottom). */
    var r = hBot * 0.135;
    var dotX = (botEdges[0][1] + botEdges[1][0]) / 2 - 8;
    var dotY = yBot + hBot - r;
    /* Narrow notch (5 before 6/0/8): drop the dot below the row,
     * mirroring Swift's free-space search fallback. */
    if ('27'.indexOf(mm.charAt(0)) >= 0) dotX += 14;
    if (mm.charAt(0) === '5' && '608'.indexOf(mm.charAt(1)) >= 0) {
      dotY = yBot + hBot + r * 0.45; dotX += 8;
    }
    var dot = '<circle cx="' + r1(dotX) + '" cy="' + r1(dotY) + '" r="' + r1(r) + '"/>';
    out += '<g fill="none" stroke="rgba(255,255,255,.55)" stroke-width="4">' +
      dot + '</g>' +
      '<g fill="url(#' + gid + 'glass)">' + dot + '</g>';
    clip += dot;

    return '<svg class="hp-svg" viewBox="0 0 1280 800" aria-hidden="true">' +
      '<defs>' +
      /* Glass fill: the field colours, more saturated, translucent —
       * the glow behind shows through like refraction. */
      '<radialGradient id="' + gid + 'glass" gradientUnits="userSpaceOnUse" ' +
      'cx="640" cy="360" r="520">' +
      '<stop offset="0" stop-color="#6f8fff" stop-opacity=".74"/>' +
      '<stop offset=".42" stop-color="#8a76f2" stop-opacity=".7"/>' +
      '<stop offset=".72" stop-color="#d66fc4" stop-opacity=".62"/>' +
      '<stop offset="1" stop-color="#b894ec" stop-opacity=".68"/>' +
      '</radialGradient>' +
      '<linearGradient id="' + gid + 'sheen" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity=".16"/>' +
      '<stop offset=".45" stop-color="#ffffff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<clipPath id="' + gid + 'clip">' + clip + '</clipPath>' +
      '</defs>' +
      '<g class="hp-digits">' + out + '</g>' +
      '<rect x="0" y="0" width="1280" height="800" fill="url(#' + gid +
      'sheen)" clip-path="url(#' + gid + 'clip)"/>' +
      '</svg>';
  }

  function mount(d, ctx) {
    uid++;
    var gid = 'hpf' + uid;
    d.className = 'slide f-hp-flow';
    d.setAttribute('role', 'img');
    d.innerHTML =
      '<div class="hp-field"></div>' +
      '<div class="hp-blob hp-blob-a"></div>' +
      '<div class="hp-blob hp-blob-b"></div>' +
      '<div class="hp-blob hp-blob-c"></div>' +
      '<div class="hp-vignette"></div>' +
      '<div class="hp-stage"></div>' +
      '<div class="hp-date"></div>';

    var stage = d.querySelector('.hp-stage');
    var dateEl = d.querySelector('.hp-date');
    var lastKey = '';

    function syncPause() {
      var paused = document.hidden || !d.parentNode;
      if (paused) d.classList.add('hp-paused');
      else d.classList.remove('hp-paused');
    }

    function tick() {
      syncPause();
      var t = localTime();
      var hh = pad(t.h), mm = pad(t.mi);
      var key = t.y + '-' + t.mo + '-' + t.d + ' ' + hh + ':' + mm;
      if (key === lastKey) return;
      lastKey = key;
      stage.innerHTML = renderSVG(hh, mm, gid);
      dateEl.textContent = t.mo + '月' + t.d + '日 ' + DAYS[t.dow];
      d.setAttribute('aria-label', hh + ':' + mm + ' ' + dateEl.textContent);
    }

    document.addEventListener('visibilitychange', syncPause);
    d.tick = tick;
    d.fast = false; /* digits change per minute; host ticks us then */
    tick();
    return d;
  }

  window.HVHPflow = { mount: mount, _renderSVG: renderSVG, _digitW: digitW };
})();
