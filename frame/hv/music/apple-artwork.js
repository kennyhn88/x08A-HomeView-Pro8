/* Apple Music artwork for the playing NetEase track: motion artwork
（动态封面， editorialVideo HLS) when the album has it, otherwise
Apple's static cover; any failure keeps the NetEase cover. Same
approach as Coda/MeiloX: anonymous web token scraped from
music.apple.com at runtime, catalog search (region CN), strict
title+artist+duration match, then song fetch with
extend=editorialVideo. Requests go through the native
/api/frame/lx/request HTTPS proxy so WebView CORS does not apply.
Results cached per track in localStorage (30 days; negative 7). ES5. */
(function (root) {
'use strict';
var ENABLED_KEY = 'homeview:apple-artwork:v1';
var CACHE_KEY = 'homeview:apple-artwork-cache:v1';
var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
var token = '', tokenPromise = null, inflight = {};
var diag = {state:'idle'};
function setDiag(patch){for(var k in patch)diag[k]=patch[k];diag.at=new Date().toISOString();if(root.HVAppleDiag)root.HVAppleDiag(diag);}

function store(key, value) {
try {
if (value === undefined) return root.localStorage.getItem(key);
if (value === null) root.localStorage.removeItem(key);
else root.localStorage.setItem(key, value);
} catch (ignore) { return null;}
}
function enabled() { return store(ENABLED_KEY)!== '0';}
function setEnabled(on) { store(ENABLED_KEY, on? '1': '0');}

function proxy(url, headers, step) {
var host = String(url).split('/')[2] || '';
return root.HV.post('/api/frame/lx/request', {
url: url, method: 'GET', headers: headers || {}, body: null, timeout: 15000
}).then(function (d) {
setDiag({step: step || '', stepHost: host, stepStatus: d && d.status,
stepBytes: d && d.body ? String(d.body).length : 0});
return d;
}, function (e) {
setDiag({step: (step || '') + '-failed', stepHost: host,
error: String(e && e.message || e)});
throw e;
});
}
function extractToken(text) {
var m = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.exec(String(text || ''));
return m? m[0]: '';
}
function fetchToken() {
if (token) return Promise.resolve(token);
if (tokenPromise) return tokenPromise;
tokenPromise = proxy('https://music.apple.com/', {
'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*',
'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7'
}, 'token-page').then(function (d) {
var found = extractToken(d.body);
if (found) return found;
var scripts = [], re = /src="([^"]*?\/assets\/[^"]*?\.js)"/g, m;
while ((m = re.exec(String(d.body || ''))) && scripts.length < 2) {
var u = m[1];
if (u.indexOf('//') === 0) u = 'https:' + u;
else if (u.charAt(0) === '/') u = 'https://music.apple.com' + u;
else if (u.indexOf('http')!== 0) u = 'https://music.apple.com/' + u;
scripts.push(u);
}
var chain = Promise.resolve('');
scripts.forEach(function (u) {
chain = chain.then(function (got) {
return got || proxy(u, { 'User-Agent': UA}, 'token-js').then(function (r) {
return extractToken(r.body);
}, function () { return '';});
});
});
return chain;
}).then(function (found) {
tokenPromise = null;
if (!found) throw new Error('Apple Music token unavailable');
token = found;
return token;
}, function (e) { tokenPromise = null; throw e;});
return tokenPromise;
}
function api(host, path, params) {
var qs = [], k;
for (k in params) qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
var url = 'https://' + host + '/' + path + '?' + qs.join('&');
function attempt() {
return fetchToken().then(function (tok) {
return proxy(url, {
'Authorization': 'Bearer ' + tok, 'Accept': 'application/json',
'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
'Origin': 'https://music.apple.com',
'Referer': 'https://music.apple.com/', 'User-Agent': UA
}, path.indexOf('search') >= 0 ? 'search' : 'album');
});
}
return attempt().then(function (d) {
if (d.status === 401 || d.status === 403) { token = ''; return attempt();}
return d;
}).then(function (d) {
if (d.status < 200 || d.status >= 300) throw new Error('Apple Music HTTP ' + d.status);
var body = d.body;
if (typeof body === 'string') body = JSON.parse(body);
return body;
});
}

function norm(s) {
return String(s || '').toLowerCase()
.replace(/[\s　·・\-_~～!！?？.,，。:：;；'"“”‘’()（）\[\]]/g, '');
}
function stripped(s) {
return String(s || '').replace(/[（(\[]*[）)\]】]/g, '');
}
var MARKERS = ['live', 'remix', '伴奏', 'dj', 'cover', '翻唱', 'instrumental', 'karaoke', '现场', '纯音乐'];
function markerSet(title) {
var n = norm(title), out = [];
MARKERS.forEach(function (m) { if (n.indexOf(m) >= 0) out.push(m);});
return out.join(',');
}
function artworkURL(art, size) {
if (!art ||!art.url) return '';
return String(art.url).replace('{w}', size).replace('{h}', size);
}
function validMotion(url) {
return /^https:\/\/([a-z0-9-]+\.)*(mzstatic\.com|itunes\.apple\.com)\//i.test(url || '') &&
/\.m3u8(\?|$)/i.test(url || '');
}
function editorial(attrs) {
var ev = attrs && attrs.editorialVideo;
if (!ev) return null;
var names = ['motionDetailSquare', 'motionSquareVideo1x1',
'motionDetailTall', 'motionTallVideo3x4', 'motionDetail'];
for (var i = 0; i < names.length; i++) {
var entry = ev[names[i]];
if (entry && validMotion(entry.video)) {
return { motion: entry.video, poster: artworkURL(entry.previewFrame, 1200), variant: names[i]};
}
}
return null;
}
function bestCandidate(track, rows) {
var lead = norm(String(track.artistName || track.artist || '').split(/[/、,，&]/)[0]);
if (!lead) return null;
var best = null, bestScore = -1;
(rows || []).slice(0, 10).forEach(function (row) {
var a = row.attributes || {};
var exact = norm(a.name) === norm(track.title);
var strip = norm(stripped(a.name)) === norm(stripped(track.title)) && norm(stripped(track.title));
if (!exact &&!strip) return;
if (markerSet(track.title)!== markerSet(a.name)) return;
var offered = String(a.artistName || '').split(/[/、,，&;；]/).map(norm);
if (offered.indexOf(lead) < 0) return;
var score = exact? 120: 100;
var durMS = (track.duration || 0) * 1000;
if (durMS > 0 && a.durationInMillis) {
var diff = Math.abs(a.durationInMillis - durMS);
if (diff > 8000) return;
score += 20 - Math.floor(diff / 250);
}
if (track.album && norm(a.albumName) === norm(track.album)) score += 15;
if (score > bestScore) { bestScore = score; best = row;}
});
return best;
}

function cache() {
try { return JSON.parse(store(CACHE_KEY) || '{}');} catch (ignore) { return {};}
}
function cachePut(id, value) {
var all = cache(), keys = Object.keys(all);
if (keys.length > 300) {
keys.sort(function (a, b) { return (all[a].at || 0) - (all[b].at || 0);});
keys.slice(0, keys.length - 300).forEach(function (k) { delete all[k];});
}
all[id] = value;
store(CACHE_KEY, JSON.stringify(all));
}

/* Resolves to {motion, poster, still} or null. Never rejects. */
function resolve(track) {
setDiag({state:'resolve',track:track?track.title+' / '+(track.artistName||track.artist||''):'',enabled:enabled(),album:'',editorial:'',motionHost:'',variant:'',cache:'',error:''});
if (!enabled() ||!track ||!track.title) {setDiag({state:'disabled-or-no-track'});return Promise.resolve(null);}
var id = String(track.id || (track.title + '|' + track.artist));
var hit = cache()[id];
if (hit) {
var age = Date.now() - (hit.at || 0);
var ttl = hit.none? 7 * 864e5: 30 * 864e5;
if (age < ttl) {setDiag({state:hit.none?'cache-none':'cache-hit',cache:'hit',album:hit.album||'',editorial:hit.motion?'yes':'no',motionHost:hit.motion?hit.motion.split('/')[2]:'',variant:hit.variant||''});return Promise.resolve(hit.none? null: hit);}
}
if (inflight[id]) return inflight[id];
var term = track.title + ' ' + String(track.artistName || track.artist || '').split(/[/、,，&]/)[0];
inflight[id] = api('amp-api.music.apple.com', 'v1/catalog/cn/search', {
term: term, types: 'songs', limit: '10', l: 'zh-CN'
}).then(function (r) {
var rows = r && r.results && r.results.songs && r.results.songs.data;
var row = bestCandidate(track, rows);
setDiag({candidates:(rows||[]).length,matched:row?(row.attributes.name+' / '+row.attributes.artistName):'none'});
if (!row) { cachePut(id, { none: 1, at: Date.now()}); setDiag({state:'no-match'}); return null;}
var still = artworkURL((row.attributes || {}).artwork, 1200);
return api('amp-api-edge.music.apple.com',
'v1/catalog/cn/songs/' + encodeURIComponent(row.id),
{ include: 'albums', extend: 'editorialVideo', l: 'zh-CN'}
).then(function (r2) {
var item = r2 && r2.data && r2.data[0];
var result = { still: still, at: Date.now()};
var motion = item && editorial(item.attributes);
var albums = item && item.relationships && item.relationships.albums &&
item.relationships.albums.data;
if (!motion && albums && albums[0]) motion = editorial(albums[0].attributes);
if (albums && albums[0]) {
var albumStill = artworkURL((albums[0].attributes || {}).artwork, 1200);
if (albumStill) result.still = albumStill;
}
result.album=(albums&&albums[0]&&albums[0].attributes.name)||(item&&item.attributes.albumName)||'';
if (motion) { result.motion = motion.motion; result.poster = motion.poster; result.variant = motion.variant;}
setDiag({state:motion?'motion-found':'still-only',album:result.album,editorial:motion?'yes':'no',motionHost:motion?motion.motion.split('/')[2]:'',variant:motion?motion.variant:''});
if (!result.still &&!result.motion) {
cachePut(id, { none: 1, at: Date.now()});
return null;
}
cachePut(id, result);
return result;
}, function (e) {
setDiag({state:'song-fetch-failed',error:String(e&&e.message||e)});
if (!still) return null;
var result = { still: still, at: Date.now()};
cachePut(id, result);
return result;
});
}).then(function (result) {
delete inflight[id];
return result;
}, function (e) {
delete inflight[id];setDiag({state:'search-failed',error:String(e&&e.message||e)});
return null; /* network failure: not proof of absence, no cache */
});
return inflight[id];
}

function clearCache(){store(CACHE_KEY,null);setDiag({state:'cache-cleared'});}
root.HVAppleArtwork = {
enabled: enabled, setEnabled: setEnabled, resolve: resolve,
diag: function(){return diag;}, clearCache: clearCache, note: setDiag
};
})(window);
