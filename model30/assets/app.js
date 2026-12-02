(function(){
 'use strict';
 const $=id=>document.getElementById(id),M=window.MODEL30_META,B=window.MODEL30_MAP,C=Model30Core.create(M,MODEL30_BYTES,proj4),H100=TaipeiLayerCore.create100(HEAT100_META,HEAT100_ROWS,proj4,B.districts);
 const n=(v,d=1)=>v===null||v===undefined||!Number.isFinite(v)?'資料不足':v.toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const percent=v=>v===null?'資料不足':n(v*100,1)+'%';
 const metric=(title,value)=>`<div class="metric"><span>${esc(title)}</span><strong>${esc(value)}</strong></div>`;
 const state={type:'roads',filtered:[],limit:50,selection:null,point:null,google:'street',armed:false};
 const map=L.map('map',{zoomControl:false,preferCanvas:true,minZoom:10,maxZoom:19});L.control.zoom({position:'topright'}).addTo(map);L.control.scale({imperial:false,position:'bottomleft'}).addTo(map);CwaWeather.mount(map);
 const shared=L.canvas({padding:.3,tolerance:6});
 for(const [name,z]of [['surface',230],['background',250],['boundaries',260],['original',270],['planning',320],['paths',400],['selection',450]]){map.createPane(name);map.getPane(name).style.zIndex=z;}
 for(const pane of ['surface','background','boundaries','original','planning','selection'])map.getPane(pane).style.pointerEvents='none';
 const rivers=L.geoJSON(B.rivers,{pane:'background',interactive:false,style:{stroke:false,fillColor:'#ccdde0',fillOpacity:.9}}).addTo(map);
 const districts=L.geoJSON(B.districts,{pane:'boundaries',interactive:false,style:{color:'#9dafa6',weight:1.1,fillOpacity:0}}).addTo(map);
 const baseRoads=L.geoJSON(B.roads,{pane:'background',interactive:false,style:{color:'#c4cdc6',weight:1,opacity:.65}}).addTo(map);
 const baseline=L.geoJSON(B.baseline_grids,{pane:'original',interactive:false,style:{color:'#476797',weight:1.3,dashArray:'4 3',fillOpacity:0}});
 const villages=L.geoJSON(window.MODEL30_VILLAGES,{pane:'boundaries',interactive:false,style:{color:'#a4b195',weight:.7,dashArray:'3 3',fillOpacity:0}});
 const districtFocus=L.geoJSON(null,{pane:'original',interactive:false,style:{color:'#27694e',weight:2.5,dashArray:'6 4',fillOpacity:0}}).addTo(map);
 const home=()=>map.fitBounds(districts.getBounds(),{padding:[18,18],animate:false});home();
 let planningImage=null,heatImage=null;const legendColors=['#e6eedc','#d2e4bc','#b9d39b','#76a15c','#245e41'];
 function color(v){return v===null?'#a4aaa7':v<60?legendColors[0]:v<75?legendColors[1]:v<85?legendColors[2]:v<95?legendColors[3]:legendColors[4];}
 const key=(colors,labels)=>`<div class="color-key">${colors.map((c,i)=>`<i style="background:${c}"></i><span>${labels[i]}</span>`).join('')}</div>`;
 function displayPlanning(){
  if(planningImage){map.removeLayer(planningImage);planningImage=null;}
  const enabled=$('showPlanning').checked,choice=$('planningScope').value,pixels=$('showPixels').checked;
  $('planningSettings').classList.toggle('inactive',!enabled);$('pixelSettings').hidden=!pixels;
  if(enabled&&pixels)planningImage=L.imageOverlay(`assets/${choice==='priority'?'priority30.png':'scores30.png'}?v=20261202-green`,M.image_bounds,{pane:'planning',interactive:false,opacity:Number($('planningOpacity').value)/100,className:'score-image planning-image'}).addTo(map);
  if(enabled&&$('showRoads').checked){if(!map.hasLayer(roads))roads.addTo(map);}else if(map.hasLayer(roads))map.removeLayer(roads);
  $('legend').hidden=!enabled||(!pixels&&!$('showRoads').checked);
  const all=pixels&&choice==='score';$('legend').innerHTML=`<strong>增綠規劃 · 優先分數</strong>${key(all?legendColors:legendColors.slice(2),all?['<60','60–75','75–85','85–95','≥95']:['80–85','85–95','95–100'])}<p>${pixels?(choice==='priority'?`30m第一級門檻 ${n(M.summary.first_tier_cutoff,2)}`:'30m全部可評分像元；灰色資料不足。'):'綠線：道路規劃；灰線：無新第一級依據。'}<br>綠點：公園名錄。</p>`;
 }
 function displayHeat(){
  if(heatImage){map.removeLayer(heatImage);heatImage=null;}
  const enabled=$('layerHeat').checked,resolution=$('heatResolution').value;
  $('heatSettings').classList.toggle('inactive',!enabled);$('heatSettings').hidden=!enabled;$('heatLegend').hidden=!enabled;document.querySelector('.map-wrap').classList.toggle('heat-open',enabled);
  if(enabled)heatImage=L.imageOverlay(`assets/${resolution==='100'?'mean100.png':'mean30.png'}`,M.image_bounds,{pane:'surface',interactive:false,opacity:Number($('heatOpacity').value)/100,className:'score-image heat-image'}).addTo(map);
  $('heatCoverage').textContent=resolution==='100'?`${n(H100.meta.valid,0)}格有觀測 · ${n(H100.meta.missing,0)}格資料不足`:'294,924像元有觀測 · 3,423像元資料不足';
  $('heatLegend').innerHTML=`<strong>平均地表溫度 · °C</strong><small>2025–2026 · 7個研究觀測日</small>${key(['#4575b4','#91bfdb','#e0f3f8','#fee090','#fdae61','#f46d43','#a50026','#9ca3af'],['<30','30–35','35–40','40–45','45–50','50–55','≥55','資料不足'])}<p>${resolution==='100'?'100m研究網格':'30m產品像元 · 熱紅外原生100m'}<br>有效觀測平均；非氣溫。<br>綠色為增綠規劃，可同時顯示。</p>`;
  updateHeatReadout();
 }
 function updateHeatReadout(){
  CwaWeather.update(state.point,state.selection?.type==='group');
  const el=$('heatReadout');el.hidden=!$('layerHeat').checked||!state.point||state.selection?.type==='group';if(el.hidden)return;
  const resolution=$('heatResolution').value,p=resolution==='100'?H100.lookup(...state.point):C.lookup(...state.point),mean=resolution==='100'?p?.mean_c:p?.mean,days=resolution==='100'?p?.valid_days:p?.count;
  el.innerHTML=`<span>圖層：${resolution==='100'?'100公尺研究網格':'30公尺產品像元'}平均地表溫度</span><strong>${mean===null||mean===undefined?'資料不足':n(mean)+'°C'}</strong><small>有效 ${days??0} / 7 日；依小人選點查詢</small>`;
 }
 function roadDisplayScore(p){return p.score30;}
 const roads=L.geoJSON(B.corridors,{pane:'paths',renderer:shared,style:f=>({color:f.properties.score30===null?'#aeb7b1':color(f.properties.score30),weight:f.properties.score30===null?2:3.5,opacity:.9}),onEachFeature:(f,layer)=>{layer.bindTooltip(`${f.properties.name} · ${f.properties.id} · ${n(f.properties.score30)}`,{sticky:true});layer.on('click',e=>{L.DomEvent.stopPropagation(e);selectRoad(f,true);});}}).addTo(map);
 const parks=L.layerGroup();
 for(const p of B.parks){const marker=L.circleMarker([p.latitude,p.longitude],{pane:'paths',renderer:shared,radius:4,color:'#fff',weight:1.2,fillColor:'#407b51',fillOpacity:.9}).bindTooltip(esc(p.name),{className:'park-name',direction:'top'});marker.on('click',()=>{selectPoint(C.lookup(p.latitude,p.longitude),false,[p.latitude,p.longitude]);});marker.addTo(parks);}
 parks.addTo(map);
 function parkLabels(){parks.eachLayer(l=>{if(map.getZoom()>=16)l.openTooltip();else l.closeTooltip();});}
 map.on('zoomend',parkLabels);
 let selectionLayer=L.geoJSON(null,{pane:'selection',interactive:false,style:{color:'#cb950c',weight:5,fillOpacity:.05}}).addTo(map),personMarker=null;
 const groups=new Map();
 for(const f of B.corridors.features){const key=f.properties.name==='未命名道路'?f.properties.id:f.properties.name;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(f);}
 const allGroups=[...groups].map(([key,features])=>({key,features,name:features[0].properties.name}));
 const pixelCache=new Map();function at(i){if(!pixelCache.has(i))pixelCache.set(i,C.at(i));return pixelCache.get(i);}
 for(const d of M.district_names){const o=document.createElement('option');o.value=d;o.textContent=d;$('district').append(o);}
 $('summary').innerHTML=`<div><strong>${n(M.summary.first_tier_pixels,0)}</strong><small>全市優先像元</small></div><div><strong>${n(M.summary.first_tier_area_ha,1)}</strong><small>全市面積 · ha</small></div>`;
 function filteredRoads(){
  const query=$('search').value.trim().toLowerCase(),district=$('district').value,min=Number($('minimum').value),kind=$('routeKind').value,assessment=$('assessment').value;
  return allGroups.map(g=>{let features=g.features.filter(f=>{const p=f.properties,info=window.ROAD30_FILTERS[p.id];return (!kind||info.kind===kind)&&(!assessment||(assessment==='street_reviewed'?info.reviewed:info.assessment===assessment))&&(!district||p.districts.includes(district))&&(!query||p.name.toLowerCase().includes(query)||p.id.toLowerCase().includes(query))&&(p.score30!==null||p.id.toLowerCase()===query||p.name.toLowerCase()===query)&&(min===0||p.score30!==null&&p.score30>=min);});
   const ranked=features.filter(f=>f.properties.score30!==null);const score=ranked.length?Math.max(...ranked.map(f=>f.properties.score30)):null;return {...g,features,score};}).filter(g=>g.features.length).sort((a,b)=>(b.score??-1)-(a.score??-1)||a.name.localeCompare(b.name,'zh-TW'));
 }
 function filteredPixels(){
  const query=$('search').value.trim().toUpperCase(),district=$('district').value,min=Number($('minimum').value);
  const exact=/^P30-(\d{4})-(\d{4})$/.exec(query);let candidates;
  if(exact){const p=C.get(+exact[1],+exact[2]);candidates=p?[p]:[];}
  else candidates=C.first.map(C.brief);
  return candidates.filter(p=>(!district||p.district===district)&&(!query||p.id.includes(query)||String(p.parent).includes(query))&&(min===0||p.score!==null&&p.score>=min)).sort((a,b)=>(b.score??-1)-(a.score??-1)||a.index-b.index);
 }
 function filter(){
  state.limit=50;state.filtered=state.type==='roads'?filteredRoads():filteredPixels();renderResults();
  const district=$('district').value;
  const features=state.type==='roads'?state.filtered.flatMap(g=>g.features):B.corridors.features.filter(f=>!district||f.properties.districts.includes(district));
  roads.clearLayers();roads.addData({type:'FeatureCollection',features});
  if(state.selection?.type==='road'&&!features.some(f=>f.properties.id===state.selection.item.properties.id))closeDetails();
 }
 function focusDistrict(){
  closeDetails();map.invalidateSize();districtFocus.eachLayer(layer=>layer.unbindTooltip());districtFocus.unbindTooltip();districtFocus.clearLayers();const name=$('district').value;
  if(!name){home();return;}
  const feature=B.districts.features.find(f=>f.properties.name===name);if(!feature)return;
  districtFocus.addData(feature);districtFocus.eachLayer(layer=>layer.bindTooltip(esc(name),{permanent:true,direction:'center',className:'district-focus-label'}).openTooltip());
  map.fitBounds(districtFocus.getBounds(),{padding:[28,28],maxZoom:15,animate:false});
 }
 function renderResults(){
  const road=state.type==='roads';$('count').textContent=`${n(state.filtered.length,0)}${road?'個路名':'個像元'}`;
  $('minValue').textContent=+$('minimum').value?$('minimum').value+' 分以上':'不限';
  $('minimumLabel').textContent=road?'最低沿線依據均分':'最低優先分數';$('routeKindControl').hidden=!road;$('assessmentControl').hidden=!road;document.querySelector('.filter-row').classList.toggle('single-filter',!road);
  $('listNote').textContent=road?'清單與綠色道路同步篩選；規劃條件沿用既有圖資初評。':'平時列出優先建議；輸入完整像元編號可直接查看未入選或資料不足的位置。';
  $('results').innerHTML=state.filtered.length?state.filtered.slice(0,state.limit).map((r,i)=>road?`<button class="result-card" role="listitem" data-result="${i}" aria-label="${esc(r.name)}，${r.features.length}個區段"><div><strong>${esc(r.name)}</strong><small>${r.features.length>1?r.features.length+'個區段':esc(r.features[0].properties.id)} · ${esc([...new Set(r.features.flatMap(f=>f.properties.districts))].join('／'))}</small><small>${r.features.length>1?'所含區段最高新分數':'30m第一級依據均分'}</small></div><span class="score">${n(r.score)}</span></button>`:`<button class="result-card" role="listitem" data-result="${i}" aria-label="${r.id}"><div><strong>${r.id}</strong><small>${esc(r.district)} · 有效${r.count}/7日</small><small>原100m #${r.parent} · ${r.tier===5?'第一級':r.score===null?'資料不足／未納入':'可評分'}</small></div><span class="score">${n(r.score)}</span></button>`).join(''):'<p class="empty">沒有符合條件的建議。可清除搜尋、降低最低分數或重設篩選。</p>';
  $('more').hidden=state.filtered.length<=state.limit;$('downloadBtn').disabled=!state.filtered.length;
 }
 function setType(type){closeDetails();state.type=type;$('showPixels').checked=type==='pixels';displayPlanning();$('roadTab').setAttribute('aria-selected',String(type==='roads'));$('pixelTab').setAttribute('aria-selected',String(type==='pixels'));filter();}
 $('roadTab').onclick=()=>setType('roads');$('pixelTab').onclick=()=>setType('pixels');
 for(const id of ['search','minimum'])$(id).addEventListener('input',filter);
 $('district').onchange=()=>{filter();focusDistrict();};
 for(const id of ['routeKind','assessment'])$(id).onchange=filter;
 $('reset').onclick=()=>{$('search').value='';$('district').value='';$('routeKind').value='';$('assessment').value='';$('minimum').value='0';filter();focusDistrict();};
 $('more').onclick=()=>{state.limit+=50;renderResults();};
 $('results').onclick=e=>{const el=e.target.closest('[data-result]');if(!el)return;const r=state.filtered[Number(el.dataset.result)];if(state.type==='pixels')selectPoint(C.at(r.index),true);else if(r.features.length===1)selectRoad(r.features[0],true);else selectGroup(r);};
 function openDetails(title){$('details').hidden=false;$('details').scrollTop=0;$('detailTitle').textContent=title;$('googleBox').hidden=true;$('googleFrame').innerHTML='';updateHeatReadout();setTimeout(()=>map.invalidateSize(),0);}
 function selectGroup(g){
  state.selection={type:'group',item:g};openDetails(g.name);selectionLayer.clearLayers();g.features.forEach(f=>selectionLayer.addData(f));
  $('detailBody').innerHTML=`<p class="note">同路名${g.features.length}個區段；分數及幾何各自保留。</p>${g.features.map(f=>`<button class="result-card" data-road="${esc(f.properties.id)}"><div><strong>${esc(f.properties.id)}</strong><small>${n(f.properties.length_m,0)}m · 新第一級支持${n(f.properties.supported_m,0)}m</small></div><span class="score">${n(f.properties.score30)}</span></button>`).join('')}`;
  map.fitBounds(selectionLayer.getBounds(),{padding:[30,30],maxZoom:16});
 }
 function drawPerson(latlng){if(personMarker)map.removeLayer(personMarker);personMarker=L.marker(latlng,{icon:L.divIcon({className:'',html:'<svg class="selected-person" viewBox="0 0 32 40" aria-label="黃色小人" style="width:26px;height:36px;fill:#f6cf32;stroke:#937017;stroke-width:1.5"><circle cx="16" cy="7" r="5"/><path d="M10 15h12l2 10h-5v12h-6V25H8Z"/><path d="M10 16 5 26m17-10 5 10"/></svg>',iconSize:[26,36],iconAnchor:[13,34]}),draggable:true,zIndexOffset:1000}).addTo(map);personMarker.on('dragend',()=>{const ll=personMarker.getLatLng();selectPoint(C.lookup(ll.lat,ll.lng),false,[ll.lat,ll.lng]);openGoogle();});}
 function selectRoad(f,locate){
  const p=f.properties;state.selection={type:'road',item:f};state.point=[p.latitude,p.longitude];openDetails(p.name);selectionLayer.clearLayers().addData(f);drawPerson(state.point);
  const conditions=p.conditions;
  $('detailBody').innerHTML=`<span class="badge">既有路廊 ${esc(p.id)} · 30m重評</span><div class="metric-grid">${metric('30m新依據均分',n(p.score30))}${metric('原100m依據均分',n(p.score100))}${metric('分數差',p.delta===null?'資料不足':(p.delta>=0?'+':'')+n(p.delta))}${metric('新第一級支持',n(p.supported_m,0)+'m')}</div><p class="note">只平均新第一級像元與道路的交集長度。原版與新版支持位置可能不同；分數差不代表實際增暖或降溫。無新支持為資料不足。</p><div class="detail-section"><h3>範圍</h3><p class="note">${esc(p.districts.join('／'))} · 原完整路廊${n(p.length_m,0)}m · ${n(p.pixels,0)}個新第一級像元。${n(p.eligible_m,0)}m位於可評分像元。</p></div><button class="detail-link" data-sample>查看此道路參考點30m指標</button><button class="detail-link" data-street>頁內查看街景</button><div class="detail-section"><h3>既有道路條件</h3><p class="note">圖資參考路寬：${n(conditions.width_min_m,2)}–${n(conditions.width_max_m,2)}m。${esc(conditions.direction_label)}。${esc(conditions.sidewalk_status)}。</p><p class="note">${esc(conditions.assessment_title)}；路寬、方向、人行道仍屬原資料初評，本次沒有新增現勘或權屬核查。</p>${(conditions.assessment_actions||[]).map(t=>`<p class="note">${esc(t)}</p>`).join('')}</div>`;
  if(locate)map.fitBounds(selectionLayer.getBounds(),{padding:[28,28],maxZoom:16});
 }
 const tierLabels={1:'觀測或植被資料不足',2:'地形／水體條件未納入',3:'可評分・未達頻繁高熱',4:'頻繁高熱・第二級',5:'第一級優先像元'};
 function selectPoint(p,locate,position){
  if(!p){selectionLayer.clearLayers();state.selection=null;openDetails('資料不足');$('detailBody').innerHTML='<p class="note">這裡不在本次30m像元中心的臺北市研究範圍，沒有從附近像元外推分數。</p>';state.point=position||null;updateHeatReadout();if(position){drawPerson(position);$('detailBody').insertAdjacentHTML('beforeend','<button class="detail-link" data-street>頁內查看街景</button>');}return;}
  state.selection={type:'pixel',item:p};state.point=position||[p.latitude,p.longitude];openDetails(p.id);selectionLayer.clearLayers().addData({type:'Feature',properties:{},geometry:C.geometry(p)});drawPerson(state.point);
  const delta=p.score===null||p.parent_score===null?null:p.score-p.parent_score;
  const parkMatches=B.parks.map(park=>({...park,distance:map.distance(state.point,[park.latitude,park.longitude])})).filter(park=>park.distance<=500).sort((a,b)=>a.distance-b.distance);
  $('detailBody').innerHTML=`<span class="badge">${esc(tierLabels[p.tier])} · ${esc(p.district)}</span><div class="metric-grid">${metric('30m新分數',n(p.score))}${metric('原100m分數',n(p.parent_score))}${metric('分數差',delta===null?'資料不足':(delta>=0?'+':'')+n(delta))}${metric('有效觀測',`${p.count}/7日`)}</div><p class="note">以30m像元中心對照原100m網格 #${p.parent}。原網格${p.parent_first?'屬第一級':'未列第一級'}；兩種尺度的支持範圍不同，差值不是實測升降溫。</p><div class="detail-section"><h3>同版模型的30m輸入</h3><div class="metric-grid">${metric('觀測高熱頻率',percent(p.frequency))}${metric('事件超門檻幅度',p.count?n(p.excess)+'°C':'資料不足')}${metric('熱度指標 H',n(p.heat,3))}${metric('缺綠指標 G',n(p.gap,3))}${metric('2025 NDVI',n(p.ndvi,3))}${metric('植被有效覆蓋',percent(p.ndvi_fraction))}${metric('七日平均地表溫度',p.mean===null?'資料不足':n(p.mean)+'°C')}${metric('固定模型刪日入選',p.score===null?'資料不足':p.loo+'/7次')}</div></div><p class="note">分數＝100×(0.70H＋0.30G)。固定原模型E95、NDVI分位數及逐日都市高熱門檻。地形、水體和每日熱觀測資格沿用原100m背景；30m熱紅外仍有100m原生解析度。</p><button class="detail-link" data-street>頁內查看街景</button><div class="detail-section"><h3>七個研究觀測日</h3><table><thead><tr><th>日期</th><th>地表°C</th><th>高熱</th></tr></thead><tbody>${M.dates.map((d,i)=>`<tr><td>${d}</td><td>${n(p['day_'+i])}</td><td>${p['day_'+i]===null?'資料不足':p['day_'+i]>=M.daily_hot_thresholds_c[i]?'是':'否'}</td></tr>`).join('')}</tbody></table><p class="note">不是氣溫、全年平均或完整歷年最高溫。未驗證30m改善效益。</p></div><div class="detail-section"><h3>500m內公園名錄點 · ${parkMatches.length}處</h3>${parkMatches.slice(0,10).map(park=>`<div class="park-item"><strong>${esc(park.name)}</strong><small>約${n(park.distance,0)}m · 名錄點直線距離<br>${esc(park.location)}</small></div>`).join('')||'<p class="note">範圍內沒有匹配名錄點；不代表沒有公園。</p>'}<p class="note">原606筆研究快照；距離不是入口或步行距離，現況仍須核對。</p></div>`;
  if(locate)map.fitBounds(selectionLayer.getBounds(),{padding:[45,45],maxZoom:17});
 }
 $('detailBody').onclick=e=>{const road=e.target.closest('[data-road]');if(road){selectRoad(B.corridors.features.find(f=>f.properties.id===road.dataset.road),true);return;}if(e.target.closest('[data-street]'))openGoogle();if(e.target.closest('[data-sample]'))selectPoint(C.lookup(...state.point),true,state.point);};
 function openGoogle(){if(!state.point)return;$('googleBox').hidden=false;const [lat,lng]=state.point,url=new URL('https://maps.google.com/maps');if(state.google==='street'){url.searchParams.set('layer','c');url.searchParams.set('cbll',`${lat},${lng}`);url.searchParams.set('cbp','12,0,0,0,0');url.searchParams.set('output','svembed');}else{url.searchParams.set('q',`${lat},${lng}`);url.searchParams.set('z','18');url.searchParams.set('output','embed');}const frame=document.createElement('iframe');frame.title='Google頁內街景與地圖';frame.allowFullscreen=true;frame.referrerPolicy='no-referrer-when-downgrade';frame.src=url.toString();$('googleFrame').replaceChildren(frame);}
 $('streetMode').onclick=()=>{state.google='street';openGoogle();};$('mapMode').onclick=()=>{state.google='map';openGoogle();};$('closeGoogle').onclick=()=>{$('googleFrame').innerHTML='';$('googleBox').hidden=true;};
 function closeDetails(){$('details').hidden=true;$('googleFrame').innerHTML='';state.selection=null;state.point=null;CwaWeather.update(null);selectionLayer.clearLayers();if(personMarker){map.removeLayer(personMarker);personMarker=null;}setTimeout(()=>map.invalidateSize(),0);}
 $('closeDetail').onclick=closeDetails;
 map.on('click',e=>{const p=C.lookup(e.latlng.lat,e.latlng.lng);selectPoint(p,false,[e.latlng.lat,e.latlng.lng]);if(state.armed){arm(false);openGoogle();}});
 function arm(value){state.armed=value;$('person').setAttribute('aria-pressed',String(value));$('hint').hidden=!value;}
 let drag=null,ignoreClick=false;
 $('person').addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,moved:false};$('person').setPointerCapture(e.pointerId);});
 $('person').addEventListener('pointermove',e=>{if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8){drag.moved=true;arm(true);}});
 $('person').addEventListener('pointerup',e=>{if(!drag)return;if(drag.moved){const r=$('map').getBoundingClientRect();if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){const ll=map.containerPointToLatLng([e.clientX-r.left,e.clientY-r.top]);selectPoint(C.lookup(ll.lat,ll.lng),false,[ll.lat,ll.lng]);openGoogle();}arm(false);ignoreClick=true;}drag=null;});
 $('person').onclick=()=>{if(ignoreClick){ignoreClick=false;return;}arm(!state.armed);};document.addEventListener('keydown',e=>{if(e.key==='Escape'){arm(false);$('layers').hidden=true;$('layersBtn').setAttribute('aria-expanded','false');}});
 $('layersBtn').onclick=()=>{$('layers').hidden=!$('layers').hidden;$('layersBtn').setAttribute('aria-expanded',String(!$('layers').hidden));};$('home').onclick=()=>{$('district').value='';filter();focusDistrict();};
 for(const id of ['showPlanning','showRoads','showPixels','planningScope'])$(id).onchange=displayPlanning;
 $('planningOpacity').oninput=()=>{$('planningOpacityValue').textContent=$('planningOpacity').value+'%';if(planningImage)planningImage.setOpacity(Number($('planningOpacity').value)/100);};
 for(const id of ['layerHeat','heatResolution'])$(id).onchange=displayHeat;
 $('heatOpacity').oninput=()=>{$('heatOpacityValue').textContent=$('heatOpacity').value+'%';if(heatImage)heatImage.setOpacity(Number($('heatOpacity').value)/100);};
 for(const [id,layer]of [['showParks',parks],['showBaseline',baseline],['showDistricts',districts],['showVillages',villages],['showBaseRoads',baseRoads],['showRivers',rivers]])$(id).onchange=()=>{$(id).checked?layer.addTo(map):map.removeLayer(layer);};
 const csvValue=v=>typeof v==='string'?'"'+v.replace(/"/g,'""')+'"':v===null||v===undefined?'資料不足':String(v);
 $('downloadBtn').onclick=()=>{let headers,rows;if(state.type==='roads'){headers=['道路編號','路名','行政區','路廊類型','規劃條件初評','既有街景初判','30m新依據均分','原100m依據均分','分數差','路廊長度_m','30m第一級支持長度_m','可評分長度_m','第一級像元數','資料版本'];rows=state.filtered.flatMap(g=>g.features.map(({properties:p})=>[p.id,p.name,p.districts.join('／'),window.ROAD30_FILTERS[p.id].kind,p.conditions.assessment_title,window.ROAD30_FILTERS[p.id].reviewed,p.score30,p.score100,p.delta,p.length_m,p.supported_m,p.eligible_m,p.pixels,M.version]));}else{headers=['30m像元編號','原100m_grid_id','行政區','30m新分數','原100m分數','有效觀測日數','高熱頻率','事件超門檻幅度_C','2025NDVI','NDVI有效覆蓋','熱度H','缺綠G','第一級','固定模型刪日入選次數','經度','緯度','資料版本'];rows=state.filtered.map(item=>{const p=C.at(item.index);return [p.id,p.parent,p.district,p.score,p.parent_score,p.count,p.frequency,p.count?p.excess:null,p.ndvi,p.ndvi_fraction,p.heat,p.gap,p.tier===5,p.score===null?null:p.loo,p.longitude,p.latitude,M.version];});}headers.push(...CwaWeather.exportHeaders);rows=rows.map((row,i)=>{const item=state.type==='roads'?state.filtered.flatMap(g=>g.features)[i].properties:C.at(state.filtered[i].index);return row.concat(CwaWeather.exportValues([item.latitude,item.longitude]));});const csv='\uFEFF'+[headers,...rows].map(r=>r.map(csvValue).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`30m重評_${state.type}_${rows.length}筆.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('sourceContent').innerHTML=`<h3>測站背景氣溫與換算體感</h3><p>採臺北站466920於同七個研究日10:00的氣溫、相對濕度及測站風速，逐日依氣象署AT＝1.04T＋0.2e−0.65V−2.7換算後平均。並非將地表溫度轉為氣溫，也不是30m路段體感圖。衛星過境時間落差均小於30分鐘；未納入日曬、遮蔭或行人高度局地風。測站儀器高度及行人代表性未核實。</p><p><a href="https://climate.cwa.gov.tw/HighTemperature" target="_blank" rel="noopener">氣象署公式</a> · <a href="氣象署體感來源.json" target="_blank">完整氣象來源、七日數據及限制</a></p><h3>同一套模型，另做30m空間套用</h3><p>主分數為100×(0.70H＋0.30G)，固定原模型權重及校準值：E95＝${n(M.calibration.event_excess_p95_c,6)}°C、NDVI10＝${n(M.calibration.NDVI_q10,6)}、NDVI75＝${n(M.calibration.NDVI_q75,6)}。H＝F×[0.5＋0.5×clip(E/E95,0,1)]；G＝clip[(NDVI75−NDVI)/(NDVI75−NDVI10),0,1]。</p><p>F為有效日期中達原同日都市q80的頻率；E為超門檻事件的平均正超額。不是以七日平均溫度直接代入。原100m分數已重播核對，528格及原網站保留。</p><h3>來源與範圍</h3><p>同七景原始30m Landsat交付像元，保留逐像元QA及原100m每日有效資格。2025年Sentinel-2七至九月10m合成NDVI按像元交集重新彙整到30m，要求有效覆蓋至少70%。每像元至少四個有效熱觀測日，且2025、2026均有觀測。</p><p>海拔≤50m、坡度≤5°及2021水體比例&lt;50%沿用所在原100m格的背景條件，不是新30m地形或水體量測。市界採30m像元中心資格，向量面積與交集使用EPSG:3826；NDVI影像交集於原UTM座標計算。</p><h3>第一級與道路</h3><p>在合格且高熱頻率≥50%的30m像元中，依市界內面積加權取分數第80百分位以上，門檻${n(M.summary.first_tier_cutoff,5)}。這次${n(M.summary.first_tier_pixels,0)}個第一級像元、${n(M.summary.first_tier_area_ha,2)}ha。</p><p>固定既有1,584條路廊及原編號，以新第一級像元的道路交集長度加權平均。沒有新支持保持資料不足；不表示道路沒有需求。本次未重新搜尋全市路網或重篩市有地，原79組會勘候選不改。相同完整路名卡片採所含區段最高均分，各區段不重複相加成施工長度。</p><h3>判讀限制</h3><p>30m為交付產品像元，Landsat8/9熱紅外原生解析度仍100m。這是同版模型的尺度套用，未完成獨立30m驗證，不把分數差當作實際增暖、降溫或改善效果。LightGBM未重訓，也沒有將原100m保留樣本預測當作30m預測。</p><p>逐日剔除診斷固定模型校準值，每次重算支持資格與第一級門檻；與原版重新校準的397格穩定性口徑不同。公園為606個原名錄點；現況未重新調查。</p><p><a href="模型規則與來源.json" target="_blank">模型規則與來源校驗</a> · <a href="結果摘要.json" target="_blank">結果摘要</a> · <a href="https://science.nasa.gov/mission/landsat/spectral-bands-and-applications/" target="_blank" rel="noopener">Landsat解析度</a></p>`;
 $('sourceBtn').onclick=()=>$('sourceDialog').showModal();$('closeSource').onclick=()=>$('sourceDialog').close();
 window.addEventListener('resize',()=>map.invalidateSize());const requestedHeat=new URLSearchParams(location.search).get('heat');if(['30','100'].includes(requestedHeat)){$('layerHeat').checked=true;$('heatResolution').value=requestedHeat;}displayPlanning();displayHeat();filter();$('loading').hidden=true;
})();
