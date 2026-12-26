/* v337 direct replication of MeiloX player overlays:
   Player3dDiscOverlay.kt (WebGL jewel case, fixed painter order),
   PlayerRechordVinylOverlay.kt (wholeDisc geometry, drawArm,
   holographic bake, static gloss, springs, 36deg/s),
   PlayerCassetteOverlay.kt (932x1356 shell, layer A/B, lid,
   hard-light tint, 52deg/s hubs). Left cover area only.
   Long-press cover cycles classic->disc->vinyl->cassette. ES5. */
(function(){
'use strict';
var KEY='homeview:music-player-skin';
var SKINS=['classic','disc','vinyl','cassette'];
var skin='classic';
try{skin=localStorage.getItem(KEY)||'classic';}catch(e){}
if(SKINS.indexOf(skin)<0)skin='classic';
var stage=null,glCanvas=null,c2d=null,raf=0,lastT=0;
var coverImg=null,coverSrc='',title='',artist='',album='',metaKey='';
var tint={r:96,g:80,b:140},tintHue=262,tintSat=0.3,tintVal=0.55,achromatic=false;
var ASSETS={
 artMask:'skins/disc/DiscArtworkMask.png',shapeMask:'skins/disc/DiscShapeMask.png',
 fx1:'skins/disc/DiscFX1-screen.jpg',fx2:'skins/disc/DiscFX2-multiply.jpg',
 fx3:'skins/disc/DiscFX3-overlay.jpg',fx4:'skins/disc/DiscFX4-overlay.jpg',
 fx5:'skins/disc/DiscFX5-screen.jpg',fx6:'skins/disc/DiscFX6-multiply.jpg',
 discBlack:'skins/vinyl/disc-black.png',discArt:'skins/vinyl/disc-art.png',
 shellBg:'skins/cassette/shell_background.png',shellGlass:'skins/cassette/shell_glass.png',
 monoBody:'skins/cassette/mono-body.png',monoHub:'skins/cassette/mono-hub.png',
 spindleTop:'skins/cassette/spindle-top.png',spindleBottom:'skins/cassette/spindle-bottom.png',
 deviceBase:'skins/cassette/device-base.png',pillBg:'skins/cassette/outer_controls_background.png'};
var IMG={},imgReady=false,imgCount=0,imgTotal=0;
function loadAssets(){
  var k;for(k in ASSETS){imgTotal++;(function(key){
    var im=new Image();im.onload=im.onerror=function(){imgCount++;if(imgCount>=imgTotal){imgReady=true;rebuildTextures();bakeVinyl();}};
    im.src=ASSETS[key];IMG[key]=im;})(k);}
}
function clamp(v,a,b){return v<a?a:(v>b?b:v);}
function lerp(a,b,t){return a+(b-a)*t;}
function rgba(c,a){return 'rgba('+(c.r|0)+','+(c.g|0)+','+(c.b|0)+','+a+')';}
function mix(c1,c2,t){return{r:lerp(c1.r,c2.r,t),g:lerp(c1.g,c2.g,t),b:lerp(c1.b,c2.b,t)};}
function hex(h){return{r:parseInt(h.substr(1,2),16),g:parseInt(h.substr(3,2),16),b:parseInt(h.substr(5,2),16)};}
function javaHash(s){var h=0,i;for(i=0;i<s.length;i++)h=(Math.imul(31,h)+s.charCodeAt(i))|0;return h;}
function JavaRandom(seed){this.s=(seed^0x5DEECE66D)&((1<<48)-1);this.seedHi=Math.floor(seed/4294967296);}
JavaRandom.prototype.next=function(bits){
  /* 48-bit LCG via splitting to stay exact in doubles */
  var hi=Math.floor(this.s/16777216),lo=this.s%16777216;
  var v=(lo*25214903917)%281474976710656;
  v=(v+hi*25214903917%16777216*16777216+11)%281474976710656;
  this.s=v;return Math.floor(v/Math.pow(2,48-bits));};
JavaRandom.prototype.nextFloat=function(){return this.next(24)/16777216;};
JavaRandom.prototype.nextInt=function(n){return Math.floor(this.nextFloat()*n);};
function mkCanvas(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c;}
var lumCache={};
function lumMask(img,key){
  if(lumCache[key])return lumCache[key];
  var c=mkCanvas(1024,1024),x=c.getContext('2d');
  x.drawImage(img,0,0,1024,1024);
  try{var d=x.getImageData(0,0,1024,1024),dd=d.data,i;
    for(i=0;i<dd.length;i+=4){dd[i+3]=dd[i];dd[i]=dd[i+1]=dd[i+2]=255;}
    x.putImageData(d,0,0);}catch(e){}
  lumCache[key]=c;return c;}
function rr(x,a,b,w,h,r){r=Math.min(r,w/2,h/2);x.beginPath();x.moveTo(a+r,b);
  x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);
  x.arcTo(a,b,a+w,b,r);x.closePath();}
function playing(){var a=document.getElementById('music-audio');
  return !!(a&&!a.paused&&!a.ended&&a.readyState>=2);}
function progress(){var a=document.getElementById('music-audio');
  return a&&a.duration?clamp(a.currentTime/a.duration,0,1):0;}
function textOf(sel){var n=document.querySelector(sel);return n?(n.textContent||'').trim():'';}

/* ---------- cover / tint (cassette HSV algorithm, L161-308) ---------- */
function syncMeta(){
  var img=document.querySelector('.cm-art-card[data-offset="0"] img');
  var src=img?(img.currentSrc||img.src):'';
  var t=textOf('.cm-song'),ar=textOf('.cm-artist'),al=textOf('.cm-album');
  if(src!==coverSrc){coverSrc=src;coverImg=null;
    if(src){var im=new Image();im.crossOrigin='anonymous';
      im.onload=function(){if(coverSrc===src){coverImg=im;extractTint();rebuildTextures();bakeVinyl();}};
      im.onerror=function(){var im2=new Image();
        im2.onload=function(){if(coverSrc===src){coverImg=im2;extractTint();rebuildTextures();bakeVinyl();}};
        im2.src=src;};
      im.src=src;}}
  if(t!==title||ar!==artist||al!==album){title=t;artist=ar;album=al;
    metaKey=title+'|'+artist;rebuildTextures();bakeVinyl();}
}
function extractTint(){
  if(!coverImg)return;
  try{
    var c=mkCanvas(40,40),x=c.getContext('2d');
    x.drawImage(coverImg,0,0,40,40);
    var d=x.getImageData(0,0,40,40).data,i;
    var buckets=[],weights=[],satSum=0,valSum=0,vivid=0,totalW=0;
    for(i=0;i<72;i++){buckets[i]=0;weights[i]=0;}
    var sr=0,sg=0,sb=0;
    for(i=0;i<d.length;i+=4){
      var r=d[i]/255,g=d[i+1]/255,b=d[i+2]/255;
      sr+=d[i];sg+=d[i+1];sb+=d[i+2];
      var mx=Math.max(r,g,b),mn=Math.min(r,g,b),df=mx-mn;
      var h=0;if(df>0){if(mx===r)h=60*(((g-b)/df)%6);else if(mx===g)h=60*((b-r)/df+2);else h=60*((r-g)/df+4);}
      if(h<0)h+=360;
      var s=mx===0?0:df/mx,v=mx;
      satSum+=s*100;valSum+=v*100;
      if(s*100>=6&&v*100>=16&&!(s*100<10&&v*100>94)){
        vivid++;var w=Math.sqrt(s)*(0.45+0.55*v);
        var bin=Math.min(71,Math.floor(h/5));buckets[bin]+=w;weights[bin]+=w;totalW+=w;}
    }
    var n=1600,avgSat=satSum/n,avgVal=valSum/n;
    achromatic=(avgSat<12||avgVal<12||vivid/n<0.08||totalW<=0.01);
    var best=0,bi=0;for(i=0;i<72;i++)if(buckets[i]>best){best=buckets[i];bi=i;}
    tintHue=bi*5+2;if(tintHue<=0)tintHue=360;tintHue=clamp(tintHue,1,360);
    tint={r:sr/n,g:sg/n,b:sb/n};tintSat=avgSat/100;tintVal=avgVal/100;
  }catch(e){/* tainted cover: keep previous tint */}
}
function hsl(h,s,l,a){return 'hsla('+h+','+(s*100)+'%,'+(l*100)+'%,'+a+')';}

/* ================= 3D DISC: texture generation ================= */
var FX=[['fx1','screen',225,255],['fx2','multiply',210,65],['fx3','overlay',145,75],
        ['fx4','overlay',145,75],['fx5','screen',225,255],['fx6','multiply',210,65]];
function applyFx(x,size,back){
  for(var i=0;i<6;i++){var im=IMG[FX[i][0]];if(!im||!im.width)continue;
    x.save();x.globalCompositeOperation=FX[i][1];
    x.globalAlpha=(back?FX[i][3]:FX[i][2])/255;
    x.drawImage(im,0,0,size,size);x.restore();}
  var sm=IMG.shapeMask;
  if(sm&&sm.width){x.save();x.globalCompositeOperation='destination-in';
    x.drawImage(lumMask(sm,'shape'),0,0,size,size);x.restore();}
}
function sweepGrad(x,cx,cy,colors){
  if(x.createConicGradient){
    var g=x.createConicGradient(-Math.PI/2,cx,cy),i;
    for(i=0;i<colors.length;i++)g.addColorStop(i/(colors.length-1),colors[i]);
    return g;}
  return colors[0];
}
function discFrontTexture(){
  var S=1024,c=mkCanvas(S,S),x=c.getContext('2d');
  /* transparent plastic centre ring (under artwork) */
  var ring=mkCanvas(S,S),rx=ring.getContext('2d');
  rx.fillStyle=sweepGrad(rx,512,512,['#d8dce4','#eceff4','#c4c4d4','#b4c6d2','#e4e8ee','#c8d4ce','#d0c6d4','#d8dce4']);
  rx.globalAlpha=0.91;rx.beginPath();rx.arc(512,512,215.04,0,7);rx.fill();rx.globalAlpha=1;
  var rg=rx.createRadialGradient(512,512,0,512,512,215.04);
  rg.addColorStop(0.55,'rgba(16,18,22,0.19)');rg.addColorStop(0.72,'rgba(255,255,255,0.09)');
  rg.addColorStop(0.86,'rgba(0,0,0,0.16)');rg.addColorStop(0.98,'rgba(255,255,255,0.27)');
  rx.fillStyle=rg;rx.beginPath();rx.arc(512,512,215.04,0,7);rx.fill();
  rx.strokeStyle='rgba(255,255,255,0.44)';rx.lineWidth=2.5;
  rx.beginPath();rx.arc(512,512,158.72,0,7);rx.stroke();
  rx.strokeStyle='rgba(24,28,34,0.33)';
  rx.beginPath();rx.arc(512,512,192.512,0,7);rx.stroke();
  if(IMG.shapeMask&&IMG.shapeMask.width){rx.globalCompositeOperation='destination-in';
    rx.drawImage(lumMask(IMG.shapeMask,'shape'),0,0,S,S);}
  x.drawImage(ring,0,0);
  /* artwork stretched square + artwork mask */
  var art=mkCanvas(S,S),ax=art.getContext('2d');
  if(coverImg)ax.drawImage(coverImg,0,0,S,S);
  else{var lg=ax.createLinearGradient(0,0,S,S);
    lg.addColorStop(0,'#9e1b12');lg.addColorStop(0.5,'#d62e18');lg.addColorStop(1,'#42190e');
    ax.fillStyle=lg;ax.fillRect(0,0,S,S);}
  if(IMG.artMask&&IMG.artMask.width){ax.globalCompositeOperation='destination-in';
    ax.drawImage(lumMask(IMG.artMask,'art'),0,0,S,S);}
  x.drawImage(art,0,0);
  applyFx(x,S,false);
  return c;
}
function discBackTexture(){
  var S=1024,c=mkCanvas(S,S),x=c.getContext('2d');
  x.fillStyle=sweepGrad(x,512,512,['#d8dce2','#ffffff','#c2c8d0','#f4f6f9','#d0d5dc','#ffffff','#bcc2ca','#d8dce2']);
  x.beginPath();x.arc(512,512,512,0,7);x.fill();
  var rg=x.createRadialGradient(512,512,0,512,512,512);
  rg.addColorStop(0.18,'rgba(255,255,255,0.09)');rg.addColorStop(0.55,'rgba(255,255,255,0)');
  rg.addColorStop(1,'rgba(255,255,255,0.13)');
  x.fillStyle=rg;x.beginPath();x.arc(512,512,512,0,7);x.fill();
  x.fillStyle='rgba(18,20,24,0.27)';
  x.beginPath();x.arc(512,512,168.96,0,7);x.fill();
  if(IMG.shapeMask&&IMG.shapeMask.width){x.globalCompositeOperation='destination-in';
    x.drawImage(lumMask(IMG.shapeMask,'shape'),0,0,S,S);x.globalCompositeOperation='source-over';}
  applyFx(x,S,true);
  return c;
}
function spinePalette(){
  var seedKey=(album||title||'MEILOX')+artist;
  var fallbacks=[['#b84323','#df9b4f','#281512'],['#1661b8','#2cb5e8','#0e1f3a'],
    ['#19355c','#e8b422','#101c30'],['#df681e','#f2ae30','#2b160b'],['#6b2d8b','#e36bae','#1d102b']];
  var fb=fallbacks[(javaHash(seedKey)&0x7fffffff)%5];
  if(achromatic||!coverImg)
    return{primary:hex(fb[0]),secondary:hex(fb[1]),dark:hex(fb[2]),
      kraft:hex('#dcc7a6'),accent:hex(fb[1])};
  var primary={r:tint.r,g:tint.g,b:tint.b};
  var secondary=mix(primary,hex('#ffffff'),0.35);
  var dark=mix(primary,hex('#000000'),0.72);
  return{primary:primary,secondary:secondary,dark:dark,
    kraft:mix(hex('#dfc9a6'),primary,0.16),accent:secondary};
}
function contrastInk(c){
  var lum=0.299*c.r/255+0.587*c.g/255+0.114*c.b/255;
  return lum>0.56?hex('#14151a'):hex('#fbf9f5');}
function drawPrintedSpine(x,rect,fontScale){
  var pal=spinePalette();
  var spTitle=album||title||'MEILOX';
  var seed=javaHash(spTitle+'|'+artist)&0x7fffffff;
  var rng=new JavaRandom(seed),style=seed%4;
  var L=rect[0],T=rect[1],R=rect[2],B=rect[3],w=R-L,h=B-T;
  var headH=clamp(h*0.105,64,104),footerH=clamp(h*0.082,54,84);
  var footerTop=B-footerH,splitY,upperBg,footerBg;
  x.save();x.beginPath();x.rect(L,T,w,h);x.clip();
  if(style===0){var useDark=(seed%8)>=4;
    upperBg=useDark?pal.dark:pal.primary;footerBg=useDark?pal.secondary:pal.kraft;
    splitY=T+h*0.58;
    var g=x.createLinearGradient(0,T,0,splitY);
    g.addColorStop(0,rgba(upperBg,1));g.addColorStop(1,rgba(mix(upperBg,pal.dark,0.25),1));
    x.fillStyle=g;x.fillRect(L,T,w,splitY-T);
    var ink=contrastInk(upperBg),i;
    x.fillStyle=rgba(mix(upperBg,ink,0.14),1);
    for(i=0;i<14;i++){x.beginPath();
      x.arc(L+w*(0.14+0.72*rng.nextFloat()),T+headH+(splitY-T-headH)*rng.nextFloat(),
        2.2+3.4*rng.nextFloat(),0,7);x.fill();}
    x.fillStyle=rgba(useDark?pal.secondary:pal.kraft,1);
    x.fillRect(L,splitY,w,footerTop-splitY);
    if(!useDark&&coverImg){x.save();x.globalAlpha=110/255;
      x.drawImage(coverImg,L,splitY,w,footerTop-splitY);x.restore();}
  }else if(style===1){upperBg=pal.primary;footerBg=pal.kraft;splitY=T+h*0.64;
    var g1=x.createLinearGradient(0,T,0,B);
    g1.addColorStop(0,rgba(mix(pal.primary,hex('#ffffff'),0.08),1));
    g1.addColorStop(0.5,rgba(pal.primary,1));
    g1.addColorStop(1,rgba(mix(pal.primary,pal.dark,0.30),1));
    x.fillStyle=g1;x.fillRect(L,T,w,h);
    if(seed%2===0){x.strokeStyle='rgba(255,255,255,0.18)';x.lineWidth=1.2;
      var step=clamp(w/5,14,24),gx,gy;
      for(gx=L;gx<R;gx+=step){x.beginPath();x.moveTo(gx,T);x.lineTo(gx,B);x.stroke();}
      for(gy=T;gy<B;gy+=step){x.beginPath();x.moveTo(L,gy);x.lineTo(R,gy);x.stroke();}}
    else{x.fillStyle='rgba(255,255,255,0.16)';
      for(var s2=0;s2<4;s2++){var sy=T+h*(0.28+s2*0.14);
        x.beginPath();x.moveTo(L,sy);x.lineTo(R,sy-w*0.55);
        x.lineTo(R,sy-w*0.25);x.lineTo(L,sy+w*0.30);x.closePath();x.fill();}}
    x.strokeStyle=rgba(contrastInk(upperBg),0.85);x.lineWidth=3;x.lineCap='round';
    for(var bi=0;bi<18;bi++){var env=Math.sin((bi+0.5)/18*Math.PI);
      var half=w*0.32*0.46*(0.25+0.75*rng.nextFloat())*Math.max(env,0.25)*2;
      var bx=L+w*0.16+(w*0.68)*(bi+0.5)/18,by=splitY+h*0.06;
      x.beginPath();x.moveTo(bx-half/2,by);x.lineTo(bx+half/2,by);x.stroke();}
    x.fillStyle=rgba(pal.kraft,1);x.fillRect(L,B-h*0.14,w,h*0.14);
  }else if(style===2){upperBg=mix(pal.dark,pal.primary,0.45);footerBg=pal.kraft;
    splitY=T+h*0.68;
    if(coverImg){x.drawImage(coverImg,L,T,w,h);
      var g2=x.createLinearGradient(0,T,0,B);
      g2.addColorStop(0,rgba(pal.primary,145/255));
      g2.addColorStop(0.55,rgba(upperBg,165/255));
      g2.addColorStop(1,rgba(pal.dark,75/255));
      x.fillStyle=g2;x.fillRect(L,T,w,h);
      x.save();x.globalAlpha=0.85;x.drawImage(coverImg,L,splitY-12,w,B-h*0.10+14-splitY+12);x.restore();
    }else{var g3=x.createLinearGradient(0,T,0,B);
      g3.addColorStop(0,rgba(pal.primary,1));g3.addColorStop(0.5,rgba(pal.secondary,1));
      g3.addColorStop(1,rgba(pal.dark,1));x.fillStyle=g3;x.fillRect(L,T,w,h);}
    x.fillStyle=rgba(pal.kraft,1);x.fillRect(L,B-h*0.11,w,h*0.11);
  }else{upperBg=pal.dark;footerBg=pal.dark;splitY=T+h*0.64;
    var g4=x.createLinearGradient(0,T,0,B);
    g4.addColorStop(0,rgba(pal.dark,1));
    g4.addColorStop(0.5,rgba(mix(pal.dark,pal.primary,0.52),1));
    g4.addColorStop(1,rgba(pal.dark,1));x.fillStyle=g4;x.fillRect(L,T,w,h);
    for(var oi=0;oi<5;oi++){
      var ox=L+w*(0.20+0.60*rng.nextFloat()),oy=T+h*(0.14+0.72*rng.nextFloat());
      var orad=w*(0.38+0.42*rng.nextFloat());
      var col=oi%2?pal.secondary:pal.primary;
      var og=x.createRadialGradient(ox,oy,0,ox,oy,orad);
      og.addColorStop(0,rgba(col,170/255));og.addColorStop(0.55,rgba(col,70/255));
      og.addColorStop(1,rgba(col,0));x.fillStyle=og;
      x.beginPath();x.arc(ox,oy,orad,0,7);x.fill();}
    x.strokeStyle='rgba(255,255,255,0.33)';x.lineWidth=1.8;
    for(var bu=0;bu<4;bu++){x.beginPath();
      x.arc(L+w*(0.24+0.52*rng.nextFloat()),
        splitY+(footerTop-splitY)*(0.15+0.75*rng.nextFloat()),
        w*(0.12+0.16*rng.nextFloat()),0,7);x.stroke();}
  }
  /* cylindrical shading */
  var cg=x.createLinearGradient(L,0,R,0);
  cg.addColorStop(0,'rgba(0,0,0,0.21)');cg.addColorStop(0.18,'rgba(0,0,0,0.02)');
  cg.addColorStop(0.5,'rgba(255,255,255,0.12)');cg.addColorStop(1,'rgba(0,0,0,0.23)');
  x.fillStyle=cg;x.fillRect(L,T,w,h);
  /* head badge */
  var iconPad=clamp(w*0.16,8,16);
  var iconSize=Math.min(w-iconPad*2,headH-iconPad*1.2);
  var ix=L+(w-iconSize)/2,iy=T+(headH-iconSize)/2;
  if(coverImg&&iconSize>=22){x.save();rr(x,ix,iy,iconSize,iconSize,iconSize*0.18);x.clip();
    x.drawImage(coverImg,ix,iy,iconSize,iconSize);x.restore();
    x.strokeStyle='rgba(255,255,255,0.53)';x.lineWidth=2;
    rr(x,ix,iy,iconSize,iconSize,iconSize*0.18);x.stroke();}
  else{x.strokeStyle=rgba(contrastInk(upperBg),0.9);x.lineWidth=3;
    x.beginPath();x.arc(L+w/2,T+headH/2,iconSize*0.36,0,7);x.stroke();
    x.beginPath();x.arc(L+w/2,T+headH/2,iconSize*0.12,0,7);x.stroke();}
  /* vertical title/artist, rotate 90deg */
  var titleSize=clamp(w*0.48,32*fontScale,60*fontScale);
  var artistSize=clamp(titleSize*0.58,19*fontScale,32*fontScale);
  var ink2=contrastInk(upperBg);
  var tzTop=T+headH+14,tzBot=splitY-14,tzH=Math.max(tzBot-tzTop,140);
  x.save();x.translate(L+w/2,tzTop+tzH/2);x.rotate(Math.PI/2);
  x.textAlign='center';x.textBaseline='middle';
  x.font='700 '+titleSize+'px '+(style===0||style===2?'Georgia,serif':'sans-serif');
  x.fillStyle=rgba(ink2,1);
  x.shadowColor=ink2.r>128?'rgba(0,0,0,0.5)':'rgba(255,255,255,0.22)';
  x.shadowBlur=4;x.shadowOffsetY=1.5;
  var label=spTitle+(artist?'  ·  '+artist:'');
  x.fillText(label,0,0,tzH);x.restore();
  /* catalog footer */
  x.save();x.translate(L+w/2,footerTop+footerH/2);x.rotate(Math.PI/2);
  x.font='700 '+Math.min(17*fontScale,w*0.25)+'px monospace';
  x.textAlign='center';x.textBaseline='middle';
  x.fillStyle=rgba(contrastInk(footerBg),220/255);
  x.fillText('MEILOX·CD',0,0,Math.max(footerH-12,40));x.restore();
  /* grain + wear + creases */
  for(var gi=0;gi<280;gi++){var gw=0.8+1.5*rng.nextFloat();
    x.fillStyle=gi%2?'rgba(255,255,255,0.09)':'rgba(0,0,0,0.09)';
    x.fillRect(L+rng.nextFloat()*w,T+rng.nextFloat()*h,gw,gw*1.5);}
  x.fillStyle='rgba(243,237,224,0.21)';
  for(var wi=0;wi<32;wi++){var leftSide=wi%2===0;
    x.fillRect(leftSide?L:R-4.5,T+rng.nextFloat()*h,1.5+rng.nextFloat()*w*0.05,4+18*rng.nextFloat());}
  x.strokeStyle='rgba(0,0,0,0.18)';x.lineWidth=1.5;
  x.beginPath();x.moveTo(L,T+headH);x.lineTo(R,T+headH);x.stroke();
  x.beginPath();x.moveTo(L,B-18);x.lineTo(R,B-18);x.stroke();
  x.strokeStyle='rgba(0,0,0,0.22)';x.lineWidth=2;x.strokeRect(L,T,w,h);
  x.restore();
}
function trayTexture(){
  var S=1024,c=mkCanvas(S,S),x=c.getContext('2d');
  x.fillStyle='rgba(24,27,32,0.10)';x.fillRect(0,0,116,S);
  var g=x.createLinearGradient(0,0,34,0);
  g.addColorStop(0,'rgba(200,208,220,0.32)');g.addColorStop(0.25,'rgba(56,60,68,0.16)');
  g.addColorStop(0.72,'rgba(184,192,204,0.28)');g.addColorStop(1,'rgba(40,44,52,0.14)');
  x.fillStyle=g;x.fillRect(0,0,34,S);
  for(var i=0;i<10;i++){var rx2=5+i*2.8;
    x.strokeStyle='rgba(255,255,255,0.39)';x.lineWidth=1.6;
    x.beginPath();x.moveTo(rx2,42);x.lineTo(rx2,982);x.stroke();
    x.strokeStyle='rgba(8,9,11,0.27)';
    x.beginPath();x.moveTo(rx2+1.4,42);x.lineTo(rx2+1.4,982);x.stroke();}
  var capG=x.createLinearGradient(0,0,34,0);
  capG.addColorStop(0,'rgba(208,214,224,0.49)');capG.addColorStop(0.5,'rgba(82,86,94,0.27)');
  capG.addColorStop(1,'rgba(180,186,196,0.42)');
  x.fillStyle=capG;rr(x,1,4,32,42,6);x.fill();rr(x,1,978,32,42,6);x.fill();
  drawPrintedSpine(x,[34,12,104,1012],0.78);
  var hg=x.createLinearGradient(104,0,116,0);
  hg.addColorStop(0,'rgba(10,11,13,0.27)');hg.addColorStop(0.38,'rgba(200,206,216,0.47)');
  hg.addColorStop(0.70,'rgba(40,42,47,0.22)');hg.addColorStop(1,'rgba(10,11,13,0.27)');
  x.fillStyle=hg;x.fillRect(104,0,12,S);
  var tg=x.createLinearGradient(116,0,S,S);
  tg.addColorStop(0,'rgba(220,228,238,0.24)');tg.addColorStop(0.35,'rgba(22,26,34,0.13)');
  tg.addColorStop(0.68,'rgba(200,210,224,0.20)');tg.addColorStop(1,'rgba(16,18,22,0.12)');
  x.fillStyle=tg;rr(x,116,4,904,1016,22);x.fill();
  x.fillStyle='rgba(82,88,100,0.30)';rr(x,1006,476,13,72,4);x.fill();
  /* well ellipse */
  var cx=571,cy=512,wx=406,wy=470;
  var wg=x.createLinearGradient(cx-wx,cy-wy,cx+wx,cy+wy);
  wg.addColorStop(0,'rgba(228,234,242,0.53)');wg.addColorStop(0.5,'rgba(36,40,48,0.18)');
  wg.addColorStop(1,'rgba(200,208,220,0.42)');
  x.strokeStyle=wg;x.lineWidth=7;
  x.beginPath();x.ellipse(cx,cy,wx+5,wy+6,0,0,7);x.stroke();
  x.fillStyle='rgba(10,12,16,0.09)';
  x.beginPath();x.ellipse(cx,cy,wx,wy,0,0,7);x.fill();
  drawScoops(x,cx,cy,false);
  /* booklet tabs in texture */
  [224,840].forEach(function(tx){
    var bg=x.createLinearGradient(0,12,0,29);
    bg.addColorStop(0,'rgba(239,242,246,0.86)');bg.addColorStop(1,'rgba(152,158,168,0.52)');
    x.fillStyle=bg;rr(x,tx,12,60,17,4);x.fill();
    var bg2=x.createLinearGradient(0,995,0,1012);
    bg2.addColorStop(0,'rgba(152,158,168,0.52)');bg2.addColorStop(1,'rgba(239,242,246,0.86)');
    x.fillStyle=bg2;rr(x,tx,995,60,17,4);x.fill();
    x.strokeStyle='rgba(255,255,255,0.72)';x.lineWidth=2;
    rr(x,tx,12,60,17,4);x.stroke();rr(x,tx,995,60,17,4);x.stroke();});
  return c;
}
function drawScoops(x,cx,cy,back){
  var ox=284.2,oy=329.0,sx2=81.2,sy2=93.9;
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(s){
    var ccx=cx+s[0]*ox,ccy=cy+s[1]*oy;
    var deg=Math.atan2(s[1],s[0]);
    x.lineCap='round';
    if(back){x.strokeStyle='rgba(8,10,14,0.14)';}
    else{var g=x.createLinearGradient(ccx-sx2,ccy-sy2,ccx+sx2,ccy+sy2);
      g.addColorStop(0,'rgba(244,248,255,0.23)');g.addColorStop(0.5,'rgba(200,210,224,0.11)');
      g.addColorStop(1,'rgba(235,241,250,0.19)');x.strokeStyle=g;}
    x.lineWidth=18;x.beginPath();
    x.ellipse(ccx,ccy,sx2,sy2,0,deg-95*Math.PI/180,deg+95*Math.PI/180);x.stroke();
    x.strokeStyle=back?'rgba(228,232,240,0.36)':'rgba(239,244,252,0.60)';
    x.lineWidth=back?4:3.5;x.beginPath();
    x.ellipse(ccx,ccy,sx2,sy2,0,deg-Math.PI/2,deg+Math.PI/2);x.stroke();
    x.strokeStyle=back?'rgba(255,255,255,0.21)':'rgba(255,255,255,0.36)';
    x.lineWidth=back?2.5:2.4;x.beginPath();
    x.ellipse(ccx,ccy,sx2-11,sy2-12.7,0,deg-85*Math.PI/180,deg+85*Math.PI/180);x.stroke();});
}
function hubTexture(){
  var S=512,c=mkCanvas(S,S),x=c.getContext('2d');
  var g=x.createLinearGradient(32,32,480,480);
  g.addColorStop(0,'#dcdfE6');g.addColorStop(0.5,'#5e626a');g.addColorStop(1,'#eceff4');
  x.strokeStyle=g;x.lineWidth=10;
  x.beginPath();x.arc(256,256,224,0,7);x.stroke();
  var rg=x.createRadialGradient(226,226,0,256,256,214);
  rg.addColorStop(0,'#2d2e33');rg.addColorStop(0.72,'#1f2024');rg.addColorStop(1,'#28292e');
  x.fillStyle=rg;x.beginPath();x.arc(256,256,214,0,7);x.fill();
  x.strokeStyle='rgba(255,255,255,0.20)';x.lineWidth=2.5;
  x.beginPath();x.arc(256,256,166,0,7);x.stroke();
  x.strokeStyle='rgba(138,143,152,0.56)';x.lineWidth=3.2;x.lineCap='round';
  for(var i=0;i<12;i++){var a=i*Math.PI/6;
    x.beginPath();x.moveTo(256+Math.cos(a)*84,256+Math.sin(a)*84);
    x.lineTo(256+Math.cos(a)*156,256+Math.sin(a)*156);x.stroke();}
  x.fillStyle='#222328';x.beginPath();x.arc(256,256,74,0,7);x.fill();
  x.strokeStyle='rgba(255,255,255,0.17)';x.lineWidth=2;
  x.beginPath();x.arc(256,256,74,0,7);x.stroke();
  return c;
}
function aspectStroke(x,insetX,insetY,rx2,ry,swX,swY,color){
  x.fillStyle=color;x.beginPath();
  rr(x,insetX,insetY,1024-insetX*2,1024-insetY*2,rx2);
  rr(x,insetX+swX,insetY+swY,1024-(insetX+swX)*2,1024-(insetY+swY)*2,Math.max(0,rx2-swX));
  x.fill('evenodd');
}
function caseFrontTexture(){
  var c=mkCanvas(1024,1024),x=c.getContext('2d');
  var inv=1.784/1.84;
  aspectStroke(x,3*inv,3,22*inv,22,7*inv,7,'rgba(255,255,255,0.56)');
  aspectStroke(x,14*inv,14,16*inv,16,2.5*inv,2.5,'rgba(255,255,255,0.22)');
  return c;
}
function caseBackTexture(){
  var S=1024,c=mkCanvas(S,S),x=c.getContext('2d');
  x.fillStyle='rgba(16,18,22,0.22)';x.fillRect(0,0,885.76,S);
  var rail=function(y,flip){var g=x.createLinearGradient(0,y,0,y+20);
    if(!flip){g.addColorStop(0,'rgba(239,243,248,0.39)');g.addColorStop(0.5,'rgba(40,44,50,0.14)');g.addColorStop(1,'rgba(220,226,234,0.27)');}
    else{g.addColorStop(0,'rgba(220,226,234,0.27)');g.addColorStop(0.5,'rgba(40,44,50,0.14)');g.addColorStop(1,'rgba(239,243,248,0.39)');}
    x.fillStyle=g;x.fillRect(0,y,S,20);};
  rail(0,false);rail(1004,true);
  var inv=1.80/2.08;
  aspectStroke(x,3*inv,3,18*inv,18,6.5*inv,6.5,'rgba(232,236,242,0.55)');
  aspectStroke(x,18*inv,18,14*inv,14,2.5*inv,2.5,'rgba(255,255,255,0.23)');
  drawPrintedSpine(x,[885.76,10,1018,1014],0.90);
  var hg=x.createLinearGradient(879.76,0,891.76,0);
  hg.addColorStop(0,'rgba(10,11,13,0.22)');hg.addColorStop(0.4,'rgba(220,226,236,0.52)');
  hg.addColorStop(0.72,'rgba(40,42,47,0.20)');hg.addColorStop(1,'rgba(10,11,13,0.22)');
  x.fillStyle=hg;x.fillRect(879.76,6,12,1012);
  for(var i=0;i<4;i++){var rx2=1008+i*3.0;
    x.strokeStyle='rgba(255,255,255,0.21)';x.lineWidth=1.4;
    x.beginPath();x.moveTo(rx2,44);x.lineTo(rx2,980);x.stroke();
    x.strokeStyle='rgba(8,9,11,0.15)';
    x.beginPath();x.moveTo(rx2+1.4,44);x.lineTo(rx2+1.4,980);x.stroke();}
  var cx=453,cy=512,wx=406,wy=470;
  var wg=x.createLinearGradient(cx-wx,cy-wy,cx+wx,cy+wy);
  wg.addColorStop(0,'rgba(232,236,242,0.42)');wg.addColorStop(0.5,'rgba(36,40,48,0.15)');
  wg.addColorStop(1,'rgba(200,208,220,0.34)');
  x.strokeStyle=wg;x.lineWidth=6;
  x.beginPath();x.ellipse(cx,cy,wx+4,wy+5,0,0,7);x.stroke();
  x.strokeStyle='rgba(10,12,16,0.17)';x.lineWidth=3;
  x.beginPath();x.ellipse(cx,cy,wx-3,wy-3,0,0,7);x.stroke();
  drawScoops(x,cx,cy,true);
  var sg=x.createLinearGradient(0,0,901.12,S);
  sg.addColorStop(0,'rgba(255,255,255,0.24)');sg.addColorStop(0.35,'rgba(255,255,255,0.04)');
  sg.addColorStop(0.56,'rgba(255,255,255,0.13)');sg.addColorStop(1,'rgba(255,255,255,0.02)');
  x.fillStyle=sg;x.fillRect(0,0,S,S);
  /* header + track (HomeView has current track only) */
  x.textBaseline='alphabetic';
  x.font='700 64px sans-serif';x.fillStyle='#f8f8fb';
  x.shadowColor='rgba(0,0,0,0.66)';x.shadowBlur=8;x.shadowOffsetY=2;
  x.fillText(album||title||'Now Playing',50,110,810);
  x.font='500 40px sans-serif';x.fillStyle='rgba(248,248,251,0.92)';
  x.shadowBlur=6;x.shadowOffsetY=1;
  x.fillText(artist,50,166,810);
  x.fillStyle='rgba(255,255,255,0.33)';
  rr(x,42,236,760,60,10);x.fill();
  x.font='700 39px sans-serif';x.fillStyle='#ffffff';
  x.fillText('▶',54,278);
  x.fillText(title,108,278,680);
  /* barcode pseudo-UPC EAN-13 */
  var seed=javaHash((album||'')+artist+title)&0x7fffffff;
  var tail=String(Math.floor(((seed*1103515245+12345)%2147483648)/2));
  while(tail.length<8)tail='0'+tail;
  var digits=('06024'+tail.slice(-8));
  while(digits.length<13)digits='0'+digits;
  digits=digits.slice(-13);
  x.shadowBlur=0;x.shadowOffsetY=0;
  x.fillStyle='#f6f6f4';rr(x,644,880,216,84,5);x.fill();
  var bits=ean13Bits(digits),unit=(216-28)/95,bx=644+14;
  x.fillStyle='#141416';
  var run=0;
  for(var bi=0;bi<=95;bi++){
    if(bi<95&&bits[bi]==='1')run++;
    else if(run>0){x.fillRect(bx+(bi-run)*unit,890,Math.max(1,run*unit),64);run=0;}}
  return c;
}
function ean13Bits(d){
  var L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  var G=['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
  var R=['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
  var parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  var p=parity[+d[0]],out='101',i;
  for(i=1;i<=6;i++)out+=(p[i-1]==='L'?L[+d[i]]:G[+d[i]]);
  out+='01010';
  for(i=7;i<=12;i++)out+=R[+d[i]];
  return out+'101';
}
function spineTexture(){
  var c=mkCanvas(128,1024),x=c.getContext('2d');
  drawPrintedSpine(x,[6,34,122,990],1.0);
  var g=x.createLinearGradient(0,0,8,0);
  g.addColorStop(0,'rgba(220,228,238,0.60)');g.addColorStop(0.5,'rgba(40,44,52,0.25)');
  g.addColorStop(1,'rgba(255,255,255,0.53)');x.fillStyle=g;x.fillRect(0,34,8,956);
  var g2=x.createLinearGradient(120,0,128,0);
  g2.addColorStop(0,'rgba(255,255,255,0.53)');g2.addColorStop(0.5,'rgba(40,44,52,0.25)');
  g2.addColorStop(1,'rgba(220,228,238,0.60)');x.fillStyle=g2;x.fillRect(120,34,8,956);
  var cap=x.createLinearGradient(0,0,0,34);
  cap.addColorStop(0,'rgba(74,79,90,0.67)');cap.addColorStop(0.5,'rgba(232,238,246,0.61)');
  cap.addColorStop(1,'rgba(74,79,90,0.67)');x.fillStyle=cap;
  x.fillRect(0,0,128,34);x.fillRect(0,990,128,34);
  x.strokeStyle='rgba(255,255,255,0.53)';x.lineWidth=3;x.strokeRect(2,2,124,1020);
  return c;
}
function gradTexture(w,h,horizontal,stops){
  var c=mkCanvas(w,h),x=c.getContext('2d');
  var g=horizontal?x.createLinearGradient(0,0,w,0):x.createLinearGradient(0,0,0,h);
  stops.forEach(function(s){g.addColorStop(s[0],s[1]);});
  x.fillStyle=g;x.fillRect(0,0,w,h);return c;
}
function clearEdgeTexture(){
  var c=mkCanvas(128,1024),x=c.getContext('2d');
  x.fillStyle='rgba(220,228,238,0.086)';x.fillRect(0,0,128,1024);
  var g=x.createLinearGradient(0,0,14,0);
  g.addColorStop(0,'rgba(220,228,238,0.24)');g.addColorStop(0.45,'rgba(136,144,152,0.09)');
  g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,14,1024);
  var g2=x.createLinearGradient(114,0,128,0);
  g2.addColorStop(0,'rgba(0,0,0,0)');g2.addColorStop(0.55,'rgba(136,144,152,0.09)');
  g2.addColorStop(1,'rgba(220,228,238,0.24)');x.fillStyle=g2;x.fillRect(114,0,14,1024);
  return c;
}

/* ================= 3D DISC: WebGL (fixed painter order) ================= */
var gl=null,glProg=null,glTex={},glBuf={},texDirty=true;
var rotX=-6,rotY=18,velX=0,velY=0,discSpin=0,discDrag=false;
function matId(){return[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];}
function matMul(a,b){var o=new Array(16),i,j,k;
  for(i=0;i<4;i++)for(j=0;j<4;j++){var s=0;
    for(k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s;}return o;}
function matT(x,y,z){var m=matId();m[12]=x;m[13]=y;m[14]=z;return m;}
function matS(x,y,z){var m=matId();m[0]=x;m[5]=y;m[10]=z;return m;}
function matRx(d){var r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r),m=matId();
  m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m;}
function matRy(d){var r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r),m=matId();
  m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m;}
