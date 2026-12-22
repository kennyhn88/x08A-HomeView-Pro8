/* LX （洛雪） fallback: when NetEase gives no full play URL (VIP trial /
   no copyright), resolve the same track through an LX source script.
   Bundled default is 星海音乐源 v3.2.22 (author 万去了了 / 科学大魔王,
   same script Kenny's MeiloX bundles); a custom .js source can replace it.
   The script runs in this page with a minimal lx host shim; its network
   calls go through the native /api/frame/lx/request proxy (HTTPS public
   hosts only), so WebView CORS does not apply. ES5 host code; the source
   script itself may use modern syntax and simply fails closed on very old
   WebViews. */
(function (root) {
  'use strict';
  var ENABLED_KEY = 'homeview:lx-fallback:v1', SOURCE_KEY = 'homeview:lx-source:v1';
  var PLATFORM_NAMES = { wy: '网易云', kw: '酷我', kg: '酷狗', tx: 'QQ音乐', mg: '咪咕' };
  var QUALITIES = ['320k', '128k'];
  var state = { loading: null, handler: null, sources: null, name: '', error: '' };

  function store(key, value) {
    try {
      if (value === undefined) return root.localStorage.getItem(key);
      if (value === null) root.localStorage.removeItem(key);
      else root.localStorage.setItem(key, value);
    } catch (ignore) { return null; }
  }
  function enabled() { return true; }
  function setEnabled(on) { store(ENABLED_KEY, on ? '1' : '0'); }
  function custom() {
    try { var raw = store(SOURCE_KEY); return raw ? JSON.parse(raw) : null; } catch (ignore) { return null; }
  }
  function sourceName() {
    var c = custom();
    return c && c.name ? c.name : '星海音乐源';
  }

  function proxyRequest(url, options, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    options = options || {};
    var body = options.body, headers = {}, key;
    if (options.headers) for (key in options.headers) headers[key] = options.headers[key];
    if (options.form) {
      var pairs = [];
      for (key in options.form) pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(options.form[key]));
      body = pairs.join('&');
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else if (body && typeof body === 'object') {
      body = JSON.stringify(body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    var aborted = false;
    root.HV.post('/api/frame/lx/request', {
      url: String(url), method: String(options.method || 'GET').toUpperCase(),
      headers: headers, body: body == null ? null : String(body),
      timeout: options.timeout || 10000
    }).then(function (d) {
      if (aborted) return;
      var payload = d.body;
      if (typeof payload === 'string' && /^\s*(?:\{|\[)/.test(payload)) {
        try { payload = JSON.parse(payload.replace(/^﻿/, '')); } catch (ignore) {}
      }
      callback(null, { statusCode: d.status, statusMessage: '', headers: d.headers || {}, body: payload }, payload);
    }, function (e) { if (!aborted) callback(e instanceof Error ? e : new Error('洛雪请求失败'), null, null); });
    var abort = function () { aborted = true; };
    abort.abort = abort;
    return abort;
  }

  var bufferShim = {
    from: function (value, encoding) {
      if (typeof value === 'string') {
        if (encoding === 'base64') {
          var bin = atob(value), bytes = new Uint8Array(bin.length), i;
          for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return bytes;
        }
        return new TextEncoder().encode(value);
      }
      return new Uint8Array(value);
    },
    bufToString: function (bytes, encoding) {
      var view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (encoding === 'base64') {
        var bin = '', i;
        for (i = 0; i < view.length; i += 8192) bin += String.fromCharCode.apply(null, view.subarray(i, i + 8192));
        return btoa(bin);
      }
      if (encoding === 'hex') {
        var hex = '';
        for (var j = 0; j < view.length; j++) hex += ('0' + view[j].toString(16)).slice(-2);
        return hex;
      }
      return new TextDecoder().decode(view);
    }
  };

  function tag(text, key) {
    var m = text.match(new RegExp('^\\s*\\*?\\s*@' + key + '\\s+([^\\r\\n]+)', 'm'));
    return m ? m[1].trim().slice(0, 64) : '';
  }

  function loadScript(text, name) {
    return new Promise(function (resolve, reject) {
      var handler = null, sources = null, settled = false;
      var timer = setTimeout(function () { finish(new Error('洛雪源初始化超时')); }, 8000);
      function finish(error) {
        if (settled) return;
        if (!error && !(handler && sources)) return;
        settled = true; clearTimeout(timer);
        if (error) { state.error = error.message; reject(error); return; }
        state.handler = handler; state.sources = sources; state.name = name; state.error = '';
        resolve(name);
      }
      var lx = {
        env: 'mobile', version: '2.0.0',
        EVENT_NAMES: { inited: 'inited', request: 'request', updateAlert: 'updateAlert' },
        currentScriptInfo: { name: name, author: tag(text, 'author'), version: tag(text, 'version'), rawScript: text },
        on: function (event, callback) {
          if (event !== 'request' || typeof callback !== 'function') throw new Error('不支持的洛雪事件');
          handler = callback; finish(null);
        },
        send: function (event, payload) {
          if (event === 'updateAlert') return;
          if (event !== 'inited') throw new Error('洛雪初始化无效');
          sources = (payload && payload.sources) || {};
          finish(null);
        },
        request: proxyRequest,
        utils: {
          buffer: bufferShim,
          crypto: {
            md5: function () { throw new Error('此洛雪源需要 md5，当前宿主不支持'); },
            aesEncrypt: function () { throw new Error('此洛雪源需要 AES，当前宿主不支持'); },
            rsaEncrypt: function () { throw new Error('此洛雪源需要 RSA，当前宿主不支持'); },
            randomBytes: function (n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
          }
        }
      };
      try {
        Object.defineProperty(root, 'lx', { value: lx, configurable: true, writable: true });
        new Function(text).call(root);
      } catch (e) { finish(e instanceof Error ? e : new Error(String(e))); }
    });
  }

  function ensureLoaded() {
    if (state.handler) return Promise.resolve(state.name);
    if (state.loading) return state.loading;
    var c = custom();
    var textPromise = c && c.text ? Promise.resolve(c.text)
      : fetch('lx-xinghai-source.js?v=205').then(function (r) {
          if (!r.ok) throw new Error('内置洛雪源载入失败');
          return r.text();
        });
    state.loading = textPromise.then(function (text) {
      return loadScript(text, c && c.name ? c.name : '星海音乐源');
    }).then(function (name) { state.loading = null; return name; },
      function (e) { state.loading = null; throw e; });
    return state.loading;
  }

  function musicUrl(platform, musicInfo, quality) {
    /* Source scripts chain several backends with their own retries; cap
       each attempt so a hanging backend cannot stall playback for minutes. */
    var attempt = Promise.resolve().then(function () {
      return state.handler({ source: platform, action: 'musicUrl', info: { musicInfo: musicInfo, type: quality } });
    });
    var capped = Promise.race([attempt, new Promise(function (resolve, reject) {
      setTimeout(function () { reject(new Error('洛雪解析超时')); }, 12000);
    })]);
    return capped.then(function (url) {
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error('洛雪未返回播放地址');
      return {
        available: true, url: url,
        source: 'lx', source_name: '洛雪·' + (PLATFORM_NAMES[platform] || platform),
        platform: platform, quality: quality
      };
    });
  }

  function tryQualities(platform, musicInfo) {
    var index = 0, lastError = null;
    function next() {
      if (index >= QUALITIES.length) return Promise.reject(lastError || new Error('洛雪解析失败'));
      var quality = QUALITIES[index++];
      var declared = state.sources && state.sources[platform];
      if (declared && declared.qualitys && declared.qualitys.indexOf(quality) < 0) return next();
      return musicUrl(platform, musicInfo, quality).catch(function (e) { lastError = e; return next(); });
    }
    return next();
  }

  function normalize(text) {
    return String(text || '').toLowerCase()
      .replace(/&nbsp;/g, ' ')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/feat\.?.*$/i, '')
      .replace(/[\s\-_·・,，.。!！?？'"“”‘’/\\|]+/g, '');
  }

  function kuwoSearch(track) {
    var keyword = track.title + ' ' + (track.artist || '');
    var url = 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(keyword) +
      '&ft=music&itemset=web_2013&client=kt&pn=0&rn=10&rformat=json&encoding=utf8';
    return new Promise(function (resolve, reject) {
      proxyRequest(url, { headers: { Referer: 'https://www.kuwo.cn/' }, timeout: 8000 }, function (error, response) {
        if (error) { reject(error); return; }
        resolve(typeof response.body === 'string' ? response.body : JSON.stringify(response.body));
      });
    }).then(function (text) {
      var names = [], artists = [], rids = [], durations = [], m;
      var reName = /'NAME':'([^']*)'/g, reArtist = /'ARTIST':'([^']*)'/g,
          reRid = /'MUSICRID':'MUSIC_(\d+)'/g, reDuration = /'DURATION':'(\d+)'/g;
      while ((m = reName.exec(text))) names.push(m[1]);
      while ((m = reArtist.exec(text))) artists.push(m[1]);
      while ((m = reRid.exec(text))) rids.push(m[1]);
      while ((m = reDuration.exec(text))) durations.push(+m[1]);
      var wantName = normalize(track.title), wantArtist = normalize(track.artist);
      var best = null, bestScore = 0;
      for (var i = 0; i < rids.length; i++) {
        var name = normalize(names[i]), artist = normalize(artists[i]), score = 0;
        if (name && name === wantName) score += 3;
        else if (name && wantName && (name.indexOf(wantName) >= 0 || wantName.indexOf(name) >= 0)) score += 2;
        if (artist && wantArtist && (artist === wantArtist || artist.indexOf(wantArtist) >= 0 || wantArtist.indexOf(artist) >= 0)) score += 2;
        if (track.duration && durations[i] && Math.abs(durations[i] - track.duration) <= 3) score += 1;
        if (score > bestScore) { bestScore = score; best = { rid: rids[i], name: names[i], artist: artists[i], duration: durations[i] }; }
      }
      if (!best || bestScore < 4) throw new Error('酷我未匹配到同一首歌');
      return best;
    });
  }

  function interval(duration) {
    if (!duration) return '';
    var m = Math.floor(duration / 60), s = Math.floor(duration % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* Resolve a NetEase track through LX: same-id wy first, then a
     name+singer matched Kuwo track. Resolves null when nothing works. */
  function resolve(track, force) {
    if ((!enabled() && !force) || !track || !track.id) return Promise.resolve(null);
    return ensureLoaded().then(function () {
      var wyInfo = {
        songmid: String(track.id), id: String(track.id), name: track.title || '',
        singer: track.artist || '', albumName: track.album || '', interval: interval(track.duration)
      };
      return tryQualities('wy', wyInfo).catch(function () {
        return kuwoSearch(track).then(function (match) {
          return tryQualities('kw', {
            songmid: match.rid, id: match.rid, name: track.title || match.name,
            singer: track.artist || match.artist, albumName: track.album || '',
            interval: interval(match.duration || track.duration)
          });
        });
      });
    }).then(function (result) { return result; }, function () { return null; });
  }

  function importSource(text) {
    if (!text || text.length > 512 * 1024) return Promise.reject(new Error('洛雪源文件过大或为空'));
    var name = tag(text, 'name') || '自定义洛雪源';
    state.handler = null; state.sources = null; state.loading = null;
    return loadScript(text, name).then(function () {
      store(SOURCE_KEY, JSON.stringify({ name: name, text: text }));
      return name;
    }, function (e) {
      state.handler = null; state.sources = null;
      throw new Error('洛雪源载入失败：' + e.message);
    });
  }

  function resetSource() {
    store(SOURCE_KEY, null);
    state.handler = null; state.sources = null; state.loading = null; state.name = '';
  }

  root.HVLxFallback = {
    enabled: enabled, setEnabled: setEnabled, resolve: resolve,
    sourceName: sourceName, importSource: importSource, resetSource: resetSource,
    hasCustom: function () { return !!custom(); }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HVLxFallback;
})(typeof window !== 'undefined' ? window : globalThis);
