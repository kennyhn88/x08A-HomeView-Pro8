/* HomeView 2000x1200 adaptation (Huawei Xiaojingling / any landscape screen).
   Design canvas is fixed 1280x800. Uniform scale = min(vw/1280, vh/800):
   on 2000x1200 that is 1.5 (height-exact), canvas becomes 1920x1200 and is
   centred with 40px bars each side. 1.5625 (width-exact) would crop 50px
   off the bottom (dock), so it is not used. CSS zoom is used instead of
   transform so px, vh and fixed positioning all scale together; vw units
   end up 2000/1920 = 4.2% wide, which only makes vw-based panels fill the
   extra width. ES5 for old WebView.

   Compatibility notes (emulator / phone / other aspects & densities):
   - Centring is on BOTH axes: wider than 1.6 leaves side bars, taller
     than 1.6 (4:3, 16:10 with a status bar, ...) leaves top/bottom bars.
     Only centring horizontally left the canvas glued to the top with a
     big bar underneath.
   - No early return at zoom ~= 1: a 1600x800 viewport has zoom exactly 1
     but 320px of horizontal slack, and returning early after a resize
     back to 1280x800 left the previous centring margin in place, shifting
     the whole canvas right and clipping it. Margins are recomputed (and
     cleared) on every apply.
   - Only a body that IS the fixed 1280x800 canvas gets centring margins.
     Fluid (100%/vw) pages already fill the viewport; on a small CSS
     viewport (high density) their offsetWidth is < 1280 and the old
     "<= 1280" check wrongly added margins that shifted them sideways.
   - The viewport is read from visualViewport (innerWidth fallback)
     WITHOUT clearing zoom first: visualViewport/innerWidth are not
     affected by CSS zoom, while clearing and re-reading synchronously
     can return a stale zoomed size in some WebViews and feed back into
     a wrong scale that then sticks.
   - Letterbox bars are painted by a fixed black backdrop, not just the
     html background: some WebViews only paint the root background over
     the html box (1280x800 + margins), leaving the rest of the window
     white. A position:fixed inset:0 layer fills the real viewport at
     any zoom. */