function matRz(d){var r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r),m=matId();
  m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m;}
function matPersp(fov,aspect,near,far){
  var f=1/Math.tan(fov*Math.PI/360),m=new Array(16),i;
  for(i=0;i<16;i++)m[i]=0;
  m[0]=f/aspect;m[5]=f;m[10]=(far+near)/(near-far);m[11]=-1;
  m[14]=2*far*near/(near-far);return m;}
function initGL(){
  if(gl||!glCanvas)return;
  gl=glCanvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true});
  if(!gl)return;
  var vs='attribute vec3 p;attribute vec2 uv;uniform mat4 mvp;varying vec2 v;'+
    'void main(){v=uv;gl_Position=mvp*vec4(p,1.0);}';
  var fs='precision mediump float;varying vec2 v;uniform sampler2D tex;'+
    'uniform float uAlpha;uniform float uRainbow;uniform float uAngle;'+
    'vec3 spectrum(float t){return vec3(0.5)+vec3(0.5)*cos(6.28318*(vec3(1.0)*t+vec3(0.0,0.33,0.67)));}'+
    'void main(){vec4 tex=texture2D(tex,v);vec3 col=tex.rgb*tex.a;float outA=tex.a;'+
    'if(uRainbow>2.5){'+
    'float s1=pow(max(0.0,cos((v.y*1.85+v.x*0.55)*3.14159-uAngle*1.65)),7.0);'+
    'float s2=pow(max(0.0,sin((v.y*1.15-v.x*0.40)*3.14159+uAngle*1.10)),9.0);'+
    'float rim=smoothstep(0.32,0.50,abs(v.x-0.5));'+
    'float spec=clamp(s1*0.62+s2*0.38+rim*0.24,0.0,0.85);'+
    'col=clamp(col+vec3(spec)*(0.35+0.65*tex.a),0.0,1.0);'+
    'outA=clamp(outA+spec*0.52,0.0,1.0);'+
    '}else if(uRainbow>1.5){'+
    'float diag=v.x*0.85+v.y*0.55;'+
    'float gl1=pow(max(0.0,cos(diag*3.14159-uAngle*1.45)),5.5);'+
    'float gl2=pow(max(0.0,sin(diag*2.6+uAngle*1.15)),7.0);'+
    'float sheen=clamp(gl1*0.24+gl2*0.14,0.0,0.32);'+
    'col=clamp(col+vec3(sheen)*tex.a,0.0,1.0);'+
    'outA=clamp(outA+sheen*0.55*tex.a,0.0,1.0);'+
    '}else if(uRainbow>0.5){'+
    'vec2 p=v-vec2(0.5);float r=length(p);'+
    'if(r>0.16&&r<0.49){float th=atan(p.y,p.x);'+
    'float spec=pow(abs(cos(th*2.0+uAngle)),4.0);'+
    'float beam=pow(abs(sin(th*2.0+uAngle+0.65)),2.0);'+
    'vec3 irid=spectrum(th/3.14159+uAngle*0.42+r*0.9);'+
    'col=clamp(col+(vec3(0.55)*spec+irid*(beam*0.38))*tex.a,0.0,tex.a);}}'+
    'if(outA*uAlpha<0.015)discard;'+
    'gl_FragColor=vec4(col*uAlpha,outA*uAlpha);}';
  function sh(type,src){var s=gl.createShader(type);gl.shaderSource(s,src);
    gl.compileShader(s);return s;}
  glProg=gl.createProgram();
  gl.attachShader(glProg,sh(gl.VERTEX_SHADER,vs));
  gl.attachShader(glProg,sh(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(glProg);gl.useProgram(glProg);
  glProg.p=gl.getAttribLocation(glProg,'p');
  glProg.uv=gl.getAttribLocation(glProg,'uv');
  glProg.mvp=gl.getUniformLocation(glProg,'mvp');
  glProg.tex=gl.getUniformLocation(glProg,'tex');
  glProg.alpha=gl.getUniformLocation(glProg,'uAlpha');
  glProg.rainbow=gl.getUniformLocation(glProg,'uRainbow');
  glProg.angle=gl.getUniformLocation(glProg,'uAngle');
  function buf(data){var b=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,b);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return b;}
  /* quad strip: pos+uv interleaved */
  glBuf.quad=buf([-0.5,0.5,0,0,0, -0.5,-0.5,0,0,1, 0.5,0.5,0,1,0, 0.5,-0.5,0,1,1]);
  /* unit box 36 verts */
  var faces=[[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]],
    [[-1,0,0],[0,0,1],[0,1,0]],[[1,0,0],[0,0,-1],[0,1,0]],
    [[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]]];
  var bd=[];
  faces.forEach(function(f){
    var n=f[0],u=f[1],v=f[2];
    var corners=[[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,-0.5],[0.5,0.5],[-0.5,0.5]];
    corners.forEach(function(cn){
      bd.push(n[0]*0.5+u[0]*cn[0]+v[0]*cn[1],
              n[1]*0.5+u[1]*cn[0]+v[1]*cn[1],
              n[2]*0.5+u[2]*cn[0]+v[2]*cn[1],cn[0]+0.5,0.5-cn[1]);});});
  glBuf.box=buf(bd);
  /* open cylinder 96 seg strip */
  var cd=[],i;
  for(i=0;i<=96;i++){var th=i/96*Math.PI*2,cx=Math.cos(th)*0.5,cy=Math.sin(th)*0.5;
    cd.push(cx,cy,0.5,i/96,0,cx,cy,-0.5,i/96,1);}
  glBuf.cyl=buf(cd);
  texDirty=true;
}
function glTexture(canvas){
  var t=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}
