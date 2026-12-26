(function(){'use strict';
var box=document.getElementById('status-battery'),level=document.getElementById('status-battery-level'),fill=document.getElementById('status-battery-fill');
if(!box||!level||!fill)return;
function render(d){
  var pct=d&&typeof d.battery_level==='number'?d.battery_level:-1;
  if(pct<0){box.hidden=true;return;}
  pct=Math.max(0,Math.min(100,Math.round(pct)));
  var charging=!!(d&&d.battery_charging);
  box.hidden=false;
  level.textContent=pct;
  fill.style.width=pct+'%';
  box.classList.toggle('is-charging',charging);
  box.classList.toggle('is-low',!charging&&pct<=20);
  box.setAttribute('aria-label','电量 '+pct+'%'+(charging?'，充电中':''));
}
function poll(){
  fetch('/api/hv/launcher-status',{cache:'no-store',credentials:'same-origin'})
    .then(function(r){return r.ok?r.json():null;})
    .then(render,function(){});
}
poll();
setInterval(poll,30000);
document.addEventListener('visibilitychange',function(){if(!document.hidden)poll();});
})();
