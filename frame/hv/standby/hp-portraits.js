/* HomeView standby face "hp-portraits", ported from surfine/HomePlay PhotosFace.swift
   (GPL-3.0). HomePlay's 1024-square design adapted to the 1280x800 canvas: full-bleed
   photo, huge compressed frosted-glass HH (left) / MM (right) digits spanning ~6%..59%
   of the height, no date.
   The subject depth cutout cannot be done in this WebView; the glass is approximated by
   clipping the wallpaper's blurred "soft" copy to the glyphs (background-clip:text),
   aligned pixel-for-pixel with the photo underneath, plus a rim stroke and sheen in CSS.
   Without background-clip:text support the digits fall back to translucent white.
   Photo source matches standby.js photoFace: HVWallpaper.get() + appearance(wall);
   no image means the warm-gradient empty state. ES5. */
(function(){
  'use strict';
  var W=1280,H=800,COMP=.8,NUM_TOP=-53,NUM_W=760,EDGE=40;
  var GRAD='linear-gradient(160deg,rgba(246,201,168,1) 0%,rgba(233,163,168,1) 52%,rgba(183,154,214,1) 100%)';
  var FROST='linear-gradient(180deg,rgba(255,255,255,.34) 0%,rgba(255,255,255,.12) 100%)';

  function pad2(n){return (n<10?'0':'')+n;}
  function hm(){
    if(window.HV&&HV.local&&HV.pad){var t=HV.local();return [HV.pad(t.h),HV.pad(t.mi)];}
    var d=new Date();return [pad2(d.getHours()),pad2(d.getMinutes())];
  }
  function glassOk(){
    var probe=document.createElement('div');
    probe.style.webkitBackgroundClip='text';
    return probe.style.webkitBackgroundClip==='text';
  }
  function urlOf(css){
    var m=/^url\("?([^")]+)"?\)$/.exec(css||'');
    return m?m[1]:null;
  }

  function mount(d,ctx){
    d.innerHTML='<div class="hp-photo" aria-hidden="true"></div>'+
      '<div class="hp-digits" aria-hidden="true">'+
      '<span class="hp-num hp-hh" data-t=""></span><span class="hp-num hp-mm" data-t=""></span></div>'+
      '<div class="hp-hint">放几张照片进来</div>';
    var photo=d.querySelector('.hp-photo'),
        nums=[d.querySelector('.hp-hh'),d.querySelector('.hp-mm')],
        canGlass=glassOk(),sig=null,shown='';

    /* Digit geometry is set here (not only in CSS) so the clipped photo copy below can
       be aligned from the same constants even before the slide is in the DOM. */
    nums[0].style.left=EDGE+'px';
    nums[1].style.right=EDGE+'px';
    for(var i=0;i<2;i++){nums[i].style.top=NUM_TOP+'px';nums[i].style.width=NUM_W+'px';}

    /* Align an image layer (natural size iw x ih, cover-cropped like .hp-photo) inside
       each compressed digit block so it lands exactly over the photo beneath. The
       scaleX(.8) compression is countered by widening the background and its offset. */
    function alignGlass(layer,iw,ih){
      var s=Math.max(W/iw,H/ih),w=iw*s,h=ih*s,ox=(W-w)/2,oy=(H-h)/2;
      var lefts=[EDGE,W-EDGE-NUM_W];
      for(var i=0;i<2;i++){
        var bx=i===0?(ox-lefts[0])/COMP:NUM_W+(ox-(lefts[1]+NUM_W))/COMP;
        nums[i].style.backgroundImage=FROST+','+layer;
        nums[i].style.backgroundSize='100% 100%,'+(w/COMP)+'px '+h+'px';
        nums[i].style.backgroundPosition='0 0,'+bx+'px '+(oy-NUM_TOP)+'px';
      }
      d.classList.add('hp-glass');
    }
    function plainDigits(){
      d.classList.remove('hp-glass');
      for(var i=0;i<2;i++)nums[i].style.backgroundImage='';
    }

    function paint(){
      var wall=null,ap=null;
      try{
        if(window.HVWallpaper&&HVWallpaper.get&&HVWallpaper.appearance){
          wall=HVWallpaper.get();ap=HVWallpaper.appearance(wall);
        }
      }catch(ignore){ap=null;}
      var next=ap?(ap.wall+'|'+ap.soft):'none';
      if(next===sig)return;
      sig=next;
      if(!ap||!ap.image){
        /* empty state: warm gradient (CSS) + same glass digits over it + hint text */
        d.classList.add('hp-empty');
        photo.style.backgroundImage='';
        if(canGlass)alignGlass(GRAD,W,H);else plainDigits();
        return;
      }
      d.classList.remove('hp-empty');
      photo.style.backgroundImage=ap.wall;
      if(!canGlass){plainDigits();return;}
      /* blurred soft copy first (true frost), sharp wall as fallback; translucent
         digits until one of them loads and its natural size is known */
      plainDigits();
      var soft=urlOf(ap.soft),sharp=ap.image,token=sig;
      function tryLoad(src,fallback){
        if(!src){if(fallback)tryLoad(fallback,null);return;}
        var im=new Image();
        im.onload=function(){
          if(sig!==token)return;
          alignGlass('url("'+src+'")',im.naturalWidth||W,im.naturalHeight||H);
        };
        im.onerror=function(){if(sig===token&&fallback)tryLoad(fallback,null);};
        im.src=src;
      }
      tryLoad(soft,sharp===soft?null:sharp);
    }

    function tick(){
      var t=hm(),key=t[0]+':'+t[1];
      if(key!==shown){
        shown=key;
        nums[0].textContent=t[0];nums[0].setAttribute('data-t',t[0]);
        nums[1].textContent=t[1];nums[1].setAttribute('data-t',t[1]);
        d.setAttribute('aria-label','照片表盘 '+key);
      }
      paint();
    }
    d.tick=tick;
    tick();
    return d;
  }

  window.HVHPportraits={mount:mount};
})();