function rebuildTextures(){texDirty=true;}
function buildGLTextures(){
  if(!gl||!imgReady)return;
  var defs={
    front:discFrontTexture(),back:discBackTexture(),tray:trayTexture(),
    hub:hubTexture(),caseFront:caseFrontTexture(),caseBack:caseBackTexture(),
    spine:spineTexture(),clearEdge:clearEdgeTexture(),
    silver:gradTexture(64,16,true,[[0,'#a6aab2'],[0.25,'#f2f4f8'],[0.5,'#8c9098'],[0.75,'#e8ecf2'],[1,'#a6aab2']]),
    hubRim:gradTexture(16,16,false,[[0,'#565962'],[0.5,'#222429'],[1,'#3e4148']]),
    rimMetal:gradTexture(64,16,true,[[0,'rgba(126,131,141,0.8)'],[0.25,'rgba(212,216,224,0.92)'],[0.5,'rgba(154,159,168,0.85)'],[0.75,'rgba(228,232,240,0.93)'],[1,'rgba(120,125,134,0.8)']])};
  var k;for(k in defs){if(glTex[k])gl.deleteTexture(glTex[k]);glTex[k]=glTexture(defs[k]);}
  texDirty=false;
}
function drawDiscGL(){
  initGL();if(!gl)return;
  resizeCanvas(glCanvas);
  if(texDirty)buildGLTextures();
  if(!glTex.front)return;
  var W=glCanvas.width,H=glCanvas.height,aspect=W/H;
  gl.viewport(0,0,W,H);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  var tanH=Math.tan(19*Math.PI/180);
  var cameraZ=Math.max(1.80/(2*tanH*0.89),2.08/(2*tanH*aspect*0.79));
  var proj=matPersp(38,aspect,1,15);
  var view=matT(0,0,-cameraZ);
  var base=matMul(matRx(rotX),matRy(rotY));
  var pv=matMul(proj,matMul(view,base));
  var glassAngle=(rotY*1.15+rotX*0.7)*Math.PI/180;
  glassAngle=((glassAngle%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
  function draw(bufName,count,mode,local,tex,rainbow,alpha,angle){
    gl.bindBuffer(gl.ARRAY_BUFFER,glBuf[bufName]);
    gl.enableVertexAttribArray(glProg.p);gl.enableVertexAttribArray(glProg.uv);
    gl.vertexAttribPointer(glProg.p,3,gl.FLOAT,false,20,0);
    gl.vertexAttribPointer(glProg.uv,2,gl.FLOAT,false,20,12);
    gl.uniformMatrix4fv(glProg.mvp,false,matMul(pv,local));
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,glTex[tex]);
    gl.uniform1i(glProg.tex,0);
    gl.uniform1f(glProg.alpha,alpha);
    gl.uniform1f(glProg.rainbow,rainbow);
    gl.uniform1f(glProg.angle,angle===undefined?glassAngle:angle);
    gl.drawArrays(mode,0,count);
  }
  function quad(local,tex,rainbow,alpha,angle){
    draw('quad',4,gl.TRIANGLE_STRIP,local,tex,rainbow,alpha,angle);}
  function box(cx,cy,cz,sx,sy,sz,alpha){
    draw('box',36,gl.TRIANGLES,matMul(matT(cx,cy,cz),matS(sx,sy,sz)),'rimMetal',2,alpha);}
  function cyl(local,tex,rainbow,alpha,angle){
    draw('cyl',194,gl.TRIANGLE_STRIP,local,tex,rainbow,alpha,angle);}
  var T=matT,S=matS;
  function L(){var m=matId(),i;for(i=0;i<arguments.length;i++)m=matMul(m,arguments[i]);return m;}
  gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
  var angleBack=(rotY+discSpin*0.4)*Math.PI/180;
  gl.depthMask(true);
  quad(L(T(0.12,0,-0.004),matRy(180),matRz(-discSpin),S(1.58,1.58,1)),'back',1,1,angleBack);
  gl.depthMask(false);
  quad(L(T(0,0,-0.024),S(2.08,1.80,1)),'tray',2,1);
  cyl(L(T(0.12,0,-0.013),S(1.6511,1.6511,0.022)),'hubRim',2,0.88);
  gl.depthMask(true);
  cyl(L(T(0.12,0,0.002),S(1.58,1.58,0.012)),'silver',1,1,angleBack);
  quad(L(T(0.12,0,0.008),matRz(-discSpin),S(1.58,1.58,1)),'front',0,1,0);
  cyl(L(T(0.12,0,0.014),S(0.354552,0.354552,0.022)),'hubRim',2,1);
  gl.depthMask(false);
  quad(L(T(0.12,0,0.025),S(0.4029,0.4029,1)),'hub',2,1);
  gl.disable(gl.CULL_FACE);
  function spine(tx,ty,tz,ry,rx,w,h,tex,rainbow,alpha){
    quad(L(T(tx,ty,tz),matRy(ry),matRx(rx),S(w,h,1)),tex,rainbow,alpha);}
  spine(-1.04,0,0,-90,0,0.172,1.80,'spine',2,0.94);
  cyl(L(T(-0.855,0.815,0.016),matRx(90),S(0.048,0.048,0.105)),'clearEdge',3,0.68);
  cyl(L(T(-0.855,-0.815,0.016),matRx(90),S(0.048,0.048,0.105)),'clearEdge',3,0.68);
  spine(0,0.90,-0.021,0,-90,2.08,0.130,'clearEdge',3,0.42);
  spine(0,-0.90,-0.021,0,90,2.08,0.130,'clearEdge',3,0.42);
  spine(1.04,0,-0.021,90,0,0.130,1.80,'clearEdge',3,0.44);
  spine(1.036,0,0.075,90,0,0.022,1.784,'clearEdge',3,0.52);
  spine(-0.80,0,0.075,-90,0,0.022,1.784,'clearEdge',3,0.52);
  spine(0.12,0.892,0.075,0,-90,1.84,0.022,'clearEdge',3,0.50);
  spine(0.12,-0.892,0.075,0,90,1.84,0.022,'clearEdge',3,0.50);
  /* rim lines */
  box(0,0.894,-0.080,2.08,0.011,0.011,0.78);box(0,-0.894,-0.080,2.08,0.011,0.011,0.78);
  box(-1.034,0,-0.080,0.011,1.80,0.011,0.78);box(1.034,0,-0.080,0.011,1.80,0.011,0.78);
  box(0,0.896,0.041,2.08,0.006,0.006,0.72);box(0,-0.896,0.041,2.08,0.006,0.006,0.72);
  box(1.036,0,0.041,0.006,1.80,0.006,0.72);
  box(0.12,0.887,0.081,1.84,0.010,0.010,0.80);box(0.12,-0.887,0.081,1.84,0.010,0.010,0.80);
  box(-0.795,0,0.081,0.010,1.784,0.010,0.80);box(1.031,0,0.081,0.010,1.784,0.010,0.80);
  box(0.12,0.887,0.068,1.84,0.008,0.008,0.72);box(0.12,-0.887,0.068,1.84,0.008,0.008,0.72);
  box(-0.92,0.892,0,0.24,0.016,0.172,0.72);box(-0.92,-0.892,0,0.24,0.016,0.172,0.72);
  [-0.46,0.74].forEach(function(tx){[0.872,-0.872].forEach(function(ty){
    box(tx,ty,0.068,0.095,0.026,0.028,0.84);});});
  gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
  quad(L(T(0,0,-0.086),matRy(180),S(2.08,1.80,1)),'caseBack',2,0.94);
  quad(L(T(0.12,0,0.086),S(1.84,1.784,1)),'caseFront',2,0.56);
  gl.disable(gl.CULL_FACE);gl.depthMask(true);
}

/* ================= VINYL (wholeDisc, drawArm) ================= */
var vinylAngle=0,spinRate=0,spinFrom=0,spinTo=0,spinT0=0,spinDur=1;
var engage={v:0,vel:0},pauseLift={v:0,vel:0};
var vinylBake=null;
function springStep(s,target,k,zeta,dt){
  var a=k*(target-s.v)-2*zeta*Math.sqrt(k)*s.vel;
  s.vel+=a*dt;s.v+=s.vel*dt;}
function fastOutSlowIn(t){return 1-Math.pow(1-t,3)*0.2-Math.pow(1-t,2)*0.8<0?0:
  (function(){var u=1-t;return 1-(0.4*3*u*u*t+0.2*3*u*t*t+u*u*u)*0+ (1-Math.pow(u,3));})();}
function bakeVinyl(){
  if(!imgReady)return;
  var S=720,c=mkCanvas(S,S),x=c.getContext('2d'),r=360;
  var base=mix(mix(tint,hex('#8a8f98'),0.45),hex('#16181f'),0.26);
  x.save();x.beginPath();x.arc(r,r,r,0,7);x.clip();
  x.fillStyle=rgba(base,1);x.fillRect(0,0,S,S);
  var rg=x.createRadialGradient(r,r,0,r,r,r);
  rg.addColorStop(0,rgba(mix(base,hex('#ffffff'),0.08),0.55));
  rg.addColorStop(0.75,rgba(base,0));
  rg.addColorStop(1,rgba(mix(base,hex('#000000'),0.24),0.6));
  x.fillStyle=rg;x.fillRect(0,0,S,S);
  /* vinArt inverted alpha .30 screen */
  if(IMG.discArt&&IMG.discArt.width){
    var inv=mkCanvas(S,S),ix=inv.getContext('2d');
    ix.drawImage(IMG.discArt,0,0,S,S);
    try{var d=ix.getImageData(0,0,S,S),dd=d.data,i;
      for(i=0;i<dd.length;i+=4){dd[i]=235-0.92*dd[i];dd[i+1]=235-0.92*dd[i+1];dd[i+2]=235-0.92*dd[i+2];}
      ix.putImageData(d,0,0);}catch(e){}
    x.save();x.globalCompositeOperation='screen';x.globalAlpha=0.30;
    x.drawImage(inv,0,0);x.restore();}
  /* iridescent foil streaks (IRIDESCENT_AGSL baked, rotates with disc) */
  x.save();x.globalCompositeOperation='screen';
  var layers=[[88,2.2,0.85],[148,3.8,0.65],[235,6.0,0.42]];
  layers.forEach(function(Ly,li){
    for(var i=0;i<Ly[0];i++){
      var a=i/Ly[0]*Math.PI*2;
      var hue=(i*47+li*90)%360;
      var grad=x.createLinearGradient(r+Math.cos(a)*r*0.49,r+Math.sin(a)*r*0.49,
        r+Math.cos(a)*r*0.99,r+Math.sin(a)*r*0.99);
      grad.addColorStop(0,'hsla('+hue+',90%,65%,0)');
      grad.addColorStop(0.5,'hsla('+hue+',90%,65%,'+(0.20*Ly[2])+')');
      grad.addColorStop(1,'hsla('+((hue+60)%360)+',90%,65%,0)');
      x.strokeStyle=grad;x.lineWidth=2.2;
      x.beginPath();
      x.moveTo(r+Math.cos(a)*r*0.50,r+Math.sin(a)*r*0.50);
      x.lineTo(r+Math.cos(a+0.012)*r*0.985,r+Math.sin(a+0.012)*r*0.985);
      x.stroke();}});
  x.restore();
  /* groove rings 16 */
  for(var gi=0;gi<16;gi++){
    x.strokeStyle=gi%2===0?'rgba(255,255,255,0.09)':'rgba(0,0,0,0.14)';
    x.lineWidth=1.1;x.beginPath();x.arc(r,r,r*(0.56+gi*0.026),0,7);x.stroke();}
  x.restore();
  vinylBake=c;
}
function drawVinyl(x,W,H){
  if(!vinylBake)bakeVinyl();
  var R=Math.min(H*0.48,W*0.405);
  var cx=R+W*0.025,cy=H*0.50;
  var unit=R/0.703;
  var px=Math.min(cx+R*1.11,W-unit*0.09);
  var py=Math.max(cy-R*0.62,unit*0.13);
  var reach=R*1.24,outer=R*0.952,inner=R*0.565,labelR=R*0.45;
  var p=progress();
  function tipAngle(prog){
    var groove=outer+(inner-outer)*clamp(prog,-0.10,1);
    var dist=Math.hypot(cx-px,cy-py);
    var toward=Math.atan2(cy-py,cx-px);
    return toward-Math.acos(clamp((reach*reach+dist*dist-groove*groove)/(2*reach*dist),-1,1));}
  var swing=90+(tipAngle(p)*180/Math.PI-90)*engage.v;
  var raised=pauseLift.v;
  /* disc shadow */
  var sh=x.createRadialGradient(cx+R*0.024,cy+R*0.057,0,cx+R*0.024,cy+R*0.057,R*1.16);
  sh.addColorStop(0,'rgba(0,0,0,0.05)');sh.addColorStop(0.74,'rgba(0,0,0,0.09)');
  sh.addColorStop(0.85,'rgba(0,0,0,0.58)');sh.addColorStop(0.93,'rgba(0,0,0,0.19)');
  sh.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=sh;x.beginPath();x.arc(cx+R*0.024,cy+R*0.057,R*1.16,0,7);x.fill();
  /* rotating bake */
  x.save();x.translate(cx,cy);x.rotate(vinylAngle*Math.PI/180);
  x.globalAlpha=0.86;
  if(vinylBake)x.drawImage(vinylBake,-R,-R,R*2,R*2);
  x.globalAlpha=1;x.restore();
  /* label shadow */
  var lsh=x.createRadialGradient(cx+labelR*0.025,cy+labelR*0.040,0,
    cx+labelR*0.025,cy+labelR*0.040,labelR*1.055);
  lsh.addColorStop(0.88,'rgba(0,0,0,0.44)');lsh.addColorStop(0.96,'rgba(0,0,0,0.20)');
  lsh.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=lsh;x.beginPath();
  x.arc(cx+labelR*0.025,cy+labelR*0.040,labelR*1.055,0,7);x.fill();
  /* rotating label cover */
  x.save();x.translate(cx,cy);x.rotate(vinylAngle*Math.PI/180);
  x.beginPath();x.arc(0,0,labelR,0,7);x.clip();
  if(coverImg)x.drawImage(coverImg,-labelR,-labelR,labelR*2,labelR*2);
  else{x.fillStyle=rgba(tint,1);x.fillRect(-labelR,-labelR,labelR*2,labelR*2);}
  x.restore();
  /* label static gloss + seam */
  x.save();x.beginPath();x.arc(cx,cy,labelR,0,7);x.clip();
  var lg=x.createLinearGradient(cx-labelR,cy-labelR,cx+labelR,cy+labelR);
  lg.addColorStop(0,'rgba(255,255,255,0.11)');lg.addColorStop(0.36,'rgba(255,255,255,0.02)');
  lg.addColorStop(0.64,'rgba(255,255,255,0)');lg.addColorStop(1,'rgba(0,0,0,0.16)');
  x.fillStyle=lg;x.fillRect(cx-labelR,cy-labelR,labelR*2,labelR*2);x.restore();
  x.strokeStyle='rgba(0,0,0,0.14)';x.lineWidth=1.6;
  x.beginPath();x.arc(cx,cy,labelR-0.8,0,7);x.stroke();
  /* static gloss layer (does not rotate) */
  x.save();x.beginPath();x.arc(cx,cy,R,0,7);x.clip();
  x.globalCompositeOperation='screen';
  var gg=x.createLinearGradient(cx-R,cy-R,cx+R,cy+R);
  gg.addColorStop(0,'rgba(255,255,255,0.15)');gg.addColorStop(0.32,'rgba(255,255,255,0.04)');
  gg.addColorStop(0.52,'rgba(255,255,255,0)');gg.addColorStop(0.82,'rgba(255,255,255,0.05)');
  gg.addColorStop(1,'rgba(255,255,255,0.12)');
  x.fillStyle=gg;x.fillRect(cx-R,cy-R,R*2,R*2);
  if(x.createConicGradient){
    var ag=x.createConicGradient(-Math.PI/2,cx,cy);
    ag.addColorStop(0,'rgba(255,255,255,0)');ag.addColorStop(0.12,'rgba(255,255,255,0.16)');
    ag.addColorStop(0.24,'rgba(255,255,255,0)');ag.addColorStop(0.60,'rgba(255,255,255,0)');
    ag.addColorStop(0.74,'rgba(255,255,255,0.13)');ag.addColorStop(0.88,'rgba(255,255,255,0)');
    ag.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=ag;x.beginPath();
    x.arc(cx,cy,R,0,7);x.arc(cx,cy,R*0.45,0,7,true);x.fill('evenodd');}
  x.globalCompositeOperation='source-over';
  var dw=x.createRadialGradient(cx,cy,0,cx,cy,R);
  dw.addColorStop(0.448,'rgba(0,0,0,0)');dw.addColorStop(0.458,'rgba(0,0,0,0.05)');
  dw.addColorStop(0.500,'rgba(0,0,0,0.03)');dw.addColorStop(0.545,'rgba(0,0,0,0.045)');
  dw.addColorStop(0.562,'rgba(0,0,0,0)');
  x.fillStyle=dw;x.fillRect(cx-R,cy-R,R*2,R*2);
  var eg=x.createRadialGradient(cx,cy,0,cx,cy,R);
  eg.addColorStop(0.976,'rgba(0,0,0,0)');eg.addColorStop(0.990,'rgba(255,255,255,0.14)');
  eg.addColorStop(0.997,'rgba(0,0,0,0.14)');eg.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=eg;x.fillRect(cx-R,cy-R,R*2,R*2);
  x.restore();
  x.strokeStyle='rgba(0,0,0,0.20)';x.lineWidth=1.8;
  x.beginPath();x.arc(cx,cy,R*0.997,0,7);x.stroke();
  /* needle highlight arc */
  var grooveNow=outer+(inner-outer)*clamp(p,-0.10,1);
  var tipA=tipAngle(p);
  var tipX=px+reach*Math.cos(tipA),tipY=py+reach*Math.sin(tipA);
  var tipAngDeg=Math.atan2(tipY-cy,tipX-cx)*180/Math.PI;
  x.save();x.strokeStyle='rgba(255,255,255,0.16)';x.lineWidth=2;x.lineCap='round';
  x.beginPath();
  x.arc(cx,cy,grooveNow,(tipAngDeg-12)*Math.PI/180,(tipAngDeg+14)*Math.PI/180);
  x.stroke();x.restore();
  /* tonearm base (static) */
  drawArmBase(x,px,py,unit);
  /* arm shadow passes */
  var dim=0.28,shift=unit*(0.014+0.018*raised);
  var passAlpha=clamp(dim-0.06*raised,0.10,0.30)/3;
  for(var i=0;i<3;i++){
    var spread=unit*i*(0.0035+0.002*raised);
    x.save();x.translate(px+shift+spread,py+shift*1.45+spread*0.85);
    x.rotate(swing*Math.PI/180);x.scale(1+0.022*raised,1+0.022*raised);
    drawArm(x,reach,unit,'rgba(0,0,0,'+passAlpha+')');
    x.restore();}
  x.save();x.translate(px,py);x.rotate(swing*Math.PI/180);
  x.scale(1+0.022*raised,1+0.022*raised);
  drawArm(x,reach,unit,null);
  x.restore();
}
function vGrad(x,y0,y1,stops){
  var g=x.createLinearGradient(0,y0,0,y1);
  stops.forEach(function(s){g.addColorStop(s[0],s[1]);});return g;}
function drawArmBase(x,px,py,u){
  var mw=0.148*u,mh=0.248*u,mx=px-0.074*u,my=py-0.08432*u;
  for(var i=1;i<=4;i++){var sp=i*0.003*u;
    x.fillStyle='rgba(0,0,0,0.07)';
    rr(x,mx+0.011*u-sp,my+0.017*u-sp,mw+2*sp,mh+2*sp,0.06808*u);x.fill();}
  x.fillStyle=vGrad(x,my,my+mh,[[0,'#353a43'],[0.5,'#1a1d24'],[1,'#0e1015']]);
  rr(x,mx,my,mw,mh,0.06808*u);x.fill();
  var cueX=px+0.044*u,cueY=py+0.095*u;
  x.strokeStyle='#b6bfc9';x.lineWidth=0.0055*u;x.lineCap='round';
  x.beginPath();x.moveTo(cueX,cueY);x.lineTo(cueX+0.022*u,cueY+0.014*u);x.stroke();
  x.fillStyle='#e3e8f0';x.beginPath();
  x.arc(cueX+0.024*u,cueY+0.015*u,0.0065*u,0,7);x.fill();
  function disc(cx,cy,r,ox,oy,gradR,stops){
    var g=x.createRadialGradient(cx+ox,cy+oy,0,cx,cy,gradR);
    stops.forEach(function(s){g.addColorStop(s[0],s[1]);});
    x.fillStyle=g;x.beginPath();x.arc(cx,cy,r,0,7);x.fill();}
  disc(px,py,0.058*u,-0.014*u,-0.016*u,0.066*u,[[0,'#dce3ec'],[0.5,'#9ea6b2'],[1,'#535a66']]);
  disc(px,py,0.047*u,0.008*u,0.008*u,0.048*u,[[0,'#1f232b'],[1,'#0d0f14']]);
  disc(px,py,0.039*u,-0.010*u,-0.010*u,0.042*u,[[0,'#c8d0da'],[0.5,'#7b8390'],[1,'#3b404a']]);
}
function drawArm(x,reach,u,shadow){
  var tipX=reach,tipY=0;
  var bend=13*Math.PI/180;
  var headLength=0.096*u,shaftWidth=0.020*u,shaftAt=-0.045*u;
  var socketX=tipX-Math.cos(bend)*0.128*u,socketY=tipY-Math.sin(bend)*0.128*u;
  var tangentX=socketX-Math.cos(bend)*0.047*u;
  function fill(stops,y0,y1){return shadow||vGrad(x,y0,y1,stops);}
  x.lineCap='round';x.lineJoin='round';
  /* rear stub */
  x.strokeStyle=fill([[0,'#9ea6b2'],[0.28,'#f2f6fa'],[0.55,'#c2cad4'],[1,'#6b737e']],
    shaftAt-shaftWidth*0.45,shaftAt+shaftWidth*0.45);
  x.lineWidth=shaftWidth*0.85;
  x.beginPath();x.moveTo(-0.125*u,shaftAt);x.lineTo(0,shaftAt);x.stroke();
  /* counterweight */
  var cwX=-0.118*u,cwY=shaftAt-0.026*u,cwW=0.068*u,cwH=0.052*u;
  x.fillStyle=fill([[0,'#b8c0ca'],[0.22,'#f3f6fa'],[0.52,'#b4bcc7'],[0.84,'#6e7682'],[1,'#8c94a0']],cwY,cwY+cwH);
  rr(x,cwX,cwY,cwW,cwH,0.012*u);x.fill();
  if(!shadow){
    x.fillStyle=vGrad(x,cwY,cwY+cwH,[[0,'#2d3139'],[0.5,'#14171d'],[1,'#22262e']]);
    x.fillRect(cwX+0.72*cwW,cwY+0.02*cwH,0.18*cwW,0.96*cwH);
    x.fillStyle='rgba(255,255,255,0.72)';
    x.fillRect(cwX+0.81*cwW,cwY+0.24*cwH,0.0020*u,0.22*cwH);}
  /* shaft */
  x.strokeStyle=fill([[0,'#9aa2ae'],[0.26,'#f6f9fc'],[0.52,'#c9d1dc'],[0.84,'#7b8390'],[1,'#9aa2ae']],
    shaftAt-shaftWidth*0.5,shaftAt+shaftWidth*0.5);
  x.lineWidth=shaftWidth;
  x.beginPath();x.moveTo(0,shaftAt);x.lineTo(tangentX-0.02*u,shaftAt);
  x.quadraticCurveTo(tangentX,shaftAt,socketX,socketY);x.stroke();
  if(!shadow){x.strokeStyle='rgba(255,255,255,0.34)';x.lineWidth=shaftWidth*0.22;
    x.beginPath();x.moveTo(0,shaftAt);x.lineTo(tangentX-0.02*u,shaftAt);
    x.quadraticCurveTo(tangentX,shaftAt,socketX,socketY);x.stroke();}
  /* gimbal yoke */
  var ykW=0.104*u,ykH=0.084*u,ykX=-0.052*u,ykY=-0.05376*u;
  x.fillStyle=fill([[0,'#ccd4de'],[0.26,'#f0f4f9'],[0.60,'#a2aab6'],[1,'#636b77']],ykY,ykY+ykH);
  rr(x,ykX,ykY,ykW,ykH,0.020*u);x.fill();
  if(!shadow){
    x.fillStyle='#565e6a';x.beginPath();x.arc(-0.017*u,-0.009*u,0.012*u,0,7);x.fill();
    x.fillStyle='#1f232b';x.beginPath();x.arc(-0.017*u,-0.009*u,0.0065*u,0,7);x.fill();
    x.fillStyle='#565e6a';x.beginPath();x.arc(0.022*u,-0.009*u,0.0085*u,0,7);x.fill();
    x.fillStyle='#e4ebf3';x.beginPath();x.arc(0.021*u,-0.010*u,0.0038*u,0,7);x.fill();}
  /* headshell group rotated 13deg about tip */
  x.save();x.translate(tipX,tipY);x.rotate(bend);
  var leftX=-0.109*u,leftY=-0.024*u,height=0.048*u;
  /* collar */
  x.fillStyle=fill([[0,'#aeb6c2'],[0.28,'#f0f4f9'],[0.62,'#9ea6b2'],[1,'#666e7a']],
    -0.015*u,0.015*u);
  rr(x,-0.138*u,-0.015*u,0.040*u,0.030*u,0.005*u);x.fill();
  if(!shadow){x.fillStyle='rgba(0,0,0,0.14)';
    for(var k=0;k<3;k++)x.fillRect(-0.138*u+(0.009+k*0.009)*u,-0.013*u,0.0025*u,0.026*u);}
  /* finger lift */
  x.strokeStyle=shadow||vGrad(x,leftY,leftY+height*1.5,
    [[0,'#9ea6b2'],[0.5,'#ecf1f7'],[1,'#b5bdc8']]);
  x.lineWidth=0.0068*u;
  x.beginPath();
  x.moveTo(leftX+0.56*headLength,leftY+0.85*height);
  x.quadraticCurveTo(leftX+0.78*headLength,leftY+1.48*height,
    leftX+1.12*headLength,leftY+1.38*height);x.stroke();
  /* cantilever + needle */
  x.strokeStyle=shadow||'#d5dce5';x.lineWidth=0.0046*u;
  x.beginPath();x.moveTo(-0.024*u,0.005*u);x.lineTo(0,0);x.stroke();
  x.fillStyle=shadow||'#f8fafc';
  x.beginPath();x.arc(0,0,0.0036*u,0,7);x.fill();
  /* cartridge */
  x.fillStyle=shadow||'#0e1014';
  rr(x,-0.075*u,-0.014*u,0.064*u,0.033*u,0.005*u);x.fill();
  /* headshell last */
  var noseX=leftX+headLength,noseY=leftY+0.14*height;
  x.fillStyle=fill([[0,'#2d3139'],[0.26,'#1c1f25'],[0.72,'#111317'],[1,'#0a0b0e']],
    leftY,leftY+height);
  x.beginPath();
  x.moveTo(leftX+0.01*u,leftY);
  x.lineTo(noseX-0.012*u,leftY);
  x.quadraticCurveTo(noseX,leftY,noseX,noseY);
  x.lineTo(noseX,leftY+0.78*height);
  x.quadraticCurveTo(noseX,leftY+height,noseX-0.014*u,leftY+height);
  x.lineTo(leftX+0.01*u,leftY+0.83*height);
  x.quadraticCurveTo(leftX,leftY+0.8*height,leftX,leftY+0.65*height);
  x.lineTo(leftX,leftY+0.24*height);
  x.quadraticCurveTo(leftX,leftY,leftX+0.01*u,leftY);
  x.closePath();x.fill();
  if(!shadow){[0.32,0.64].forEach(function(row){
    x.fillStyle='#9ea6b2';x.beginPath();
    x.arc(leftX+0.44*headLength,leftY+row*height,0.0038*u,0,7);x.fill();
    x.fillStyle='#23272f';x.beginPath();
    x.arc(leftX+0.44*headLength,leftY+row*height,0.0018*u,0,7);x.fill();});}
  x.restore();
}

/* ================= CASSETTE (932x1356 design coords) ================= */
var hubAngle=0,lidProgress=0,lidTarget=0,lidFrom=0,lidT0=0,lidDur=420;
var playMode=0; /* 0 repeat,1 repeat1,2 shuffle */
function tintColor(alpha){
  if(achromatic)return 'rgba(0,0,0,0)';
  return hsl(tintHue,0.32,0.72,alpha===undefined?0.35:alpha);}
function drawCassette(x,W,H){
  var shellAspect=932/1356;
  var shellW=Math.min(W*0.96,H*shellAspect);
  var shellH=shellW/shellAspect;
  var ox=(W-shellW)/2,oy=0,k=shellW/932;
  var dp=shellW/358; /* design density derivation */
  x.save();x.translate(ox,oy);x.scale(k,k);
  /* shadow */
  x.save();x.shadowColor='rgba(0,0,0,0.55)';x.shadowBlur=22*dp/k;
  x.shadowOffsetY=6*dp/k;
  x.fillStyle='rgba(0,0,0,0.08)';
  shellPath(x);x.fill();x.restore();
  drawCassetteDeck(x,dp);
  if(lidProgress<0.99)drawCassetteLid(x,dp);
  x.restore();
  return{ox:ox,oy:oy,k:k,shellW:shellW,shellH:shellH};
}
function shellPath(x){
  var r=76; /* shellW*76/932 in design coords */
  x.beginPath();x.moveTo(0,0);x.lineTo(932-r,0);
  x.arcTo(932,0,932,r,r);x.lineTo(932,1356-r);
  x.arcTo(932,1356,932-r,1356,r);x.lineTo(0,1356);x.closePath();
}
function drawCassetteDeck(x,dp){
  x.save();shellPath(x);x.clip();
  x.fillStyle='#101114';x.fillRect(0,0,932,1356);
  /* device-base rotated -90 */
  var baseW=932,baseH=baseW/(950/1338);
  if(IMG.deviceBase&&IMG.deviceBase.width){
    x.save();x.translate(466,678);x.rotate(-Math.PI/2);
    x.drawImage(IMG.deviceBase,-baseH/2,-baseW/2,baseH,baseW);
    x.restore();}
  /* cassette box in base coords: baseH tall, centred */
  var baseTop=(1356-baseH)/2;
  var cassAspect=742/1146;
  var cassW=baseW*0.6868,cassH=cassW/cassAspect;
  var cassLeft=baseW*0.8015-cassW;
  var cassTop=baseTop+(baseH-cassH)/2;
  x.save();x.shadowColor='rgba(0,0,0,0.5)';x.shadowBlur=12*dp/(932/932);
  x.shadowOffsetY=4;
  x.fillStyle='#000';rr(x,cassLeft,cassTop,cassW,cassH,10);x.fill();x.restore();
  var sx=cassW/742,sy=cassH/1146;
  var winL=cassLeft+cassW*81/742,winT=cassTop+cassH*79/1146;
  var winW=cassW*468/742,winH=cassH*992/1146;
  var hubCx=cassLeft+cassW*334/742;
  var hubTopY=cassTop+cassH*325/1146,hubBotY=cassTop+cassH*822/1146;
  var hubSize=cassW*156/742,spindleSize=cassW*135/742;
  /* cover window with hub holes */
  x.save();
  x.beginPath();rr(x,winL,winT,winW,winH,winW*0.04);
  x.arc(hubCx,hubTopY,hubSize*0.45,0,7,true);
  x.arc(hubCx,hubBotY,hubSize*0.45,0,7,true);
  x.clip('evenodd');
  if(coverImg){
    var scale=Math.max(winW/coverImg.width,winH/coverImg.height);
    var dw=coverImg.width*scale,dh=coverImg.height*scale;
    x.drawImage(coverImg,winL+(winW-dw)/2,winT+(winH-dh)/2,dw,dh);}
  else{x.fillStyle=rgba(tint,1);x.fillRect(winL,winT,winW,winH);}
  x.restore();
  /* mono body + hard-light tint excluding right holes */
  if(IMG.monoBody&&IMG.monoBody.width){
    var bodyC=mkCanvas(742,1146),bx=bodyC.getContext('2d');
    bx.drawImage(IMG.monoBody,0,0,742,1146);
    if(!achromatic){
      bx.save();bx.beginPath();bx.rect(0,0,742,1146);
      bx.arc(697,304,31,0,7,true);rr(bx,653,393,50,49,8);
      bx.arc(614,572,32,0,7,true);rr(bx,653,703,50,49,8);
      bx.arc(697,841,31,0,7,true);
      bx.clip('evenodd');
      bx.globalCompositeOperation='hard-light';
      bx.fillStyle=tintColor(0.45);bx.fillRect(0,0,742,1146);
      bx.restore();
      bx.globalCompositeOperation='destination-in';
      bx.drawImage(IMG.monoBody,0,0,742,1146);}
    x.drawImage(bodyC,cassLeft,cassTop,cassW,cassH);}
  /* left vertical label -90deg */
  x.save();
  x.translate(cassLeft+winL-cassLeft>0?cassLeft+(81/742*cassW)/2:cassLeft,
    winT+winH/2);
  x.rotate(-Math.PI/2);
  x.font='500 '+(10*dp/(932/932)*2.6)+'px sans-serif';
  x.textAlign='center';x.textBaseline='middle';
  x.fillStyle='rgba(30,34,40,0.85)';
  x.fillText(title+(artist?' · '+artist:''),0,0,winH-40*dp);
  x.restore();
  /* spindle + hub rotating 52deg/s */
  [[hubTopY,IMG.spindleTop],[hubBotY,IMG.spindleBottom]].forEach(function(pair){
    var cy=pair[0];
    [ [pair[1],spindleSize],[IMG.monoHub,hubSize] ].forEach(function(it){
      if(!it[0]||!it[0].width)return;
      x.save();x.translate(hubCx,cy);x.rotate(hubAngle*Math.PI/180);
      x.drawImage(it[0],-it[1]/2,-it[1]/2,it[1],it[1]);x.restore();});});
  x.restore();
}
function drawCassetteLid(x,dp){
  var p=lidProgress;
  var alpha=1-clamp((p-0.70)/0.30,0,1);
  x.save();x.globalAlpha=alpha;
  /* hinge left edge, rotationY=-105p perspective approx */
  var cosA=Math.cos(-105*p*Math.PI/180);
  x.translate(0,678);
  x.transform(cosA,0,Math.sin(-105*p*Math.PI/180)*-0.06,1,0,0);
  x.translate(0,-678);
  /* shell + tint excluding oval+pill */
  if(IMG.shellBg&&IMG.shellBg.width){
    x.drawImage(IMG.shellBg,0,0,932,1356);
    if(!achromatic){
      var tc=mkCanvas(932,1356),tx=tc.getContext('2d');
      tx.drawImage(IMG.shellBg,0,0);
      tx.globalCompositeOperation='hard-light';
      tx.fillStyle=tintColor(0.45);tx.fillRect(0,0,932,1356);
      tx.globalCompositeOperation='destination-in';
      tx.drawImage(IMG.shellBg,0,0);
      tx.globalCompositeOperation='destination-out';
      tx.beginPath();
      tx.ellipse(203+371/2,275+801/2,371/2,801/2,0,0,7);tx.fill();
      tx.fillRect(789,409,96,538);
      x.drawImage(tc,0,0);}}
  /* glass glare triangle clipped to oval */
  var oL=203,oT=275,oW=371,oH=801;
  x.save();x.beginPath();
  x.ellipse(oL+oW/2,oT+oH/2,oW/2,oH/2,0,0,7);x.clip();
  var gg=x.createLinearGradient(oL,oT,oL+oW*0.55,oT+oH*0.55);
  gg.addColorStop(0,'rgba(255,255,255,0.05)');
  gg.addColorStop(0.5,'rgba(255,255,255,0.14)');
  gg.addColorStop(1,'rgba(255,255,255,0.24)');
  x.fillStyle=gg;x.beginPath();
  x.moveTo(oL,oT);x.lineTo(oL+oW*0.80,oT);x.lineTo(oL,oT+oH*0.88);
  x.closePath();x.fill();x.restore();
  if(IMG.shellGlass&&IMG.shellGlass.width)x.drawImage(IMG.shellGlass,0,0,932,1356);
  /* right pill controls */
  var pillL=789,pillT=409,pillW=96,pillH=538;
  if(IMG.pillBg&&IMG.pillBg.width)
    x.drawImage(IMG.pillBg,pillL+(pillW-106)/2,pillT+(pillH-546)/2,106,546);
  var icons=['prev',playing()?'pause':'play','next','mode'];
  icons.forEach(function(ic,i){
    var cx=pillL+pillW/2;
    var cy=pillT+18*2.6+(pillH-36*2.6)*(i+0.5)/4;
    drawCassetteIcon(x,ic,cx,cy,(ic==='play'||ic==='pause'?20:18)*2.6);});
  /* bottom thickness bevel */
  var bv=x.createLinearGradient(0,1356-8*2.6,0,1356);
  bv.addColorStop(0,'rgba(0,0,0,0)');bv.addColorStop(0.55,'rgba(0,0,0,0.14)');
  bv.addColorStop(1,'rgba(0,0,0,0.28)');
  x.fillStyle=bv;x.fillRect(0,1356-8*2.6,932,8*2.6);
  /* bottom label */
  var labelW=932*0.56,labelX=388.5-labelW/2;
  var labelTop=1174,labelH=176;
  x.textAlign='center';x.textBaseline='middle';
  x.font='700 '+(15*2.6)+'px sans-serif';x.fillStyle='#43464c';
  x.fillText(title,labelX+labelW/2,labelTop+labelH*0.38,labelW-24*2.6);
  x.font='600 '+(12*2.6)+'px sans-serif';x.fillStyle='#5d6169';
  x.fillText(artist,labelX+labelW/2,labelTop+labelH*0.68,labelW-24*2.6);
  x.restore();
}
function drawCassetteIcon(x,ic,cx,cy,size){
  x.save();x.translate(cx,cy);x.fillStyle='#ffffff';x.strokeStyle='#ffffff';
  var s=size/2;
  if(ic==='play'){x.beginPath();x.moveTo(-s*0.7,-s);x.lineTo(s,-0);x.lineTo(-s*0.7,s);x.closePath();x.fill();}
  else if(ic==='pause'){x.fillRect(-s*0.75,-s,s*0.55,s*2);x.fillRect(s*0.2,-s,s*0.55,s*2);}
  else if(ic==='prev'||ic==='next'){
    var dir=ic==='prev'?-1:1;
    x.beginPath();x.moveTo(-dir*s*0.55,-s);x.lineTo(dir*s*0.45,0);
    x.lineTo(-dir*s*0.55,s);x.closePath();x.fill();
    x.fillRect(dir>0?s*0.62:-s*0.82,-s,s*0.2,s*2);}
  else{ /* mode repeat/shuffle */
    x.lineWidth=size*0.14;x.lineCap='round';
    if(playMode===2){
      x.beginPath();x.moveTo(-s,-s*0.6);x.quadraticCurveTo(0,-s*0.6,s,-s*0.6);x.stroke();
      x.beginPath();x.moveTo(-s,s*0.6);x.quadraticCurveTo(0,s*0.6,s,s*0.6);x.stroke();
      x.beginPath();x.moveTo(s*0.55,-s*0.95);x.lineTo(s,-s*0.6);x.lineTo(s*0.55,-s*0.25);x.closePath();x.fill();
      x.beginPath();x.moveTo(s*0.55,s*0.25);x.lineTo(s,s*0.6);x.lineTo(s*0.55,s*0.95);x.closePath();x.fill();
    }else{
      x.beginPath();x.arc(0,0,s*0.75,-Math.PI*0.35,Math.PI*1.15);x.stroke();
      x.beginPath();x.moveTo(s*0.75,-s*0.35);x.lineTo(s*1.05,-s*0.05);x.lineTo(s*0.35,-s*0.02);x.closePath();x.fill();
      if(playMode===1){x.font='700 '+(size*0.62)+'px sans-serif';
        x.textAlign='center';x.textBaseline='middle';x.fillText('1',0,0);}}}
  x.restore();
}

/* ================= stage / loop / interaction ================= */
function resizeCanvas(c){
  if(!c)return;
  var dpr=Math.min(2,window.devicePixelRatio||1);
  var w=Math.round(c.clientWidth*dpr),h=Math.round(c.clientHeight*dpr);
  if(w>0&&h>0&&(c.width!==w||c.height!==h)){c.width=w;c.height=h;}
}
function build(){
  var hero=document.querySelector('.cm-hero');
  if(!hero||document.querySelector('.hv-skin-stage'))return;
  stage=document.createElement('div');stage.className='hv-skin-stage';
  glCanvas=document.createElement('canvas');glCanvas.className='hv-skin-gl';
  c2d=document.createElement('canvas');c2d.className='hv-skin-2d';
  stage.appendChild(glCanvas);stage.appendChild(c2d);
  hero.appendChild(stage);
  bindStage();applySkin();
}
function applySkin(){document.documentElement.setAttribute('data-hv-skin',skin);}
function setSkin(next){skin=next;try{localStorage.setItem(KEY,skin);}catch(e){}
  applySkin();if(skin==='disc')initGL();}
function cycle(){setSkin(SKINS[(SKINS.indexOf(skin)+1)%SKINS.length]);
  if(window.HV&&HV.toast)HV.toast(
    {classic:'默认主题',disc:'3D 唱片',vinyl:'黑胶',cassette:'创意磁带'}[skin]);}
var wasPlaying=false,accum=0;
function frame(t){
  raf=requestAnimationFrame(frame);
  if(skin==='classic'||!stage){lastT=t;return;}
  var dt=Math.min(0.05,(t-(lastT||t))/1000);lastT=t;
  var isPlay=playing();
  /* disc spin 52deg/s + inertia fixed 60Hz steps */
  if(isPlay)discSpin=(discSpin+dt*52)%360;
  accum+=dt;
  while(accum>=1/60){accum-=1/60;
    rotY=(rotY+velY)%360;
    rotX=clamp(rotX+velX,-45,45);
    velY*=0.92;velX*=0.92;}
  /* vinyl spinRate tween 260/230ms */
  if(isPlay!==wasPlaying){
    spinFrom=spinRate;spinTo=isPlay?36:0;
    spinDur=isPlay?260:230;spinT0=t;wasPlaying=isPlay;}
  if(spinRate!==spinTo){
    var ft=clamp((t-spinT0)/spinDur,0,1);
    spinRate=lerp(spinFrom,spinTo,1-Math.pow(1-ft,3));
    if(ft>=1)spinRate=spinTo;}
  vinylAngle=(vinylAngle+spinRate*dt)%360;
  springStep(engage,isPlay?1:0,240,0.86,dt);
  springStep(pauseLift,isPlay?0:0.42,420,0.84,dt);
  engage.v=clamp(engage.v,-0.1,1.1);pauseLift.v=clamp(pauseLift.v,-0.1,0.6);
  /* cassette hubs 52deg/s, lid tween 420ms */
  if(isPlay)hubAngle=(hubAngle+dt*52)%360;
  if(lidProgress!==lidTarget){
    var lt=clamp((t-lidT0)/lidDur,0,1);
    var e=lt<0.5?4*lt*lt*lt:1-Math.pow(-2*lt+2,3)/2;
    lidProgress=lerp(lidFrom,lidTarget,e);
    if(lt>=1)lidProgress=lidTarget;}
  if(skin==='disc')drawDiscGL();
  else{
    resizeCanvas(c2d);
    var x=c2d.getContext('2d');
    x.setTransform(1,0,0,1,0,0);
    x.clearRect(0,0,c2d.width,c2d.height);
    if(skin==='vinyl')drawVinyl(x,c2d.width,c2d.height);
    else if(skin==='cassette')drawCassette(x,c2d.width,c2d.height);
  }
}
function toggleLid(open){
  lidFrom=lidProgress;lidTarget=open?1:0;
  lidT0=performance.now();lidDur=420;}
function bindStage(){
  var lx=0,ly=0,downX=0,downY=0,downT=0;
  stage.addEventListener('pointerdown',function(e){
    lx=downX=e.clientX;ly=downY=e.clientY;downT=Date.now();
    if(skin==='disc'){discDrag=true;
      try{stage.setPointerCapture(e.pointerId);}catch(err){}}});
  stage.addEventListener('pointermove',function(e){
    if(skin==='disc'&&discDrag){
      var scale=glCanvas&&glCanvas.clientWidth?glCanvas.width/glCanvas.clientWidth:1;
      var dx=(e.clientX-lx)*scale,dy=(e.clientY-ly)*scale;
      rotY=(rotY+dx*0.45)%360;
      rotX=clamp(rotX+dy*0.35,-45,45);
      velY=dx*0.25;velX=dy*0.18;}
    lx=e.clientX;ly=e.clientY;});
  function up(e){
    var wasDrag=discDrag;discDrag=false;
    if(Date.now()-downT>450)return;
    if(Math.hypot(e.clientX-downX,e.clientY-downY)>14)return;
    if(skin!=='cassette')return;
    var rect=stage.getBoundingClientRect();
    var fx=(e.clientX-rect.left)/rect.width;
    var fy=(e.clientY-rect.top)/rect.height;
    /* pill buttons: shell centred, pill at 789/932..885/932 x,
       409/1356..947/1356 y in design coords; approximate in stage
       fractions via shell geometry */
    var shellAspect=932/1356;
    var shellW=Math.min(rect.width*0.96,rect.height*shellAspect);
    var shellH=shellW/shellAspect;
    var ox=(rect.width-shellW)/2;
    var dx=((e.clientX-rect.left)-ox)/shellW*932;
    var dy=((e.clientY-rect.top))/shellH*1356;
    if(lidProgress<0.5&&dx>=789&&dx<=885&&dy>=409&&dy<=947){
      var idx=Math.floor((dy-409)/538*4);
      cassetteAction(idx);return;}
    if(lidProgress<0.5&&dx>=466&&dy>=1356*0.83){toggleLid(true);return;}
    if(lidProgress>=0.5&&(dx<932*0.12||(dx>=932*0.78&&dy>=1356*0.83))){
      toggleLid(false);return;}
    if(lidProgress>=0.5)cassetteAction(1);
  }
  stage.addEventListener('pointerup',up);
  stage.addEventListener('pointercancel',function(){discDrag=false;});
}
function cassetteAction(idx){
  var audio=document.getElementById('music-audio');
  if(idx===1){if(audio){if(audio.paused)audio.play();else audio.pause();}return;}
  if(idx===3){playMode=(playMode+1)%3;
    if(window.HV&&HV.toast)HV.toast(['列表循环','单曲循环','随机播放'][playMode]);
    return;}
  var sel=idx===0?'.cm-prev':'.cm-next';
  var btn=document.querySelector(sel);
  if(btn)btn.click();
}
/* long-press cover cycles theme */
var holdTimer=0,holdX=0,holdY=0,suppressClick=0;
document.addEventListener('pointerdown',function(e){
  if(!e.target.closest||!e.target.closest('.cm-art-stage,.hv-skin-stage'))return;
  holdX=e.clientX;holdY=e.clientY;clearTimeout(holdTimer);
  holdTimer=setTimeout(function(){holdTimer=0;
    suppressClick=Date.now()+600;cycle();},550);},true);
document.addEventListener('pointermove',function(e){
  if(holdTimer&&Math.hypot(e.clientX-holdX,e.clientY-holdY)>12){
    clearTimeout(holdTimer);holdTimer=0;}},true);
['pointerup','pointercancel'].forEach(function(type){
  document.addEventListener(type,function(){
    clearTimeout(holdTimer);holdTimer=0;},true);});
document.addEventListener('click',function(e){
  if(Date.now()<suppressClick&&e.target.closest&&
     e.target.closest('.cm-art-stage,.hv-skin-stage')){
    e.preventDefault();e.stopImmediatePropagation();}},true);
var mo=new MutationObserver(function(){
  if(!document.querySelector('.hv-skin-stage'))build();syncMeta();});
function init(){
  loadAssets();build();syncMeta();applySkin();
  if(skin==='disc')initGL();
  mo.observe(document.body,{childList:true,subtree:true,
    attributes:true,attributeFilter:['src']});
  setInterval(syncMeta,1500);
  raf=requestAnimationFrame(frame);
}
if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',init);
else init();
window.HVPlayerSkins={setSkin:setSkin,cycle:cycle,
  getSkin:function(){return skin;}};
})();
