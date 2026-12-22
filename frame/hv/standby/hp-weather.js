/* HomeView standby face: Weather (HomePlay port).
   Design ported from WeatherFace.swift in HomePlay by surfine
   (github.com/surfine/HomePlay), licensed under GPL-3.0; this module is
   likewise distributed under GPL-3.0 (see LICENSE). Reimplemented in
   ES5 for the 1280x800 frame: full-bleed sky by condition and night,
   seeded cloud puffs, rain/snow/stars, glass temperature, and sunset/wind/humidity/AQI along the bottom.
   Contract: window.HVHPweather.mount(slide, ctx) -> slide, with
   ctx.frame() -> data.frame, ctx.kind(code, isDay) -> condition text.
   slide.tick re-renders (called per minute). */
(function(){
  'use strict';
  function num(v){return v!==null&&v!==undefined&&v!==''&&isFinite(+v)?+v:null;}
  function pad(n){return n<10?'0'+n:''+n;}
  function localTime(){
    if(window.HV&&HV.local){var t=HV.local();return {h:t.h,mi:t.mi};}
    var d=new Date();return {h:d.getHours(),mi:d.getMinutes()};
  }
  function kindText(ctx,code,isDay){
    if(ctx&&ctx.kind){var s=ctx.kind(code,isDay);if(s)return s;}
    if(code==null)return '天气';
    if(code===0)return '晴朗';if(code===1)return '晴间多云';if(code===2)return '多云';
    if(code===3)return '阴天';if(code===45||code===48)return '有雾';
    if(code>=51&&code<=57)return '小雨';if(code>=61&&code<=67)return '有雨';
    if(code>=71&&code<=77)return '有雪';if(code>=80&&code<=82)return '阵雨';
    if(code===85||code===86)return '阵雪';if(code>=95)return '雷阵雨';
    return '天气';
  }
  /* WMO weather code -> sky family */
  function skyOf(code){
    if(code==null)return 'partly';
    if(code===0)return 'clear';
    if(code===1||code===2)return 'partly';
    if(code===3)return 'cloudy';
    if(code===45||code===48)return 'fog';
    if((code>=71&&code<=77)||code===85||code===86)return 'snow';
    if(code>=95)return 'storm';
    if(code>=51)return 'rain';
    return 'partly';
  }
  function isNight(frame,wx){
    if(wx&&wx.is_day!==null&&wx.is_day!==undefined)return !wx.is_day;
    if(window.HVWeather&&HVWeather.isNight)return HVWeather.isNight(frame);
    var h=localTime().h;return h<6||h>=19;
  }
  /* deterministic scatter so the sky is identical on every render */
  function rng(seed){var s=seed>>>0;return function(){s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
  function puffs(sky,night){
    var count={clear:5,partly:9,cloudy:12,rain:10,storm:10,snow:8,fog:6}[sky]||8;
    var base={clear:.34,partly:.55,cloudy:.6,rain:.5,storm:.5,snow:.55,fog:.4}[sky]||.5;
    if(night)base*=.45;
    var r=rng(20261221),h='',i,x,y,w,hh,o;
    for(i=0;i<count;i++){
      x=Math.round(-160+r()*1180);y=Math.round(-70+r()*470);
      w=Math.round(280+r()*340);hh=Math.round(w*(.3+r()*.14));
      o=(base*(.55+r()*.7)).toFixed(2);
      h+='<div class="hpw-puff" style="left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+hh+'px;opacity:'+o+'"></div>';
    }
    return h;
  }
  function rain(){
    var r=rng(7101),h='',i;
    for(i=0;i<72;i++){
      h+='<div class="hpw-rain" style="left:'+Math.round(r()*1320-40)+'px;top:'+Math.round(r()*760)+'px;height:'+Math.round(42+r()*52)+'px;opacity:'+(.28+r()*.5).toFixed(2)+'"></div>';
    }
    return h;
  }
  function snow(){
    var r=rng(9202),h='',i,s;
    for(i=0;i<96;i++){
      s=(3+r()*5).toFixed(1);
      h+='<div class="hpw-snow" style="left:'+Math.round(r()*1270)+'px;top:'+Math.round(r()*780)+'px;width:'+s+'px;height:'+s+'px;opacity:'+(.4+r()*.6).toFixed(2)+'"></div>';
    }
    return h;
  }
  function stars(){
    var r=rng(4303),h='',i,s;
    for(i=0;i<120;i++){
      s=(1.5+r()*2.2).toFixed(1);
      h+='<div class="hpw-star" style="left:'+Math.round(r()*1270)+'px;top:'+Math.round(r()*560)+'px;width:'+s+'px;height:'+s+'px;opacity:'+(.3+r()*.7).toFixed(2)+'"></div>';
    }
    return h;
  }
  function fogBands(){
    var h='',i;
    for(i=0;i<5;i++)h+='<div class="hpw-fogband" style="top:'+(150+i*128)+'px;opacity:'+(.5+((i*37)%40)/80).toFixed(2)+'"></div>';
    return h;
  }
  /* simple multicolour condition glyph, drawn for this port */
  function condIcon(sky,night){
    var sun='<g stroke="#ffb340" stroke-width="3.4" stroke-linecap="round"><path d="M22 4v5M22 35v5M4 22h5M35 22h5M9.3 9.3l3.5 3.5M31.2 31.2l3.5 3.5M9.3 34.7l3.5-3.5M31.2 12.8l3.5-3.5"/></g><circle cx="22" cy="22" r="10.5" fill="#ffd60a"/>';
    var moon='<path d="M40 36A17 17 0 0 1 20 12a17 17 0 1 0 20 24z" fill="#f5eeda"/><path d="M46 10l1.6 4.2L52 16l-4.4 1.8L46 22l-1.6-4.2L40 16l4.4-1.8z" fill="#ffe9a8"/>';
    var cloud='<path d="M18 50h30a11 11 0 0 0 1.2-21.9A16.5 16.5 0 0 0 17.4 31 9.5 9.5 0 0 0 18 50z" fill="#ffffff"/>';
    var cloudGrey='<path d="M18 50h30a11 11 0 0 0 1.2-21.9A16.5 16.5 0 0 0 17.4 31 9.5 9.5 0 0 0 18 50z" fill="#dfe6ee"/>';
    var cloudBack='<path d="M14 38h26a9.5 9.5 0 0 0 1-18.9A14 14 0 0 0 13.8 22 8 8 0 0 0 14 38z" fill="#aebccb"/>';
    var body='';
    if(sky==='clear')body=night?moon:'<g transform="translate(10 10)">'+sun+'</g>';
    else if(sky==='partly')body=(night?'<g transform="translate(-4 -6) scale(.82)">'+moon+'</g>':'<g transform="translate(-5 -7)">'+sun+'</g>')+'<g transform="translate(8 10) scale(.92)">'+cloud+'</g>';
    else if(sky==='cloudy')body='<g transform="translate(6 -2)">'+cloudBack+'</g><g transform="translate(2 12) scale(.96)">'+cloud+'</g>';
    else if(sky==='rain')body='<g transform="translate(0 -8)">'+cloudGrey+'</g><g stroke="#7ec3ff" stroke-width="4" stroke-linecap="round"><path d="M22 48l-3 8M34 48l-3 8M46 48l-3 8"/></g>';
    else if(sky==='storm')body='<g transform="translate(0 -8)">'+cloudGrey+'</g><path d="M36 42l-9 13h7l-4 9 12-14h-7.5l5-8z" fill="#ffd60a"/>';
    else if(sky==='snow')body='<g transform="translate(0 -8)">'+cloud+'</g><g stroke="#eaf6ff" stroke-width="2.8" stroke-linecap="round"><path d="M20 47v9M16 49.5l8 4M24 49.5l-8 4M42 47v9M38 49.5l8 4M46 49.5l-8 4"/></g>';
    else if(sky==='fog')body='<g transform="translate(0 -12) scale(.94)">'+cloudGrey+'</g><g stroke="#eef3f7" stroke-width="4" stroke-linecap="round"><path d="M14 48h36M20 57h28"/></g>';
    else body=cloud;
    return '<svg class="hpw-cond-ic" viewBox="0 0 64 64" aria-hidden="true">'+body+'</svg>';
  }
  var MIC={
    sunset:'<path d="M4 19h16M6.5 22h11M12 3v5M9.5 5.5L12 8l2.5-2.5M6 15.5a6 6 0 0 1 12 0"/>',
    wind:'<path d="M3 8h10.5a3 3 0 1 0-3-3M2 12.5h14.5a3 3 0 1 1-3 3M3 17h7"/>',
    drop:'<path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z"/>',
    leaf:'<path d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-13.5 15M5 19c2-5 5.5-8.5 10-11"/>'
  };
  function metric(icon,value,label){
    return '<div class="hpw-metric"><div class="hpw-metric-row">'+
      '<svg class="hpw-metric-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+MIC[icon]+'</svg>'+
      '<span class="hpw-metric-val">'+value+'</span></div>'+
      '<div class="hpw-metric-label">'+label+'</div></div>';
  }
  function esc(s){
    if(window.HV&&HV.esc)return HV.esc(s);
    return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});
  }
  function render(d,ctx){
    var frame=null;
    try{frame=ctx&&ctx.frame?ctx.frame():null;}catch(ignore){frame=null;}
    var wx=frame&&frame.weather?frame.weather:null;
    var has=!!(wx&&num(wx.temp_f)!==null);
    var day0=wx&&wx.days&&wx.days.length?wx.days[0]:null;
    var code=has?(num(wx.code)!==null?num(wx.code):(day0?num(day0.code):null)):null;
    var sky=has?skyOf(code):'partly';
    var night=isNight(frame,has?wx:null);
    var t=localTime();
    var cond=has?kindText(ctx,code,wx.is_day):'天气';
    var hi=has?num(wx.hi_f):null,lo=has?num(wx.lo_f):null,temp=has?num(wx.temp_f):null;
    if(hi===null&&day0)hi=num(day0.hi_f);if(lo===null&&day0)lo=num(day0.lo_f);
    if(hi!==null&&temp!==null)hi=Math.max(hi,temp);
    if(lo!==null&&temp!==null)lo=Math.min(lo,temp);
    var hilo='最高'+(hi===null?'--':Math.round(hi))+'° 最低'+(lo===null?'--':Math.round(lo))+'°';
    var hint='';
    if(!has)hint='<div class="hpw-hint">'+(frame&&frame.loading&&!frame.requires_location?'正在读取天气…':'未设置城市')+'</div>';
    var sunsetRaw=has?(typeof wx.sunset==='string'?wx.sunset:(day0&&typeof day0.sunset==='string'?day0.sunset:'')):'';
    var sunset=sunsetRaw.indexOf('T')>=0?sunsetRaw.slice(11,16):'--:--';
    var windVal='--',windLabel='风速';
    if(has){
      if(window.HVWeather&&HVWeather.wind)windVal=HVWeather.wind(wx);
      else if(num(wx.wind_mph)!==null)windVal=Math.round(wx.wind_mph)+' '+((window.HV&&HV.cfg&&HV.cfg.wind_unit)||'mph');
      if(num(wx.wind_mph)===null&&wx.wind_level)windLabel='风力';
    }
    var hum=has?num(wx.humidity!=null?wx.humidity:wx.humidity_pct):null;
    var aqi=null;
    if(frame&&frame.aqi)aqi=num(frame.aqi.value!=null?frame.aqi.value:frame.aqi.us_aqi);
    if(aqi===null&&window.HVWeather&&HVWeather.aqi)aqi=num(HVWeather.aqi(frame));
    var fx=puffs(sky,night);
    if(night&&(sky==='clear'||sky==='partly'))fx+=stars();
    if(sky==='rain'||sky==='storm')fx+=rain();
    if(sky==='snow')fx+=snow();
    if(sky==='fog')fx+=fogBands();
    if(sky==='storm')fx+='<svg class="hpw-bolt" viewBox="0 0 64 64" aria-hidden="true"><path d="M38 2L14 38h15l-7 24 30-40H36z" fill="rgba(255,214,10,.5)"/></svg>';
    /* keep the crossfade 'on' class the stage toggles on the slide */
    d.className='slide f-hp-weather hpw-sky-'+sky+(night?' hpw-night':'')+(has?'':' hpw-empty')+(d.classList&&d.classList.contains('on')?' on':'');
    d.innerHTML=
      '<div class="hpw-sky"></div>'+
      ((sky==='clear'||sky==='partly')&&!night?'<div class="hpw-glow"></div>':'')+
      '<div class="hpw-fx">'+fx+'</div>'+
      '<div class="hpw-shade"></div>'+
      '<div class="hpw-tl"><div class="hpw-cond">'+condIcon(sky,night)+'<span>'+esc(cond)+'</span></div>'+
      '<div class="hpw-hilo">'+hilo+'</div>'+hint+'</div>'+
      '<div class="hpw-time">'+pad(t.h)+':'+pad(t.mi)+'</div>'+
      '<div class="hpw-temp">'+(temp===null?'--':Math.round(temp))+'<span class="hpw-deg">°</span></div>'+
      '<div class="hpw-bottom">'+
        metric('sunset',esc(sunset),'日落')+
        metric('wind',esc(windVal),windLabel)+
        metric('drop',hum===null?'--%':Math.round(hum)+'%','湿度')+
        metric('leaf',aqi===null?'--':String(Math.round(aqi)),'AQI')+
      '</div>';
  }
  function mount(d,ctx){
    render(d,ctx||{});
    d.tick=function(){render(d,ctx||{});};
    return d;
  }
  window.HVHPweather={mount:mount};
})();
