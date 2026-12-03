(function(root){
 'use strict';
 const $=id=>document.getElementById(id),d=root.ATLAS_WEATHER_MULTI,core=root.AtlasWeatherCore.create(d),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=(v,n=1)=>v===null||v===undefined?'資料不足':v.toLocaleString('zh-TW',{minimumFractionDigits:n,maximumFractionDigits:n}),temp=v=>v===null?'資料不足':num(v)+'°C';
 let map,layer,markers=new Map(),point=null,isGroup=false;
 const choice=()=> $('weatherStation')?.value||'nearest',period=()=> $('weatherDate')?.value||'common',station=p=>core.station(choice(),p||point),selected=s=>core.selected(s,period());
 function table(s){return `<div class="weather-table-wrap"><table><caption>${esc(s.name)}站 · 研究日10:00</caption><thead><tr><th>日期</th><th>氣溫°C</th><th>濕度%</th><th>風速m/s</th><th>體感°C</th></tr></thead><tbody>${s.rows.map(r=>`<tr><td>${esc(r.date)}</td><td>${num(r.air_c)}</td><td>${num(r.rh_pct,0)}</td><td>${num(r.wind_ms)}</td><td>${num(r.apparent_c)}</td></tr>`).join('')}</tbody></table></div>`;}
 function updateReadout(){
  const s=station(),r=selected(s),el=$('weatherReadout');el.hidden=!point||isGroup||!$('showWeather').checked;
  if(!el.hidden)el.innerHTML=`<div class="metric-grid"><div class="metric"><span>測站氣溫</span><strong>${temp(r.air_c)}</strong></div><div class="metric"><span>換算體感</span><strong>${temp(r.apparent_c)}</strong></div></div><p class="context-note">${esc(s.name)}站 · ${esc(r.period)}<br>${choice()==='nearest'?'依水平距離最近':'手動指定'} · 距選點${num(AtlasWeatherCore.distance(point,s)/1000,2)}km · 站址高程${num(s.elevation_m)}m。${r.valid_days<r.total_days?`體感完整${r.valid_days}/${r.total_days}日，缺日不作同期間平均。`:''}測站背景參考，非路段實測。</p>`;
  $('weatherAdvancedBody').innerHTML=`<p>${esc(s.name)} ${s.id} · ${esc(s.type)}<br>站址：${esc(s.address)}<br>氣溫完整${r.valid_air_days}/${r.total_days}日；體感完整${r.valid_days}/${r.total_days}日。</p>${table(s)}<p>預設2025共同四日，各指標須所選日期全部完整才取平均；七日查詢中，2026其他站未封裝，沒有拿臺北站補值。信義2025-08-23氣溫缺測。平均體感先逐日換算。</p><p>AT＝1.04T＋0.2e−0.65V−2.7；e＝RH/100×6.105×exp[17.27T/(237.7＋T)]。使用測站氣溫、濕度與風速，未以地表溫度代入。</p><p>最近站僅依水平距離，未作地形、高程或局地風場校正。儀器高度未核實；部分站址有遷移紀錄，站址高程不等於儀器高度。保留來源品質旗標，未進行完整官方旗標認證。非即時或全年平均。</p><p><a href="多測站氣象來源.json" target="_blank">測站來源、缺值與排除清單</a> · <a href="https://climate.cwa.gov.tw/HighTemperature" target="_blank" rel="noopener">氣象署公式</a></p><button type="button" data-weather-download>下載此站七日紀錄</button>`;
 }
 function markerPopup(s){const r=selected(s);return `<strong>${esc(s.name)}站 ${s.id}</strong><p>${esc(r.period)}<br>氣溫 ${temp(r.air_c)}<br>換算體感 ${temp(r.apparent_c)}</p><p>氣溫${r.valid_air_days}/${r.total_days}日 · 體感${r.valid_days}/${r.total_days}日<br>站址高程 ${num(s.elevation_m)}m</p><button type="button" data-weather-pick="${s.id}">採用此測站</button>`;}
 function display(){
  if(!map)return;const enabled=$('showWeather').checked;$('weatherSettings').hidden=!enabled;const s=station(),r=selected(s);
  for(const a of d.stations){const m=markers.get(a.id),v=selected(a),label=`${esc(a.name)} ${v.apparent_c===null?'缺測':num(v.apparent_c)+'°'}`;m.setIcon(L.divIcon({className:'weather-station-marker',html:`<span class="${a.id===s.id?'is-reference':''} ${v.apparent_c===null?'is-missing':''}"></span>`,iconSize:[24,24],iconAnchor:[12,12]}));m.setTooltipContent(label);m.setPopupContent(markerPopup(a));if(map.getZoom()>=13)m.openTooltip();else m.closeTooltip();}
  if(enabled){if(!map.hasLayer(layer))layer.addTo(map);}else if(map.hasLayer(layer))map.removeLayer(layer);
  $('weatherSummary').textContent=`${s.name}站 · ${r.period}：氣溫${temp(r.air_c)}／體感${temp(r.apparent_c)}。`;$('weatherSelectionNote').textContent=choice()==='nearest'?(point?'依選點水平距離最近；缺值不改用較遠站。':'尚未選點，先顯示臺北站參考。'):'使用手動指定測站。';updateReadout();
 }
 function csv(headers,rows,file){const quote=v=>v===null||v===undefined?'資料不足':'"'+String(v).replace(/"/g,'""')+'"',str='\uFEFF'+[headers,...rows].map(r=>r.map(quote).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([str],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function download(){const s=station();csv(['日期','測站編號','測站','站址高程_m','觀測時間_臺北','氣溫_C','相對濕度_pct','風速_m_s','換算體感_C','紀錄狀態','原始品質旗標','來源檔','資料版本'],s.rows.map(r=>[r.date,s.id,s.name,s.elevation_m,r.observed_at,r.air_c,r.rh_pct,r.wind_ms,r.apparent_c,r.status,JSON.stringify(r.source_flags),r.source_file,d.version]),`${s.name}站_七個研究日_觀測與缺值.csv`);}
 function mount(m){
  map=m;layer=L.layerGroup();
  for(const s of d.stations){for(const r of s.rows){const at=AtlasWeatherCore.apparent(r.air_c,r.rh_pct,r.wind_ms);if((at===null)!==(r.apparent_c===null)||(at!==null&&Math.abs(at-r.apparent_c)>1e-8))throw Error('多測站體感換算不一致');}const marker=L.marker([s.latitude,s.longitude],{icon:L.divIcon({className:'weather-station-marker',html:'<span></span>',iconSize:[24,24],iconAnchor:[12,12]}),title:s.name+'站氣溫與體感',keyboard:true,bubblingMouseEvents:false}).bindTooltip('',{permanent:true,direction:'top',className:'weather-station-tip',offset:[0,-8]}).bindPopup('',{maxWidth:280}).addTo(layer);markers.set(s.id,marker);const o=document.createElement('option');o.value=s.id;o.textContent=`${s.name} ${s.id}（${num(s.elevation_m,0)}m）`;$('weatherStation').append(o);}
  for(const date of d.dates){const o=document.createElement('option');o.value=date;o.textContent=date+' 10:00';$('weatherDate').append(o);}
  $('weatherDate').onchange=display;$('weatherStation').onchange=display;$('showWeather').onchange=display;$('weatherDownload').onclick=download;
  $('weatherLocate').onclick=()=>{const s=station();map.setView([s.latitude,s.longitude],15);markers.get(s.id).openPopup();};
  $('weatherAdvancedBody').onclick=e=>{if(e.target.closest('[data-weather-download]'))download();};
  document.addEventListener('click',e=>{const b=e.target.closest('[data-weather-pick]');if(!b)return;$('weatherStation').value=b.dataset.weatherPick;display();map.closePopup();});
  map.on('zoomend',()=>{if($('showWeather').checked)for(const marker of markers.values()){if(map.getZoom()>=13)marker.openTooltip();else marker.closeTooltip();}});
  display();
 }
 function update(p,group=false){point=p;isGroup=group;display();}
 const exportHeaders=['背景測站','氣象參考時段','背景氣溫_C','背景換算體感_C','氣象完整日數','測站距參考點_m','氣象資料版本','氣象空間口徑','氣溫完整日數','氣象應有日數','測站站址高程_m','測站選擇方式'];
 function exportValues(p){const s=station(p),r=selected(s);return [s.name+' '+s.id,r.period,r.air_c,r.apparent_c,r.valid_days,AtlasWeatherCore.distance(p,s),d.version,d.spatial_scope,r.valid_air_days,r.total_days,s.elevation_m,choice()==='nearest'?'依各列參考點最近測站':'手動指定'];}
 root.CwaWeather={apparent:AtlasWeatherCore.apparent,mount,update,exportHeaders,exportValues};
})(typeof window==='undefined'?globalThis:window);
