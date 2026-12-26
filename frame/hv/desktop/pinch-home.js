/* Five-finger pinch (grab inward) -> back to home desktop, like iPad.
   v323: touch events primary (old WebView pointermove gets cancelled),
   ratio 0.70 / 2.5s window (0.55 was unreachable), loaded on subpages
   too (music etc. live in iframes; parent never sees their touches).
   Scope: HomeView's own pages only; other apps need accessibility. ES5. */
(function(){'use strict';
var NEED=5,RATIO=0.70,MAX_MS=2500,blockUntil=0;
function toast(msg){
  try{
    var d=document.getElementById('hv-pinch-toast');
    if(!d){d=document.createElement('div');d.id='hv-pinch-toast';
      d.style.cssText='position:fixed;left:50%;top:8%;transform:translateX(-50%);z-index:99999;background:rgba(0,0,0,.72);color:#fff;padding:14px 30px;border-radius:99px;font-size:26px;pointer-events:none;font-family:sans-serif';
      (document.body||document.documentElement).appendChild(d);}
    d.textContent=msg;d.style.display='block';
    clearTimeout(d.__t);d.__t=setTimeout(function(){d.style.display='none';},1200);
  }catch(e){}
}
function goHome(){
  if(Date.now()<blockUntil)return;blockUntil=Date.now()+800;
  toast('五指抓 · 回主页');
  var modal=document.querySelector('.desktop-modal:not([hidden])');
  if(modal){var c=document.getElementById('panel-close');if(c)c.click();}
  if(document.documentElement.classList.contains('layout-editing')){
    var d=document.getElementById('layout-done');if(d)d.click();}
  var host=null;
  try{host=window.HVDesktopHost||(window.parent!==window&&window.parent.HVDesktopHost);}catch(e){}
  if(host&&host.home){host.home();return;}
  if(location.pathname!=='/frame/hv/'&&location.pathname!=='/frame/hv'){
    location.href='/frame/hv/';return;}
  if(window.HVClockBridge)HVClockBridge.open();
}
function bind(doc){
  if(!doc||doc.__hvPinchHome)return;doc.__hvPinchHome=true;
  var pts={},startAt=0,startR=0,fired=false,announced=false;
  function ids(){return Object.keys(pts);}
  function radius(){
    var k=ids(),cx=0,cy=0,i,p;
    for(i=0;i<k.length;i++){p=pts[k[i]];cx+=p.x;cy+=p.y;}
    cx/=k.length;cy/=k.length;var sum=0;
    for(i=0;i<k.length;i++){p=pts[k[i]];sum+=Math.sqrt((p.x-cx)*(p.x-cx)+(p.y-cy)*(p.y-cy));}
    return sum/k.length;
  }
  function check(e){
    var n=ids().length;
    if(n>=NEED&&!announced){announced=true;toast('检测到五指，往中间抓');}
    if(fired||n<NEED||!startR)return;
    if(Date.now()-startAt>MAX_MS){startR=0;return;}
    if(startR>30&&radius()<=startR*RATIO){
      fired=true;goHome();
      if(e&&e.preventDefault)e.preventDefault();
      if(e&&e.stopPropagation)e.stopPropagation();
    }
  }
  function arm(){
    if(ids().length>=NEED&&!startR){startAt=Date.now();startR=radius();fired=false;}
  }
  function sync(list){
    var seen={},i,t;
    for(i=0;i<list.length;i++){t=list[i];seen[t.identifier]=1;
      pts[t.identifier]={x:t.clientX,y:t.clientY};}
    var k=ids();
    for(i=0;i<k.length;i++)if(!seen[k[i]])delete pts[k[i]];
    if(ids().length<NEED){startR=0;announced=false;}
  }
  doc.addEventListener('touchstart',function(e){sync(e.touches);arm();check(e);},{capture:true,passive:true});
  doc.addEventListener('touchmove',function(e){sync(e.touches);arm();check(e);},{capture:true,passive:false});
  function tend(e){sync(e.touches);}
  doc.addEventListener('touchend',tend,true);
  doc.addEventListener('touchcancel',tend,true);
  /* Pointer fallback only when touch events never arrive. */
  var sawTouch=false;
  doc.addEventListener('touchstart',function(){sawTouch=true;},true);
  doc.addEventListener('pointerdown',function(e){
    if(sawTouch||(e.pointerType&&e.pointerType!=='touch'))return;
    pts[e.pointerId]={x:e.clientX,y:e.clientY};arm();check(e);
  },true);
  doc.addEventListener('pointermove',function(e){
    if(sawTouch||!pts[e.pointerId])return;
    pts[e.pointerId]={x:e.clientX,y:e.clientY};check(e);
  },{capture:true,passive:false});
  function pup(e){
    if(sawTouch)return;
    delete pts[e.pointerId];
    if(ids().length<NEED){startR=0;announced=false;}
  }
  doc.addEventListener('pointerup',pup,true);
  doc.addEventListener('pointercancel',pup,true);
  doc.addEventListener('click',function(e){
    if(Date.now()<blockUntil){e.preventDefault();e.stopImmediatePropagation();}
  },true);
}
bind(document);
window.HVPinchHome={bind:bind,goHome:goHome};
})();
