/* Fit the 1280x800 desktop canvas to larger viewports without changing its layout grid. */
(function(){
  'use strict';
  var WIDTH=1280,HEIGHT=800;

  function fit(){
    var body=document.body,width=window.innerWidth||WIDTH,height=window.innerHeight||HEIGHT;
    if(!body)return;
    var scale=Math.max(1,Math.min(width/WIDTH,height/HEIGHT));
    body.style.zoom=String(scale);
    body.style.marginLeft=Math.max(0,(width/scale-WIDTH)/2)+'px';
    body.style.marginTop='0px';
  }

  function metrics(){
    var body=document.body;
    if(!body)return {left:0,top:0,scaleX:1,scaleY:1};
    var rect=body.getBoundingClientRect(),width=body.offsetWidth||WIDTH,height=body.offsetHeight||HEIGHT;
    return {left:rect.left,top:rect.top,scaleX:rect.width/width||1,scaleY:rect.height/height||1};
  }

  function normalize(event){
    var m=metrics();
    if(Math.abs(m.scaleX-1)<0.001&&Math.abs(m.scaleY-1)<0.001&&Math.abs(m.left)<0.5&&Math.abs(m.top)<0.5)return;
    try{
      Object.defineProperty(event,'clientX',{configurable:true,value:(event.clientX-m.left)/m.scaleX});
      Object.defineProperty(event,'clientY',{configurable:true,value:(event.clientY-m.top)/m.scaleY});
    }catch(ignore){}
  }

  window.HVResolution={
    fit:fit,
    metrics:metrics,
    fromFrame:function(rect,x,y){
      var m=metrics();
      return {x:(rect.left-m.left)/m.scaleX+x,y:(rect.top-m.top)/m.scaleY+y};
    }
  };
  fit();
  window.addEventListener('resize',fit);
  ['pointerdown','pointermove','pointerup','pointercancel'].forEach(function(type){window.addEventListener(type,normalize,true);});
})();
