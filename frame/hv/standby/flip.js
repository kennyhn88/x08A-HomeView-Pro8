/* Flip clock face ported from GenTV (MIT) FlipClockStyle/Motion/Digits/Scene.
   Four styles, default morning. ES5. */
(function(){
'use strict';
var KEY='homeview:clock-flip:v1';
var STYLES=[['graphite','石墨'],['glacier','冰川'],['porcelain','白瓷'],['morning','晨光家居']];
var CFG={
 graphite:{cards:2,spacing:123,stroke:10,upper:'#f6f6f5',lower:'#e1e1e2',persp:510},
 glacier:{cards:2,spacing:116,stroke:0,upper:'#ffffff',lower:'#eff7ff',persp:510},
 porcelain:{cards:4,spacing:122,stroke:8,upper:'#282824',lower:'#1e1e1a',persp:510},
 morning:{cards:2,spacing:116,stroke:1.5,upper:'#4a4239',lower:'#51483e',persp:108}};
var GLYPHS=[
"M50 -2C82 -2 100 25 100 75S82 152 50 152 0 125 0 75 18 -2 50 -2Z M50 14C29 14 18 35 18 75S29 136 50 136 82 115 82 75 71 14 50 14Z",
"M14 28L52 0H70V150H52V20L14 48Z",
"M2 44C3 15 23 -2 51 -2C78 -2 97 15 97 39C97 58 87 69 68 89L24 133H99V150H1V137L56 79C73 61 79 53 79 40C79 25 67 14 50 14C32 14 20 26 20 44Z",
"M3 40C5 15 23 -2 51 -2C78 -2 96 14 96 37C96 54 86 67 68 72V73C89 76 101 89 101 109C101 134 79 152 50 152C20 152 0 135 -1 109H17C19 126 31 136 51 136C70 136 83 125 83 109C83 91 70 82 48 82H33V66H47C66 66 78 56 78 40C78 24 67 14 50 14C33 14 22 24 21 40Z",
"M63 0H87V100H106V116H87V150H69V116H-4V99Z M69 20L15 100H69Z",
"M9 0H93V16H24L20 62C27 53 39 49 53 49C80 49 100 70 100 99C100 130 79 152 49 152C21 152 2 135 0 110H18C21 126 32 136 49 136C68 136 82 121 82 100C82 79 69 65 50 65C36 65 26 71 19 81H2Z",
"M97 36H79C76 22 66 14 52 14C29 14 17 37 17 76H18C25 61 39 53 56 53C82 53 101 73 101 101C101 131 80 152 51 152C16 152 -1 126 -1 78C-1 26 19 -2 52 -2C77 -2 94 13 97 36Z M51 69C33 69 19 83 19 102S33 136 51 136C70 136 83 121 83 102S70 69 51 69Z",
"M0 0H100V16L37 150H17L81 17H0Z",
"M50 -2C77 -2 96 14 96 37C96 53 87 65 71 71V72C90 77 102 91 102 110C102 135 81 152 50 152S-2 135 -2 110C-2 91 10 77 29 72V71C13 65 4 53 4 37C4 14 23 -2 50 -2Z M50 13C33 13 22 23 22 39S33 65 50 65 78 55 78 39 67 13 50 13Z M50 80C30 80 16 91 16 108S30 137 50 137 84 125 84 108 70 80 50 80Z"];
function read(){var s='morning';try{var v=JSON.parse(localStorage.getItem(KEY)||'null');if(v&&CFG[v.style])s=v.style;}catch(e){}return s;}
function offset(value,i,spacing){var x=10+i*spacing;if(value.length!==2)return value.charAt(i)==='1'?x+5:x;if(value==='11')return x+(i===0?17:-6);if(value.charAt(0)==='1')return x+(i===0?1:-13);if(value.charAt(1)==='1')return x+(i===0?16:12);return x;}
function digitsSVG(value,cfg,upper){
 var w=value.length===2?120+cfg.spacing:120,paths='',i,n,tr;
 for(i=0;i<value.length;i++){n=+value.charAt(i);tr='translate('+offset(value,i,cfg.spacing)+' 10)'+(n===9?' rotate(180 50 75)':'');
  paths+='<path d="'+GLYPHS[n===9?6:n]+'" transform="'+tr+'" fill="'+(upper?cfg.upper:cfg.lower)+'" fill-rule="evenodd"'+(cfg.stroke?' stroke="'+(upper?cfg.upper:cfg.lower)+'" stroke-width="'+cfg.stroke+'" stroke-linejoin="round"':'')+'/>';}
 return '<svg viewBox="0 0 '+w+' 170" preserveAspectRatio="none" aria-hidden="true">'+paths+'</svg>';
}
function halfHTML(value,cfg,upper,leaf){
 return '<div class="fl-half '+(upper?'top':'bot')+' '+(leaf?'fl-leaf':'fl-static')+'" style="display:'+(leaf?'none':'block')+'"><div class="fl-plate"><div class="fl-digits">'+digitsSVG(value,cfg,upper)+'</div></div>'+(cfg===CFG.glacier?'<div class="fl-glass"></div>':'')+'<div class="fl-shade"></div></div>';
}
function values(t,cards){var h=HV.pad(t.h),m=HV.pad(t.mi);return cards===2?[h,m]:[h.charAt(0),h.charAt(1),m.charAt(0),m.charAt(1)];}
function angle(p){if(p<.54)return 90*Math.pow(p/.54,1.82);if(p<.90)return 180-90*Math.pow((.90-p)/.36,1.18);return 180-2.9*Math.sin((p-.9)*Math.PI*10)*(1-p)*10;}
function build(root,style,fixed,opening){
 var cfg=CFG[style];root.className+=(root.className?' ':'')+'flip-face flip-'+style;root.setAttribute('data-flip-style',style);
 var html='<div class="fl-stage">';
 if(style==='porcelain')html+='<div class="fl-shell"></div>';
 var t=HV.local(),vals=fixed||values(opening?HV.local(new Date(Date.now()-60000)):t,cfg.cards),i;
 for(i=0;i<cfg.cards;i++){
  html+='<div class="fl-card c'+i+'" data-card="'+i+'">'+halfHTML(vals[i],cfg,true,false)+halfHTML(vals[i],cfg,false,false)+halfHTML(vals[i],cfg,true,true)+halfHTML(vals[i],cfg,false,true)+'<div class="fl-seam"></div>';
  if(style==='graphite')html+='<div class="fl-hinge" style="left:calc(var(--u)*.52)"></div><div class="fl-hinge" style="right:calc(var(--u)*.52)"></div>';
  html+='</div>';
 }
 if(style==='morning')html+='<div class="fl-tabs" aria-hidden="true"></div>';
 if(style==='glacier'){html+='<div class="fl-dot" style="top:calc(var(--u)*27.77)"></div><div class="fl-dot" style="top:calc(var(--u)*34.5)"></div><div class="fl-date"></div>';}
 if(style==='porcelain'){html+='<div class="fl-dot" style="top:calc(var(--u)*24.885)"></div><div class="fl-dot" style="top:calc(var(--u)*30.625)"></div><div class="fl-ruler"></div>';}
 if(style==='graphite')html+='<div class="fl-dial"></div><div class="fl-date"></div>';
 html+='</div>';root.innerHTML=html;
 root._flip={style:style,cfg:cfg,vals:vals.slice(),fixed:!!fixed,anim:null,openingUntil:opening?Date.now()+220:0};
 if(opening&&!fixed){var target=values(t,cfg.cards);setTimeout(function(){if(!root._flip||!root.parentNode)return;var now=(window.performance&&performance.now)?performance.now():Date.now(),j;for(j=0;j<target.length;j++)if(target[j]!==root._flip.vals[j])flipCard(root,j,root._flip.vals[j],target[j],now+(target.length-1-j)*52);root._flip.vals=target;},220);}
 layout(root);paintExtras(root,t);if(window.requestAnimationFrame)requestAnimationFrame(function(){layout(root);});setTimeout(function(){layout(root);},60);setTimeout(function(){layout(root);},350);
 root.tick=function(){tick(root);};root.fast=true;
 return root;
}
function layout(root){
 var w=root.clientWidth||2000,h=root.clientHeight||1200,u=w/100;
 root.style.setProperty('--u',u+'px');
 if(root._flip&&root._flip.style==='morning'){
  /* photo 1672x941 cover; cards from FlipClockScene PHOTO_CARDS */
  var s=Math.max(w/1672,h/941),ox=(w-1672*s)/2,oy=(h-941*s)/2;
  var cards=[[361,379.7,708.5,137.2],[949,394.1,1315,141.7]],nodes=root.querySelectorAll('.fl-card'),i,c;
  for(i=0;i<nodes.length;i++){c=cards[i];nodes[i].style.left=(ox+c[0]*s)+'px';nodes[i].style.top=(oy+(c[1]-c[3])*s)+'px';nodes[i].style.width=((c[2]-c[0])*s)+'px';nodes[i].style.height=(c[3]*2*s)+'px';}
 }
}
function paintExtras(root,t){
 var st=root._flip.style,wd=['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][t.dow];
 var date=root.querySelector('.fl-date');
 if(date){
  if(st==='graphite')date.innerHTML=HV.esc(t.mo+'月'+t.d+'日')+'<b></b>'+HV.esc(wd);
  else date.innerHTML=HV.esc(t.mo+'月'+t.d+'日')+'<b>'+HV.esc(wd)+'</b>';
 }
 var dial=root.querySelector('.fl-dial');
 if(dial){var ticks='',i;for(i=0;i<60;i++){var minor=i%5!==0;ticks+='<line x1="50" y1="4" x2="50" y2="'+(minor?10:15)+'" stroke="'+(minor?'#76767b':'#d3d3d6')+'" stroke-width="'+(minor?1.55:2.7)+'" transform="rotate('+(i*6)+' 50 50)"/>';}
  dial.innerHTML='<svg viewBox="0 0 100 100" style="width:100%;height:100%">'+ticks+'<g class="fl-second"><line x1="50" y1="60" x2="50" y2="4" stroke="#ff7029" stroke-width="3.4" stroke-linecap="round"/><circle cx="50" cy="50" r="6" fill="#ff7029"/><circle cx="50" cy="50" r="2" fill="#000"/></g></svg>';}
 var ruler=root.querySelector('.fl-ruler');
 if(ruler){var lines='',j;for(j=0;j<60;j++){var mn=j%5!==0;lines+='<line x1="'+(j*12)+'" y1="4" x2="'+(j*12)+'" y2="'+(mn?10:16)+'" stroke="'+(mn?'#aaa99d':'#646459')+'" stroke-width="'+(mn?1:1.6)+'"/>';}
  ruler.innerHTML='<svg viewBox="0 0 708 24" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible">'+lines+'<path class="fl-needle" d="M-3 0 L3 0 L1.3 20 L-1.3 20 Z" fill="#ff5413"/></svg>';}
 paintSecond(root,t);
}
function paintSecond(root,t){
 var sec=root.querySelector('.fl-second');if(sec)sec.setAttribute('transform','rotate('+(t.s*6)+' 50 50)');
 var needle=root.querySelector('.fl-needle');if(needle)needle.setAttribute('transform','translate('+(t.s*12)+' 0)');
}
function setHalf(card,idx,value,cfg){
 var halves=card.querySelectorAll('.fl-half'),i;
 for(i=0;i<4;i++){var upper=i%2===0;halves[i].querySelector('.fl-digits').innerHTML=digitsSVG(value,cfg,upper);}
}
function flipCard(root,idx,oldV,newV,start){
 var f=root._flip,cfg=f.cfg,card=root.querySelectorAll('.fl-card')[idx],halves=card.querySelectorAll('.fl-half');
 var sTop=halves[0],sBot=halves[1],lTop=halves[2],lBot=halves[3];
 /* static top shows next, static bottom old; leaves carry old top / next bottom */
 sTop.querySelector('.fl-digits').innerHTML=digitsSVG(newV,cfg,true);
 sBot.querySelector('.fl-digits').innerHTML=digitsSVG(oldV,cfg,false);
 lTop.querySelector('.fl-digits').innerHTML=digitsSVG(oldV,cfg,true);
 lBot.querySelector('.fl-digits').innerHTML=digitsSVG(newV,cfg,false);
 var persp=cfg.persp*(root.clientWidth/100);
 function frame(now){
  var p=(now-start)/690;
  if(p<0){requestAnimationFrame(frame);return;}
  if(p>=1){lTop.style.display='none';lBot.style.display='none';setHalf(card,idx,newV,cfg);
   sTop.querySelector('.fl-shade').style.opacity=0;sBot.querySelector('.fl-shade').style.opacity=0;return;}
  var a=angle(p),photo=f.style==='morning';
  sTop.querySelector('.fl-shade').style.opacity=photo?.28*Math.max(0,1-a/105):.38*Math.max(0,1-a/100);
  sBot.querySelector('.fl-shade').style.opacity=photo?.64*Math.pow(a/180,1.15):.52*Math.pow(a/180,1.8);
  if(a<90){lTop.style.display='block';lBot.style.display='none';
   lTop.style.transform='perspective('+persp+'px) rotateX('+(-a)+'deg)';
   lTop.querySelector('.fl-shade').style.opacity=(photo?.27:.52*a/90)*Math.abs(Math.sin(a*Math.PI/180))+(photo?0:0);
   if(!photo)lTop.querySelector('.fl-shade').style.opacity=.52*a/90;
  }else{lTop.style.display='none';lBot.style.display='block';
   lBot.style.transform='perspective('+persp+'px) rotateX('+(180-a)+'deg)';
   lBot.querySelector('.fl-shade').style.opacity=photo?.105*Math.abs(Math.sin(a*Math.PI/180)):.32*(180-a)/90;
  }
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
function tick(root){
 if(!root._flip)return;layout(root);
 var t=HV.local();paintSecond(root,t);
 if(root._flip.fixed||Date.now()<root._flip.openingUntil)return;
 var vals=values(t,root._flip.cfg.cards),old=root._flip.vals,i,changed=false;
 for(i=0;i<vals.length;i++)if(vals[i]!==old[i])changed=true;
 if(changed){
  var now=(window.performance&&performance.now)?performance.now():Date.now();
  for(i=0;i<vals.length;i++)if(vals[i]!==old[i])flipCard(root,i,old[i],vals[i],now+(vals.length-1-i)*52);
  root._flip.vals=vals;paintExtras(root,t);
 }
}
/* ---- editor ---- */
var layer=null,draft='morning',onClose=null,opened=false;
function makeEditor(){
 if(layer)return;layer=document.createElement('section');layer.className='flip-editor';layer.hidden=true;
 layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');
 var opts='',i;
 for(i=0;i<STYLES.length;i++)opts+='<button class="fe-choice" role="radio" data-flip-style="'+STYLES[i][0]+'" aria-label="'+STYLES[i][1]+'"><div class="fe-thumb"></div><span>'+STYLES[i][1]+'</span></button>';
 layer.innerHTML='<h1>翻页时钟</h1><div class="fe-preview"></div><div class="fe-options" role="radiogroup" aria-label="翻页时钟样式">'+opts+'</div><button class="fe-round fe-cancel" aria-label="取消更改">×</button><button class="fe-round fe-save" aria-label="保存表盘">✓</button>';
 document.body.appendChild(layer);
 layer.addEventListener('click',function(e){
  var c=e.target.closest?e.target.closest('.fe-choice[data-flip-style]'):null;
  if(c){draft=c.getAttribute('data-flip-style');renderEditor();return;}
  if(e.target.closest&&e.target.closest('.fe-save'))closeEditor(true);
  else if(e.target.closest&&e.target.closest('.fe-cancel'))closeEditor(false);
 });
}
function renderEditor(){
 var prev=layer.querySelector('.fe-preview');prev.innerHTML='';var face=document.createElement('div');prev.appendChild(face);build(face,draft,null);
 var nodes=layer.querySelectorAll('.fe-choice[data-flip-style]'),i;
 for(i=0;i<nodes.length;i++){var st=nodes[i].getAttribute('data-flip-style');nodes[i].setAttribute('aria-checked',st===draft?'true':'false');
  var thumb=nodes[i].querySelector('.fe-thumb');if(!thumb.firstChild){var f=document.createElement('div');thumb.appendChild(f);build(f,st,CFG[st].cards===2?['10','09']:['1','0','0','9']);
   var check=document.createElement('div');check.className='fe-check';check.textContent='✓';thumb.appendChild(check);}}
}
function openEditor(options){
 if(opened)return;onClose=options&&options.onClose;draft=read();makeEditor();opened=true;layer.hidden=false;
 document.documentElement.classList.add('num-editing');renderEditor();
 var b=null;try{b=window.HVClockBridge||parent.HVClockBridge;}catch(e){}
 if(b){b.hold();b.clockPicker(true);}if(window.HVClockFaces)HVClockFaces.freeze();
}
function closeEditor(save){
 if(!opened)return;opened=false;
 if(save){try{localStorage.setItem(KEY,JSON.stringify({style:draft}));}catch(e){}refresh();}
 layer.hidden=true;document.documentElement.classList.remove('num-editing');
 var b=null;try{b=window.HVClockBridge||parent.HVClockBridge;}catch(e){}
 if(b)b.clockPicker(false);
 var cb=onClose;onClose=null;if(cb)cb(save);
}
function refresh(){
 var nodes=document.querySelectorAll('#stage .flip-face'),i;
 for(i=0;i<nodes.length;i++){var old=nodes[i],parent=old.parentNode;if(!parent)continue;var fresh=document.createElement('div');fresh.className=old.className.replace(/flip-face|flip-\w+/g,'').trim();if(old.getAttribute('data-clock-face'))fresh.setAttribute('data-clock-face',old.getAttribute('data-clock-face'));parent.replaceChild(fresh,old);build(fresh,read(),null,true);fresh.classList.add('on');fresh.style.opacity='1';
  /* Standby tracks the live slide by node identity: hand it the replacement,
     otherwise it keeps ticking the detached old node and gallery cleanup
     (removeOthers) deletes this fresh face, leaving a black screen. */
  if(window.HVClockFaces&&HVClockFaces.current&&HVClockFaces.current().element===old)HVClockFaces.adopt('flip',fresh);
  else if(fresh.tick)fresh.tick();}
}
window.addEventListener('storage',function(e){if(e.key===KEY)refresh();});
window.HVFlip={
 mount:function(root){return build(root,read(),null,true);},
 preview:function(root){return build(root,read(),null);},
 open:openEditor,close:closeEditor,isOpen:function(){return opened;},refresh:refresh,
 style:read,styles:STYLES};
})();
