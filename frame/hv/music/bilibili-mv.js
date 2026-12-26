/* v257: auto-advance (MV ended -> next MV, incl. single-repeat)
   keeps controls hidden through the loading screen and into the
   next video; only a user tap brings them back (Kenny: buttons
   popped up on every auto switch). Internal showControls(true)
   calls are suppressed while keepControlsHidden; user-originated
   calls pass user=true and clear it. Manual skip/entry clear it.
   v256b: recommended video must prefer a real MV. Lyric-type
   uploads （动态歌词/歌词版/AMLL/lyric/双语字幕/纯音频/visualizer)
   take a heavy penalty so they only surface when nothing else
   exists; MV/官方 marker and artist-as-uploader bonus raised.
   v256: centre play button restored (showControls now repaints
   play state; sync loop only repainted while paused, so after
   controls auto-hid the centre button stayed hidden on re-show).
   Bottom transport prev/pause/next in the title/aspect row;
   prev/next switch track and play its MV (audio fallback).
   v255: MV ended -> advance to the next track and play ITS MV
   fullscreen (Kenny), instead of landing on next song's audio UI.
   Next track's MV is pre-searched during the current MV (2s after
   start, resolve() cache) so the switch is instant; not found /
   stream failed -> exit MV and play that song's audio from 0.
   Single-repeat (next == current) replays the same MV.
   v253: MV progress bar in the controls overlay (current / -remaining
   times, drag or tap to seek; shows/hides with the other controls,
   pinned while dragging, seek preserves play/pause state).
   v252: preload - when a song actually starts playing, search
   Bilibili in the background (1.5s delay so audio/lyrics settle
   first) and resolve the best candidate's stream, so tapping
   观看视频 opens an already-loaded list. Cached per track;
   track change cancels the pending timer and invalidates the
   in-flight search; menu open reuses the cache instead of
   force-researching (retry only after none/error). A preloaded
   stream older than 8 min is re-resolved on entry (durl expiry).
   v249: MeiloX GlasmioCascadingMenu parameters (238dp min width,
   34dp radius, 10dp inset, 56dp subtitle rows, 16sp/12sp, 20dp icon,
   16dp row inset, container .64 + 5dp frost; scaled x1.5 to the
   1280 canvas) + MV canvas rendering (emulator video surface
   composited white over controls) with qn fallback on white frames.
   v248: Apple Music style glass title menu - tap title/artist:
   前往艺人/前往专辑/前往播放列表/观看视频; tap 观看视频 opens the
   candidate list as a second glass panel on the right, tap a row
   plays fullscreen as before. Nav actions via ctx.goArtist etc.
   v244: live search variants (title live), merge candidates across
   stages, never discard found candidates when stream resolve fails,
   show low-score candidates, no negative caching.
   v243: relaxed search - strip (Live)/现场版 etc from the title,
   fall back to no-MV and 现场/演唱会 searches, allow live/concert
   videos and wider duration differences so Live tracks find a video.
   v239: MV close resumes the song through the playback state
   machine (ctx.resumeSong/pauseSong) - direct audio.play() left
   wanted=false, so S.playing stayed false and the bottom button
   showed 播放 while music was playing. Title/artist now sit under
   the cover; tapping them pops the MV menu upward above the title.
   v238: title menu lists the bilibili candidates under the
   观看视频 row (best first, marked 推荐); tapping a row plays that
   video fullscreen. v237: tap on the MV picture only shows/hides the top, bottom
   and centre controls; only the centre button pauses/plays (pause
   icon while playing, play icon while paused, controls stay pinned
   while user-paused).
   v236: fix 选择视频 stuck at 加载中 - switchVideo reload called
   tryPlay() before metadata, then loadedmetadata/canplay tryPlay()
   was swallowed by the 800ms throttle and syncNow never retried a
   paused video, so the new stream sat paused with no way to resume
   (togglePlay also bailed while !started). Now: throttle reset on
   load/metadata/canplay, syncNow retries play when paused and not
   user-paused, re-selecting the current video is a no-op resume,
   tapping outside the chooser only closes it, switch failure
   restores the pill, stale switches are dropped.
   v235: full cleanup on close (detach overlay, release decoder,
   pause mesh/lyric/cover loops while MV plays) - leftover work made
   word-by-word lyrics lag after closing the MV.
   v233: tap 观看视频 pauses the song audio; the MV plays fullscreen
   with its OWN sound (Kenny: only video picture + video audio).
   Centre button toggles play/pause; close seeks the song to the video
   position and resumes it if it was playing on entry.
   v232 loading screen (Mochy) + v231 fullscreen-first.
   Searches bilibili (no login) for title+artist MV via the native HTTPS
   proxy (buvid cookies + WBI signing to pass risk control), resolves an
   mp4 (durl) stream, seeks it to the song position on entry, and
   plays it fullscreen with sound while the song audio is paused. The stream goes through the native
   /api/frame/bili/stream forwarder because bilivideo CDN requires a
   bilibili Referer the WebView cannot set on a <video> element.
   Overlay controls mimic LastWave: sync pill, 选择视频, fullscreen,
   retry, close, aspect pill. ES5 for Pro 8's Android 9 WebView. */
