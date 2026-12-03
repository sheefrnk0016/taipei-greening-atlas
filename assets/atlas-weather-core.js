(function(root){
 'use strict';
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 function apparent(t,rh,v){if(![t,rh,v].every(finite)||t< -50||t>60||rh<0||rh>100||v<0||v>100)return null;return 1.04*t+.2*(rh/100*6.105*Math.exp(17.27*t/(237.7+t)))-.65*v-2.7;}
 function distance(p,s){if(!p)return null;const rad=Math.PI/180,a=p[0]*rad,b=s.latitude*rad,dl=(s.longitude-p[1])*rad,dy=b-a;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dy/2)**2+Math.cos(a)*Math.cos(b)*Math.sin(dl/2)**2)));}
 function create(d){
  function station(id,p){return id!=='nearest'?d.stations.find(s=>s.id===id)||null:p?d.stations.slice().sort((a,b)=>distance(p,a)-distance(p,b)||a.id.localeCompare(b.id))[0]:d.stations.find(s=>s.id==='466920');}
  function selected(s,period){const dates=period==='common'?d.common_dates:period==='mean'?d.dates:[period],rows=dates.map(date=>s.rows.find(r=>r.date===date)),valid=k=>rows.filter(r=>r&&finite(r[k])).length,mean=k=>valid(k)===dates.length?rows.reduce((a,r)=>a+r[k],0)/dates.length:null;return {period:period==='common'?'2025共同四個研究日10:00平均':period==='mean'?'七個研究日10:00平均':period+' 10:00',air_c:mean('air_c'),rh_pct:mean('rh_pct'),wind_ms:mean('wind_ms'),apparent_c:mean('apparent_c'),valid_days:valid('apparent_c'),valid_air_days:valid('air_c'),total_days:dates.length,dates};}
  return {station,selected,data:d};
 }
 root.AtlasWeatherCore={create,apparent,distance};
})(typeof window==='undefined'?globalThis:window);
