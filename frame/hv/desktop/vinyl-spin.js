/* v325 (Kenny): horizontal swipe on the dock vinyl icon spins the
   record instead of paging the desktop. Tap still opens vinyl page;
   layout-editing mode keeps drag-to-rearrange. ES5/WebView 72.
   Loaded before layout.js/home-gestures.js so its capture listeners
   run first and can claim the gesture. */
(function(){'use strict';
var root=document.documentElement,item=document.querySelector('[data-layout="app-vinyl"]');
if(!item)return;
var disc=item.querySelector('.vinyl-disc');if(!disc)return;
var angle=0,vel=0,spin=null,raf=0,lastT=0,blockClick=0;
function paint(){disc.style.transform='rotate('+angle.toFixed(2)+'deg)';}
function inertia(t){
 raf=0;var dt=Math.min(50,t-lastT);lastT=t;
 angle+=vel*dt;vel*=Math.pow(0.94,dt/16.7);paint();
 if(Math.abs(vel)>0.015)raf=requestAnimationFrame(inertia);
}
document.addEventListener('pointerdown',function(e){
 if(!e.isTrusted||(e.button&&e.button!==0))return;
 if(root.classList.contains('layout-editing'))return;
 if(!e.target.closest||!e.target.closest('[data-layout="app-vinyl"]'))return;
 if(raf){cancelAnimationFrame(raf);raf=0;}
 spin={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,time:performance.now(),claimed:false};
},true);
document.addEventListener('pointermove',function(e){
 if(!e.isTrusted||!spin||e.pointerId!==spin.id)return;
 var dx=e.clientX-spin.x,dy=e.clientY-spin.y;
 if(!spin.claimed){
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)*1.2){spin=null;return;}
  if(Math.abs(dx)<9||Math.abs(dx)<Math.abs(dy))return;
  spin.claimed=true;
  /* Cancel the layout long-press hold and the page-swipe tracker
     that already saw pointerdown, without cancelling ourselves. */
  try{document.dispatchEvent(new PointerEvent('pointercancel',{pointerId:spin.id,bubbles:true}));}catch(ignore){}
  try{root.setPointerCapture(e.pointerId);}catch(ignore){}
 }
 var now=performance.now(),step=(e.clientX-spin.lastX)*2.2,dt=now-spin.time;
 angle+=step;if(dt>0)vel=Math.max(-1.2,Math.min(1.2,vel*0.6+(step/Math.max(dt,8))*0.4));
 spin.lastX=e.clientX;spin.time=now;paint();
 blockClick=Date.now()+450;
 e.preventDefault();e.stopImmediatePropagation();
},{capture:true,passive:false});
function end(e){
 if(!e.isTrusted||!spin||e.pointerId!==spin.id)return;
 var claimed=spin.claimed;spin=null;
 if(!claimed)return;
 if(performance.now()-e.timeStamp>120)vel=0;
 blockClick=Date.now()+450;
 if(Math.abs(vel)>0.015){lastT=performance.now();raf=requestAnimationFrame(inertia);}
 e.preventDefault();e.stopImmediatePropagation();
}
document.addEventListener('pointerup',end,true);
document.addEventListener('pointercancel',function(e){if(e.isTrusted)end(e);},true);
document.addEventListener('click',function(e){
 if(Date.now()<blockClick&&e.target.closest&&e.target.closest('[data-layout="app-vinyl"]')){
  e.preventDefault();e.stopImmediatePropagation();
 }
},true);
window.HVVinylSpin={angle:function(){return angle;}};
})();
