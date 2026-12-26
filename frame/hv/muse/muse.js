(function(){
'use strict';
var stateEl=document.getElementById('muse-state'),captionEl=document.getElementById('muse-caption'),
pairEl=document.getElementById('muse-pair-state'),micEl=document.getElementById('muse-mic-state'),
orb=document.getElementById('muse-orb'),talk=document.getElementById('muse-talk'),
tokenInput=document.getElementById('muse-token'),note=document.getElementById('muse-note'),
saveBtn=document.getElementById('muse-save'),tokenEl=document.getElementById('muse-token-state');
var paired=false,listening=false,pendingPair=false,askedPerm=false,noteUntil=0,last={};
function say(msg,holdMs){note.textContent=msg;noteUntil=Date.now()+(holdMs||9000);}
function render(d){
  if(!d||d.ok===false)return;
  last=d;
  paired=!!d.tokenSaved;
  if(d.paired)pairEl.textContent='已配对'+(d.linkConnected?' · 已连接':'');
  else if(d.pairingWindowOpen)pairEl.textContent='配对中 '+(d.bleName||'')+'（剩 '+(d.pairingRemainingSec||0)+' 秒）';
  else pairEl.textContent=paired?'已保存 token，未配对':'未配对';
  if(tokenEl)tokenEl.textContent=!d.tokenSaved?'未保存':
    (!d.tokenValid?'格式不对 '+(d.tokenMasked||''):
    (d.hasSdkToken?'已写入引擎 '+(d.engineTokenMasked||d.tokenMasked||''):
    '已保存，未写入引擎 '+(d.tokenMasked||'')));
  micEl.textContent=(d.micGranted?'麦克风已授权':'麦克风未授权')+' · '+(d.btGranted?'蓝牙已授权':'蓝牙未授权');
  if(!listening){
    stateEl.textContent=d.paired?'待机中':(d.pairingWindowOpen?'等待配对…':'尚未配对');
    captionEl.textContent=d.paired?(d.wakeSupported===false?'点按开始对话（此设备不支持 Hey Muse 唤醒）':'说「Hey Muse」，或点按开始对话'):
      (d.pairingWindowOpen?'去 Muse 应用 Add Device 里选 '+(d.bleName||'MuseGadget…'):
      '先在右侧填入 SDK token 完成配对');
  }
  if(d.transcript)captionEl.textContent=d.transcript;
  if(Date.now()>noteUntil){
    if(d.lastCrash)note.textContent='上次闪退原因：'+d.lastCrash.split('\n').slice(0,3).join(' ');
    else if(d.errorMessage)note.textContent=d.errorMessage;
    else if(d.engineError)note.textContent=d.engineError;
    else if(d.note)note.textContent=d.note;
    else if(d.pairingStatusText&&!d.pairingWindowOpen&&paired&&!d.paired)note.textContent=d.pairingStatusText;
  }
  // Permissions just granted while a pairing is owed: start it automatically.
  if(pendingPair&&d.btGranted&&paired&&!d.paired&&!d.pairingWindowOpen){
    pendingPair=false;
    say('权限已允许，正在打开配对窗口…');
    post({action:'pairing-start'}).then(function(r){render(r);if(r&&r.note)say(r.note,15000);})
    .catch(function(e){say('打开配对失败：'+e.message,15000);});
  }
}
function load(){
  fetch('/api/hv/muse',{credentials:'same-origin'}).then(function(r){return r.json();}).then(render)
  .catch(function(){if(Date.now()>noteUntil)note.textContent='本地服务未连接，界面预览模式。';});
}
function post(body){
  return fetch('/api/hv/muse',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    .then(function(r){return r.json().then(function(d){
      if(!r.ok||!d||d.ok===false)throw new Error((d&&d.error)||('本地服务返回 '+r.status));
      return d;});});
}
function askPermissions(){
  if(askedPerm)return;askedPerm=true;
  location.href='pro8://muse-permissions';
}
saveBtn.onclick=function(){
  var t=tokenInput.value.replace(/\s+/g,'');
  if(!/^mgst_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(t)){
    say('Token 格式不对：应以 mgst_ 开头共 48 个字符，你粘贴的是 '+t.length+' 个字符。请重新生成并完整复制。',20000);return;}
  saveBtn.disabled=true;say('正在保存并打开配对窗口…');
  post({action:'save-token',token:t}).then(function(d){
    tokenInput.value='';render(d);
    if(d.note)say(d.note,20000);
    if(!d.btGranted||!d.micGranted){pendingPair=true;askPermissions();}
  }).catch(function(e){say('保存失败：'+e.message,20000);})
  .then(function(){saveBtn.disabled=false;});
};
document.getElementById('muse-clear').onclick=function(){
  say('正在清除…');
  post({action:'clear-token'}).then(function(d){render(d);say('已清除 token。');})
  .catch(function(e){say('清除失败：'+e.message,15000);});
};
talk.onclick=function(){
  if(!last.paired){say('还没配对成功，先完成右侧配对再开始对话。',12000);return;}
  if(!last.micGranted){pendingPair=false;askPermissions();say('请先允许麦克风权限，允许后再点一次。',15000);return;}
  listening=!listening;
  orb.className='muse-orb'+(listening?' listening':'');
  talk.textContent=listening?'结束对话':'点按说话';
  stateEl.textContent=listening?'正在聆听…':'待机中';
  captionEl.textContent=listening?'我在听，说吧':'说「Hey Muse」，或点按开始对话';
  say(listening?'正在接通语音…':'正在结束…');
  post({action:listening?'talk-start':'talk-stop'}).then(function(d){render(d);if(d.note)say(d.note,12000);})
  .catch(function(e){
    say('对话失败：'+e.message,20000);
    listening=false;orb.className='muse-orb';talk.textContent='点按说话';
  });
};
/* v344 (Kenny): back must reach the desktop home page. The page lives
   in the desktop host iframe; a plain href relies on the host click
   interceptor, so go through HVDesktopHost.home() explicitly and only
   fall back to a top-level navigation when there is no host. */
var back=document.querySelector('.muse-back');
if(back)back.onclick=function(e){
  e.preventDefault();
  if(listening){listening=false;post({action:'talk-stop'}).catch(function(){});}
  var host=null;
  try{host=window.HVDesktopHost||(window.parent!==window&&window.parent.HVDesktopHost);}catch(ignore){}
  if(host&&host.home){host.home();return;}
  location.href='/frame/hv/';
};
load();setInterval(load,2000);
post({action:'engine-start'}).then(function(d){
  render(d);
  if(d.note)say(d.note,20000);
  if(d.tokenSaved&&!d.paired&&(!d.btGranted||!d.micGranted)){pendingPair=true;askPermissions();}
}).catch(function(e){say('引擎启动失败：'+e.message,20000);});
})();