(function () {
  'use strict';
  var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2v5.6a.6.6 0 0 0 .92.5l4.4-2.8a.6.6 0 0 0 0-1L10.92 8.7A.6.6 0 0 0 10 9.2z" fill="currentColor" stroke="none"/></svg>';
  var ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>';
  var ICON_ALBUM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="6" y="6" width="15" height="15" rx="2.5"/><path d="M3 17.5v-12A2.5 2.5 0 0 1 5.5 3H18"/></svg>';
  var ICON_LIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h7M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>';

  function md5(input) {
    function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
    function add(x, y) { var l = (x & 0xffff) + (y & 0xffff), m = (x >> 16) + (y >> 16) + (l >> 16); return (m << 16) | (l & 0xffff); }
    var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    var K = [], i;
    for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
    var bytes = unescape(encodeURIComponent(input)), len = bytes.length, words = [];
    for (i = 0; i < len; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes.charCodeAt(i) << ((i % 4) * 8));
    words[len >> 2] = (words[len >> 2] || 0) | (0x80 << ((len % 4) * 8));
    var total = (((len + 8) >> 6) + 1) * 16;
    words[total - 2] = len * 8;
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var chunk = 0; chunk < total; chunk += 16) {
      var a = a0, b = b0, c = c0, d = d0;
      for (i = 0; i < 64; i++) {
        var f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        var tmp = d; d = c; c = b;
        b = add(b, rl(add(add(a, f), add(K[i], words[chunk + g] || 0)), S[i]));
        a = tmp;
      }
      a0 = add(a0, a); b0 = add(b0, b); c0 = add(c0, c); d0 = add(d0, d);
    }
    function hex(n) { var s = ''; for (var j = 0; j < 4; j++) { var byte = (n >> (j * 8)) & 0xff; s += (byte < 16 ? '0' : '') + byte.toString(16); } return s; }
    return hex(a0) + hex(b0) + hex(c0) + hex(d0);
  }

  var ctx = null, menuEl = null, itemEl = null, videoMenuEl = null, overlay = null, video = null, canvas = null, canvasCtx = null, drawRaf = 0, whiteStreak = 0, lastSampleAt = 0;
  var reflectEl = null, reflectCtx = null, lastReflectAt = 0;
  var state = { trackKey: '', status: 'idle', result: null, active: false, offset: 0, seq: 0, controls: true, retries: 0, lastPlayTry: 0, lastProgressAt: 0, lastVideoTime: -1, recovering: false, userPaused: false, wasPlaying: false, entryPosition: 0, seekTo: -1, started: false, pendingHit: null, advancing: false, keepControlsHidden: false, tvMode: true, tvControls: false };
  var cache = {}, cookie = '', cookiePromise = null, wbiKeys = null, syncTimer = 0;
  var aspectModes = ['完整', '填充', '9:16'], aspectIndex = 0;
  var controlsTimer = 0, switchSeq = 0;
  var progressDragging = false, progressRatio = -1;

  function esc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function norm(s) { return String(s || '').toLowerCase().replace(/[\s\-_·・,，。:：;；!！?？'"“”‘’()（）\[\]【】]/g, ''); }
  function mainArtist(s) { return String(s || '').split(/[\/、,&]| feat\.? /i)[0].trim(); }
  function stripTags(s) {
    return String(s || '').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
  }

  function api(url) {
    var headers = { 'User-Agent': UA, Referer: 'https://www.bilibili.com/' };
    if (cookie) headers.Cookie = cookie;
    return HV.post('/api/frame/lx/request', { url: url, method: 'GET', headers: headers, body: null, timeout: 12000 }).then(function (d) {
      if (d.status !== 200) throw new Error('bili http ' + d.status);
      var body = JSON.parse(d.body);
      if (body.code !== 0) throw new Error('bili code ' + body.code);
      return body.data;
    });
  }
  function ensureCookie() {
    if (cookie) return Promise.resolve();
    if (!cookiePromise) cookiePromise = api('https://api.bilibili.com/x/frontend/finger/spi').then(function (d) {
      if (d && d.b_3) cookie = 'buvid3=' + d.b_3 + '; buvid4=' + (d.b_4 || '');
    }, function () {}).then(function () { cookiePromise = null; });
    return cookiePromise;
  }
  function ensureWbi() {
    if (wbiKeys) return Promise.resolve(wbiKeys);
    return api('https://api.bilibili.com/x/web-interface/nav').then(function (d) {
      var img = d.wbi_img.img_url.split('/').pop().split('.')[0];
      var sub = d.wbi_img.sub_url.split('/').pop().split('.')[0];
      var tab = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52];
      var raw = img + sub, mixin = '';
      for (var i = 0; i < tab.length; i++) mixin += raw[tab[i]];
      wbiKeys = mixin.slice(0, 32);
      return wbiKeys;
    });
  }
  function wbiQuery(params) {
    return ensureWbi().then(function (mixin) {
      params.wts = Math.floor(Date.now() / 1000);
      var keys = Object.keys(params).sort(), parts = [];
      for (var i = 0; i < keys.length; i++) parts.push(keys[i] + '=' + encodeURIComponent(String(params[keys[i]]).replace(/[!'()*]/g, '')));
      var query = parts.join('&');
      return query + '&w_rid=' + md5(query + mixin);
    });
  }
  function get(path, params, useWbi) {
    if (!useWbi) {
      var parts = [];
      for (var k in params) parts.push(k + '=' + encodeURIComponent(params[k]));
      return api('https://api.bilibili.com' + path + '?' + parts.join('&'));
    }
    return wbiQuery(params).then(function (q) { return api('https://api.bilibili.com' + path + '?' + q); });
  }
  function getEither(plainPath, wbiPath, params) {
    return get(plainPath, params, false).catch(function () { return get(wbiPath, params, true); });
  }

  function parseDuration(s) {
    if (typeof s === 'number') return s;
    var parts = String(s || '').split(':'), total = 0;
    for (var i = 0; i < parts.length; i++) total = total * 60 + (+parts[i] || 0);
    return total;
  }
  /* "第一次 (Live)" never matches a video titled just 第一次, and
     the live penalty + 90s duration cap then reject everything.
     Strip version descriptors for searching/matching; keep the
     original only to know this is a live track. */
  function cleanTitle(s) {
    var t = String(s || '');
    t = t.replace(/[\(\uff08\[\u3010][^)\uff09\]\u3011]*(live|\u73b0\u573a|\u6f14\u5531\u4f1a|unplugged|acoustic|remix|version|ver\.?|\u7248)[^)\uff09\]\u3011]*[\)\uff09\]\u3011]/gi, ' ');
    t = t.replace(/\s*[-\u2013\u2014]\s*(live|\u73b0\u573a\u7248?|\u6f14\u5531\u4f1a\u7248?).*$/i, '');
    t = t.replace(/\s+(live|\u73b0\u573a\u7248)$/i, '');
    t = t.replace(/\s+/g, ' ').trim();
    return t || String(s || '').trim();
  }
  function isLiveTrack(track) {
    return /live|\u73b0\u573a|\u6f14\u5531\u4f1a/i.test(String(track && track.title || ''));
  }
  /* v298 (Kenny): original MV first. A pixel/AI/cover/KTV/audio
     upload used to win because it collected the same MV + artist
     + exact-duration bonuses as the real MV (e.g. 【像素MV】杨丞琳
     《雨爱》4:19 beat the original). Derivative/non-original types
     now take penalties larger than every positive bonus combined,
     in relaxed stages too, so they only surface when no original
     or live candidate exists at all. Official/original markers,
     artist-as-uploader, exact artist《title》form, short clean
     titles, close duration and play count lift the real MV.
     A marker that is part of the song title/artist itself (a song
     actually called 像素/AI/KTV...) is exempt. */
  function scoreList(list, track, relaxed) {
    var title = norm(cleanTitle(track.title)), artist = norm(mainArtist(track.artist)), scored = [];
    var liveTrack = isLiveTrack(track);
    function exempt(word) {
      return title.indexOf(word) >= 0 || (artist && artist.indexOf(word) >= 0);
    }
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r.bvid) continue;
      var raw = stripTags(r.title).toLowerCase();
      var t = norm(raw);
      if (!title) continue;
      var titleHit = t.indexOf(title) >= 0;
      if (!titleHit && !(relaxed && artist && t.indexOf(artist) >= 0)) continue;
      var rank = (typeof r._hvRank === 'number') ? r._hvRank : i;
      var score = 30 - Math.min(30, rank);
      if (titleHit) score += 80; else score -= 60;
      if (artist && t.indexOf(artist) >= 0) score += 70;
      /* Exact artist《title》/《title》artist form is how original
         MVs are usually titled; derivative uploads bury it in a
         longer descriptive title. */
      if (artist && (t.indexOf(artist + '\u300a' + title + '\u300b') >= 0 ||
          t.indexOf('\u300a' + title + '\u300b' + artist) >= 0)) score += 60;
      var author = norm(r.author || '');
      if (artist && author === artist) score += 110;
      else if (artist && author.indexOf(artist) >= 0) score += 80;
      else if (/\u5b98\u65b9|official|\u5531\u7247|\u97f3\u4e50\u516c\u53f8|records?|entertainment/.test(author)) score += 45;
      var mvHit = /(^|[^a-z])mv([^a-z]|$)|musicvideo|\u97f3\u4e50\u5f71\u7247/.test(raw) || t.indexOf('mv') >= 0;
      if (mvHit) score += 90;
      else if (!liveTrack) score -= 45;
      /* Official / original markers: the strongest positive signal. */
      var hasLive = /\u73b0\u573a|live|\u6f14\u5531\u4f1a|concert/.test(t);
      /* For a Live track the original is the live performance:
         a studio official MV must not outrank it. */
      if (/\u5b98\u65b9\s*mv|official\s*(music\s*)?video|\u539f\u7248\s*mv|\u5b8c\u6574\u7248\s*mv/.test(raw))
        score += (liveTrack && !hasLive) ? 40 : 220;
      else if (/\u5b98\u65b9|official|\u539f\u7248/.test(t)) score += 140;
      if (hasLive)
        score += liveTrack ? 200 : (relaxed ? -25 : -90);
      /* v299 (Kenny): derivative markers often hide outside the
         title - 孙燕姿《我怀念的》 pixel MV is titled just
         音乐MV｜孙燕姿-《我怀念的》 but its tags say 像素 /
         AIMV创作大赏. Score title + tags (+ description for the
         unambiguous pixel/AI/animation markers), never title only.
         Restored originals (1080P/4K/2160P/修复版 MV) are the
         real MV and must not be killed by their Hi-Res/歌词重制
         wording; quality markers lift them instead. */
      var meta = norm(String(r.tag || '') + ' ' + String(r.typename || ''));
      var desc = norm(String(r.description || ''));
      var all = t + '|' + meta;
      var quality = /2160p|4k/.test(all) ? 85 : (/1080p/.test(all) ? 70 : (/720p/.test(all) ? 30 : 0));
      if (/\u4fee\u590d\u7248|\u4fee\u590d\s*mv|\u6781\u81f4\u4fee\u590d|\u7cbe\u54c1\u753b\u8d28/.test(all)) quality += 40;
      if (quality && mvHit) score += quality;
      var restored = mvHit && quality >= 70;
      /* Severe derivative / non-original types. Each penalty alone
         outweighs MV+artist+duration bonuses; they stack. */
      if (!exempt('\u50cf\u7d20') && (/\u50cf\u7d20/.test(all) || /\u50cf\u7d20/.test(desc) || /(^|[^a-z])pixel/.test(raw))) score -= 420;
      if (!exempt('ai') && (/(^|[^a-z])ai([^a-z]|$)/.test(raw) ||
          /ai\u751f\u6210|ai\u7ffb\u5531|ai\u7248|ai\s*mv|aimv|ai\u521b\u4f5c|\u4eba\u5de5\u667a\u80fd|aicover/.test(all) ||
          /ai\u751f\u6210|ai\u521b\u4f5c/.test(desc))) score -= 420;
      if (/\u539f\u521b\u52a8\u753b|\u52a8\u753b\s*mv|\u50cf\u7d20\u52a8\u753b/.test(all + '|' + desc)) score -= 340;
      if (!exempt('\u7ffb\u5531') && /\u7ffb\u5531|cover|\u7ffb\u8df3/.test(all)) score -= 380;
      if (!exempt('\u4f34\u594f') && /\u4f34\u594f|karaoke|ktv|\u5361\u62c9ok|\u7eaf\u4f34\u594f/.test(all)) score -= 420;
      if (!restored && !exempt('hires') && (/hi[-\s]?res/.test(raw + meta) ||
          /\u65e0\u635f|\u5927\u58f0\u542c|\u5f55\u97f3\u68da|\u7eaf\u97f3\u9891|\u97f3\u9891\u7248|audioonly|visualizer|\u52a8\u6001\u5c01\u9762|\u5c01\u9762\u7248/.test(all))) score -= 380;
      var lyricType = /\u52a8\u6001\u6b4c\u8bcd|\u6b4c\u8bcd\u7248|amll|lyricvideo|\u9010\u5b57/.test(all) &&
        !/\u6b4c\u8bcd|lyrics?/.test(title);
      if (lyricType && !restored) score -= 380;
      else if (!restored && /\u6b4c\u8bcd|lyrics?/.test(t) && !/\u6b4c\u8bcd|lyrics?/.test(title)) score -= 220;
      if (/\u53cc\u8bed|\u5b57\u5e55|\u4e2d\u5b57/.test(t) && !restored) score -= mvHit ? 60 : 160;
      if (/\u996d\u62cd|\u76f4\u62cd|\u6df7\u526a|\u526a\u8f91|\u81ea\u5236|fanmade|\u4e8c\u521b|amv|gmv|\u624b\u4e66|remix|dj\u7248|\u52a0\u901f|\u51cf\u901f|\u53d8\u901f|8d\u73af\u7ed5|\u63a8\u6b4c|\u6b4c\u5355/.test(all)) score -= 320;
      /* Unknown uploader + tiny play count + no quality/official
         marker: a clean-looking title alone is not evidence of
         the original (the pixel upload had 1.4k plays). */
      var playNum = parseFloat(String(r.play || '').replace(/[^0-9.]/g, ''));
      if (/[\u4e07w]/i.test(String(r.play))) playNum *= 10000;
      if (!quality && playNum > 0 && playNum < 2000) score -= 110;
      else if (!quality && playNum > 0 && playNum < 8000) score -= 55;
      /* Clean short titles (artist + title + MV/official only)
         look like the original; long descriptive titles usually
         are not. Leftover length after removing the known parts. */
      var rest = t.split(title).join('');
      if (artist) rest = rest.split(artist).join('');
      rest = rest.replace(/1080p|2160p|4k|720p|mv|musicvideo|official|\u5b98\u65b9|\u539f\u7248|\u5b8c\u6574\u7248|\u9ad8\u6e05|\u97f3\u4e50\u5f71\u7247|《|》/g, '');
      if (rest.length <= 4) score += 55;
      else if (rest.length <= 10) score += 25;
      else if (rest.length > 24) score -= Math.min(70, (rest.length - 24) * 2);
      var dur = parseDuration(r.duration);
      if (track.duration && dur) {
        var diff = Math.abs(dur - track.duration);
        if (!relaxed && diff > 120) continue;
        if (diff <= 5) score += 60; else if (diff <= 15) score += 50;
        else if (diff <= 35) score += 32; else if (diff <= 60) score += 14;
        else if (diff > 180) score -= 60; else if (diff > 120) score -= 30;
      }
      /* Play count: originals usually dwarf derivative uploads. */
      var play = parseFloat(String(r.play || '').replace(/[^0-9.]/g, ''));
      if (play > 0) {
        if (/[\u4e07w]/i.test(String(r.play))) play *= 10000;
        score += Math.max(0, Math.min(60, (Math.log(play) / Math.LN10 - 4) * 14));
      }
      r._hvRank = rank;
      r._hvScore = Math.round(score);
      if (score > (relaxed ? -260 : 40)) scored.push({ hit: r, score: score });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.map(function (x) { return x.hit; });
  }
  function pickBest(list, track) { var all = scoreList(list, track); return all.length ? all[0] : null; }

  function resolveStream(hit, qn) {
    return getEither('/x/web-interface/view', '/x/web-interface/wbi/view', { bvid: hit.bvid }).then(function (view) {
      return getEither('/x/player/playurl', '/x/player/wbi/playurl',
        { bvid: hit.bvid, cid: view.cid, qn: qn || 64, fnval: 1, fourk: 0 }).then(function (play) {
        var durl = play && play.durl && play.durl[0];
        if (!durl || !durl.url) return null;
        return { bvid: hit.bvid, qn: play.quality || qn || 64, title: stripTags(hit.title), url: durl.url, resolvedAt: Date.now(),
          videoDuration: view.duration || parseDuration(hit.duration) };
      });
    });
  }
  function searchVideos(keyword) {
    return getEither('/x/web-interface/search/type', '/x/web-interface/wbi/search/type',
      { search_type: 'video', keyword: keyword, page: 1 }).then(function (d) {
      return (d && d.result) || [];
    });
  }
  function resolve(track, force) {
    var key = track.id + '|' + track.title + '|' + track.artist;
    if (force) delete cache[key];
    if (cache[key]) return cache[key];
    var artist = mainArtist(track.artist), title = cleanTitle(track.title);
    var live = isLiveTrack(track);
    /* Kenny: Bilibili app search "第一次 live" finds it, so include
       exactly those wordings. Merge/dedupe candidates across stages
       instead of stopping/discarding; a stream-resolve failure must
       never turn found candidates into "未找到". */
    var stages = live ? [
      { keyword: title + ' live', relaxed: true },
      { keyword: artist + ' ' + title + ' live', relaxed: true },
      { keyword: artist + ' ' + title + ' \u73b0\u573a', relaxed: true },
      { keyword: artist + ' ' + title, relaxed: true },
      { keyword: title + ' ' + artist + ' \u6f14\u5531\u4f1a', relaxed: true },
      { keyword: artist + ' ' + title + ' MV', relaxed: true },
      { keyword: title, relaxed: true }
    ] : [
      { keyword: artist + ' ' + title + ' \u5b98\u65b9MV', relaxed: false },
      { keyword: artist + ' ' + title + ' \u539f\u7248MV', relaxed: false },
      { keyword: artist + ' ' + title + ' MV', relaxed: false },
      { keyword: artist + ' ' + title, relaxed: true },
      { keyword: title + ' live', relaxed: true },
      { keyword: artist + ' ' + title + ' \u73b0\u573a', relaxed: true },
      { keyword: title, relaxed: true }
    ];
    var seen = {}, merged = [];
    function attempt(i) {
      /* Always run the first three searches (official / original /
       MV, or the live variants): stopping after the first stage
       with >=6 hits is how a pixel MV that Bilibili ranked first
       became the pick before the original was even searched. */
      if (i >= stages.length || (i >= 3 && merged.length >= 6)) return Promise.resolve(merged);
      return searchVideos(stages[i].keyword).then(function (list) {
        var found = scoreList(list, track, stages[i].relaxed);
        for (var j = 0; j < found.length; j++) {
          if (!seen[found[j].bvid]) { seen[found[j].bvid] = 1; merged.push(found[j]); }
        }
        /* Re-rank merged by score against track (live bonus etc). */
        merged = scoreList(merged, track, true);
        return attempt(i + 1);
      }, function () { return attempt(i + 1); });
    }
    function tryStreams(candidates, i) {
      if (i >= candidates.length) {
        /* Candidates exist but every stream failed: still report
           ready with the list so the menu shows them and tapping
           one retries its stream, instead of "未找到 MV". */
        return Promise.resolve({ bvid: candidates[0].bvid, title: stripTags(candidates[0].title),
          url: null, videoDuration: parseDuration(candidates[0].duration), candidates: candidates });
      }
      return resolveStream(candidates[i]).then(function (result) {
        if (result) { result.candidates = candidates; return result; }
        return tryStreams(candidates, i + 1);
      }, function () { return tryStreams(candidates, i + 1); });
    }
    var job = ensureCookie().then(function () { return attempt(0); }).then(function (candidates) {
      candidates = candidates.slice(0, 8);
      if (!candidates.length) return null;
      return tryStreams(candidates, 0);
    }).then(function (result) {
      if (!result || !result.url) delete cache[key];
      return result;
    }, function (e) { delete cache[key]; throw e; });
    cache[key] = job;
    return job;
  }

  function trackKeyOf(track) { return track ? track.id + '|' + track.title + '|' + track.artist : ''; }
  function streamStale(result) {
    return !result || !result.url || !result.resolvedAt || Date.now() - result.resolvedAt > 8 * 60 * 1000;
  }
  var preloadTimer = 0, preloadKey = '';
  /* Kenny: 音乐播放就自动去 B 站搜索，点视频时已经加载好.
     Called from the playback module's onPlaying. Delay 1.5s so the
     song itself (audio buffer, lyrics, cover) settles first and the
     search never competes with playback start. resolve() already
     resolves the best candidate's stream, so the list AND the
     first video are ready. Pause/resume of the same track is a
     no-op (cache/status guard); a different track cancels the
     pending timer and invalidates any in-flight search via seq. */
  function preload(track) {
    if (!track || !track.id || !track.title || track.unavailable) return;
    var key = trackKeyOf(track);
    if (key === preloadKey && (state.status === 'searching' || state.status === 'ready')) return;
    if (key === state.trackKey && (state.status === 'searching' || state.status === 'ready')) { preloadKey = key; return; }
    clearTimeout(preloadTimer);
    preloadKey = key;
    if (key !== state.trackKey) { state.seq++; state.trackKey = key; state.status = 'idle'; state.result = null; }
    preloadTimer = setTimeout(function () {
      preloadTimer = 0;
      if (preloadKey !== key || state.active) return;
      var current = ctx.selected();
      if (!current || trackKeyOf(current) !== key) return;
      if (ctx.isPlaying && !ctx.isPlaying()) return; // paused meanwhile; next play re-triggers
      if (state.status === 'searching' || state.status === 'ready') return;
      state.status = 'searching';
      if (menuOpen()) { paintItem(); positionVideoMenu(); }
      var seq = ++state.seq;
      resolve(track).then(function (result) {
        if (seq !== state.seq || state.trackKey !== key) return;
        state.result = result;
        state.status = result ? 'ready' : 'none';
        if (menuOpen()) { paintItem(); positionMenu(); }
      }, function () {
        if (seq !== state.seq || state.trackKey !== key) return;
        state.status = 'error';
        if (menuOpen()) { paintItem(); positionVideoMenu(); }
      });
    }, 1500);
  }

  // mount() rewrites app.innerHTML, wiping menu/overlay appended at init.
  // Re-attach on every use or taps appear to do nothing (v229 bug).
  function ensureAttached() {
    if (menuEl && menuEl.parentNode !== ctx.app) ctx.app.appendChild(menuEl);
    if (videoMenuEl && videoMenuEl.parentNode !== ctx.app) ctx.app.appendChild(videoMenuEl);
    if (overlay && overlay.parentNode !== ctx.app) ctx.app.appendChild(overlay);
  }
  function menuRow(action, icon, label) {
    return '<button type="button" class="cm-title-menu-item" data-menu-action="' + action + '">' + icon +
      '<span class="cm-title-menu-text"><b>' + label + '</b><small></small></span></button>';
  }
  function buildMenu() {
    menuEl = document.createElement('div');
    menuEl.className = 'cm-title-menu';
    menuEl.hidden = true;
    menuEl.innerHTML =
      menuRow('artist', ICON_MIC, '前往艺人') +
      menuRow('album', ICON_ALBUM, '前往专辑') +
      menuRow('playlist', ICON_LIST, '前往播放列表') +
      '<button type="button" class="cm-title-menu-item" data-bili-video="1">' + ICON +
      '<span class="cm-title-menu-text"><b class="cm-title-menu-label">观看视频</b>' +
      '<small class="cm-title-menu-note"></small></span>' +
      '<span class="cm-title-menu-chevron">›</span></button>';
    ctx.app.appendChild(menuEl);
    itemEl = menuEl.querySelector('[data-bili-video]');
    itemEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state.active) { hideMenu(); stopVideo(); return; }
      toggleVideoMenu();
    });
    var navs = menuEl.querySelectorAll('[data-menu-action]');
    for (var i = 0; i < navs.length; i++) navs[i].addEventListener('click', function (e) {
      e.stopPropagation();
      var action = this.getAttribute('data-menu-action');
      hideMenu();
      var go = action === 'artist' ? ctx.goArtist : action === 'album' ? ctx.goAlbum : ctx.goPlaylist;
      if (go) go();
      else if (ctx.toast) ctx.toast('暂时无法打开');
    });
    videoMenuEl = document.createElement('div');
    videoMenuEl.className = 'cm-video-menu';
    videoMenuEl.hidden = true;
    videoMenuEl.innerHTML = '<div class="cm-title-menu-list"></div>';
    ctx.app.appendChild(videoMenuEl);
  }
  function paintMenuInfo() {
    if (!menuEl) return;
    var track = ctx.selected() || {};
    var info = (ctx.menuInfo && ctx.menuInfo()) || {};
    var subs = {
      artist: info.artist || track.artistName || track.artist || '',
      album: info.album || track.album || '',
      playlist: info.playlist || '主页'
    };
    var rows = menuEl.querySelectorAll('[data-menu-action]');
    for (var i = 0; i < rows.length; i++) {
      var small = rows[i].querySelector('small');
      if (small) small.textContent = subs[rows[i].getAttribute('data-menu-action')] || '';
    }
  }
  function paintItem() {
    if (!itemEl) return;
    var label = itemEl.querySelector('.cm-title-menu-label');
    var note = itemEl.querySelector('.cm-title-menu-note');
    label.textContent = state.active ? '关闭视频' : '观看视频';
    if (state.active) note.textContent = '哔哩哔哩 MV';
    else if (state.status === 'searching') note.textContent = '正在哔哩哔哩查找 MV…';
    else if (state.status === 'ready') note.textContent = '哔哩哔哩 MV';
    else if (state.status === 'none') note.textContent = '哔哩哔哩未找到 MV';
    else if (state.status === 'error') note.textContent = '查找失败，点按重试';
    else note.textContent = '哔哩哔哩 MV';
    itemEl.disabled = false;
    itemEl.classList.toggle('on', !!(videoMenuEl && !videoMenuEl.hidden));
    if (menuEl) menuEl.classList.toggle('submenu-open', !!(videoMenuEl && !videoMenuEl.hidden));
    paintCandidates();
  }
  function paintCandidates() {
    var list = videoMenuEl && videoMenuEl.querySelector('.cm-title-menu-list');
    if (!list) return;
    var candidates = (!state.active && state.status === 'ready' && state.result && state.result.candidates) || [];
    if (!candidates.length) {
      var msg = state.status === 'searching' ? '正在哔哩哔哩查找 MV…'
        : state.status === 'none' ? '哔哩哔哩未找到 MV，点按重试'
        : state.status === 'error' ? '查找失败，点按重试' : '正在哔哩哔哩查找 MV…';
      list.innerHTML = '<button type="button" class="cm-title-menu-candidate" data-bili-retry="1">' +
        '<b>' + msg + '</b><small>哔哩哔哩</small></button>';
      var retry = list.querySelector('[data-bili-retry]');
      if (retry) retry.addEventListener('click', function (e) {
        e.stopPropagation();
        if (state.status === 'searching') return;
        state.status = 'idle';
        showMenu(menuAnchor, true);
      });
      return;
    }
    list.innerHTML = candidates.map(function (c, i) {
      var best = state.result && c.bvid === state.result.bvid;
      return '<button type="button" class="cm-title-menu-candidate' + (best ? ' on' : '') + '" data-bili-candidate="' + i + '">' +
        '<b>' + esc(stripTags(c.title)) + '</b>' +
        '<small>' + esc(c.author || '') + ' · ' + esc(c.duration || '') + (best ? ' · 推荐' : '') + '</small></button>';
    }).join('');
    var buttons = list.querySelectorAll('[data-bili-candidate]');
    for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener('click', function (e) {
      e.stopPropagation();
      var hit = candidates[+this.getAttribute('data-bili-candidate')];
      hideMenu();
      enterVideo(hit);
    });
  }
  var menuAnchor = null;
  /* Title sits under the cover near the bottom: the menu pops UP
     above it, centred on the title. The video candidate panel
     opens on the RIGHT of the menu (flips left if no room),
     bottom-aligned with it. */
  function positionMenu() {
    if (!menuEl || menuEl.hidden || !menuAnchor) return;
    var rect = menuAnchor.getBoundingClientRect(), appRect = ctx.app.getBoundingClientRect();
    var left = rect.left - appRect.left + rect.width / 2 - menuEl.offsetWidth / 2;
    menuEl.style.left = Math.max(12, Math.min(left, appRect.width - menuEl.offsetWidth - 12)) + 'px';
    var top = rect.top - appRect.top - menuEl.offsetHeight - 10;
    if (top < 12) top = Math.min(rect.bottom - appRect.top + 10, appRect.height - menuEl.offsetHeight - 12);
    menuEl.style.top = Math.max(12, top) + 'px';
    positionVideoMenu();
  }
  function positionVideoMenu() {
    if (!videoMenuEl || videoMenuEl.hidden || !menuEl || menuEl.hidden) return;
    var appRect = ctx.app.getBoundingClientRect();
    var menuLeft = parseFloat(menuEl.style.left) || 12;
    var menuTop = parseFloat(menuEl.style.top) || 12;
    var left = menuLeft + menuEl.offsetWidth + 12;
    if (left + videoMenuEl.offsetWidth > appRect.width - 12)
      left = menuLeft - videoMenuEl.offsetWidth - 12;
    videoMenuEl.style.left = Math.max(12, left) + 'px';
    var top = menuTop + menuEl.offsetHeight - videoMenuEl.offsetHeight;
    videoMenuEl.style.top = Math.max(12, Math.min(top, appRect.height - videoMenuEl.offsetHeight - 12)) + 'px';
  }
  function toggleVideoMenu() {
    ensureAttached();
    if (!videoMenuEl.hidden) { videoMenuEl.hidden = true; paintItem(); return; }
    videoMenuEl.hidden = false;
    paintItem();
    positionVideoMenu();
  }
  function showMenu(anchor, keepVideo) {
    ensureAttached();
    var track = ctx.selected();
    if (!track) return;
    var key = track.id + '|' + track.title + '|' + track.artist;
    if (key !== state.trackKey) { state.trackKey = key; state.status = 'idle'; state.result = null; }
    if (anchor) menuAnchor = anchor;
    menuEl.hidden = false;
    if (!keepVideo) videoMenuEl.hidden = true;
    paintMenuInfo();
    paintItem();
    positionMenu();
    if (state.active || state.status === 'searching' || state.status === 'ready') return;
    state.status = 'searching'; paintItem(); positionVideoMenu();
    var seq = ++state.seq;
    resolve(track, state.status === 'none' || state.status === 'error').then(function (result) {
      if (seq !== state.seq || state.trackKey !== key) return;
      state.result = result;
      state.status = result ? 'ready' : 'none';
      paintItem();
      positionMenu();
    }, function () {
      if (seq !== state.seq || state.trackKey !== key) return;
      state.status = 'error'; paintItem(); positionVideoMenu();
    });
  }
  function hideMenu() {
    if (menuEl) menuEl.hidden = true;
    if (videoMenuEl) videoMenuEl.hidden = true;
  }
  function menuOpen() { return menuEl && !menuEl.hidden; }
  function videoMenuOpen() { return videoMenuEl && !videoMenuEl.hidden; }

  function buildOverlay() {
    overlay = document.createElement('div');
    overlay.className = 'cm-bili-video';
    overlay.hidden = true;
    /* v285 retro-TV entry view (Kenny): 2000x1200 frame image with a
       transparent screen hole (measured x535-1475, y170-873) over the
       video; physical buttons below the screen are the controls.
       Fullscreen button switches to the existing fullscreen view. */
    overlay.innerHTML = '<div class="cm-bili-stage"><canvas class="cm-bili-canvas"></canvas><video playsinline disablepictureinpicture preload="none"></video>' +
      '<div class="cm-bili-tv"><img class="cm-bili-tv-img" src="/frame/hv/music/retro-tv.webp?v=289" alt="" draggable="false">' +
      '<canvas class="cm-bili-tv-reflect" width="684" height="516" aria-hidden="true"></canvas>' +
      '<div class="cm-bili-tv-fx" aria-hidden="true">' +
      '<i class="cm-bili-tv-glow" style="left:99.65%;top:5.92%;animation-duration:2.63s;animation-delay:-.41s;animation-timing-function:cubic-bezier(.42,.03,.58,.97);--tv-o-min:.18;--tv-o-max:.92;--tv-s-min:.66;--tv-s-max:1.14"></i>' +
      '<i class="cm-bili-tv-glow" style="left:92.8%;top:32.75%;animation-duration:5.87s;animation-delay:-3.92s;animation-timing-function:cubic-bezier(.31,.12,.69,.88);--tv-o-min:.34;--tv-o-max:1;--tv-s-min:.8;--tv-s-max:1.28"></i>' +
      '<i class="cm-bili-tv-glow" style="left:99.75%;top:45.25%;animation-duration:8.41s;animation-delay:-6.17s;animation-timing-function:cubic-bezier(.48,.02,.52,.98);--tv-o-min:.22;--tv-o-mid:.62;--tv-o-max:.88;--tv-s-min:.7;--tv-s-max:1.18"></i>' +
      '<i class="cm-bili-tv-glow" style="left:93.25%;top:51.5%;animation-duration:3.71s;animation-delay:-2.26s;animation-timing-function:cubic-bezier(.36,.08,.64,.92);--tv-o-min:.42;--tv-o-max:.96;--tv-s-min:.86;--tv-s-mid:1.08;--tv-s-max:1.24"></i>' +
      '<i class="cm-bili-tv-glow" style="left:98.5%;top:61.83%;animation-duration:6.93s;animation-delay:-1.08s;animation-timing-function:cubic-bezier(.27,.16,.73,.84);--tv-o-min:.15;--tv-o-mid:.7;--tv-o-max:1;--tv-s-min:.62;--tv-s-max:1.32"></i>' +
      '<i class="cm-bili-tv-candle"></i><i class="cm-bili-tv-led"></i></div>' +
      '<div class="cm-bili-tv-label"><span class="cm-bili-tv-label-text"></span></div>' +
      '<div class="cm-bili-tv-tape cm-bili-tv-tape-1" aria-hidden="true"></div>' +
      '<div class="cm-bili-tv-tape cm-bili-tv-tape-2" aria-hidden="true"></div>' +
      '<div class="cm-bili-tv-tape cm-bili-tv-tape-3" aria-hidden="true"></div>' +
      '<button type="button" class="cm-bili-tv-btn cm-bili-tv-tapes" data-tv="library" aria-label="播放列表" style="left:4%;top:80.5%;width:19.5%;height:15.5%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="prev" aria-label="上一首" style="left:39.95%;width:3.65%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="play" aria-label="播放" style="left:43.6%;width:3.75%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="stop" aria-label="停止视频" style="left:47.35%;width:3.85%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="next" aria-label="下一首" style="left:51.2%;width:3.85%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="pause" aria-label="暂停" style="left:55.05%;width:3.8%"></button>' +
      '<button type="button" class="cm-bili-tv-btn" data-tv="fullscreen" aria-label="全屏播放" style="left:59.9%;width:3.65%"></button></div></div>' +
      '<button type="button" class="cm-bili-center-play" aria-label="暂停" hidden>' +
      '<svg class="cm-bili-icon-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>' +
      '<svg class="cm-bili-icon-pause" viewBox="0 0 24 24"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor"/></svg></button>' +
      '<div class="cm-bili-loading" hidden><div class="cm-bili-loading-bg"></div><div class="cm-bili-loading-shade"></div>' +
      '<img class="cm-bili-loading-thumb" alt="" decoding="async">' +
      '<div class="cm-bili-loading-text"><b></b><span></span></div>' +
      '<div class="cm-bili-spinner" aria-hidden="true"></div>' +
      '<div class="cm-bili-loading-status">正在寻找视频…</div>' +
      '<button type="button" class="cm-bili-pill cm-bili-loading-retry" hidden>重试</button></div>' +
      '<div class="cm-bili-bar">' +
      '<span class="cm-bili-pill cm-bili-sync"><i></i><em>播放中</em></span>' +
      '<span class="cm-bili-spacer"></span>' +
      '<button type="button" class="cm-bili-pill cm-bili-choose">选择视频</button>' +
      '<button type="button" class="cm-bili-round cm-bili-retry" aria-label="重试"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 3v4h-4"/></svg></button>' +
      '<button type="button" class="cm-bili-round cm-bili-tv-return" aria-label="回到电视界面"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 3.5 9 9M9 5.2V9H5.2M20.5 3.5 15 9M15 5.2V9h3.8M3.5 20.5 9 15M9 18.8V15H5.2M20.5 20.5 15 15M15 18.8V15h3.8"/></svg></button>' +
      '<button type="button" class="cm-bili-round cm-bili-close" aria-label="关闭视频">×</button></div>' +
      '<div class="cm-bili-progress" role="slider" aria-label="视频进度">' +
      '<span class="cm-bili-progress-now">0:00</span>' +
      '<span class="cm-bili-progress-track"><span class="cm-bili-progress-fill"></span><span class="cm-bili-progress-knob"></span></span>' +
      '<span class="cm-bili-progress-left">-0:00</span></div>' +
      '<div class="cm-bili-transport">' +
      '<button type="button" class="cm-bili-transport-btn cm-bili-prev" aria-label="上一首"><svg viewBox="0 0 24 24"><path d="M21 6.2v11.6a.8.8 0 0 1-1.2.7L11 13v4.8a.8.8 0 0 1-1.2.7L1.2 12.7a.8.8 0 0 1 0-1.4l8.6-5.8A.8.8 0 0 1 11 6.2V11l8.8-5.5a.8.8 0 0 1 1.2.7z" fill="currentColor"/></svg></button>' +
      '<button type="button" class="cm-bili-transport-btn cm-bili-transport-play" aria-label="暂停">' +
      '<svg class="cm-bili-icon-play" viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" fill="currentColor"/></svg>' +
      '<svg class="cm-bili-icon-pause" viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor"/><rect x="14" y="4" width="4.5" height="16" rx="1.2" fill="currentColor"/></svg></button>' +
      '<button type="button" class="cm-bili-transport-btn cm-bili-next" aria-label="下一首"><svg viewBox="0 0 24 24"><path d="M3 6.2v11.6a.8.8 0 0 0 1.2.7L13 13v4.8a.8.8 0 0 0 1.2.7l8.6-5.8a.8.8 0 0 0 0-1.4L14.2 5.5A.8.8 0 0 0 13 6.2V11L4.2 5.5A.8.8 0 0 0 3 6.2z" fill="currentColor"/></svg></button></div>' +
      '<span class="cm-bili-pill cm-bili-title"></span>' +
      '<button type="button" class="cm-bili-pill cm-bili-aspect">完整</button>' +
      '<div class="cm-bili-list" hidden></div>';
    ctx.app.appendChild(overlay);
    video = overlay.querySelector('video');
    canvas = overlay.querySelector('.cm-bili-canvas');
    canvasCtx = canvas.getContext('2d');
    reflectEl = overlay.querySelector('.cm-bili-tv-reflect');
    reflectCtx = reflectEl ? reflectEl.getContext('2d') : null;
    overlay.querySelector('.cm-bili-close').addEventListener('click', function (e) {
      e.stopPropagation(); stopVideo();
    });
    overlay.querySelector('.cm-bili-tv-return').addEventListener('click', function (e) {
      e.stopPropagation(); setTvMode(true); paintTvLabel();
    });
    /* v294: Kenny's physical-button sound (open.wav, 0.37s) on
       any of the six front-panel keys. Separate short Audio so
       it overlays the MV sound without pausing/ducking it;
       pointerdown for press feel, click fallback (keyboard)
       deduped against the pointer press. Tape stack excluded. */
    var tvBtnSound = null, tvBtnSoundAt = 0;
    try {
      tvBtnSound = new Audio('/frame/hv/music/tv-button.wav?v=294');
      tvBtnSound.preload = 'auto'; tvBtnSound.volume = 0.9;
    } catch (ignore) {}
    function playTvBtnSound(fromClick) {
      var now = Date.now();
      if (fromClick && now - tvBtnSoundAt < 600) return;
      tvBtnSoundAt = now;
      if (!tvBtnSound) return;
      try {
        var s = tvBtnSound.cloneNode();
        s.volume = 0.9;
        var p = s.play();
        if (p && p.catch) p.catch(function () {});
      } catch (ignore) {}
    }
    var tvBtns = overlay.querySelectorAll('.cm-bili-tv-btn');
    for (var ti = 0; ti < tvBtns.length; ti++) {
      tvBtns[ti].addEventListener('pointerdown', function () {
        if (this.getAttribute('data-tv') !== 'library') playTvBtnSound(false);
      });
      tvBtns[ti].addEventListener('click', function (e) {
      e.stopPropagation();
      var act = this.getAttribute('data-tv');
      if (act !== 'library') playTvBtnSound(true);
      if (act === 'prev') skipVideo(-1);
      else if (act === 'next') skipVideo(1);
      else if (act === 'play') { if (state.active && overlay.querySelector('.cm-bili-loading').hidden) { state.userPaused = false; state.lastPlayTry = 0; tryPlay(); paintPlayState(); } }
      else if (act === 'pause') { if (state.active && video) { state.userPaused = true; video.pause(); paintPlayState(); } }
      else if (act === 'stop') stopVideo();
      else if (act === 'fullscreen') setTvMode(false);
      else if (act === 'library') { showControls(false); if (ctx.openLibrary) ctx.openLibrary(true); }
      });
    }
    overlay.querySelector('.cm-bili-retry').addEventListener('click', function (e) {
      e.stopPropagation(); retryVideo();
    });
    overlay.querySelector('.cm-bili-loading-retry').addEventListener('click', function (e) {
      e.stopPropagation(); if (!state.pendingHit) state.status = 'idle'; enterVideo(state.pendingHit);
    });
    overlay.querySelector('.cm-bili-choose').addEventListener('click', function (e) {
      e.stopPropagation(); toggleChooser();
    });
    overlay.querySelector('.cm-bili-aspect').addEventListener('click', function (e) {
      e.stopPropagation();
      aspectIndex = (aspectIndex + 1) % aspectModes.length;
      applyAspect(true);
    });
    overlay.querySelector('.cm-bili-center-play').addEventListener('click', function (e) {
      e.stopPropagation(); togglePlay();
    });
    overlay.querySelector('.cm-bili-transport-play').addEventListener('click', function (e) {
      e.stopPropagation(); togglePlay();
    });
    overlay.querySelector('.cm-bili-prev').addEventListener('click', function (e) {
      e.stopPropagation(); skipVideo(-1);
    });
    overlay.querySelector('.cm-bili-next').addEventListener('click', function (e) {
      e.stopPropagation(); skipVideo(1);
    });
    bindProgress();
    window.addEventListener('resize', fitStage);
    overlay.addEventListener('click', function (e) {
      var list = overlay.querySelector('.cm-bili-list');
      if (state.tvMode) {
        /* v288: tap on the TV screen (the green-box hole) toggles
           the arrow-marked subset of the fullscreen controls,
           confined to the hole; title pill / bottom transport /
           aspect pill stay hidden in TV mode. */
        if (list && !list.hidden) {
          if (!(e.target.closest && e.target.closest('.cm-bili-list'))) list.hidden = true;
          showControls(true, true); return;
        }
        if (e.target.closest && e.target.closest('.cm-bili-bar,.cm-bili-loading,.cm-bili-progress,.cm-bili-center-play')) { showControls(true, true); return; }
        var stage = overlay.querySelector('.cm-bili-stage');
        var r = stage && stage.getBoundingClientRect();
        var inHole = r && e.clientX >= r.left + r.width * 0.2675 && e.clientX <= r.left + r.width * 0.7375 &&
          e.clientY >= r.top + r.height * 0.14167 && e.clientY <= r.top + r.height * 0.7275;
        if (inHole && !(state.tvControls && !state.userPaused)) showControls(true, true);
        else showControls(false);
        return;
      }
      if (list && !list.hidden) {
        if (!(e.target.closest && e.target.closest('.cm-bili-list'))) list.hidden = true;
        showControls(true, true); return;
      }
      if (e.target.closest && e.target.closest('.cm-bili-bar,.cm-bili-title,.cm-bili-aspect,.cm-bili-loading,.cm-bili-progress,.cm-bili-transport')) { showControls(true, true); return; }
      // Picture tap only shows/hides controls; never pause/play.
      // While user-paused keep controls pinned so the centre play
      // button stays reachable.
      if (state.controls && !state.userPaused) showControls(false);
      else showControls(true, true);
    });
    video.addEventListener('loadedmetadata', function () { if (!state.active) return;
      state.started = true; state.lastPlayTry = 0;
      if (state.seekTo >= 0 && isFinite(video.duration) && video.duration > 0) {
        try { video.currentTime = Math.max(0, Math.min(state.seekTo, video.duration - 0.2)); } catch (ignore) {}
      }
      state.seekTo = -1;
      tryPlay();
    });
    video.addEventListener('canplay', function () { if (!state.active) return; state.started = true; state.lastProgressAt = Date.now(); state.lastPlayTry = 0; hideLoading(); tryPlay(); paintPlayState(); paintProgress(); });
    video.addEventListener('timeupdate', paintProgress);
    video.addEventListener('durationchange', paintProgress);
    video.addEventListener('seeked', function () { state.lastProgressAt = Date.now(); paintProgress(); });
    video.addEventListener('play', function () { state.started = true; paintPlayState(); });
    video.addEventListener('pause', function () { paintPlayState(); });
    video.addEventListener('ended', function () { if (state.active) videoEnded(); });
    video.addEventListener('waiting', function () { if (state.active) { setSyncPill('缓冲中', false); if (video.readyState < 3) showLoading('正在加载视频…'); } });
    video.addEventListener('error', function () { if (state.active) recoverVideo('error'); });
  }

  /* v286: cassette-slot label "artist·title" in the button-icon
     white; marquee-scrolls only when it overflows the slot. */
  var tvLabelText = '';
  var tvTapeText = '';
  function paintTvLabel() {
    if (!overlay || !ctx) return;
    var box = overlay.querySelector('.cm-bili-tv-label');
    var span = overlay.querySelector('.cm-bili-tv-label-text');
    if (!box || !span) return;
    var track = ctx.selected() || {};
    /* v291: tape spines (Kenny): tape1 current title, tape2 next
       artist, tape3 next title; printed, truncated, no scroll.
       syncNow repaints, so track/queue changes update them. */
    var next = null;
    try { next = ctx.nextTrack ? ctx.nextTrack() : null; } catch (ignore) {}
    var tapes = [track.title || '', next ? (next.artist || '') : '', next ? (next.title || '') : ''];
    var tapeKey = tapes.join('\u0001');
    if (tapeKey !== tvTapeText) {
      tvTapeText = tapeKey;
      for (var ti2 = 0; ti2 < 3; ti2++) {
        var tapeEl = overlay.querySelector('.cm-bili-tv-tape-' + (ti2 + 1));
        if (tapeEl) tapeEl.textContent = tapes[ti2];
      }
    }
    var text = track.artist && track.title ? track.artist + '·' + track.title : (track.title || track.artist || '');
    if (text === tvLabelText && span.textContent) return;
    tvLabelText = text;
    box.classList.remove('scrolling');
    span.style.animationDuration = '';
    span.textContent = text;
    if (!text) return;
    /* Measure after layout; duplicate once for a seamless loop. */
    requestAnimationFrame(function () {
      if (tvLabelText !== text || !box.clientWidth) return;
      if (span.scrollWidth > box.clientWidth) {
        span.textContent = text + '\u3000\u3000' + text + '\u3000\u3000';
        box.classList.add('scrolling');
        span.style.animationDuration = Math.max(6, span.scrollWidth / 90) + 's';
      }
    });
  }
  function fitStage() {
    if (!overlay) return;
    var stage = overlay.querySelector('.cm-bili-stage');
    if (!stage) return;
    var ow = overlay.clientWidth, oh = overlay.clientHeight;
    if (!ow || !oh) return;
    /* v308: TV frame fills the whole overlay (Kenny: no top/bottom
       black bars on 2000x1200). The 1280x800 music canvas is 1.60
       aspect vs the frame's 1.667, so contain-fit left 16px bars
       top/bottom; stretch the frame to the overlay instead (4.2%
       vertical, same trade as the desktop fill). */
    var w = ow;
    var h = oh;
    stage.style.width = state.tvMode ? w + 'px' : '100%';
    stage.style.height = state.tvMode ? h + 'px' : '100%';
    if (state.tvMode) stage.style.fontSize = (h / 40) + 'px';
    /* v288: screen-hole rect in overlay px, for confining the
       tap-to-show controls to the TV screen at any aspect. */
    var sl = (ow - w) / 2, st = (oh - h) / 2;
    overlay.style.setProperty('--tv-hole-l', (sl + w * 0.2675) + 'px');
    overlay.style.setProperty('--tv-hole-t', (st + h * 0.14167) + 'px');
    overlay.style.setProperty('--tv-hole-w', (w * 0.47) + 'px');
    overlay.style.setProperty('--tv-hole-h', (h * 0.58583) + 'px');
  }
  function setTvMode(on) {
    state.tvMode = !!on;
    state.tvControls = false;
    if (overlay) {
      overlay.classList.toggle('tv-mode', state.tvMode);
      overlay.classList.remove('tv-controls');
    }
    fitStage();
    if (!state.tvMode) showControls(true, true); else paintTvLabel();
  }
  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function videoDuration() {
    if (video && isFinite(video.duration) && video.duration > 0) return video.duration;
    return (state.result && state.result.videoDuration) || 0;
  }
  function paintProgress() {
    if (!overlay || !video) return;
    var dur = videoDuration();
    var cur = progressDragging && progressRatio >= 0 && dur > 0
      ? progressRatio * dur : Math.max(0, video.currentTime || 0);
    var ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
    var fill = overlay.querySelector('.cm-bili-progress-fill');
    var knob = overlay.querySelector('.cm-bili-progress-knob');
    var now = overlay.querySelector('.cm-bili-progress-now');
    var left = overlay.querySelector('.cm-bili-progress-left');
    if (fill) fill.style.width = (ratio * 100) + '%';
    if (knob) knob.style.left = (ratio * 100) + '%';
    if (now) now.textContent = fmtTime(cur);
    if (left) left.textContent = '-' + fmtTime(Math.max(0, dur - cur));
  }
  /* Drag/tap on the progress bar seeks the video. Preview follows
     the finger; the seek itself lands on release (repeated seeks
     while dragging stall the CDN stream). Controls stay pinned
     during the drag and the play/pause state is preserved. */
  function bindProgress() {
    var bar = overlay.querySelector('.cm-bili-progress');
    var track = overlay.querySelector('.cm-bili-progress-track');
    if (!bar || !track) return;
    function ratioAt(clientX) {
      var rect = track.getBoundingClientRect();
      if (!rect.width) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    }
    function pointX(e) {
      if (e.touches && e.touches.length) return e.touches[0].clientX;
      if (e.changedTouches && e.changedTouches.length) return e.changedTouches[0].clientX;
      return e.clientX;
    }
    function down(e) {
      e.stopPropagation(); e.preventDefault();
      if (!state.active || videoDuration() <= 0) return;
      progressDragging = true;
      progressRatio = ratioAt(pointX(e));
      clearTimeout(controlsTimer);
      overlay.classList.add('progress-dragging');
      paintProgress();
    }
    function move(e) {
      if (!progressDragging) return;
      e.stopPropagation(); e.preventDefault();
      progressRatio = ratioAt(pointX(e));
      paintProgress();
    }
    function up(e) {
      if (!progressDragging) return;
      e.stopPropagation(); e.preventDefault();
      progressRatio = ratioAt(pointX(e));
      var dur = videoDuration();
      progressDragging = false;
      overlay.classList.remove('progress-dragging');
      if (dur > 0 && video) {
        try { video.currentTime = Math.max(0, Math.min(progressRatio * dur, dur - 0.2)); } catch (ignore) {}
        state.lastProgressAt = Date.now();
        state.lastVideoTime = video.currentTime || 0;
        if (!state.userPaused) { state.lastPlayTry = 0; tryPlay(); }
      }
      progressRatio = -1;
      paintProgress();
      showControls(true, true);
    }
    bar.addEventListener('touchstart', down, false);
    bar.addEventListener('touchmove', move, false);
    bar.addEventListener('touchend', up, false);
    bar.addEventListener('touchcancel', up, false);
    bar.addEventListener('mousedown', down, false);
    document.addEventListener('mousemove', move, false);
    document.addEventListener('mouseup', up, false);
    bar.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); }, false);
  }
  function applyAspect(user) {
    var mode = aspectModes[aspectIndex];
    overlay.querySelector('.cm-bili-aspect').textContent = mode;
    overlay.classList.toggle('fit-cover', mode === '填充');
    overlay.classList.toggle('fit-portrait', mode === '9:16');
    showControls(true, user);
  }
  function toggleChooser() {
    var list = overlay.querySelector('.cm-bili-list');
    if (!list.hidden) { list.hidden = true; showControls(true, true); return; }
    var candidates = (state.result && state.result.candidates) || [];
    list.innerHTML = candidates.map(function (c, i) {
      var on = state.result && c.bvid === state.result.bvid;
      return '<button type="button" class="cm-bili-option' + (on ? ' on' : '') + '" data-bili-option="' + i + '">' +
        '<b>' + esc(stripTags(c.title)) + '</b>' +
        '<small>' + esc(c.author || '') + ' · ' + esc(c.duration || '') + '</small></button>';
    }).join('') || '<div class="cm-bili-option">没有其他候选</div>';
    list.hidden = false;
    showControls(true, true);
    var buttons = list.querySelectorAll('[data-bili-option]');
    for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener('click', function (e) {
      e.stopPropagation();
      list.hidden = true;
      switchVideo(candidates[+this.getAttribute('data-bili-option')]);
    });
  }
  function switchVideo(hit, force) {
    if (!hit || !state.active) return;
    // Re-selecting the video already playing must not reload the
    // stream: just close the chooser and keep/resume playback.
    if (!force && state.result && hit.bvid === state.result.bvid) {
      if (!state.userPaused) { state.lastPlayTry = 0; tryPlay(); }
      paintPlayState();
      return;
    }
    var seq = ++switchSeq;
    state.seekTo = Math.max(0, (video && video.currentTime) || 0);
    setSyncPill('加载中', false);
    resolveStream(hit).then(function (result) {
      if (seq !== switchSeq || !state.active) return;
      if (!result) { ctx.toast('这个视频取流失败'); paintPlayState(); return; }
      result.candidates = state.result.candidates;
      state.result = result;
      state.retries = 0;
      loadVideo(result);
    }, function () {
      if (seq !== switchSeq || !state.active) return;
      ctx.toast('这个视频取流失败'); paintPlayState();
    });
  }
  function retryVideo() {
    if (!state.active || !state.result) return;
    var candidates = state.result.candidates || [];
    for (var i = 0; i < candidates.length; i++)
      if (candidates[i].bvid === state.result.bvid) { switchVideo(candidates[i], true); return; }
  }
  function setSyncPill(text, ok) {
    var pill = overlay && overlay.querySelector('.cm-bili-sync');
    if (!pill) return;
    pill.querySelector('em').textContent = text;
    pill.classList.toggle('ok', !!ok);
  }
  function showControls(on, user) {
    if (user) state.keepControlsHidden = false;
    else if (on && state.keepControlsHidden) on = false;
    state.controls = on;
    /* v288: TV overlay controls appear only on user taps (or stay
       while already up, e.g. retry/switch); internal showControls
       on enter/load must not pop them over the clean TV view.
       The same 3.5s timer below auto-hides them. */
    if (state.tvMode) state.tvControls = !!(on && (user || state.tvControls));
    if (overlay) {
      overlay.classList.toggle('controls-off', !on);
      overlay.classList.toggle('tv-controls', !!(state.tvMode && state.tvControls));
    }
    /* Centre button hidden-attr is keyed to state.controls in
       paintPlayState, but the sync loop only repainted while
       paused: after auto-hide, re-showing controls left the centre
       button hidden while playing (Kenny v255 screenshot). */
    paintPlayState();
    clearTimeout(controlsTimer);
    if (on && state.active && !state.userPaused) controlsTimer = setTimeout(function () {
      var list = overlay && overlay.querySelector('.cm-bili-list');
      if (progressDragging || (list && !list.hidden)) { showControls(true); return; }
      showControls(false);
    }, 3500);
  }
  function tryPlay() {
    if (!video || !state.active || state.userPaused) return;
    var now = Date.now();
    if (now - state.lastPlayTry < 800) return;
    state.lastPlayTry = now;
    video.muted = false;
    video.volume = 1;
    try { var p = video.play(); if (p && p.catch) p.catch(function () {}); } catch (ignore) {}
  }
  function paintPlayState() {
    if (!overlay || !video) return;
    var centre = overlay.querySelector('.cm-bili-center-play');
    var ready = state.active && (state.started || video.readyState >= 2) && !state.recovering &&
      overlay.querySelector('.cm-bili-loading').hidden;
    if (centre) {
      centre.hidden = !(ready && (state.controls || video.paused));
      centre.classList.toggle('is-paused', !!video.paused);
      centre.setAttribute('aria-label', video.paused ? '播放' : '暂停');
    }
    var tPlay = overlay.querySelector('.cm-bili-transport-play');
    if (tPlay) {
      tPlay.classList.toggle('is-paused', !!video.paused);
      tPlay.setAttribute('aria-label', video.paused ? '播放' : '暂停');
    }
    if (state.active && (state.started || video.readyState >= 2))
      setSyncPill(video.paused ? '已暂停' : '播放中', !video.paused);
  }
  function togglePlay() {
    if (!state.active || !video) return;
    showControls(true, true);
    if (!overlay.querySelector('.cm-bili-loading').hidden) return;
    if (video.paused) { state.userPaused = false; state.lastPlayTry = 0; tryPlay(); showControls(true, true); }
    else { state.userPaused = true; video.pause(); showControls(true, true); }
    paintPlayState();
  }

  /* Emulator WebView composites the <video> hardware surface white
     and ON TOP of DOM controls (Kenny Mac emulator screenshot: white
     picture, white pills/centre button; phone fine). Same fix as
     the Apple dynamic cover (v215): decode in a hidden video, draw
     frames to a canvas the controls can sit above. White-frame
     sampling then drops qn 64->32->16 if frames still come white. */
  function drawFrame() {
    drawRaf = 0;
    if (!state.active || !video || !canvasCtx) return;
    if (video.readyState >= 2 && video.videoWidth > 0) {
      var w = Math.min(1280, video.videoWidth);
      var h = Math.round(w * video.videoHeight / video.videoWidth);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      try { canvasCtx.drawImage(video, 0, 0, w, h); } catch (ignore) {}
      updateReflection();
      sampleWhite();
    }
    drawRaf = requestAnimationFrame(drawFrame);
  }
  function startDraw() { if (!drawRaf) drawRaf = requestAnimationFrame(drawFrame); }
  function stopDraw() { if (drawRaf) cancelAnimationFrame(drawRaf); drawRaf = 0; whiteStreak = 0; if (overlay) overlay.classList.remove('reflect-on'); }
  /* v301 (Kenny): Mega-Bezel reflection, confined to the inner
     bevel. Principle (HyperspaceMadness Mega Bezel): the picture
     edge is mirror-flipped onto the bezel surface, brightest at
     the screen edge and decaying outward across the slope. v300
     let the ring run ~66 stage px past the hole, so green light
     spilled onto the cabinet front / side face past the 90-degree
     bend where the bevel meets the front face - physically light
     cannot turn that corner. Fix: hard geometric cutoff at the
     bend line. The bevel outer contour (stage x500-1510,
     y132-908; hole x535-1475, y170-873) is a second superellipse;
     a pixel is only in the table if it is outside the hole AND
     inside that outer contour, and alpha decays to exactly zero
     at the bend (t = radial fraction hole->bend), so nothing
     renders on the front face, side face or lower panel, on any
     side, corners included. One continuous radial mapping keeps
     the reflection wrapping the rounded corners with no seams:
     each bevel pixel projects to the hole contour, samples the
     frame mirrored inward with perspective compression (depth
     accelerates outward, detail squeezes like a sloped glossy
     bezel), blends to a blurrier mip with distance, dithered
     against banding. Geometry precomputed once; per frame only
     sampling runs (~30k ring pixels, 20fps). */
  var reflectSrc = null, reflectSrcCtx = null, reflectMip = null, reflectMipCtx = null;
  var reflectTable = null, reflectOut = null;
  function buildReflectTable() {
    var W = 684, H = 516;
    /* hole bbox in canvas coords (stage 460,114, scale 684/1080);
       canvas covers the whole inner bezel slope, reflection fades
       to zero before the frame face */
    var hx = 47.5, hy = 35.5, hw = 595.3, hh = 445.2;
    var cx = hx + hw / 2, cy = hy + hh / 2, ax = hw / 2, ay = hh / 2;
    /* bend line: bevel outer contour, stage x500-1510/y132-908
       in canvas coords (stage 460,114, scale 684/1080) */
    var bx = 26.3, by = 12.4, bw = 637.7, bh = 489.4;
    var bax = bw / 2, bay = bh / 2;
    var idx = [], us = [], vs = [], alphas = [], mips = [], gains = [];
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var u = (x + 0.5 - cx) / ax, v = (y + 0.5 - cy) / ay;
        var au = Math.abs(u), av = Math.abs(v);
        var f = Math.pow(Math.pow(au, 6) + Math.pow(av, 6), 1 / 6);
        if (f <= 1) continue;
        /* hard cutoff at the 90-degree bend: outside the bevel
           outer contour = front/side face, never any reflection */
        var bu = Math.abs((x + 0.5 - cx) / bax), bv = Math.abs((y + 0.5 - cy) / bay);
        var bf = Math.pow(Math.pow(bu, 6) + Math.pow(bv, 6), 1 / 6);
        if (bf > 1) continue;
        /* edge point on the contour, outward direction */
        var ex = cx + (x + 0.5 - cx) / f, ey = cy + (y + 0.5 - cy) / f;
        var dx = x + 0.5 - ex, dy = y + 0.5 - ey;
        var dl = Math.sqrt(dx * dx + dy * dy) || 1;
        dx /= dl; dy /= dl;
        /* t: radial fraction from hole edge (0) to bend line (1) */
        var ox = cx + (x + 0.5 - cx) / bf, oy = cy + (y + 0.5 - cy) / bf;
        var bl = Math.sqrt((ox - ex) * (ox - ex) + (oy - ey) * (oy - ey)) || 1;
        var t = dl / bl;
        if (t >= 1) continue;
        var d = dl;
        /* v302 (Kenny): corners had almost no visible reflection.
           The bevel is widest on the diagonal (~28 canvas px vs
           ~21 at the sides), so the distance decay killed the
           corners first, and the mip blend blurred what was left.
           diag is 0 on the straight sides, 1 on the 45-degree
           diagonal: corners get a longer decay length, a gentler
           bend fade, extra alpha/gain and a sharper (less mip)
           mirrored image, so the diagonal picture actually shows.
           Still exactly zero at the bend line, hard cutoff above
           unchanged - nothing crosses the 90-degree bend. */
        var diag = 2 * Math.abs(dx * dy);
        /* perspective compression: depth accelerates outward;
           slightly shallower at corners so the mirrored diagonal
           image stays recognisable instead of sampling deep
           interior */
        var depth = (1.35 * d + 0.03 * d * d) * (1 - 0.22 * diag);
        var sxp = ex - dx * depth, syp = ey - dy * depth;
        var su = (sxp - hx) / hw, sv = (syp - hy) / hh;
        if (su < 0) su = 0; if (su > 1) su = 1;
        if (sv < 0) sv = 0; if (sv > 1) sv = 1;
        /* falloff: brightest at the screen edge, decaying outward
           across the bevel, exactly zero at the bend line; soft in
           at the glass edge (no hard line, no black gap) */
        /* v304 (Kenny): v303 ambient was invisible on device; restore
           a visible dark tint (alpha peak .52, ~8px decay, gain
           .68-.82, 28% desat) still inside the bend. v303 note:
           fig2 Mega Bezel is NOT a bright ring.
           The bezel stays near-black; the mirrored picture is a
           dim, desaturated tint on dark plastic, strongest only
           in the first few px next to the glass and falling off
           fast. v302 used screen blend + gain>1 + boosted
           saturation, which read as a glowing outline. Now:
           alpha peaks ~0.34 just off the glass (smooth rise
           from zero at the edge, so no outline line), decays
           with a ~5px length, corners only slightly longer. */
        var rise = Math.min(1, d / 3);
        rise = rise * rise * (3 - 2 * rise);
        var a = 0.52 * rise * Math.exp(-d / (8 + 4 * diag)) *
          Math.pow(1 - t, 1.2);
        /* deterministic dither noise, kills banding (Mega Bezel
           does the same on its reflection fade) */
        var hash = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        a *= 0.94 + 0.12 * (hash - Math.floor(hash));
        if (a < 0.004) continue;
        idx.push((y * W + x) * 4);
        us.push(su); vs.push(sv);
        alphas.push(Math.min(1, a));
        mips.push(Math.min(1, t * (1.15 - 0.55 * diag)));
        /* gain < 1: reflection darker than the picture itself,
           like fig2; slight extra near glass, never above 0.62 */
        gains.push(0.68 + 0.14 * Math.exp(-d / 3));
      }
    }
    reflectTable = { idx: idx, us: us, vs: vs, alphas: alphas, mips: mips, gains: gains, n: idx.length };
  }
  function sampleBilinear(data, w, h, u, v, out, o) {
    var x = u * (w - 1), y = v * (h - 1);
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0;
    var fx = x - x0, fy = y - y0;
    var i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4;
    var i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
    for (var c = 0; c < 3; c++) {
      var top = data[i00 + c] + (data[i10 + c] - data[i00 + c]) * fx;
      var bot = data[i01 + c] + (data[i11 + c] - data[i01 + c]) * fx;
      out[o + c] = top + (bot - top) * fy;
    }
  }
  function updateReflection() {
    if (!state.tvMode || !reflectCtx || !canvas.width) return;
    var now = Date.now();
    if (now - lastReflectAt < 50) return;
    lastReflectAt = now;
    try {
      if (!reflectTable) buildReflectTable();
      if (!reflectSrc) {
        reflectSrc = document.createElement('canvas');
        reflectSrc.width = 256; reflectSrc.height = 192;
        reflectSrcCtx = reflectSrc.getContext('2d');
        reflectMip = document.createElement('canvas');
        reflectMip.width = 64; reflectMip.height = 48;
        reflectMipCtx = reflectMip.getContext('2d');
        reflectOut = reflectCtx.createImageData(684, 516);
      }
      var holeAspect = 940 / 703, sw = canvas.width, sh = canvas.height, sx = 0, sy = 0;
      if (sw / sh > holeAspect) { sw = Math.round(sh * holeAspect); sx = Math.round((canvas.width - sw) / 2); }
      else { sh = Math.round(sw / holeAspect); sy = Math.round((canvas.height - sh) / 2); }
      reflectSrcCtx.imageSmoothingEnabled = true;
      reflectSrcCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, 256, 192);
      reflectMipCtx.imageSmoothingEnabled = true;
      reflectMipCtx.drawImage(reflectSrc, 0, 0, 64, 48);
      var src = reflectSrcCtx.getImageData(0, 0, 256, 192).data;
      var mip = reflectMipCtx.getImageData(0, 0, 64, 48).data;
      var out = reflectOut.data, T = reflectTable;
      var tmpA = [0, 0, 0], tmpB = [0, 0, 0];
      for (var i = 0; i < T.n; i++) {
        sampleBilinear(src, 256, 192, T.us[i], T.vs[i], tmpA, 0);
        var m = T.mips[i], gain = T.gains[i], o = T.idx[i];
        if (m > 0.02) {
          sampleBilinear(mip, 64, 48, T.us[i], T.vs[i], tmpB, 0);
          var lum = 0.299 * tmpA[0] + 0.587 * tmpA[1] + 0.114 * tmpA[2];
          var lumB = 0.299 * tmpB[0] + 0.587 * tmpB[1] + 0.114 * tmpB[2];
          for (var c = 0; c < 3; c++) {
            var mixv = tmpA[c] + (tmpB[c] - tmpA[c]) * m;
            var mixl = lum + (lumB - lum) * m;
            /* 45% toward luma: muted colour, dark-plastic tint */
            var val = (mixv + (mixl - mixv) * 0.28) * gain *
              (c === 0 ? 1 : c === 1 ? 0.93 : 0.86);
            out[o + c] = val > 255 ? 255 : val;
          }
        } else {
          var lum2 = 0.299 * tmpA[0] + 0.587 * tmpA[1] + 0.114 * tmpA[2];
          for (var c2 = 0; c2 < 3; c2++) {
            var val2 = (tmpA[c2] + (lum2 - tmpA[c2]) * 0.28) * gain *
              (c2 === 0 ? 1 : c2 === 1 ? 0.93 : 0.86);
            out[o + c2] = val2 > 255 ? 255 : val2;
          }
        }
        out[o + 3] = T.alphas[i] * 255;
      }
      reflectCtx.putImageData(reflectOut, 0, 0);
      if (overlay && !overlay.classList.contains('reflect-on')) overlay.classList.add('reflect-on');
    } catch (ignore) {}
  }
  function sampleWhite() {
    var now = Date.now();
    if (now - lastSampleAt < 700 || video.paused || !state.started) return;
    lastSampleAt = now;
    try {
      var d = canvasCtx.getImageData(0, 0, canvas.width, canvas.height).data;
      var sum = 0, min = 255, n = 0, step = Math.max(4, Math.floor(d.length / 4000 / 4) * 4);
      for (var i = 0; i < d.length; i += step) {
        var lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
        sum += lum; if (lum < min) min = lum; n++;
      }
      if (n && sum / n > 248 && min > 235) whiteStreak++; else whiteStreak = 0;
    } catch (ignore) { whiteStreak = 0; }
    if (whiteStreak >= 3) { whiteStreak = 0; fallbackQuality(); }
  }
  function fallbackQuality() {
    if (!state.active || state.recovering || !state.result) return;
    var qn = state.result.qn || 64;
    var next = qn > 32 ? 32 : qn > 16 ? 16 : 0;
    if (!next) return;
    var candidates = state.result.candidates || [], hit = null;
    for (var i = 0; i < candidates.length; i++)
      if (candidates[i].bvid === state.result.bvid) hit = candidates[i];
    if (!hit) hit = { bvid: state.result.bvid, title: state.result.title };
    state.recovering = true;
    state.seekTo = Math.max(0, video.currentTime || 0);
    setSyncPill('正在切换清晰度…', false);
    resolveStream(hit, next).then(function (result) {
      state.recovering = false;
      if (!state.active || !result) return;
      result.candidates = candidates;
      state.result = result;
      loadVideo(result);
    }, function () { state.recovering = false; });
  }
  function loadVideo(result) {
    ensureAttached();
    overlay.querySelector('.cm-bili-title').textContent = result.title || '';
    state.lastProgressAt = Date.now();
    state.lastVideoTime = -1;
    state.started = false;
    state.lastPlayTry = 0;
    video.muted = false;
    video.volume = 1;
    video.setAttribute('playsinline', '');
    video.src = '/api/frame/bili/stream?url=' + encodeURIComponent(result.url);
    try { video.load(); } catch (ignore) {}
    progressDragging = false; progressRatio = -1;
    paintProgress();
    startDraw();
    tryPlay();
  }
  // Stream URLs expire and the CDN drops connections; re-resolve and
  // reload at the synced position instead of giving up on first error.
  function recoverVideo(why) {
    if (!state.active || state.recovering || state.pendingHit) return;
    if (state.retries >= 2) { stopVideo(); ctx.toast('MV 播放失败，歌曲继续播放'); return; }
    state.retries++;
    state.recovering = true;
    state.seekTo = Math.max(0, (video && video.currentTime) || 0);
    setSyncPill('重新连接中', false); showLoading('正在重新连接…');
    var candidates = (state.result && state.result.candidates) || [], hit = null;
    for (var i = 0; i < candidates.length; i++)
      if (candidates[i].bvid === state.result.bvid) hit = candidates[i];
    var job = hit ? resolveStream(hit) : Promise.resolve(null);
    job.then(function (result) {
      state.recovering = false;
      if (!state.active) return;
      if (!result) { recoverVideo(why); return; }
      result.candidates = candidates;
      state.result = result;
      loadVideo(result);
    }, function () { state.recovering = false; if (state.active) recoverVideo(why); });
  }

  function artUrl(track, size, ambient) {
    var url = String((track && track.art) || '');
    if (/^\/api\/airplay\/art\?v=\d+$/.test(url)) return url + (ambient ? '&ambient=1' : '');
    if (!/^https?:\/\/[a-z0-9.-]+\.music\.126\.net\//i.test(url)) return '';
    return '/api/frame/netease/art?url=' + encodeURIComponent(url.replace(/^http:/i, 'https:')) +
      '&size=' + size + (ambient ? '&ambient=1' : '');
  }
  function loadingLyric(track) {
    var act = ctx.app.querySelector('.cm-lyric-line.active .cm-lyric-main');
    var text = act ? String(act.textContent || '').trim() : '';
    return text || (track && track.title) || '';
  }
  function showLoading(status, failed) {
    ensureAttached();
    var track = ctx.selected(), box = overlay.querySelector('.cm-bili-loading');
    var bg = artUrl(track, 192, true), thumb = artUrl(track, 256, false);
    overlay.querySelector('.cm-bili-loading-bg').style.backgroundImage = bg ? "url('" + bg + "')" : '';
    var img = overlay.querySelector('.cm-bili-loading-thumb');
    img.style.display = thumb ? '' : 'none';
    if (thumb && img.getAttribute('src') !== thumb) img.setAttribute('src', thumb);
    overlay.querySelector('.cm-bili-loading-text b').textContent = loadingLyric(track);
    overlay.querySelector('.cm-bili-loading-text span').textContent =
      track ? track.title + (track.artist ? ' · ' + track.artist : '') : '';
    overlay.querySelector('.cm-bili-loading-status').textContent = status || '正在寻找视频…';
    overlay.querySelector('.cm-bili-spinner').style.display = failed ? 'none' : '';
    overlay.querySelector('.cm-bili-loading-retry').hidden = !failed;
    box.hidden = false;
    overlay.classList.add('is-loading');
  }
  function hideLoading() {
    if (!overlay) return;
    overlay.querySelector('.cm-bili-loading').hidden = true;
    overlay.classList.remove('is-loading');
  }
  // Mochy flow: enter fullscreen first, search behind the loading
  // screen (blurred cover, big lyric, spinner), then play in place.
  function enterVideo(hit) {
    ensureAttached();
    var track = ctx.selected();
    if (!track) return;
    var key = track.id + '|' + track.title + '|' + track.artist;
    if (key !== state.trackKey) { state.trackKey = key; state.status = 'idle'; state.result = null; }
    state.active = true;
    setTvMode(true);
    state.started = false; state.lastProgressAt = Date.now(); state.retries = 0; state.recovering = false;
    if (ctx.onVideoActive) ctx.onVideoActive(true);
    state.userPaused = false;
    state.keepControlsHidden = false;
    state.wasPlaying = ctx.isPlaying ? ctx.isPlaying() : !ctx.audio.paused;
    state.entryPosition = ctx.position() || 0;
    /* Pause through the playback module, not audio.pause() alone:
       its nativePause handler flips wanted=false, and a later bare
       audio.play() then never emits playing=true (v239 button bug). */
    if (ctx.pauseSong) ctx.pauseSong();
    else try { ctx.audio.pause(); } catch (ignore) {}
    overlay.hidden = false;
    overlay.querySelector('.cm-bili-list').hidden = true;
    showControls(true);
    clearInterval(syncTimer);
    syncTimer = setInterval(syncNow, 250);
    paintItem();
    if (hit && state.result && (hit.bvid !== state.result.bvid || streamStale(state.result))) {
      // Candidate picked from the title menu: resolve its stream
      // behind the loading screen, keep the candidate list.
      state.pendingHit = hit;
      showLoading('正在加载视频…');
      var candidates = state.result.candidates || [], hseq = ++state.seq;
      resolveStream(hit).then(function (result) {
        if (hseq !== state.seq || !state.active || state.trackKey !== key) return;
        if (!result) { showLoading('这个视频取流失败，请重试', true); return; }
        result.candidates = candidates;
        state.result = result;
        state.status = 'ready';
        state.pendingHit = null;
        paintItem();
        startVideo();
      }, function () {
        if (hseq !== state.seq || !state.active || state.trackKey !== key) return;
        showLoading('这个视频取流失败，请重试', true);
      });
      return;
    }
    state.pendingHit = null;
    if (state.status === 'ready' && state.result && state.result.url && !streamStale(state.result)) { showLoading('正在加载视频…'); startVideo(); return; }
    if (state.status === 'ready' && state.result && state.result.candidates && state.result.candidates.length) { enterVideo(state.result.candidates[0]); return; }
    showLoading('正在寻找视频…');
    state.status = 'searching'; paintItem();
    var seq = ++state.seq;
    resolve(track).then(function (result) {
      if (seq !== state.seq || !state.active || state.trackKey !== key) return;
      state.result = result;
      state.status = result ? 'ready' : 'none';
      paintItem();
      if (result) { showLoading('正在加载视频…'); startVideo(); }
      else showLoading('哔哩哔哩未找到 MV', true);
    }, function () {
      if (seq !== state.seq || !state.active || state.trackKey !== key) return;
      state.status = 'error'; paintItem();
      showLoading('查找失败，请重试', true);
    });
  }
  function startVideo() {
    ensureAttached();
    var track = ctx.selected(), result = state.result;
    if (!track || !result) return;
    var diff = (result.videoDuration || 0) - (track.duration || 0);
    state.offset = diff > 2 && diff < 40 ? diff / 2 : 0;
    state.active = true;
    state.retries = 0;
    state.seekTo = Math.max(0, state.entryPosition + state.offset);
    overlay.hidden = false;
    overlay.querySelector('.cm-bili-list').hidden = true;
    applyAspect();
    setSyncPill('加载中', false);
    loadVideo(result);
    showControls(true);
    clearInterval(syncTimer);
    syncTimer = setInterval(syncNow, 250);
    paintItem();
    state.advancing = false;
    prefetchNext();
  }
  function stopVideo(opts) {
    var resumeAt = -1, wasActive = state.active;
    if (opts && typeof opts.resumeAt === 'number') resumeAt = opts.resumeAt;
    else if (state.advancing === 'next') resumeAt = 0; // closing while next MV loads: play its audio from 0
    else if (state.active && state.started && video && video.currentTime > 0)
      resumeAt = Math.max(0, video.currentTime - state.offset);
    if (opts && typeof opts.play === 'boolean') state.wasPlaying = opts.play;
    state.active = false;
    state.seq++;
    clearTimeout(controlsTimer); controlsTimer = 0;
    clearInterval(syncTimer); syncTimer = 0;
    state.recovering = false; state.retries = 0; state.seekTo = -1;
    state.lastVideoTime = -1; state.lastPlayTry = 0;
    stopDraw();
    if (canvasCtx && canvas) canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
    if (video) { try { video.pause(); video.removeAttribute('src'); video.load(); } catch (ignore) {} }
    if (overlay) {
      overlay.hidden = true;
      overlay.classList.remove('controls-off');
      overlay.classList.remove('is-loading');
      hideLoading();
      /* Drop the blurred loading backdrop, thumbnail, chooser list and
         title, then detach the whole overlay: a hidden-but-attached
         <video> keeps its decoder/surface alive in Android WebView and
         the lyric sweep stutters after closing the MV. ensureAttached()
         re-adds it on the next enter. */
      overlay.querySelector('.cm-bili-loading-bg').style.backgroundImage = '';
      var thumb = overlay.querySelector('.cm-bili-loading-thumb');
      thumb.removeAttribute('src'); thumb.style.display = 'none';
      var list = overlay.querySelector('.cm-bili-list');
      list.hidden = true; list.innerHTML = '';
      overlay.querySelector('.cm-bili-title').textContent = '';
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
    if (resumeAt >= 0 && isFinite(ctx.audio.duration) && ctx.audio.duration > 0)
      resumeAt = Math.min(resumeAt, Math.max(0, ctx.audio.duration - 0.2));
    /* Resume through the playback state machine so S.playing (and the
       bottom play/pause button) follows the actual audio. */
    if (ctx.resumeSong) ctx.resumeSong(resumeAt, state.wasPlaying);
    else {
      if (resumeAt >= 0) try { ctx.audio.currentTime = resumeAt; } catch (ignore) {}
      if (state.wasPlaying) try { var p = ctx.audio.play(); if (p && p.catch) p.catch(function () {}); } catch (ignore) {}
    }
    state.wasPlaying = false;
    state.pendingHit = null;
    state.advancing = false;
    state.keepControlsHidden = false;
    state.userPaused = false;
    state.started = false;
    progressDragging = false; progressRatio = -1;
    paintItem();
    if (wasActive && ctx.onVideoActive) ctx.onVideoActive(false);
  }
  /* v255: while this MV plays, pre-search the NEXT track's MV so
     the ended-switch is instant. resolve() caches by track key and
     also resolves the best stream; a stream older than 8 min is
     re-resolved at switch time. */
  var nextPrefetchKey = '', nextPrefetchTimer = 0;
  function prefetchNext() {
    if (!ctx.nextTrack) return;
    clearTimeout(nextPrefetchTimer);
    nextPrefetchTimer = setTimeout(function () {
      nextPrefetchTimer = 0;
      if (!state.active || state.advancing) return;
      var next = ctx.nextTrack();
      if (!next || !next.id || !next.title || next.unavailable) return;
      var key = trackKeyOf(next);
      if (key === state.trackKey || key === nextPrefetchKey) return;
      nextPrefetchKey = key;
      resolve(next).then(function () {}, function () {});
    }, 2000);
  }
  function fallbackToAudio(message) {
    stopVideo({ resumeAt: 0, play: true });
    if (message) ctx.toast(message);
  }
  function playNextVideo(track) {
    var key = trackKeyOf(track);
    state.advancing = 'next';
    state.trackKey = key;
    state.status = 'searching';
    state.result = null;
    state.entryPosition = 0;
    state.wasPlaying = true;
    state.userPaused = false;
    state.started = false;
    state.retries = 0;
    state.pendingHit = null;
    showLoading('正在寻找视频…');
    paintItem();
    resolve(track).then(function (result) {
      if (!state.active || state.trackKey !== key) return;
      if (!result || !result.candidates || !result.candidates.length) {
        state.status = 'none';
        fallbackToAudio((state.advanceLabel || '下一首') + '未找到 MV，播放音频');
        return;
      }
      var use = function (ready) {
        if (!state.active || state.trackKey !== key) return;
        if (!ready || !ready.url) { fallbackToAudio((state.advanceLabel || '下一首') + ' MV 取流失败，播放音频'); return; }
        ready.candidates = result.candidates;
        state.result = ready;
        state.status = 'ready';
        showLoading('正在加载视频…');
        startVideo();
      };
      if (result.url && !streamStale(result)) use(result);
      else {
        var hit = result.candidates[0];
        for (var i = 0; i < result.candidates.length; i++)
          if (result.candidates[i].bvid === result.bvid) hit = result.candidates[i];
        resolveStream(hit).then(use, function () { use(null); });
      }
    }, function () {
      if (!state.active || state.trackKey !== key) return;
      state.status = 'error';
      fallbackToAudio((state.advanceLabel || '下一首') + ' MV 查找失败，播放音频');
    });
  }
  /* Bottom transport prev/next: switch track (manual skip, so
     single-repeat does not pin it) and play that track's MV
     fullscreen; no MV -> audio fallback via playNextVideo.
     At queue start/end advance reports null and the current MV
     keeps playing. */
  function skipVideo(direction) {
    if (!state.active || state.advancing) return;
    var skip = ctx.skipForVideo || (direction > 0 ? ctx.advanceForVideo : null);
    if (!skip) return;
    state.keepControlsHidden = false;
    state.advancing = 'wait';
    state.advanceLabel = direction < 0 ? '上一首' : '下一首';
    state.userPaused = false;
    if (video) { try { video.pause(); } catch (ignore) {} }
    showLoading('正在寻找' + state.advanceLabel + ' MV…');
    showControls(true);
    skip(direction, function (track) {
      if (!state.active) { if (track && ctx.resumeSong) ctx.resumeSong(0, true); return; }
      state.advancing = false;
      if (!track) {
        hideLoading();
        state.lastPlayTry = 0;
        showControls(true);
        tryPlay();
        paintPlayState();
        return;
      }
      if (trackKeyOf(track) === state.trackKey) {
        hideLoading();
        state.seekTo = 0;
        try { video.currentTime = 0; } catch (ignore) {}
        state.lastPlayTry = 0;
        showControls(true);
        tryPlay();
        paintPlayState();
        return;
      }
      playNextVideo(track);
    });
  }
  function videoEnded() {
    if (!state.active || state.advancing) return;
    /* Auto transition: hide controls and keep them hidden through
       the loading screen into the next MV until the user taps. */
    state.keepControlsHidden = true;
    showControls(false);
    var next = ctx.nextTrack ? ctx.nextTrack() : null;
    if (next && trackKeyOf(next) === state.trackKey) {
      /* 单曲循环 / single-track loop: replay this MV. */
      state.userPaused = false;
      state.seekTo = 0;
      try { video.currentTime = 0; } catch (ignore) {}
      state.lastPlayTry = 0;
      tryPlay();
      paintPlayState();
      return;
    }
    if (!ctx.advanceForVideo) { stopVideo(); ctx.toast('MV 播放完毕，歌曲继续播放'); return; }
    state.advancing = 'wait';
    state.advanceLabel = '下一首';
    state.userPaused = false;
    showLoading('正在寻找下一首 MV…');
    showControls(true);
    ctx.advanceForVideo(function (track) {
      if (!state.active) { if (track && ctx.resumeSong) ctx.resumeSong(0, true); return; }
      state.advancing = false;
      if (!track) { stopVideo(); ctx.toast('已到歌单末尾'); return; }
      if (trackKeyOf(track) === state.trackKey) {
        /* Pagination landed back on the same track (repeat). */
        hideLoading();
        state.seekTo = 0;
        try { video.currentTime = 0; } catch (ignore) {}
        state.lastPlayTry = 0;
        tryPlay();
        return;
      }
      playNextVideo(track);
    });
  }
  function syncNow() {
    if (!state.active || !video) return;
    var track = ctx.selected();
    var key = track ? track.id + '|' + track.title + '|' + track.artist : '';
    if (!track || key !== state.trackKey) { stopVideo(); state.trackKey = key; state.status = 'idle'; state.result = null; return; }
    // Player re-renders rewrite app.innerHTML and wipe the overlay node;
    // re-attach or the video vanishes/pauses mid-playback.
    if (overlay.parentNode !== ctx.app) { ensureAttached(); tryPlay(); }
    if (state.tvMode) { fitStage(); paintTvLabel(); }
    paintProgress();
    if (!overlay.querySelector('.cm-bili-loading').hidden)
      overlay.querySelector('.cm-bili-loading-text b').textContent = loadingLyric(track);
    if (state.userPaused) { state.lastProgressAt = Date.now(); paintPlayState(); return; }
    if (video.paused) {
      // A reload/switch can land paused (play() swallowed by the
      // throttle or interrupted by the seek); keep retrying instead
      // of sitting at 加载中 forever. Stall-recover if the new
      // stream never reaches a frame.
      if (video.readyState >= 2) { state.started = true; hideLoading(); tryPlay(); }
      else if (!state.pendingHit && overlay.querySelector('.cm-bili-loading').hidden && !state.recovering && Date.now() - state.lastProgressAt > 15000) {
        state.lastProgressAt = Date.now(); recoverVideo('stall');
      }
      paintPlayState(); return;
    }
    if (Math.abs((video.currentTime || 0) - state.lastVideoTime) > 0.05) {
      state.lastVideoTime = video.currentTime || 0;
      state.lastProgressAt = Date.now();
      if (video.readyState >= 3) state.retries = 0;
    } else if (state.started && !state.recovering && Date.now() - state.lastProgressAt > 7000) {
      state.lastProgressAt = Date.now();
      recoverVideo('stall');
    }
  }
  window.HVBiliMV = {
    init: function (options) {
      ctx = options;
      buildMenu();
      buildOverlay();
      ctx.app.addEventListener('click', function (e) {
        var title = e.target.closest && e.target.closest('.cm-lyrics-heading,.cm-meta');
        if (title && ctx.selected()) {
          title.classList.add('cm-title-tapped');
          setTimeout(function () { title.classList.remove('cm-title-tapped'); }, 220);
          if (menuOpen()) hideMenu(); else showMenu(title);
          return;
        }
        if (menuOpen() && !e.target.closest('.cm-title-menu,.cm-video-menu')) hideMenu();
      });
    },
    back: function () {
      if (videoMenuOpen()) { videoMenuEl.hidden = true; paintItem(); return true; }
      if (menuOpen()) { hideMenu(); return true; }
      if (state.active) {
        var list = overlay && overlay.querySelector('.cm-bili-list');
        if (list && !list.hidden) { list.hidden = true; showControls(true, true); return true; }
        stopVideo(); return true;
      }
      return false;
    },
    preload: preload,
    /* v283: Muse music.play_mv - enter fullscreen MV for selected track. */
    play: function () { if (!ctx || !ctx.selected()) return false; enterVideo(); return true; },
    isActive: function () { return !!state.active; },
    /* v313: swipe-home from TV/fullscreen MV -- same as the stop
       button: close video, resume song audio at video position. */
    close: function () { if (state.active) stopVideo(); },
    _enterVideo: enterVideo, _videoEnded: videoEnded, _skipVideo: skipVideo, _showControls: showControls,
    _state: state, _md5: md5, _pickBest: pickBest, _parseDuration: parseDuration, _cleanTitle: cleanTitle, _scoreList: scoreList
  };
})();