(function () {
  /* Never scale inside an iframe: the standby clock (with the 屏保图库
     gallery) and native-app pages live in a fixed 1280x800 iframe inside
     the desktop page, whose own zoom already scales them. Scaling again
     inside the iframe double-zooms (2.25x on 2000x1200): gallery cards
     oversized, 自定义/dots pushed off the bottom. */
  if (window.self !== window.top) return;
  /* v309: never paint the unscaled 1280x800 canvas. This script is in
     <head> (parser-blocking, after the stylesheets), so hiding here is
     before first paint; reveal only after apply() has scaled the body.
     Fail-safe reveal below so a broken page can never stay invisible. */
  var rootEl = document.documentElement;
  rootEl.style.background = '#000';
  rootEl.style.visibility = 'hidden';
  var revealed = false;
  function reveal() {
    if (revealed) return; revealed = true;
    rootEl.style.visibility = '';
  }
  setTimeout(reveal, 2000);
  var DESIGN_W = 1280, DESIGN_H = 800, timer = 0, marginsSet = false;
  /* Soft keyboard (phone search): adjustPan in the manifest keeps the
     window size, but visualViewport still shrinks on some WebViews and
     the canvas rescaled smaller. Latch the tallest viewport height seen
     at the current width; a sudden height drop at the same width is the
     keyboard, not a real resize, so keep scaling to the latched height.
     Width change (rotation / split-screen) resets the latch. */
  var latchW = 0, latchH = 0, inputFocused = false;
  function backdrop(body) {
    if (!body || document.getElementById('hv-scale-backdrop')) return;
    var d = document.createElement('div');
    d.id = 'hv-scale-backdrop';
    d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;' +
      'background:#000;z-index:-1;pointer-events:none';
    body.insertBefore(d, body.firstChild);
  }
  function setMargin(body, prop, px) {
    var v = px > 0.5 ? px + 'px' : '';
    if (body.style[prop] !== v) body.style[prop] = v;
  }
  function apply() {
    var vv = window.visualViewport;
    var vw = (vv && vv.width) || window.innerWidth || DESIGN_W;
    var vh = (vv && vv.height) || window.innerHeight || DESIGN_H;
    if (Math.abs(vw - latchW) > 2) { latchW = vw; latchH = vh; }
    else if (vh > latchH) latchH = vh;
    else if (latchH && vh < latchH * 0.88 && (inputFocused || vh < latchH * 0.75)) vh = latchH;
    /* Apply below 1 too: high-density screens (e.g. 2000x1200 @ density 2)
       report a CSS viewport smaller than 1280x800, and skipping the zoom
       there left the fixed canvas clipped on the right and bottom. */
    var zoom = Math.min(vw / DESIGN_W, vh / DESIGN_H);
    if (!(zoom > 0)) { reveal(); return; }
    var root = document.documentElement, body = document.body;
    if (root.style.background !== 'rgb(0, 0, 0)') root.style.background = '#000';
    if (body) {
      backdrop(body);
      /* offsetWidth/Height are read unzoomed, so the fixed-canvas check
         is exact at any zoom/density. */
      var fixed = Math.abs(body.offsetWidth - DESIGN_W) <= 1 &&
                  Math.abs(body.offsetHeight - DESIGN_H) <= 1;
      if (fixed) {
        marginsSet = true;
        /* Slack in design px; margins are zoomed with the canvas, so
           slack/2 here is (viewport - canvas) / 2 on screen. Body
           margins also shift the absolutely-positioned canvas and the
           native-app/scene iframes inside it, keeping them centred. */
        setMargin(body, 'marginLeft', 0);
        setMargin(body, 'marginRight', 0);
        setMargin(body, 'marginTop', 0);
        /* Fill the real screen edge-to-edge (Kenny, Xiaojingling
           2000x1200): the 1280x800 canvas is 1.60 aspect, the panel
           1.667, so uniform zoom left 40px black bars each side.
           Stretch the slack axis only (4.2% horizontally here) so
           wallpaper/dock reach both edges with no crop. */
        /* v308: do not rely on CSS zoom for the fixed canvas. On the
           Xiaojingling WebView zoom did not shrink the standby stage
           (numerals dial cropped right/bottom at CSS 1000x600), while
           transforms apply reliably. Scale the 1280x800 canvas by
           transform straight to the viewport: edge-to-edge, centred
           by construction, no bars, no crop. */
        body.style.transformOrigin = '0 0';
        body.style.transform = 'scale(' + (vw / DESIGN_W) + ',' + (vh / DESIGN_H) + ')';
      } else if (marginsSet) {
        marginsSet = false;
        setMargin(body, 'marginLeft', 0);
        setMargin(body, 'marginRight', 0);
        setMargin(body, 'marginTop', 0);
        body.style.transform = '';
      }
    }
    /* Exact-fit viewport (original 1280x800 @ density 1) stays unzoomed,
       but margins/backdrop above still apply for off-aspect zoom-1 sizes. */
    /* Fixed canvas is transform-scaled above; zoom only for fluid
       pages, and never together with the transform (double scale). */
    var fixedNow = body && Math.abs(body.offsetWidth - DESIGN_W) <= 1 &&
                   Math.abs(body.offsetHeight - DESIGN_H) <= 1;
    var z = fixedNow || Math.abs(zoom - 1) < 0.001 ? '' : String(zoom);
    if (root.style.zoom !== z) root.style.zoom = z;
    if (body) reveal();
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, 120);
  }
  /* Apply the moment <body> exists (MutationObserver microtask, before
     the browser paints it) instead of waiting for DOMContentLoaded,
     which on the Xiaojingling lagged seconds behind first paint and
     showed the canvas cropped at native size. */
  if (document.body) apply();
  else if (window.MutationObserver) {
    var mo = new MutationObserver(function () {
      if (document.body) { mo.disconnect(); apply(); }
    });
    mo.observe(rootEl, { childList: true });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }
  document.addEventListener('focusin', function (e) {
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) inputFocused = true;
  }, true);
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      var t = document.activeElement, tag = t && t.tagName;
      inputFocused = tag === 'INPUT' || tag === 'TEXTAREA' || !!(t && t.isContentEditable);
      if (!inputFocused) schedule();
    }, 250);
  }, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', schedule);
  }
  /* Emulator/WebView viewports can settle after first paint (window size,
     density, status/nav bars appearing). Re-check a few times; apply() is
     idempotent and only writes styles that actually changed. */
  window.addEventListener('load', function () {
    apply();
    setTimeout(apply, 300);
    setTimeout(apply, 1000);
    setTimeout(apply, 2500);
  });
})();
