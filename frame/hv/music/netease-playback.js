/* One NetEase player. When NetEase gives no full address (VIP trial / no
   copyright) an optional LX （洛雪） fallback resolves the same track; only
   when that also fails does playback stop and wait for an explicit retry. ES5. */
(function(root){'use strict';
function Playback(audio,options){
  var track=null,seq=0,wanted=false,busy=false,abort=null,timer=0,resumeAt=0,good=false,closed=false,source='',triedFallback=false;
  var timeout=options.timeout||12000,setTimer=options.setTimeout||setTimeout,clearTimer=options.clearTimeout||clearTimeout;
  function emit(error){options.change({playing:wanted&&!audio.paused,loading:busy,error:error||'',source:source});}
  function clearWatch(){if(timer){clearTimer(timer);timer=0;}}
  function cancel(){++seq;clearWatch();if(abort){abort.abort();abort=null;}busy=false;}
  function current(n){return !closed&&n===seq&&wanted&&!!track;}
  function remember(){if(good&&isFinite(audio.currentTime))resumeAt=Math.max(0,audio.currentTime);}
  function fail(message){remember();cancel();wanted=false;audio.pause();audio.removeAttribute('src');audio.load();good=false;emit(message||'音乐暂时无法播放，轻点播放可重试');}
  function watch(n){if(timer||!current(n)||audio.paused&&!busy)return;var at=audio.currentTime;
    timer=setTimer(function(){timer=0;if(!current(n))return;if(audio.currentTime>at+.1){watch(n);return;}fail('播放响应超时，轻点播放可重试');},timeout);
  }
  function rejected(e,n){if(!current(n)||e&&e.name==='AbortError')return;fail(e&&e.name==='NotAllowedError'?'轻点播放继续':'音乐音频暂时无法播放，轻点播放可重试');}
  function start(n){if(!current(n))return;var promise;busy=true;emit();try{promise=audio.play();}catch(e){rejected(e,n);return;}
    Promise.resolve(promise).then(function(){if(current(n)){busy=false;emit();watch(n);}},function(e){rejected(e,n);});
  }
  function validUrl(d){return d&&d.available&&typeof d.url==='string'&&(d.source==='lx'?/^https?:\/\/[a-z0-9.-]+(?::\d+)?\//i.test(d.url):/^https:\/\/[a-z0-9.-]+\.music\.126\.net\//i.test(d.url));}
  function accept(d,n){abort=null;clearWatch();source=d.source_name||(d.source==='lx'?'洛雪':'网易云');good=false;audio.src=d.url;start(n);watch(n);}
  function fallback(n,requestedTrack,reason){
    if(!options.fallback||triedFallback){fail(reason||'音乐暂未提供完整播放地址，轻点播放可重试');return;}
    triedFallback=true;busy=true;source='洛雪解析中…';emit();
    clearWatch();timer=setTimer(function(){timer=0;if(current(n))fail('洛雪解析超时，轻点播放可重试');},75000);
    Promise.resolve().then(function(){return options.fallback(requestedTrack);}).then(function(d){
      if(!current(n))return;
      if(!validUrl(d)){fail(reason||'网易云与洛雪都未提供完整播放地址，轻点播放可重试');return;}
      accept(d,n);
    },function(){if(current(n))fail(reason||'网易云与洛雪都未提供完整播放地址，轻点播放可重试');});
  }
  function request(){var n=seq,requestedTrack=track;busy=true;triedFallback=false;source='';emit();abort=typeof AbortController!=='undefined'?new AbortController():null;
    var signal=abort?abort.signal:undefined;timer=setTimer(function(){timer=0;if(current(n))fallback(n,requestedTrack,'音乐播放地址请求超时，轻点播放可重试');},10000);
    Promise.resolve().then(function(){if(!current(n))return null;return options.primary(requestedTrack,signal);}).then(function(d){
      if(!current(n))return;
      if(!validUrl(d)){fallback(n,requestedTrack,d&&d.reason);return;}
      accept(d,n);
    },function(e){if(current(n)&&!(e&&e.name==='AbortError'))fallback(n,requestedTrack,'暂时无法取得音乐播放地址，轻点播放可重试');});
  }
  function select(t){cancel();wanted=false;track=t;resumeAt=0;good=false;source='';triedFallback=false;audio.pause();audio.removeAttribute('src');audio.load();emit();}
  function play(t){if(closed)return;if(!track||!t||String(track.id)!==String(t.id))select(t);if(!track||wanted&&busy)return;
    cancel();wanted=true;if(audio.getAttribute('src')&&!audio.error){start(seq);return;}audio.removeAttribute('src');audio.load();request();
  }
  function pause(){remember();cancel();wanted=false;audio.pause();emit();}
  function metadata(){if(!wanted||!track||resumeAt<=0)return;var duration=audio.duration;if(isFinite(duration)&&duration>0)resumeAt=Math.min(resumeAt,Math.max(0,duration-.1));try{audio.currentTime=resumeAt;}catch(ignore){}}
  function playing(){if(!wanted)return;busy=false;good=true;if(options.onPlaying)options.onPlaying(track);emit();watch(seq);}
  function error(){if(!audio.getAttribute('src')||!audio.error||audio.error.code===1||!wanted)return;
    if(!good&&options.fallback&&!triedFallback){var n=seq,requestedTrack=track;audio.pause();audio.removeAttribute('src');audio.load();fallback(n,requestedTrack,'音乐音频不可播，轻点播放可重试');return;}
    fail('音乐音频不可播，轻点播放可重试');}
  function waiting(){if(wanted)watch(seq);}
  function nativePause(){if(wanted&&!busy&&audio.paused)pause();}
  function ended(){remember();wanted=false;cancel();emit();}
  var events={loadedmetadata:metadata,playing:playing,error:error,waiting:waiting,stalled:waiting,pause:nativePause,ended:ended};
  Object.keys(events).forEach(function(k){audio.addEventListener(k,events[k]);});
  this.select=select;this.play=play;this.pause=pause;this.waiting=function(){return wanted&&busy;};
  /* External seek (MV exit): remember it too, so a fallback reload's
     loadedmetadata lands here instead of the pre-MV position. */
  this.seek=function(t){if(!isFinite(t)||t<0)return;resumeAt=t;try{audio.currentTime=t;}catch(ignore){}};
  this.stop=function(){pause();track=null;resumeAt=0;good=false;audio.removeAttribute('src');audio.load();};
  this.dispose=function(){this.stop();closed=true;Object.keys(events).forEach(function(k){audio.removeEventListener(k,events[k]);});};
}
root.HVNetEasePlayback=Playback;if(typeof module!=='undefined'&&module.exports)module.exports=Playback;
})(typeof window!=='undefined'?window:globalThis);
