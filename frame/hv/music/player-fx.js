/* MeiloX-style player ambience for HomeView (ES5, old WebView safe).
   Background: MeiloX default Mesh fluid (see below), texture cross-faded
   over 1.2s on track change. Lyrics: YRC word-timed parsing + karaoke sweep rendering. */
(function () {
  'use strict';

  /* ---------- colour helpers (HSL space, like MeiloX helpers) ---------- */
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2;
    if (mx !== mn) {
      var d = mx - mn;
      s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    function f(p, q, t) {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    if (!s) { var v = Math.round(l * 255); return [v, v, v]; }
    var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [Math.round(f(p, q, h + 1 / 3) * 255), Math.round(f(p, q, h) * 255), Math.round(f(p, q, h - 1 / 3) * 255)];
  }
  /* ---------- mesh fluid background (MeiloX default) ----------
     Port of MeiloX MeshGradientRenderer + ShaderSource.MESH_SHADER +
     AlbumTextureProcessor: cover -> 32x32 texture, processColor
     (contrast .4, saturation x3, contrast 1.7, x.75, vivid-red
     correction), stack-blur softened; per frame three rotating
     "orbit" samples of that texture (primary period 15s, upper
     46.7s +0.64rad, lower primary+120s -0.41rad) blended with
     0.18 smoothstep weights, peak rolloff, vignette 0.6..1.
     Rendered per-pixel on a 192x120 canvas (~20fps) and upscaled
     by CSS, which supplies the soft mesh look cheaply. */
  var canvas = null, ctx = null, raf = 0, lastDraw = 0;
  var running = false, visible = true;
  var W = 192, H = 120;
  var texA = null, texB = null, texMixStart = 0; /* Float32Array 32x32x3 */
  var startAt = 0, pausedAt = 0, pauseAccum = 0;

  function processTexture(img) {
    try {
      var cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
      var c = cv.getContext('2d'); c.drawImage(img, 0, 0, 32, 32);
      var d = c.getImageData(0, 0, 32, 32).data, out = new Float32Array(32 * 32 * 3), i;
      for (i = 0; i < 32 * 32; i++) {
        var r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        var hsl = rgbToHsl(r, g, b);
        var col = processColor(r, g, b, 3);
        var hw = (hsl[0] <= 10 || hsl[0] >= 320) ? 1 :
          hsl[0] < 25 ? smooth((25 - hsl[0]) / 15) :
          hsl[0] > 300 ? smooth((hsl[0] - 300) / 20) : 0;
        var strength = hw * smooth((hsl[1] - .35) / .3);
        if (strength > 0) {
          var soft = processColor(r, g, b, 1.25), sh = rgbToHsl(soft[0], soft[1], soft[2]);
          sh[1] = Math.min(sh[1], .6);
          soft = hslToRgb(sh[0], sh[1], sh[2]);
          var lum = (.2126 * soft[0] + .7152 * soft[1] + .0722 * soft[2]) / 255, scale = 1;
          if (lum > .16) scale = Math.sqrt(.16 / lum);
          for (var k = 0; k < 3; k++) col[k] += (soft[k] * scale - col[k]) * strength;
        }
        out[i * 3] = col[0]; out[i * 3 + 1] = col[1]; out[i * 3 + 2] = col[2];
      }
      /* stackBlur radius 2, 4 passes (artwork variant) */
      for (var pass = 0; pass < 4; pass++) out = blurTex(out);
      return out;
    } catch (e) { return null; }
  }
  function smooth(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function processColor(r, g, b, sat) {
    r = (r - 128) * .4 + 128; g = (g - 128) * .4 + 128; b = (b - 128) * .4 + 128;
    var gray = r * .3 + g * .59 + b * .11;
    r = gray * (1 - sat) + r * sat; g = gray * (1 - sat) + g * sat; b = gray * (1 - sat) + b * sat;
    function fin(v) { v = ((v - 128) * 1.7 + 128) * .75; return v < 0 ? 0 : v > 255 ? 255 : v; }
    return [fin(r), fin(g), fin(b)];
  }
  function blurTex(src) {
    var tmp = new Float32Array(src.length), dst = new Float32Array(src.length), x, y, k, kx, ky;
    for (y = 0; y < 32; y++) for (x = 0; x < 32; x++) for (k = 0; k < 3; k++) {
      var s = 0;
      for (kx = -2; kx <= 2; kx++) s += src[(y * 32 + Math.min(31, Math.max(0, x + kx))) * 3 + k];
      tmp[(y * 32 + x) * 3 + k] = s / 5;
    }
    for (y = 0; y < 32; y++) for (x = 0; x < 32; x++) for (k = 0; k < 3; k++) {
      var s2 = 0;
      for (ky = -2; ky <= 2; ky++) s2 += tmp[(Math.min(31, Math.max(0, y + ky)) * 32 + x) * 3 + k];
      dst[(y * 32 + x) * 3 + k] = s2 / 5;
    }
    return dst;
  }
  function ensureCanvas() {
    var host = document.querySelector('.cm-atmosphere');
    if (!host) return false;
    if (!canvas || canvas.parentNode !== host) {
      canvas = document.createElement('canvas');
      canvas.className = 'cm-fluid'; canvas.width = W; canvas.height = H;
      canvas.setAttribute('aria-hidden', 'true');
      host.insertBefore(canvas, host.querySelector('.cm-shade'));
      ctx = canvas.getContext('2d');
    }
    return !!ctx;
  }
  function sample(tex, u, v, out) { /* bilinear, clamp */
    var x = Math.min(31, Math.max(0, u * 32 - .5)), y = Math.min(31, Math.max(0, v * 32 - .5));
    var x0 = x | 0, y0 = y | 0, x1 = Math.min(31, x0 + 1), y1 = Math.min(31, y0 + 1);
    var fx = x - x0, fy = y - y0;
    for (var k = 0; k < 3; k++) {
      var a = tex[(y0 * 32 + x0) * 3 + k], b = tex[(y0 * 32 + x1) * 3 + k];
      var c = tex[(y1 * 32 + x0) * 3 + k], d = tex[(y1 * 32 + x1) * 3 + k];
      out[k] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  var imgData = null, sA = [0, 0, 0], sB = [0, 0, 0];
  function orbit(tex, mixTex, mix, px, py, cos, sin, out) {
    var u = px * cos - py * sin + .5, v = px * sin + py * cos + .5;
    sample(tex, u, v, out);
    if (mixTex && mix > 0) {
      sample(mixTex, u, v, sB);
      for (var k = 0; k < 3; k++) out[k] += (sB[k] - out[k]) * mix;
    }
  }
  function draw(now) {
    if (!ensureCanvas() || !texA) return;
    if (!imgData) imgData = ctx.createImageData(W, H);
    var data = imgData.data;
    var t = (now - startAt - pauseAccum) / 1000; /* motion seconds */
    var mix = texB ? Math.min(1, (now - texMixStart) / 1200) : 0;
    /* orbit angles: rate 1.5, periods 22.5 / 70 / 180 base seconds */
    var pa = 2 * Math.PI * (t * 1.5 / 22.5 % 1);
    var ua = 2 * Math.PI * (t * 1.5 / 70 % 1) + .64;
    var la = pa + 2 * Math.PI * (t * 1.5 / 180 % 1) - .41;
    var pc = Math.cos(pa), ps = Math.sin(pa), uc = Math.cos(ua), us = Math.sin(ua);
    var lc = Math.cos(la), ls = Math.sin(la);
    var anchorX = -.10 * pc + .13 * ps, anchorY = .10 * ps + .13 * pc;
    /* gentle breathing zoom stands in for audio-reactive scale
       (no spectrum access in WebView); amplitude kept subtle. */
    var zoom = 1 / (1 + .03 + .03 * Math.sin(t * 2 * Math.PI / 9));
    var col = [0, 0, 0], up = [0, 0, 0], lo = [0, 0, 0];
    for (var y = 0; y < H; y++) {
      var vy = y / H;
      for (var x = 0; x < W; x++) {
        var vx = x / W;
        var fx = (vx - .5) * zoom, fy = (vy - .5) * zoom;
        var cx = vx - .2 + (fx - (vx - .5)), cy = vy - .2 + (fy - (vy - .5));
        var uw = .18 * smooth((-fy + .24) / .5), lw = .18 * smooth((fy + .24) / .5);
        orbit(texA, texB, mix, cx, cy, pc, ps, col);
        var w0 = 1 - uw - lw, r = col[0] * w0, g = col[1] * w0, b = col[2] * w0;
        if (uw > 0) { orbit(texA, texB, mix, cx + .12, cy - .08, uc, us, up); r += up[0] * uw; g += up[1] * uw; b += up[2] * uw; }
        if (lw > 0) { orbit(texA, texB, mix, cx + anchorX, cy + anchorY, lc, ls, lo); r += lo[0] * lw; g += lo[1] * lw; b += lo[2] * lw; }
        var peak = Math.max(r, g, b) / 255;
        var roll = 1 - .13 * smooth((peak - .53) / .47);
        var dist = Math.sqrt((vx - .5) * (vx - .5) + (vy - .5) * (vy - .5));
        var vig = .6 + .4 * (1 - smooth((dist - .3) / .5));
        var idx = (y * W + x) * 4, f = roll * vig;
        data[idx] = r * f; data[idx + 1] = g * f; data[idx + 2] = b * f; data[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    if (texB && mix >= 1) { texA = texB; texB = null; }
  }
  function loop(now) {
    raf = 0;
    if (!running || !visible) return;
    if (now - lastDraw >= 50) { lastDraw = now; draw(now); }
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (running && visible && !raf) raf = requestAnimationFrame(loop); }

  /* ---------- YRC word-timed lyrics ---------- */
  function parseYrc(raw) {
    var out = [], lines = String(raw || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      /* v224 MeiloX YRCParser [bg:...] backing line attaches to lead. */
      if (line.indexOf('[bg:') === 0) {
        var bgRest = line.slice(4).replace(/\]\s*$/, '');
        var bgWords = [], bgText = '', bre = /\((\d+),(\d+),\d+\)([^(]*)/g, bwm;
        while ((bwm = bre.exec(bgRest))) {
          if (!bwm[3]) continue;
          bgWords.push({ t: +bwm[1] / 1000, d: Math.max(.01, +bwm[2] / 1000), text: bwm[3] });
          bgText += bwm[3];
        }
        bgText = bgText.trim();
        if (bgText && bgWords.length) {
          var bgLine = { time: bgWords[0].t, text: bgText, words: bgWords };
          if (out.length) { (out[out.length - 1].bg = out[out.length - 1].bg || []).push(bgLine); }
          else out.push({ time: bgLine.time, text: '', bg: [bgLine] });
        }
        continue;
      }
      var m = /^\[(\d+),(\d+)\](.*)$/.exec(line);
      if (!m) continue;
      var start = +m[1] / 1000, dur = +m[2] / 1000, rest = m[3], words = [], text = '';
      var re = /\((\d+),(\d+),\d+\)([^(]*)/g, wm;
      while ((wm = re.exec(rest))) {
        var wtext = wm[3];
        if (!wtext) continue;
        words.push({ t: +wm[1] / 1000, d: Math.max(.01, +wm[2] / 1000), text: wtext });
        text += wtext;
      }
      text = text.trim();
      if (text && words.length) out.push({ time: start, end: start + dur, text: text, words: words });
    }
    out.sort(function (a, b) { return a.time - b.time; });
    return out;
  }
  /* Render active line as single-glyph spans (YRC tokens can group several
     glyphs; a group span would brighten unsung glyphs together). Sweep is a
     hard edge inside the current glyph only: sung = white, unsung stays at
     the full 20% dim alpha, no gradient bleed ahead of the singing point. */
  function renderWords(node, line) {
    node.innerHTML = '';
    var glyphs = [];
    /* v225 word-boundary wrapping: glyph spans alone let the browser
       break inside a word (tow/er). Group glyphs into nowrap word units
       split at spaces; CJK/kana/hangul chars stay individually
       breakable so Chinese lines still wrap per character. Syllable
       tokens without a space (hon+ing) stay in one unit. */
    var unit = null;
    function isCjk(ch) {
      var c = ch.charCodeAt(0);
      return (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff) ||
        (c >= 0x3040 && c <= 0x30ff) || (c >= 0xac00 && c <= 0xd7af);
    }
    for (var i = 0; i < line.words.length; i++) {
      var w = line.words[i], chars = w.text.split('');
      for (var j = 0; j < chars.length; j++) {
        var ch = chars[j];
        var span = document.createElement('span');
        span.className = 'cm-word';
        span.textContent = ch;
        if (/\s/.test(ch)) {
          unit = null;
          node.appendChild(span);
        } else if (isCjk(ch)) {
          unit = null;
          node.appendChild(span);
        } else {
          if (!unit) {
            unit = document.createElement('span');
            unit.className = 'cm-lyric-wordunit';
            node.appendChild(unit);
          }
          unit.appendChild(span);
        }
        glyphs.push({ t: w.t + w.d * j / chars.length, d: w.d / chars.length });
      }
    }
    node._glyphs = glyphs;
  }
  function sweepWords(node, line, at) {
    var spans = node.querySelectorAll('.cm-word');
    var glyphs = node._glyphs || line.words;
    for (var i = 0; i < glyphs.length && i < spans.length; i++) {
      var w = glyphs[i], p = (at - w.t) / w.d;
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      var span = spans[i];
      if (span._p === p) continue;
      span._p = p;
      var pct = (p * 100).toFixed(1);
      /* v225 backing line sweep is greenish-white, not pure white */
      var bg = node.className && node.className.indexOf('cm-lyric-bg-main') >= 0;
      var sung = bg ? 'rgba(235,255,238,1)' : '#fff';
      var unsung = bg ? 'rgba(230,255,235,.35)' : 'rgba(255,255,255,.2)';
      span.style.backgroundImage = 'linear-gradient(90deg,' + sung + ' ' + pct + '%,' + unsung + ' ' + pct + '%)';
      span.classList.toggle('sung', p >= 1);
      span.classList.toggle('singing', p > 0 && p < 1);
    }
  }

  window.HVPlayerFx = {
    setCover: function (img) {
      var tex = img ? processTexture(img) : null;
      var now = performance.now();
      if (!startAt) startAt = now;
      if (tex) {
        if (texA && tex !== texA) { texB = tex; texMixStart = now; }
        else texA = tex;
      }
      running = true; kick();
      if (texA) draw(now);
    },
    setVisible: function (v) {
      v = !!v;
      if (v === visible) { if (v) kick(); return; }
      visible = v;
      if (!visible) pausedAt = performance.now();
      else { if (pausedAt) pauseAccum += performance.now() - pausedAt; pausedAt = 0; kick(); }
    },
    parseYrc: parseYrc,
    renderWords: renderWords,
    sweepWords: sweepWords
  };
})();
