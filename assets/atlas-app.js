/* Offline research map; Google mini-map loads only after a user-selected location. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!window.L || !window.TAIPEI_DATA) {
    const message = document.createElement('div');
    message.className = 'noscript';
    message.textContent = '圖資或地圖程式尚未完整載入。請先解壓縮整個資料夾，再開啟 index.html，並確認 assets 資料夾在旁邊。';
    document.body.append(message);
    return;
  }
  let D = window.AtlasModels.original;
  let M = D.meta;
  const roadGrouping=window.TAIPEI_ROAD_GROUPS;
  const expandedRoadGroups=new Set();
  let currentRoadGroups=[];
  const SV = window.STREET_OBSERVATIONS || { routes: {} };
  const LOCAL=window.LOCAL_CONTEXT;
  const contextCore=LOCAL&&window.proj4&&window.TAIPEI_CONTEXT_CORE?window.TAIPEI_CONTEXT_CORE.create(LOCAL,window.proj4):null;
  const state = { model:'100',limit:100,type: 'corridors', selected: null, filtered: [], layerPrefs: { districts: true, villages: false, roads: true, rivers: true } };
  let streetMode = false;
  const isValue = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const n = (v, digits = 1) => isValue(v) ? Number(v).toLocaleString('zh-TW', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '資料不足';
  const pct = (v, scale = 1) => isValue(v) ? n(Math.min(100, Math.max(0, Number(v) * scale)), 1) + '%' : '資料不足';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const key = f => String(f.properties.corridor_id ?? f.properties.grid_id ?? f.properties.candidate_id);
  const color = score => score >= 95 ? '#245e41' : score >= 85 ? '#76a15c' : '#b9d39b';
  const badgeClass = score => score >= 95 ? 'high' : score >= 85 ? 'mid' : '';
  const truth = value => value === true || value === 1 || value === 'True';
  const yesNo = v => v === null || v === undefined ? '資料不足' : truth(v) ? '入選' : '未入選';
  const point = p => [Number(p.latitude), Number(p.longitude)];
  const scoreFmt = v => n(v, Number(v) === 100 ? 0 : 1);
  const metric = (label, value, unit = '') => `<div class="metric"><span>${esc(label)}</span><strong>${esc(value)}</strong>${unit && value !== '資料不足' ? `<small>${esc(unit)}</small>` : ''}</div>`;
  const bulletIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17V8m0 6-4-3m4-1 3-3M5 12C0 8 5 2 9 5c3-6 11-1 7 4 3 5-3 8-6 5"/></svg>';

  const map = L.map('map', { zoomControl: false, preferCanvas: true, minZoom: 10, maxZoom: 20, zoomSnap: .25, zoomDelta: .5, attributionControl: true });
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 110 }).addTo(map);
  map.attributionControl.setPrefix('Leaflet 1.9.4');
  map.attributionControl.addAttribution('課程 QGIS 參考圖資 · 臺北熱島研究 2026.11.27');
  ['land', 'water', 'boundaries', 'streets', 'villages', 'districtLabels', 'streetLabels', 'recommendations', 'selection'].forEach((name, i) => {
    map.createPane(name);
    map.getPane(name).style.zIndex = String(210 + i * 20);
    if (name !== 'recommendations') map.getPane(name).style.pointerEvents = 'none';
  });
  // Share hit testing so a park canvas cannot cover the road canvas.
  const recommendationRenderer = L.canvas({ pane: 'recommendations', tolerance: 6 });
  L.geoJSON(D.districts, { pane: 'land', interactive: false, style: { stroke: false, fillColor: '#f4f6ef', fillOpacity: 1 } }).addTo(map);
  const waterLayer = L.geoJSON(D.rivers, { pane: 'water', interactive: false, style: { color: '#b0cdd0', fillColor: '#bdd7d8', fillOpacity: .85, weight: .7 } }).addTo(map);
  const districtLayer = L.geoJSON(D.districts, { pane: 'boundaries', interactive: false, style: { color: '#aebca5', weight: 1.15, opacity: .9, fill: false, dashArray: '4 4' } }).addTo(map);
  const villageLayer = L.geoJSON(D.villages, { pane: 'villages', interactive: false, style: { color: '#b5c2a6', weight: .8, opacity: .9, fill: false, dashArray: '2 4' } });
  const roadLayer = L.geoJSON(null, { pane: 'streets', interactive: false, style: f => ({ color: f.properties.major ? '#cad3c4' : '#d6ddd1', weight: f.properties.major ? 2.4 : 1.2, opacity: .9 }) }).addTo(map);
  const districtLabels = L.layerGroup().addTo(map);
  const streetLabels = L.layerGroup().addTo(map);
  const villageLabels = L.layerGroup();
  const label = (latlng, text, className, layer) => L.marker(latlng, { interactive: false, keyboard: false, pane: className === 'district-label' ? 'districtLabels' : 'streetLabels', icon: L.divIcon({ className, html: esc(text), iconSize: [100, 20], iconAnchor: [50, 10] }) }).addTo(layer);
  D.districts.features.forEach(f => label(L.geoJSON(f).getBounds().getCenter(), f.properties.name, 'district-label', districtLabels));
  const cityBounds = districtLayer.getBounds();
  CwaWeather.mount(map);
  const districtFocus=L.geoJSON(null,{pane:'selection',interactive:false,style:{color:'#27694e',weight:2,dashArray:'6 4',fillOpacity:0}}).addTo(map);
  map.setMaxBounds(cityBounds.pad(.4));
  function home() { map.fitBounds(cityBounds, { paddingTopLeft: [35, 85], paddingBottomRight: [30, 40], animate: false }); }
  home();

  function featureBounds(f) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const walk = a => {
      if (typeof a[0] === 'number') { minX = Math.min(minX, a[0]); maxX = Math.max(maxX, a[0]); minY = Math.min(minY, a[1]); maxY = Math.max(maxY, a[1]); }
      else a.forEach(walk);
    };
    walk(f.geometry.coordinates);
    return [minX, minY, maxX, maxY];
  }
  function intersects(b, bounds) { return b[0] <= bounds.getEast() && b[2] >= bounds.getWest() && b[1] <= bounds.getNorth() && b[3] >= bounds.getSouth(); }
  const roadsIndexed = D.roads.features.map(f => ({ feature: f, bounds: featureBounds(f) }));
  const villagesIndexed = D.villages.features.map(f => ({ feature: f, bounds: featureBounds(f) }));
  let contextTimer;
  function renderContext() {
    const zoom = map.getZoom(), view = map.getBounds().pad(.08);
    roadLayer.clearLayers(); streetLabels.clearLayers(); villageLabels.clearLayers();
    if (state.layerPrefs.roads) {
      const visible = roadsIndexed.filter(x => intersects(x.bounds, view) && (zoom >= 14 || x.feature.properties.major));
      roadLayer.addData({ type: 'FeatureCollection', features: visible.map(x => x.feature) });
      if (zoom >= 15) {
        const usedNames = new Set(), occupied = [];
        visible.sort((a, b) => ((b.bounds[2] - b.bounds[0]) + (b.bounds[3] - b.bounds[1])) - ((a.bounds[2] - a.bounds[0]) + (a.bounds[3] - a.bounds[1])));
        for (const x of visible) {
          const name = x.feature.properties.road_name;
          if (!name || usedNames.has(name)) continue;
          const p = [(x.bounds[1] + x.bounds[3]) / 2, (x.bounds[0] + x.bounds[2]) / 2];
          if (!map.getBounds().contains(p)) continue;
          const pixel = map.latLngToContainerPoint(p);
          if (occupied.some(q => Math.abs(q.x - pixel.x) < 85 && Math.abs(q.y - pixel.y) < 34)) continue;
          label(p, name, 'road-name-label', streetLabels); occupied.push(pixel); usedNames.add(name);
          if (usedNames.size >= 45) break;
        }
      }
    }
    if (state.layerPrefs.villages && zoom >= 14) {
      if (!map.hasLayer(villageLayer)) villageLayer.addTo(map);
      if (zoom >= 15) {
        if (!map.hasLayer(villageLabels)) villageLabels.addTo(map);
        villagesIndexed.filter(x => intersects(x.bounds, view)).slice(0, 70).forEach(x => {
          label([(x.bounds[1] + x.bounds[3]) / 2, (x.bounds[0] + x.bounds[2]) / 2], x.feature.properties.village, 'village-name-label', villageLabels);
        });
      }
    } else if (map.hasLayer(villageLayer)) map.removeLayer(villageLayer);
    if (zoom >= 15) map.removeLayer(districtLabels);
    else if (state.layerPrefs.districts && !map.hasLayer(districtLabels)) districtLabels.addTo(map);
  }
  map.on('moveend', () => { clearTimeout(contextTimer); contextTimer = setTimeout(renderContext, 70); });
  renderContext();

  map.createPane('surfaceHeat');
  map.getPane('surfaceHeat').style.zIndex='225';
  map.getPane('surfaceHeat').style.pointerEvents='none';
  const heatCore=LOCAL&&contextCore?window.TAIPEI_HEAT_LAYER.create(LOCAL,contextCore):null;
  const heat30Core=window.HEAT30_META&&window.HEAT30_BYTES&&window.TAIPEI_HEAT30_CORE?window.TAIPEI_HEAT30_CORE.create(window.HEAT30_META,window.HEAT30_BYTES,window.proj4):null;
  let heatEnabled=false,heatOpacity=.65,heatTimer,heatResolution='100';
  const heatLayer=L.geoJSON(null,{pane:'surfaceHeat',interactive:false,style:f=>({stroke:false,fillColor:window.TAIPEI_HEAT_LAYER.color(f.properties.mean_c),fillOpacity:heatOpacity})});
  const heat30Image=heat30Core?L.imageOverlay(heat30Core.meta.image_path,heat30Core.meta.image_bounds,{pane:'surfaceHeat',interactive:false,opacity:heatOpacity,className:'heat30-product-image'}):null;
  function renderSurfaceHeat(){
    heatLayer.clearLayers();
    const fine=heatResolution==='30';
    $('heatLegend').hidden=!heatEnabled;
    document.querySelector('.map-area').classList.toggle('heat-open',heatEnabled);
    $('heatResolutionNote').textContent=fine?'30m產品像元 · 熱紅外原生100m':'100m研究網格';
    const stats=fine?heat30Core?.meta.summary:heatCore?.summary;
    $('heatCoverage').textContent=stats?(fine?`${n(stats.valid_pixels,0)}像元有觀測 · ${n(stats.missing_pixels,0)}像元資料不足`:`${n(stats.valid,0)}格有觀測 · ${n(stats.missing,0)}格資料不足`):'資料不足';
    if(heat30Image&&(!heatEnabled||!fine)&&map.hasLayer(heat30Image))map.removeLayer(heat30Image);
    if(!heatEnabled)return;
    if(fine){if(heat30Image&&!map.hasLayer(heat30Image))heat30Image.addTo(map);return;}
    if(!heatCore)return;
    if(!map.hasLayer(heatLayer))heatLayer.addTo(map);
    const b=map.getBounds().pad(.05);
    heatLayer.addData({type:'FeatureCollection',features:heatCore.visible(b.getWest(),b.getSouth(),b.getEast(),b.getNorth())});
  }
  $('layerHeat').disabled=!heatCore;
  if(!heat30Core)$('heatResolution').querySelector('option[value="30"]').disabled=true;
  $('layerHeat').addEventListener('change',()=>{heatEnabled=$('layerHeat').checked;renderSurfaceHeat();if(selectedLocation)renderPointContext();});
  $('heatResolution').addEventListener('change',()=>{heatResolution=$('heatResolution').value;renderSurfaceHeat();if(selectedLocation)renderPointContext();});
  $('heatOpacity').addEventListener('input',()=>{heatOpacity=Number($('heatOpacity').value)/100;$('heatOpacityValue').textContent=$('heatOpacity').value+'%';heatLayer.setStyle({fillOpacity:heatOpacity});if(heat30Image)heat30Image.setOpacity(heatOpacity);});
  map.on('moveend zoomend',()=>{clearTimeout(heatTimer);heatTimer=setTimeout(renderSurfaceHeat,60);});
  renderSurfaceHeat();
  // Offline NDVI images use the same research cells as numerical lookup.
  map.createPane('vegetation');map.getPane('vegetation').style.zIndex='226';map.getPane('vegetation').style.pointerEvents='none';
  let ndviEnabled=false,ndviResolution='30',ndviOpacity=.75;
  const ndviMeta=window.ATLAS_NDVI,ndviImages=Object.fromEntries(['30','100'].map(s=>[s,L.imageOverlay(ndviMeta.layers[s].path,ndviMeta.image_bounds,{pane:'vegetation',interactive:false,opacity:ndviOpacity,className:'ndvi-image'})]));
  function ndviValue(lat,lng){
    if(ndviResolution==='30'){const q=AtlasModels.core.lookup(lat,lng);return q&&q.ndvi_fraction!==null&&q.ndvi_fraction>=.7?q.ndvi:null;}
    return contextCore.lookup(lat,lng).grid?.NDVI_2025??null;
  }
  function renderNDVI(){
    for(const [s,image] of Object.entries(ndviImages)){if(ndviEnabled&&s===ndviResolution){if(!map.hasLayer(image))image.addTo(map);}else if(map.hasLayer(image))map.removeLayer(image);}
    $('ndviLegend').hidden=!ndviEnabled;$('ndviSettings').hidden=!ndviEnabled;
    $('ndviResolutionNote').textContent=ndviResolution+'公尺研究格值';const stats=ndviMeta.layers[ndviResolution];$('ndviCoverage').textContent=`${n(stats.valid,0)}格有資料 · ${n(stats.missing,0)}格資料不足`;
  }
  $('ndviInfo').innerHTML=AtlasInfoTip('NDVI圖層說明','2025年7–9月Sentinel-2植被合成資料，原生10公尺；數值越高通常植被訊號越強，不等於樹冠覆蓋或可施工面積。NDVI與地表熱擇一顯示，綠色規劃與公園仍可獨立開關。');
  $('layerNDVI').addEventListener('change',()=>{ndviEnabled=$('layerNDVI').checked;if(ndviEnabled){heatEnabled=false;$('layerHeat').checked=false;renderSurfaceHeat();}renderNDVI();if(selectedLocation)renderPointContext();});
  $('layerHeat').addEventListener('change',()=>{if($('layerHeat').checked){ndviEnabled=false;$('layerNDVI').checked=false;renderNDVI();if(selectedLocation)renderPointContext();}});
  $('ndviResolution').addEventListener('change',()=>{ndviResolution=$('ndviResolution').value;renderNDVI();if(selectedLocation)renderPointContext();});
  $('ndviOpacity').addEventListener('input',()=>{ndviOpacity=Number($('ndviOpacity').value)/100;$('ndviOpacityValue').textContent=$('ndviOpacity').value+'%';Object.values(ndviImages).forEach(i=>i.setOpacity(ndviOpacity));});
  renderNDVI();

  // Shared canvas keeps road hit-testing above park fills.
  const parkBoundaries=L.geoJSON(window.ATLAS_PARK_BOUNDARIES,{pane:'recommendations',renderer:recommendationRenderer,style:{color:'#43845a',weight:1.7,opacity:.95,fillColor:'#79ae70',fillOpacity:.09},onEachFeature:(feature,layer)=>{
    const p=feature.properties;
    layer.bindTooltip(esc(p.display_name),{className:'park-boundary-tip',sticky:true});
    layer.on('click',event=>{
      L.DomEvent.stopPropagation(event);
      if(streetMode){showStreetLocation(event.latlng);return;}
      const title=esc(p.display_name),id=esc(p.polygon_id),ll=event.latlng;
      L.popup({maxWidth:290,className:'park-boundary-popup'}).setLatLng(ll).setContent(`<div class="park-boundary-heading"><strong>${title}</strong>${AtlasInfoTip('公園範圍說明','已與名錄核對的參考圖斑；原始邊界年份未確認。公園可能由多片圖斑組成，範圍不等於植被或可施工面積。')}</div><p>圖斑參考面積 ${n(p.mapped_area_m2,0)} m²</p><button type="button" class="park-location-button" data-park-boundary-location data-lat="${ll.lat}" data-lng="${ll.lng}" data-park-name="${title}">查看此點街景與周邊</button><details><summary>來源資訊</summary><p>${id} · 2026-10-28整理<br>未逐園現勘驗證完整邊界。</p><a href="公園外框來源.json" target="_blank" rel="noopener">完整來源</a></details>`).openOn(map);
    });
  }}).addTo(map);parkBoundaries.bringToBack();
  $('layerParkBoundaries').addEventListener('change',()=>{if($('layerParkBoundaries').checked)parkBoundaries.addTo(map).bringToBack();else map.removeLayer(parkBoundaries);});
  $('parkBoundaryInfo').innerHTML=AtlasInfoTip('公園外框圖層說明','493個已核對名錄的公園圖斑，不等於493座公園。原始邊界年份未確認；沒有已確認外框的位置仍保留名錄點。');
  document.addEventListener('click',event=>{const b=event.target.closest('[data-park-boundary-location]');if(!b)return;map.closePopup();showStreetLocation(L.latLng(Number(b.dataset.lat),Number(b.dataset.lng)));$('locationTitle').textContent=b.dataset.parkName;});

  const mainLayer = L.geoJSON(null, {
    pane: 'recommendations', renderer: recommendationRenderer,
    style: f => ({ color: color(f.properties.score), weight: .9, opacity: 1, fillColor: color(f.properties.score), fillOpacity: state.type === 'grids' ? .68 : .8 }),
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      layer.on('click', () => { if (!streetMode) selectFeature(key(feature), false); });
      layer.bindTooltip(state.type === 'grids' ? `${p.district} · 網格 ${p.grid_id} · ${scoreFmt(p.score)} 分` : `${p.district} · ${p.location_name} · ${p.candidate_id}`, { className: 'detail-tip', sticky: true });
    }
  }).addTo(map);
  const roadPins = L.layerGroup().addTo(map);
  const corridorLookup = new Map(D.corridors.features.map(f => [key(f), f]));
  const corridorLayer = L.geoJSON(null, { pane: 'recommendations', renderer: recommendationRenderer, style: { color:'#9caaa0',weight:4,opacity:.9 },onEachFeature:(f,layer)=>{layer.on('click',()=>{if(!streetMode)selectFeature(key(f),false);});layer.bindTooltip(`${f.properties.road_name} · ${n(f.properties.length_m,0)}公尺`,{className:'detail-tip',sticky:true});} }).addTo(map);
  const corridorEvidenceLayer = L.geoJSON(null, { pane:'recommendations',renderer:recommendationRenderer,style:f=>({color:color(f.properties.score),weight:5.5,opacity:1}),onEachFeature:(f,layer)=>{layer.on('click',()=>{if(!streetMode)selectFeature(key(f),false);});layer.bindTooltip(`${corridorLookup.get(key(f)).properties.road_name} · 網格支持沿線`,{className:'detail-tip',sticky:true});} }).addTo(map);
  const neighborLayer = L.geoJSON(null,{pane:'selection',interactive:false,style:{color:'#518eaa',weight:4,opacity:.9,dashArray:'7 5'}}).addTo(map);
  map.createPane('sidewalkEvidence');map.getPane('sidewalkEvidence').style.zIndex='345';map.getPane('sidewalkEvidence').style.pointerEvents='none';
  const sidewalkLayer=L.geoJSON(null,{pane:'sidewalkEvidence',interactive:false,style:f=>({color:f.properties.code==='計畫道路'?'#8663ac':'#a4a0b8',weight:.8,fillColor:f.properties.code==='計畫道路'?'#9e80c2':'#c1bdcd',fillOpacity:.62})}).addTo(map);
  const sidewalkLookup=new Map((D.sidewalkEvidence?.features||[]).map(f=>[f.properties.feature_key,f]));
  const selectedLayer = L.geoJSON(null, { pane: 'selection', interactive: false, style: { color: '#d49535', fillColor: '#e2ae4a', fillOpacity: .12, weight: 3 } }).addTo(map);
  const selectedPin = L.layerGroup().addTo(map);

  const allDistricts = D.districts.features.map(f => f.properties.name).sort((a, b) => a.localeCompare(b, 'zh-TW'));
  allDistricts.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; $('districtSelect').append(option); });
  $('corridorTotal').textContent = roadGrouping.group(D.corridors.features).length;
  for (const type of ['grids', 'candidates', 'corridors']) {
    D[type].features.forEach(f => {
      const p = f.properties;
      f._search = [key(f), p.district, p.village, p.location_name, p.near_road, p.road_name, ...(p.endpoints||[]), type === 'grids' ? '網格 ' + key(f) : '道路 ' + key(f)].filter(Boolean).join(' ').toLocaleLowerCase();
    });
    D[type].features.sort((a, b) => b.properties.score - a.properties.score || (type==='corridors' ? b.properties.length_m-a.properties.length_m : 0) || key(a).localeCompare(key(b), undefined, { numeric: true }));
  }
  function filterFeatures() {
    const query = $('searchInput').value.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean), district = $('districtSelect').value;
    const minScore = Number($('scoreRange').value), stable = Number($('stabilitySelect').value);
    const exactRoad=state.type==='corridors'&&query.length===1&&D.corridors.features.some(f=>roadGrouping.nameOf(f).toLocaleLowerCase()===query[0])?query[0]:null;
    if(state.type==='corridors') return D.corridors.features.filter(f=>{const p=f.properties;return(!district||p.district_names.includes(district))&&(isValue(p.score)?p.score>=minScore:minScore===0&&query.some(q=>q===String(p.corridor_id).toLowerCase()||q===p.road_name.toLowerCase()))&&(!$('routeKind').value||p.road_kind===$('routeKind').value)&&(!$('assessmentSelect').value||($('assessmentSelect').value==='street_reviewed'?!!SV.routes[p.corridor_id]:p.conditions?.assessment_category===$('assessmentSelect').value))&&(exactRoad?roadGrouping.nameOf(f).toLocaleLowerCase()===exactRoad:query.every(q=>f._search.includes(q)));});
    let choices=D[state.type].features;if(state.model==='30'&&state.type==='grids'&&/^p30-\d{4}-\d{4}$/.test(query.join(''))){const bits=query[0].split('-'),p=AtlasModels.core.get(+bits[1],+bits[2]);choices=p?[AtlasModels.pixel(p)]:[];}
    return choices.filter(f => {
      const p = f.properties;
      return (!district || p.district === district) && (isValue(p.score)?p.score>=minScore:minScore===0&&query.some(q=>q===String(p.grid_id).toLowerCase())) && (state.type !== 'grids' || !stable || (isValue(p.loo_selected) && p.loo_selected >= stable)) && query.every(q => f._search.includes(q));
    });
  }
  function renderResults() {
    corridorLayer.clearLayers();corridorEvidenceLayer.clearLayers();neighborLayer.clearLayers();
    $('routeKind').hidden=state.type!=='corridors';$('stabilitySelect').hidden=state.type==='corridors';
    $('assessmentFilter').hidden=state.type!=='corridors';
    $('stabilityLabel').querySelector('span').textContent=state.type==='corridors'?'路廊類型':'逐日剔除入選';
    document.querySelector('label[for="scoreRange"]').textContent=state.type==='corridors'?'最低沿線依據均分':'最低優先分數';
    if(state.type==='corridors'){renderCorridors();$('moreResults').hidden=currentRoadGroups.length<=state.limit;syncPlanning();return;}
    const grid = state.type === 'grids';
    state.filtered = filterFeatures();
    $('resultCount').textContent = state.filtered.length.toLocaleString('zh-TW');
    $('resultUnit').textContent = grid ? ' 個優先網格' : ' 組道路候選';
    $('scoreOutput').textContent = Number($('scoreRange').value) ? $('scoreRange').value + ' 分以上' : '不限';
    $('listHint').textContent = grid ? '依優先分數排序 · 點選查看位置與依據' : '分數 ≥ 90 · 對應機關市有地交集 ≥ 90%';
    $('downloadButton').disabled = !state.filtered.length;
    $('sidebarFoot').textContent = grid ? '研究網格為初篩位置，實施範圍仍須現地確認。' : '候選投影可能重疊，79組不等於79段獨立道路。';
    $('bannerTitle').textContent = grid ? '先看熱，再看綠。' : '把建議，帶到街上。';
    $('bannerSub').textContent = grid ? '熱度 70% ＋ 缺綠 30% · 2026.11.27 研究版' : '道路會勘候選 · 權屬套疊為初篩依據';
    $('legendNote').textContent = grid ? '僅顯示第一級網格' : '圓點協助定位；放大查看實際候選投影';
    $('mapContext').textContent = grid ? '點選網格，展開研究依據' : '點選候選，查看會勘建議';
    $('resultList').innerHTML = state.filtered.length ? state.filtered.slice(0,state.limit).map(f => {
      const p = f.properties, id = key(f);
      const title = grid ? (p.near_road ? '鄰近' + p.near_road : '網格 ' + p.grid_id) : p.location_name;
      const subtitle = grid ? `${p.district} · ${p.village || '里名資料不足'} · 剔除入選 ${isValue(p.loo_selected) ? p.loo_selected + '/7' : '資料不足'}` : `${p.district} · 管理機關市有地 ${pct(p.managed_pct)}`;
      return `<button class="result-row${state.selected === id ? ' selected' : ''}" role="listitem" data-id="${esc(id)}" aria-label="${esc(title)}，${esc(id)}，優先分數${scoreFmt(p.score)}"><span class="result-main"><span class="result-top"><strong>${esc(title)}</strong><span class="result-id">${grid ? '#' : ''}${esc(id)}</span></span><span class="result-sub">${esc(subtitle)}</span></span><span class="score-badge ${badgeClass(p.score)}">${esc(scoreFmt(p.score))}<small>優先分數</small></span></button>`;
    }).join('') : '<div class="empty-state"><strong>沒有符合的地點</strong>試著縮短關鍵字、放寬分數，<br>或按「重設篩選」重新開始。</div>';
    mainLayer.clearLayers(); roadPins.clearLayers();
    mainLayer.addData({ type: 'FeatureCollection', features: state.filtered });
    $('moreResults').hidden=state.filtered.length<=state.limit;
    if (!grid) state.filtered.forEach(f => {
      L.circleMarker(point(f.properties), { pane: 'recommendations', renderer: recommendationRenderer, radius: 4.5, color: '#fff', weight: 1.3, fillColor: color(f.properties.score), fillOpacity: 1 }).on('click', () => { if (!streetMode) selectFeature(key(f), false); }).bindTooltip(`${f.properties.location_name} · ${key(f)}`, { className: 'detail-tip' }).addTo(roadPins);
    });
    if (state.selected && !state.filtered.some(f => key(f) === state.selected)) closeDetail();
    syncPlanning();
  }

  function routeRowHTML(f,nested=false){
    const p=f.properties,id=key(f);
    return `<button class="result-row${nested?' route-segment':''}${state.selected===id?' selected':''}" ${nested?'':'role="listitem"'} data-id="${esc(id)}" aria-label="${esc(p.road_name)}，${esc(id)}，${n(p.length_m,0)}公尺"><span class="result-main"><span class="result-top"><strong>${nested?esc(id):esc(p.road_name)}</strong>${nested?'':`<span class="result-id">${esc(id)}</span>`}</span><span class="result-sub">${esc(p.district)} · ${n(p.length_m,0)}m · ${p.grid_count}${state.model==='30'?'像元依據':'格依據'}</span>${nested?`<span class="segment-endpoints">${p.endpoints.map(esc).join(' ～ ')}</span>`:''}${p.conditions?`<span class="list-assessment">${esc(p.conditions.assessment_title)} · 初評</span>`:''}</span><span class="score-badge ${badgeClass(p.score)}">${scoreFmt(p.score)}<small>依據均分</small></span></button>`;
  }
  function renderCorridorList(){
    currentRoadGroups=roadGrouping.group(state.filtered);
    $('resultCount').textContent=currentRoadGroups.length.toLocaleString('zh-TW');$('resultUnit').textContent=' 個路名';
    $('listHint').textContent=`同名整併 · ${state.filtered.length}個區段；按各路名最高依據均分排序`;
    $('resultList').innerHTML=currentRoadGroups.length?currentRoadGroups.slice(0,state.limit).map((g,i)=>{
      if(g.members.length===1)return routeRowHTML(g.members[0]);
      const expanded=expandedRoadGroups.has(g.name),selected=g.members.some(f=>key(f)===state.selected),statuses=[...new Set(g.members.map(f=>f.properties.conditions?.assessment_title).filter(Boolean))];
      return `<div class="road-group${selected?' has-selection':''}" role="listitem" aria-label="${esc(g.name)}，${g.members.length}個區段"><button class="road-group-toggle" data-road-group="${esc(g.name)}" aria-expanded="${expanded}" aria-controls="roadGroup${i}"><span class="result-main"><span class="result-top"><strong>${esc(g.name)}</strong><span class="result-id">${g.members.length}個區段</span></span><span class="result-sub">${esc(g.districts.join('／'))} · 同路名合併顯示</span><span class="list-assessment">${esc(statuses.length===1?statuses[0]:'含多種規劃條件，展開查看')} · 初評</span><span class="group-action">${expanded?'收合區段':'展開區段'}</span></span><span class="score-badge ${badgeClass(g.max_score)}">${scoreFmt(g.max_score)}<small>最高均分</small></span></button><div class="road-group-segments" id="roadGroup${i}" ${expanded?'':'hidden'}><p>原圖資區段分別保留；可能分向、重疊或不相連，不相加為工程長度。</p>${g.members.map(f=>routeRowHTML(f,true)).join('')}</div></div>`;
    }).join(''):'<div class="empty-state"><strong>沒有符合的道路</strong>試著搜尋路名、調整行政區，<br>或按「重設篩選」。</div>';
  }
  function renderCorridors(){
    state.filtered=filterFeatures();renderCorridorList();
    $('scoreOutput').textContent=Number($('scoreRange').value)?$('scoreRange').value+' 分以上':'不限';
    $('downloadButton').disabled=!state.filtered.length;
    $('sidebarFoot').textContent='一個路名一張卡片；個別區段幾何、分數與原始編號保留。';
    $('bannerTitle').textContent='沿著道路，串起綠意。';$('bannerSub').textContent='點綠線看資訊 · 同路名可展開各區段';
    $('legendNote').textContent=state.model==='30'?'綠線：固定道路，顏色依新第一級沿線均分。灰線：無新支持。':'彩線：網格依據；灰線：完整道路；綠點：公園名錄。';
    $('mapContext').textContent='點選道路，展開區段與研究依據';
    mainLayer.clearLayers();roadPins.clearLayers();
    const ids=new Set(state.filtered.map(key));
    corridorLayer.addData({type:'FeatureCollection',features:state.filtered});
    corridorEvidenceLayer.addData({type:'FeatureCollection',features:D.corridorEvidence.features.filter(f=>ids.has(key(f)))});
    if(state.selected&&!ids.has(state.selected))closeDetail();
  }
  function corridorHTML(f){
    if(state.model==='30')return fineCorridorHTML(f);
    const p=f.properties;
    const neighbors=p.neighbor_ids.map(id=>corridorLookup.get(id)).filter(Boolean);
    const neighborButtons=neighbors.map(x=>`<button type="button" class="corridor-chip" data-route-id="${esc(key(x))}">${esc(x.properties.road_name)} <small>${n(x.properties.length_m,0)}m</small></button>`).join('');
    const gridButtons=p.grid_ids.map(id=>`<button type="button" class="corridor-chip" data-grid-id="${esc(id)}">#${esc(id)}</button>`).join('');
    const candidateButtons=p.candidate_ids.map(id=>`<button type="button" class="corridor-chip" data-candidate-id="${esc(id)}">${esc(id)}</button>`).join('');
    return `<div class="detail-head"><div class="detail-kicker">相連道路路廊 · ${esc(p.corridor_id)}</div><h2>${esc(p.road_name)}</h2><div class="detail-loc">${esc(p.district)} · ${esc(p.road_kind)}<br>${p.source_edge_count}個原始路段串接，依實際路網節點連通</div><div class="detail-score"><div><strong class="score-number">${scoreFmt(p.score)}</strong><span class="score-denom">沿線依據均分</span></div><span>完整路口間路段</span></div></div>
    <div class="detail-body"><div class="detail-street"><button class="button street-detail-link street-inline-detail" data-lat="${p.latitude}" data-lng="${p.longitude}" type="button">在頁面內看街景與周邊</button><button class="text-button street-pick-detail" type="button">在地圖另外放置小人</button><p>以實際道路線上的參考點開啟附近影像，需連網；仍須核對拍攝日期與現地狀況。</p></div>
    <div class="metric-grid">${metric('整段路廊長度',n(p.length_m,0),'m')}${metric('有網格支持的沿線',pct(p.supported_fraction,100))}${metric('支持網格',n(p.grid_count,0),'格')}${metric('可接續的路廊',n(neighbors.length,0),'條')}</div>
    ${streetObservationsHTML(p)}
    ${roadAssessmentHTML(p)}
    <h3>${bulletIcon}沿道路規劃，不逐格切開</h3><div class="advice"><p>完整保留有第一級網格依據的路口間原始道路，將共用起訖節點、幾何相接且同名的路段串成路廊。範圍不沿100公尺網格邊界裁切。</p><p>彩線表示有第一級網格支持的沿線；灰線補足完整原始路段。整段長度不是可種植長度，未驗證整段都有高熱或完整市有地權屬。</p></div>
    <h3>起訖交會道路參考</h3><p>${p.endpoints.map(esc).join('<br>')}<br><small>依原圖資端點連接路名推得，非導航指示；分岔、通行及現況須核對。</small></p>
    <h3>周邊接續道路 · ${neighbors.length}條</h3><p>藍色虛線是共用路網節點、幾何相接的其他候選路廊。點選可接續查看，不能直接視為已核定的連續綠帶。</p><div class="corridor-chips">${neighborButtons||'<span class="compare-note">目前沒有另一條符合篩選條件的相連路廊；背景道路仍可供會勘討論。</span>'}</div>
    <h3>沿線規劃與會勘</h3><ul class="check-list"><li>先以路口、出入口與人行動線確認連續步行空間。</li><li>逐段核對樹蔭缺口、地下管線、根域與無障礙淨寬。</li><li>辨識可銜接的公園、巷道及公共設施；逐筆查核權屬與管理單位。</li><li>優先會勘已有研究依據的沿線，再確認銜接區是否需要補充調查。</li></ul>
    ${candidateButtons?`<h3>同路名的既有會勘證據</h3><p>以下79組初篩候選中的位置，與本路廊支持網格相交。權屬比例僅適用各候選投影，不適用整條路廊。</p><div class="corridor-chips">${candidateButtons}</div>`:''}
    <h3>回看支持網格 · ${p.grid_count}格</h3><p>點編號可回查個別網格的熱度、NDVI及逐日剔除結果；${p.stable_grid_count}格在七次均入選。</p><div class="corridor-chips">${gridButtons}</div>
    <p class="detail-note">${esc(M.corridor_score_note)}路廊為本網頁的空間整合，不是原論文新增的驗證結果。道路連通不代表已確認步行通行或工程可行。</p><div class="coords">道路參考點 ${n(p.latitude,6)}, ${n(p.longitude,6)}</div><p class="compare-note">研究資料2026-11-27 · 路廊彙整2026-12-01</p></div>`;
  }
  function streetObservationsHTML(p){
    const v=SV.routes[p.corridor_id];
    if(!v)return '<section class="street-review unreviewed"><h3>街景道路判讀</h3><p>此路廊尚未逐點判讀街景；行車方向、車道、停車及人行道現況保留未知。可先開啟Google街景查核。</p></section>';
    const facts=[['行車方向',v.direction_summary],['車道配置',v.lane_summary],['停車與停靠',v.parking_summary],['人行空間',v.sidewalk_summary]];
    return `<section class="street-review"><h3>已看街景，怎麼規劃？</h3><div class="street-review-tag">${v.samples.length}個觀測點 · 人工影像初判 · 2026-12-01查核</div><p>${esc(v.summary)}</p><p class="street-review-limit">拍攝年月 ${esc([...new Set(v.samples.map(s=>s.image_date))].sort().join('、'))}；不是即時現況，也未查完整條路廊。淨寬不從透視照片量測。</p><dl class="condition-facts">${facts.map(([a,b])=>`<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><h4>依可見條件提出的規劃方向</h4><ul class="check-list">${v.planning.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><details class="street-review-records"><summary>逐點查看證據與原街景（${v.samples.length}處）</summary>${v.samples.map(s=>`<article><h4>${esc(s.title)}</h4><span>${esc(s.observation_id)} · 拍攝 ${esc(s.image_date)}</span><dl>${[['方向',s.direction],['車道',s.lanes],['停車',s.parking],['人行道',s.sidewalk],['判讀限制',s.limits]].map(([a,b])=>`<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><button class="text-button street-observed-inline" data-lat="${s.latitude}" data-lng="${s.longitude}" data-pano="${esc(s.pano_id)}" type="button">在本頁回看這個街景</button></article>`).join('')}</details><button type="button" class="button conditions-export" data-export-observations="${esc(p.corridor_id)}">下載街景判讀紀錄</button><p class="compare-note">僅6處有效觀測點、3條路廊有紀錄；其餘1,581條未查。Google街景直接嵌入本頁，沒有離線影像副本；影像位置或日期變更時須重新核對。</p></section>`;
  }
  function downloadObservations(id){
    const v=SV.routes[id];if(!v)return;
    const headers=['路廊編號','路名','觀測編號','位置','拍攝年月','查核日期','緯度','經度','行車方向_影像初判','車道_影像初判','停車_可見情形','人行道_可見情形','判讀限制','街景連結'];
    const rows=v.samples.map(s=>[id,v.road_name,s.observation_id,s.title,s.image_date,s.observed_on,s.latitude,s.longitude,s.direction,s.lanes,s.parking,s.sidewalk,s.limits,s.source_url]);
    const csv='\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`${id}_街景判讀_20261201.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function roadAssessmentHTML(p){
    const c=p.conditions;if(!c)return '<h3>道路條件</h3><p>道路條件資料尚未載入。</p>';
    const range=(a,b)=>!isValue(a)?'資料不足':Math.abs(Number(a)-Number(b))<.005?n(a,2):`${n(a,2)}–${n(b,2)}`;
    const sources=(c.sidewalk_feature_keys||[]).map(id=>sidewalkLookup.get(id)?.properties).filter(Boolean);
    const records=sources.map(s=>`<tr><td>${esc(s.ID)}<small>${esc(s.SW_DIRECT)} · ${esc(s.code)}</small></td><td>${n(s.total_m,2)}</td><td>${isValue(s.net_m)?n(s.net_m,2):'不一致待查'}</td></tr>`).join('');
    const edges=(c.source_edges||[]).map(e=>`<tr><td>${esc(e.road_id)}</td><td>${n(e.width_m,1)}</td><td>${esc(e.direction_raw)}${e.direction_raw==='0'?'（參考雙向）':e.direction_raw==='1'?'（參考單向）':'（待查）'}</td></tr>`).join('');
    return `<section class="road-assessment"><h3>道路條件與規劃初評</h3><div class="assessment-status ${esc(c.assessment_category)}"><span>條件式建議</span><strong>${esc(c.assessment_title)}</strong><small>圖資初配，尚未現勘核實</small></div>
    <div class="metric-grid">${metric('圖資參考路寬',range(c.width_min_m,c.width_max_m),'m')}${metric('道路來源分類',p.road_kind)}${metric('人行道登載總寬',range(c.sidewalk_total_min_m,c.sidewalk_total_max_m),'m')}${metric('有效登載淨寬範圍',range(c.sidewalk_net_min_m,c.sidewalk_net_max_m),'m')}</div>
    <dl class="condition-facts"><dt>行車方向</dt><dd>${esc(c.direction_label)}<small>依舊圖資DIR暫作對照；分隔道路的單向中線不代表整條道路單行。</small></dd><dt>人行道資料</dt><dd>${esc(c.sidewalk_status)}${c.public_sidewalk_piece_count?`：${c.public_sidewalk_piece_count}個片段` : ''}<small>${esc(c.sidewalk_sides.join('、')||'側別待查')}；不表示全線、兩側均有連續人行道。${c.other_sidewalk_piece_count?`另有${c.other_sidewalk_piece_count}個退縮／其他類型片段，不推定為公共通路。`:''}</small></dd><dt>標線與車道數</dt><dd>${SV.routes[p.corridor_id]?'部分位置已有上方街景初判；全線配置、現況與時段規定仍待核實。':'尚未作街景逐點判讀；標線型人行道、實際車道數、停車及公車配置仍為未知。'}</dd></dl>
    ${c.matching_sensitive?`<p class="condition-warning">空間配對對搜尋距離敏感${c.assessment_sensitive?'，連初評類型也會改變':''}，請先以圖上的紫色片段、起訖點及街景核對實際對應位置。</p>`:''}
    ${c.sidewalk_net_invalid_count?`<p class="condition-warning">${c.sidewalk_net_invalid_count}個人行道片段的淨寬與總寬等欄位不一致，已排除於建議計算。</p>`:''}
    <div class="assessment-advice">${c.assessment_actions.map(action=>`<p>${esc(action)}</p>`).join('')}</div>
    <p class="compare-note">路寬有值不等於有剩餘植栽空間。資料未提供逐筆現勘日期；道路更新碼未確認日期格式。道路結構碼無法確認與所查規格同版，尚不解讀為平面或橋梁。</p>
    <details class="assessment-details"><summary>查看人行道片段依據（${sources.length}筆）</summary>${records?`<div class="condition-table-wrap"><table><caption>同路名、空間初配的片段；寬度單位：公尺</caption><thead><tr><th>來源編號／側別</th><th>總寬</th><th>可用淨寬值</th></tr></thead><tbody>${records}</tbody></table></div>`:'<p>未找到可配對的片段。不代表沒有實體人行道、標線型人行道或騎樓。</p>'}</details>
    <details class="assessment-details"><summary>查看分段路寬與方向（${c.source_edges.length}段）</summary><div class="condition-table-wrap"><table><caption>歷史圖資記錄；需用街景及現況核對</caption><thead><tr><th>原始道路ID</th><th>寬m</th><th>DIR原碼</th></tr></thead><tbody>${edges}</tbody></table></div></details>
    <button class="button conditions-export" data-export-conditions="${esc(p.corridor_id)}" type="button">下載本路廊分段條件</button>
    <p class="assessment-sources">依據：<a href="${esc(M.road_assessment.sidewalk_dataset_url)}" target="_blank" rel="noopener noreferrer">北市人行道圖資</a>、<a href="${esc(M.road_assessment.legal_url)}" target="_blank" rel="noopener noreferrer">道路設計標準</a>、<a href="${esc(M.road_assessment.guidance_url)}" target="_blank" rel="noopener noreferrer">北市植栽指引</a>。1.5m為保守初篩，不逕作違規認定；法規另有適用條件及例外。</p></section>`;
  }
  function downloadRoadConditions(id){
    const p=corridorLookup.get(id)?.properties,c=p?.conditions;if(!c)return;
    const headers=['路廊編號','路名','原始道路ID','參考路寬_m','方向原碼','結構原碼_未解碼','更新原碼_日期格式待核對','條件式建議','資料日期','判讀提醒'];
    const rows=c.source_edges.map(e=>[id,p.road_name,e.road_id,e.width_m,e.direction_raw,e.structure_raw,e.updatedate_raw,c.assessment_title,'2026-12-01','歷史圖資參考，非現況量測；單向中線不保證整條道路單行。']);
    const csv='\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`${id}_${p.road_name}_分段道路條件.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已匯出 ${rows.length} 個原始道路路段`);
  }
  function jumpTo(type,id){
    document.querySelector(`.tab[data-type="${type}"]`).click();
    $('searchInput').value=id;$('districtSelect').value='';$('scoreRange').value='0';$('stabilitySelect').value='0';$('routeKind').value='';$('assessmentSelect').value='';
    renderResults();selectFeature(id);
  }
  $('detailContent').addEventListener('click',event=>{
    const observationButton=event.target.closest('[data-export-observations]');if(observationButton){downloadObservations(observationButton.dataset.exportObservations);return;}
    const exportButton=event.target.closest('[data-export-conditions]');if(exportButton){downloadRoadConditions(exportButton.dataset.exportConditions);return;}
    const route=event.target.closest('[data-route-id]'),grid=event.target.closest('[data-grid-id]'),candidate=event.target.closest('[data-candidate-id]');
    if(route)jumpTo('corridors',route.dataset.routeId);
    else if(grid)jumpTo('grids',grid.dataset.gridId);
    else if(candidate)jumpTo('candidates',candidate.dataset.candidateId);
  });
  function closeDetail() {
    state.selected = null;
    $('detailPanel').hidden = true;
    $('mapContext').hidden = false;
    selectedLayer.clearLayers(); selectedPin.clearLayers();neighborLayer.clearLayers();sidewalkLayer.clearLayers();
    document.querySelectorAll('.result-row.selected').forEach(el => el.classList.remove('selected'));
    document.querySelectorAll('.road-group.has-selection').forEach(el=>el.classList.remove('has-selection'));
  }
  function selectFeature(id, zoom = true) {
    if(!$('streetCard').hidden)closeLocationPanel();
    const feature = state.filtered.find(f => key(f) === String(id));
    if (!feature) return;
    state.selected = String(id);
    if(state.type==='corridors'){expandedRoadGroups.add(roadGrouping.nameOf(feature));renderCorridorList();}
    selectedLayer.clearLayers(); selectedLayer.addData(feature); selectedPin.clearLayers();
    const p = feature.properties, grid = state.type === 'grids';
    selectedLayer.setStyle({weight:state.type==='corridors'?7:3});
    neighborLayer.clearLayers();
    sidewalkLayer.clearLayers();
    if(state.type==='corridors')neighborLayer.addData({type:'FeatureCollection',features:p.neighbor_ids.map(id=>corridorLookup.get(id)).filter(Boolean)});
    if(state.type==='corridors')sidewalkLayer.addData({type:'FeatureCollection',features:(p.conditions?.sidewalk_feature_keys||[]).map(id=>sidewalkLookup.get(id)).filter(Boolean)});
    if (!grid && state.type!=='corridors') L.circleMarker(point(p), { pane: 'selection', radius: 7, color: '#d49535', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(selectedPin);
    document.querySelectorAll('.result-row').forEach(el => el.classList.toggle('selected', el.dataset.id === state.selected));
    if (!zoom) {
      const row = $('resultList').querySelector('.result-row.selected');
      if (row) {
        const r=row.getBoundingClientRect(), list=$('resultList').getBoundingClientRect();
        if(r.top<list.top)$('resultList').scrollTop+=r.top-list.top;
        else if(r.bottom>list.bottom)$('resultList').scrollTop+=r.bottom-list.bottom;
      }
    }
    $('detailContent').innerHTML = detailHTML(feature);
    $('detailPanel').hidden = false;
    $('detailPanel').open=false;
    $('detailContent').scrollTop = 0;
    showStreetLocation(L.latLng(p.latitude,p.longitude),null,true);
    $('mapContext').hidden = true;
    if (zoom) {
      const bounds = selectedLayer.getBounds();
      const desktop = window.innerWidth > 760;
      const offset = desktop ? Math.min(370, map.getSize().x - 100) : 20;
      map.fitBounds(bounds.pad(.2), { paddingTopLeft: [40, 90], paddingBottomRight: [offset, 80], maxZoom: grid ? 16 : state.type==='corridors'?17:18, animate: false });
      if (!desktop) $('map').scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
  function detailHTML(f) {
    if(state.type==='corridors')return corridorHTML(f);
    if(state.model==='30'&&state.type==='grids')return fineGridHTML(f);
    const p = f.properties, grid = state.type === 'grids';
    const title = grid ? '網格 ' + p.grid_id : p.location_name;
    const loc = [p.district, p.village || '里名資料不足'].join(' · ');
    const context = grid && p.near_road ? `<br>中心點鄰近 ${esc(p.near_road)} · 約 ${n(p.near_road_m, 0)} 公尺` : '';
    const head = `<div class="detail-head"><div class="detail-kicker">${grid ? '第一級優先網格' : '優先道路會勘候選'} · ${esc(key(f))}</div><h2>${esc(title)}</h2><div class="detail-loc">${esc(loc)}${context}</div><div class="detail-score"><div><strong class="score-number">${esc(scoreFmt(p.score))}</strong><span class="score-denom">/ 100</span></div><span>${grid ? '熱度70%＋缺綠30%' : '符合道路初篩門檻'}</span></div></div>`;
    let body;
    if (grid) {
      body = `<div class="metric-grid">${metric('觀測高熱頻率', pct(p.hot_frequency, 100))}${metric('NDVI（2025）', n(p.NDVI_2025, 3))}${metric('逐日剔除入選', isValue(p.loo_selected) ? p.loo_selected + ' / 7' : '資料不足', '次')}${metric('有效熱觀測日', n(p.heat_dates, 0), '日')}</div>
        <h3>${bulletIcon}為什麼值得優先看？</h3><div class="advice"><p>此100公尺網格屬於符合觀測支持及頻繁高熱條件的第一級位置，以熱度70%與缺綠30%加權排序。分數用於相對優先次序。</p><p>${isValue(p.loo_selected) ? (Number(p.loo_selected) === 7 ? '七次逐日剔除均維持入選，對這七個觀測日的取樣較穩定。' : `七次逐日剔除有${p.loo_selected}次入選；判讀時請一併考慮觀測日期敏感性。`) : '逐日剔除資料不足，尚無法判讀入選穩定性。'}穩定性不代表施工可行性。</p></div>
        <h3>下一步，可以確認</h3><ul class="check-list"><li>確認網格內實際缺綠、人行使用與遮蔭需求。</li><li>核對土地權屬、可用空間及管理權責。</li><li>檢查地下管線、根域與後續養護條件。</li></ul>
        <h3>LightGBM 配對比較</h3><div class="compare-block"><div class="compare-row"><span>同日同格配對日數</span><strong>${n(p.matched_dates, 0)} 日</strong></div><div class="compare-row"><span>配對觀測分數／第一級</span><strong>${n(p.matched_observed_score)}／${yesNo(p.matched_observed_tier1)}</strong></div><div class="compare-row"><span>模型分數／第一級</span><strong>${n(p.matched_model_score)}／${yesNo(p.matched_model_tier1)}</strong></div><p class="compare-note">比較限有實測與保留樣本預測的同日同格；每格至少四日且跨兩年。配對觀測與模型各自依頻繁高熱網格取前20%面積，因此配對觀測分數及入選條件與主排序不同。模型沒有參與本頁主排序，也不是降溫預測。</p></div>`;
    } else {
      body = `<div class="metric-grid">${metric('對應機關管理市有地', pct(p.managed_pct))}${metric('市有地交集比例', pct(p.city_pct))}${metric('候選投影面積', n(p.area_m2, 1), 'm²')}${metric('位於第一級網格比例', pct(p.main_fraction, 100))}</div>
        <h3>${bulletIcon}道路會勘建議</h3><div class="advice"><p>新版優先分數至少90分，且與對應機關管理市有地交集至少90%，符合本研究優先會勘門檻。</p><p>先由道路管理單位逐段確認空間條件，再決定是否適合增綠及實施範圍。</p></div><h3>會勘時逐項核對</h3><ul class="check-list"><li>無障礙動線、人行淨寬與行人通行需求。</li><li>地下管線、可用根域與植栽養護條件。</li><li>地籍、現況用途與管理權責。</li><li>鄰近既有樹木、出入口及交叉口視距。</li></ul><h3>篩選對應機關</h3><div class="manager-text">${esc(p.expected_manager)}</div><p>比例為候選投影與宗地的面積交集，不能解讀為已核可種植比例。市有地認定與本研究雙來源權屬規則一致；現況仍須查證。</p>
        <h3>LightGBM 比較資訊</h3><div class="compare-block"><div class="compare-row"><span>與配對觀測第一級網格交集</span><strong>${pct(p.matched_obs_fraction, 100)}</strong></div><div class="compare-row"><span>與模型第一級網格交集</span><strong>${pct(p.matched_model_fraction, 100)}</strong></div><p class="compare-note">這是候選投影與配對比較網格的空間交集比例，不是模型可信度、成功機率或預期降溫效果；沒有參與會勘候選主排序。</p></div>`;
    }
    const street = `<div class="detail-street"><button class="button street-detail-link street-inline-detail" data-lat="${p.latitude}" data-lng="${p.longitude}" type="button">在頁面內看街景與周邊</button><button class="text-button street-pick-detail" type="button">在地圖另外放置小人</button><p>街景需連網，直接在本頁顯示。位置以本候選中心點查詢附近影像；影像位置及拍攝日期依 Google 顯示。</p></div>`;
    return head + `<div class="detail-body">${street}${body}<p class="detail-note">${esc(M.centroid_note)}${grid ? ' 地表溫度不等於近地面氣溫；七日觀測不代表全年。' : ' ' + esc(M.candidate_note)}</p><div class="coords">中心點 ${n(p.latitude, 6)}, ${n(p.longitude, 6)}</div><p class="compare-note">資料版本：2026-11-27 · 僅供規劃參考</p></div>`;
  }

  function reset() {
    expandedRoadGroups.clear();
    if(!$('streetCard').hidden)closeLocationPanel();
    $('searchInput').value = ''; $('districtSelect').value = ''; $('scoreRange').value = '0'; $('stabilitySelect').value = '0';
    $('routeKind').value='';$('assessmentSelect').value='';closeDetail(); renderResults(); $('resultList').scrollTop = 0; home();
  }
  document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
    if (state.type === button.dataset.type) return;
    state.type = button.dataset.type; closeDetail();if(!$('streetCard').hidden)closeLocationPanel();
    document.querySelectorAll('.tab').forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-selected', String(b === button)); });
    $('stabilitySelect').disabled = state.type !== 'grids';
    $('stabilityLabel').title = state.type === 'grids' ? '' : '道路候選沒有逐日剔除入選次數，此條件不套用。';
    renderResults(); $('resultList').scrollTop = 0;
  }));
  $('resultList').addEventListener('click',event=>{
    const toggle=event.target.closest('[data-road-group]');
    if(toggle){
      const name=toggle.dataset.roadGroup,g=currentRoadGroups.find(x=>x.name===name),expand=!expandedRoadGroups.has(name);
      if(expand)expandedRoadGroups.add(name);else expandedRoadGroups.delete(name);
      if(expand&&g){closeDetail();if(!$('streetCard').hidden)closeLocationPanel();const bounds=L.geoJSON({type:'FeatureCollection',features:g.members}).getBounds();if(bounds.isValid())map.fitBounds(bounds.pad(.15),{paddingTopLeft:[35,100],paddingBottomRight:[30,40],maxZoom:17,animate:false});}
      renderCorridorList();return;
    }
    const row=event.target.closest('[data-id]');if(row)selectFeature(row.dataset.id);
  });
  $('searchInput').addEventListener('input', renderResults);
  ['districtSelect', 'stabilitySelect'].forEach(id => $(id).addEventListener('change', renderResults));
  $('routeKind').addEventListener('change',renderResults);
  $('assessmentSelect').addEventListener('change',renderResults);
  $('scoreRange').addEventListener('input', renderResults);
  $('resetButton').addEventListener('click', reset);
  $('closeDetail').addEventListener('click', closeDetail);
  $('homeButton').addEventListener('click', () => { closeDetail(); home(); });
  $('brandHome').addEventListener('click', event => { event.preventDefault(); closeDetail(); home(); });
  $('layersButton').addEventListener('click', () => { const open = $('layersPanel').hidden; $('layersPanel').hidden = !open; $('layersButton').setAttribute('aria-expanded', String(open)); });

  // Official Maps URLs need no API key. They open the Google viewer in a new tab.
  function streetURL(latitude, longitude, panorama = true) {
    const url = new URL(panorama ? 'https://www.google.com/maps/@' : 'https://www.google.com/maps/search/');
    url.searchParams.set('api', '1');
    const coords = `${Number(latitude).toFixed(7)},${Number(longitude).toFixed(7)}`;
    if (panorama) { url.searchParams.set('map_action', 'pano'); url.searchParams.set('viewpoint', coords); }
    else url.searchParams.set('query', coords);
    return url.href;
  }
  map.createPane('streetLocation');
  map.getPane('streetLocation').style.zIndex = '405';
  map.getPane('streetLocation').style.pointerEvents = 'none';
  const streetMarker = L.layerGroup().addTo(map);
  const contextParks=L.layerGroup().addTo(map),contextFootprint=L.layerGroup().addTo(map);
  const catalogParks=L.layerGroup().addTo(map);let parkLayerEnabled=true;
  function renderCatalogParks(){
    catalogParks.clearLayers();if(!parkLayerEnabled||!LOCAL)return;
    const bounds=map.getBounds().pad(.1),labels=map.getZoom()>=14.25;
    LOCAL.parks.forEach(p=>{
      const location=L.latLng(p.latitude,p.longitude);if(!bounds.contains(location))return;
      const marker=L.circleMarker(location,{pane:'recommendations',renderer:recommendationRenderer,radius:map.getZoom()<13?3:5,color:'#fff',weight:1.1,fillColor:'#318355',fillOpacity:.92});
      marker.bindTooltip(p.name,{permanent:labels,direction:'top',offset:[0,-4],className:'park-name-label'});
      marker.on('click',()=>{if(!streetMode)showStreetLocation(location);});marker.addTo(catalogParks);
    });
  }
  map.on('moveend zoomend',renderCatalogParks);
  $('layerParks').addEventListener('change',()=>{parkLayerEnabled=$('layerParks').checked;renderCatalogParks();});
  map.whenReady(renderCatalogParks);

  let selectedLocation=null,googleView='street',contextRadius=500,contextTab='parks',contextResult=null,selectedPano=null;
  const personButton = $('streetPerson');
  const ghost = $('streetDragGhost');
  let pointerDrag = null, suppressPersonClick = false;
  function setStreetMode(enabled) {
    streetMode = enabled;
    personButton.setAttribute('aria-pressed', String(enabled));
    $('map').classList.toggle('street-picking', enabled);
    $('streetHint').hidden = !enabled;
    if (enabled) { closeDetail(); $('layersPanel').hidden = true; $('layersButton').setAttribute('aria-expanded', 'false'); }
  }
  function updateGoogleView(){
    if(!selectedLocation)return;
    const {lat,lng}=selectedLocation,url=new URL('https://maps.google.com/maps');
    if(googleView==='street'){
      url.searchParams.set('layer','c');url.searchParams.set('cbll',`${lat.toFixed(7)},${lng.toFixed(7)}`);
      url.searchParams.set('cbp','12,0,0,0,0');url.searchParams.set('output','svembed');
      if(selectedPano)url.searchParams.set('panoid',selectedPano);
    }else{
      url.searchParams.set('q',`${lat.toFixed(7)},${lng.toFixed(7)}`);url.searchParams.set('z','18');url.searchParams.set('output','embed');
    }
    url.searchParams.set('hl','zh-TW');$('googleMiniFrame').src=url.href;
    $('googleStreetMode').setAttribute('aria-pressed',String(googleView==='street'));
    $('googleMapMode').setAttribute('aria-pressed',String(googleView==='map'));
  }
  function renderPointContext(){
    contextParks.clearLayers();contextFootprint.clearLayers();if(!selectedLocation)return;
    contextResult=contextCore.lookup(selectedLocation.lat,selectedLocation.lng,contextRadius);
    const contextModel=window.AtlasApplication?.active?.()?AtlasApplication.base():state.model;
    const c=contextResult,g=c.grid,h=c.history,f=window.AtlasApplication?.selectedFeature?.(selectedLocation)||(state.selected?state.filtered.find(f=>key(f)===state.selected):null),p=f?.properties,q=contextModel==='30'?AtlasModels.core.lookup(selectedLocation.lat,selectedLocation.lng):null;
    $('locationVersion').textContent=window.AtlasApplication?.active?.()?AtlasApplication.label():AtlasModels.modelLabel(state.model);$('locationTitle').textContent=p?(p.road_name||p.location_name||'網格 '+p.grid_id):(q?q.district:g?.district||'選取位置');
    CwaWeather.update([selectedLocation.lat,selectedLocation.lng]);
    const heatMean=heatResolution==='30'?heat30Core.lookup(selectedLocation.lat,selectedLocation.lng):(g&&heatCore?heatCore.get(g.grid_id):null);
    const meanHTML=heatEnabled?`<div class="point-heat-mean"><div class="point-heat-heading"><span>${heatResolution==='30'?'30m產品像元':'100m研究網格'}平均地表溫度</span>${AtlasInfoTip('地表溫度說明','地表溫度，非氣溫；研究觀測平均。')}</div><strong>${!heatMean||heatMean.mean_c===null?'資料不足':n(heatMean.mean_c)+'°C'}</strong></div>`:'';
    const nv=ndviEnabled?ndviValue(selectedLocation.lat,selectedLocation.lng):null;
    const ndviHTML=ndviEnabled?`<div class="point-ndvi"><div class="point-heat-heading"><span>NDVI · 2025年7–9月 · ${ndviResolution}m</span>${AtlasInfoTip('選點NDVI說明','沿用研究格值，非即時植被或樹冠面積。30m有效植被觀測面積不足70%顯示資料不足；未以附近格補值。')}</div><strong>${n(nv,3)}</strong></div>`:'';
    const road=p?.conditions?`<div class="basic-road"><strong>${esc(p.road_kind)} · 圖資參考路寬 ${n(p.conditions.width_min_m,1)}–${n(p.conditions.width_max_m,1)}m</strong><p>${esc(p.conditions.direction_label)}<br>${esc(p.conditions.sidewalk_status)}</p><p class="context-note">歷史圖資初評；不代表完整路段現況。</p></div>`:'';
    const parkCard=park=>`<article class="nearby-park"><div><strong>${esc(park.name)}</strong><span>約${n(park.distance_m,0)}m</span></div><p>${esc(park.location||'位置說明資料不足')}</p><button type="button" data-focus-park="${esc(park.id)}">定位並查看</button></article>`;
    $('pointContext').innerHTML=`${meanHTML}${ndviHTML}${road}<div class="context-section-heading"><h4>附近公園</h4><label>範圍 <select id="contextRadius" aria-label="附近公園搜尋範圍">${[300,500,1000].map(r=>`<option value="${r}" ${r===contextRadius?'selected':''}>${r}公尺</option>`).join('')}</select></label></div>${c.parks.length?c.parks.slice(0,4).map(parkCard).join('')+(c.parks.length>4?`<details><summary>查看其餘公園（${c.parks.length-4}處）</summary>${c.parks.slice(4).map(parkCard).join('')}</details>`:''):'<p class="context-note">範圍內沒有匹配的名錄點，不代表沒有公園。</p>'}<p class="context-note">名錄點直線距離，非入口或步行距離。</p>`;
    const records=h?h.records.map(r=>`<tr><td>${esc(r.date)}</td><td>${n(r.lst_c)}</td><td>${r.hot===null?'缺測':r.hot?'高熱':'未達q80'}</td></tr>`).join(''):'';
    const heat=h?`<h4>歷史參考 · 100m網格 #${g.grid_id}</h4><p>${esc(h.scope_label)}；有效${h.valid_count}/${h.total_dates}日，${h.hot_count}日達同日都市q80。</p><div class="history-table-wrap"><table><thead><tr><th>日期</th><th>地表°C</th><th>狀態</th></tr></thead><tbody>${records}</tbody></table></div><p>${esc(h.note)}可用觀測最高不是歷年極端最高。</p>`:'<p>此處沒有已封裝的歷史網格資料，不外推附近格的溫度。</p>';
    const fine=q?fineGridHTML(AtlasModels.pixel(q)):'<p>沒有對應30m研究像元。</p>';
    const original=g?`<h4>選點所在100m網格</h4><div class="metric-grid">${metric('70／30優先分數',n(g.score_70_30))}${metric('有效研究觀測日',n(g.research_valid_days,0))}${metric('高熱頻率',g.research_valid_days?pct(g.research_hot_frequency,100):'資料不足')}${metric('NDVI 2025',n(g.NDVI_2025,3))}${metric('逐日剔除入選',n(g.loo_selected,0),'／7次')}${metric('第一級網格',g.eligible?(g.first_tier?'入選':'未入選'):'未通過資料或條件')}</div>`:'';
    $('advancedContext').innerHTML=(f&&state.type==='grids'?'':contextModel==='30'?fine:original)+heat;
    L.circle(selectedLocation,{pane:'selection',radius:contextRadius,color:'#438463',weight:1,dashArray:'4 5',fillOpacity:.025,interactive:false}).addTo(contextFootprint);
    const footprint=contextModel==='30'?(q?AtlasModels.core.geometry(q):null):contextCore.gridGeometry(g);if(footprint)L.geoJSON(footprint,{pane:'selection',interactive:false,style:{color:'#d29927',weight:1.8,fillOpacity:.06}}).addTo(contextFootprint);
  }

  function showStreetLocation(latlng,pano=null,keepFeature=false){
    setStreetMode(false);if(!keepFeature)closeDetail();selectedLocation=L.latLng(latlng.lat,latlng.lng);selectedPano=pano;if(pano)googleView='street';
    streetMarker.clearLayers();
    const icon=L.divIcon({className:'street-location-pin',html:personButton.innerHTML,iconSize:[30,40],iconAnchor:[15,37]});
    L.marker(latlng,{pane:'streetLocation',icon,interactive:false,keyboard:false}).addTo(streetMarker);
    $('streetCoords').textContent=`${latlng.lat.toFixed(6)}, ${latlng.lng.toFixed(6)}`;
    $('streetCard').hidden=false;document.querySelector('.workspace').classList.add('location-open');
    $('googleMiniFrameWrap').hidden=false;$('toggleGoogleMini').setAttribute('aria-expanded','true');$('toggleGoogleMini').textContent='收合影像';
    updateGoogleView();renderPointContext();$('streetCard').scrollTop=0;
    requestAnimationFrame(()=>{map.invalidateSize({pan:false});map.panTo(latlng,{animate:false});});
  }
  function dropLatLng(clientX, clientY) {
    const rect = $('map').getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const top = document.elementFromPoint(clientX, clientY);
    if (top && top.closest('.map-tools,.map-banner,.map-legend,.layers-panel,.detail-panel,.street-card,.street-control,.sketch-panel,.sketch-launch,.leaflet-control')) return null;
    return map.containerPointToLatLng(L.point(clientX - rect.left, clientY - rect.top));
  }
  function finishDrag() {
    if (pointerDrag?.restoreDragging) map.dragging.enable();
    pointerDrag = null;
    ghost.hidden = true;
    document.body.classList.remove('street-dragging');
  }
  personButton.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    pointerDrag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, restoreDragging: map.dragging.enabled() };
    map.dragging.disable();
    personButton.setPointerCapture(event.pointerId);
  });
  personButton.addEventListener('pointermove', event => {
    if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
    if (!pointerDrag.moved && Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY) < 7) return;
    pointerDrag.moved = true;
    closeDetail();
    ghost.hidden = false;
    ghost.style.left = event.clientX + 'px'; ghost.style.top = event.clientY + 'px';
    document.body.classList.add('street-dragging');
    $('streetHint').hidden = false;
    $('streetHint').textContent = '放開黃色小人，查看內嵌街景與周邊資訊';
    event.preventDefault();
  });
  personButton.addEventListener('pointerup', event => {
    if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
    const moved = pointerDrag.moved;
    const location = moved ? dropLatLng(event.clientX, event.clientY) : null;
    finishDrag();
    if (moved) {
      suppressPersonClick = true;
      setTimeout(() => { suppressPersonClick = false; }, 0);
      if (location) showStreetLocation(location);
      else { setStreetMode(false); toast('請將小人放在地圖上；也可以點小人後，再點選位置。'); }
    }
  });
  personButton.addEventListener('pointercancel', () => { finishDrag(); setStreetMode(false); });
  personButton.addEventListener('lostpointercapture', () => { if (pointerDrag) { finishDrag(); setStreetMode(false); } });
  personButton.addEventListener('click', () => {
    if (suppressPersonClick) return;
    $('streetHint').textContent = '點一下地圖道路，查看街景、公園與歷史高熱；Esc取消';
    setStreetMode(!streetMode);
  });
  map.on('click', event => { if (streetMode) showStreetLocation(event.latlng); });
  function closeLocationPanel(){
    $('streetCard').hidden=true;CwaWeather.update(null);streetMarker.clearLayers();contextParks.clearLayers();contextFootprint.clearLayers();$('googleMiniFrame').removeAttribute('src');selectedLocation=null;contextResult=null;
    document.querySelector('.workspace').classList.remove('location-open');map.invalidateSize({pan:false});
  }
  $('closeStreetCard').addEventListener('click',closeLocationPanel);
  $('toggleGoogleMini').addEventListener('click',()=>{
    const hidden=!$('googleMiniFrameWrap').hidden;$('googleMiniFrameWrap').hidden=hidden;
    $('toggleGoogleMini').setAttribute('aria-expanded',String(!hidden));$('toggleGoogleMini').textContent=hidden?'展開影像':'收合影像';
  });
  $('googleStreetMode').addEventListener('click',()=>{googleView='street';updateGoogleView();});
  $('googleMapMode').addEventListener('click',()=>{googleView='map';updateGoogleView();});
  $('backToPickedMap').addEventListener('click',()=>{$('map').scrollIntoView({block:'start',behavior:'instant'});if(selectedLocation)map.panTo(selectedLocation,{animate:false});});
  $('pointContext').addEventListener('click',event=>{
    const tab=event.target.closest('[data-context-tab]');if(tab){contextTab=tab.dataset.contextTab;renderPointContext();return;}
    const park=event.target.closest('[data-focus-park]');if(park){const p=contextCore?.getPark(park.dataset.focusPark);if(p)showStreetLocation(L.latLng(p.latitude,p.longitude));return;}
  });
  $('pointContext').addEventListener('change',event=>{if(event.target.id==='contextRadius'){contextRadius=Number(event.target.value);renderPointContext();}});
  $('detailContent').addEventListener('click', event => {
    const observed=event.target.closest('.street-observed-inline');if(observed){showStreetLocation(L.latLng(Number(observed.dataset.lat),Number(observed.dataset.lng)),observed.dataset.pano);return;}
    const inline = event.target.closest('.street-inline-detail');
    if(inline){closeDetail();showStreetLocation(L.latLng(Number(inline.dataset.lat),Number(inline.dataset.lng)));return;}
    if (event.target.closest('.street-pick-detail')) { $('streetHint').textContent = '點一下地圖道路，查看街景、公園與歷史高熱；Esc取消'; setStreetMode(true); if (innerWidth <= 760) $('map').scrollIntoView({ block: 'start', behavior: 'instant' }); }
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { finishDrag(); setStreetMode(false); } });
  for (const [id, name, layer] of [['layerDistricts', 'districts', districtLayer], ['layerVillages', 'villages', villageLayer], ['layerRoads', 'roads', roadLayer], ['layerRivers', 'rivers', waterLayer]]) {
    $(id).addEventListener('change', () => {
      state.layerPrefs[name] = $(id).checked;
      if (name !== 'villages') { if ($(id).checked) layer.addTo(map); else map.removeLayer(layer); }
      if (name === 'districts') { if ($(id).checked && map.getZoom() < 15) districtLabels.addTo(map); else map.removeLayer(districtLabels); }
      renderContext();
    });
  }

  function csvCell(value) {
    let s = value === null || value === undefined || value === '' ? '資料不足' : String(value);
    if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !Number.isFinite(Number(s)))) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function csvNumber(value, digits = 6) { return isValue(value) ? Number(Number(value).toFixed(digits)) : null; }
  function downloadCSV() {
    if (!state.filtered.length) return;
    if(state.model==='30'){downloadFineCSV();return;}
    if(state.type==='corridors'){
      const headers=['路廊編號','路名','行政區_依支持網格','道路類型','完整路廊長度_m','第一級網格支持沿線長度_m','支持比例_0至1','沿線網格分數_交集長度加權均分','支持網格數','支持網格編號','七次均入選網格數','原始路段數','相連路廊編號','同路名既有會勘候選','道路參考點經度','道路參考點緯度','研究版本','路廊彙整日期','判讀提醒'];
      const rows=state.filtered.map(f=>{const p=f.properties;return[p.corridor_id,p.road_name,p.district,p.road_kind,csvNumber(p.length_m,2),csvNumber(p.supported_length_m,2),csvNumber(p.supported_fraction),csvNumber(p.score),p.grid_count,p.grid_ids.join(';'),p.stable_grid_count,p.source_edge_count,p.neighbor_ids.join(';'),p.candidate_ids.join(';')||'無對應候選',csvNumber(p.longitude,8),csvNumber(p.latitude,8),M.version,'2026-12-01','規劃參考；整段權屬、可種植長度與通行條件未確認'];});
      headers.push('參考路寬最小_m','參考路寬最大_m','方向編碼解讀_暫用','一般道路人行道匹配片段數','登載淨寬最小_m','登載淨寬最大_m','規劃條件初評','空間配對敏感','未匹配說明');
      rows.forEach((row,i)=>{const c=state.filtered[i].properties.conditions||{};row.push(csvNumber(c.width_min_m,2),csvNumber(c.width_max_m,2),c.direction_label,c.public_sidewalk_piece_count,csvNumber(c.sidewalk_net_min_m,2),csvNumber(c.sidewalk_net_max_m,2),c.assessment_title,c.matching_sensitive?'是':'否','未匹配不代表沒有；道路淨空、車道數及現況仍須核對。');});
      headers.push('街景判讀狀態','有效觀測點數','街景拍攝年月','方向_街景初判','街景初判限制');
      rows.forEach((row,i)=>{const v=SV.routes[state.filtered[i].properties.corridor_id];row.push(v?'部分位置已判讀':'尚未判讀',v?v.samples.length:0,v?[...new Set(v.samples.map(s=>s.image_date))].sort().join(';'):null,v?v.direction_summary:null,'局部歷史影像，不是即時現況或全線調查；不依透視照片量測淨寬。');});
      appendWeatherColumns(headers,rows);const csv='\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`臺北增綠_相連道路路廊_${rows.length}條_20261201.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已匯出 ${rows.length} 條路廊與接續關係`);return;
    }
    const grid = state.type === 'grids';
    const headers = grid ? ['網格編號', '行政區', '中心點參考里', '中心點鄰近道路', '鄰近道路距離_m', '優先分數', '觀測高熱頻率_0至1', 'NDVI_2025', '有效熱觀測日數', '逐日剔除入選次數_共7次', '配對日數', '配對觀測分數', '配對模型分數', '配對觀測第一級', '配對模型第一級', '中心點經度', '中心點緯度', '資料版本'] : ['候選編號', '路名', '行政區', '中心點參考里', '優先分數', '對應機關管理市有地交集_百分比', '市有地交集_百分比', '候選投影面積_m2', '主排序第一級網格交集_0至1', '配對觀測第一級交集_0至1', '配對模型第一級交集_0至1', '篩選對應機關', '中心點經度', '中心點緯度', '資料版本', '判讀提醒'];
    const rows = state.filtered.map(f => {
      const p = f.properties;
      return grid ? [p.grid_id, p.district, p.village, p.near_road, csvNumber(p.near_road_m, 2), csvNumber(p.score), csvNumber(p.hot_frequency), csvNumber(p.NDVI_2025), p.heat_dates, p.loo_selected, p.matched_dates, csvNumber(p.matched_observed_score), csvNumber(p.matched_model_score), yesNo(p.matched_observed_tier1), yesNo(p.matched_model_tier1), csvNumber(p.longitude, 8), csvNumber(p.latitude, 8), M.version] : [p.candidate_id, p.location_name, p.district, p.village, csvNumber(p.score), csvNumber(p.managed_pct), csvNumber(p.city_pct), csvNumber(p.area_m2), csvNumber(p.main_fraction), csvNumber(p.matched_obs_fraction), csvNumber(p.matched_model_fraction), p.expected_manager, csvNumber(p.longitude, 8), csvNumber(p.latitude, 8), M.version, M.candidate_note];
    });
    appendWeatherColumns(headers,rows);const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url; a.download = `臺北增綠_${grid ? '優先網格' : '道路會勘'}_${$('districtSelect').value || '全市'}_${rows.length}筆_研究版20261127.csv`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已匯出 ${rows.length} 筆${grid ? '網格' : '道路候選'}資料`);
  }
  $('downloadButton').addEventListener('click', downloadCSV);
  let toastTimer;
  function toast(text) { clearTimeout(toastTimer); $('toast').textContent = text; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200); }

  $('sourceContent').innerHTML = `<h3>兩個研究版本，共用一張地圖</h3><p>上方分頁切換100m原版（528個第一級網格、1,584個道路區段、79組會勘候選）與30m重評（6,015個第一級像元、1,337個有第一級支持的固定道路區段）。地圖、搜尋、圖層、實景和基本資訊共用；切換保留選點與地圖位置。兩版數值及幾何原樣保存，未重新評分。</p><p>30m採同版70／30權重與固定校準值，逐30m交付像元重算支持；熱紅外原生100m。逐日剔除固定校準，與原版重新校準的穩定性口徑不同。30m沒有新權屬會勘篩選或新LightGBM預測。</p><p><a href="model30/模型規則與來源.json" target="_blank">30m完整模型來源</a> · <a href="model30/氣象署體感來源.json" target="_blank">測站體感來源</a></p><h3>100公尺原版資料</h3><p>哪些街區值得優先查勘，以及排序背後有哪些研究依據。預設以路名整併清單呈現1,584個路廊區段，共1,271個路名；展開後各段數值與幾何保留。「網格依據」保留新版528格供查核，「會勘點」保留79組原候選。這是規劃初篩，實施位置及範圍須由現地調查決定。</p><div class="method-line">優先分數 = 100 ×（0.70 × 熱度 ＋ 0.30 × 缺綠）</div><p>第一級取合格頻繁高熱格網的面積加權第80百分位以上，100公尺原版門檻約80.225分。「缺綠」為研究中的NDVI缺口指標；高熱頻率為有效觀測日中的高熱比例，分母可能因網格而異。</p><h3>先分清楚，再使用</h3><p><strong>觀測範圍：</strong>七個日間衛星觀測日：${M.dates.map(esc).join('、')}。地表溫度不等於氣溫，也不代表全天或全年暴露。</p><p><strong>穩定性：</strong>逐日剔除會重新計算支持度、指標及門檻；397個網格在七次均入選。這反映日期取樣敏感性，不代表預測正確率。</p><p><strong>道路權屬：</strong>市有地須符合市府與內政部雙來源規則；以分數至少90、對應管理機關市有地交集至少90%為會勘初篩門檻。候選投影不是已核可施工範圍，79組候選可能互相重疊。</p><p><strong>模型比較：</strong>LightGBM為同日同格保留樣本預測的比較資訊，使用配對觀測與模型各自的第一級篩選。沒有參與主排序，也不推估植樹後降溫幅度。</p><p><strong>位置標籤：</strong>${esc(M.centroid_note)}里界為2025年參考版；道路及背景圖資不代表即時現況。</p><h3>圖資來源與版本</h3>${M.sources.map(s => `<article class="source-card"><h4>${esc(s.layer)}</h4><p>${esc(s.date)}</p><p>${esc(s.note)}</p><code>${esc(s.path)}</code></article>`).join('')}<h3>離線與下載</h3><p>解壓縮整個資料夾後，雙擊index.html；請保留旁邊的assets資料夾。地圖程式、向量圖資和樣式都儲存在本機，研究地圖可離線使用。黃色小人與詳情按鈕會在本頁內嵌Google街景，不必額外開分頁；街景需連網，影像位置與日期依Google提供。選點後可查看公園名錄點與歷史衛星地表高熱，兩者可離線查詢。沒有帳號登入或雲端儲存。CSV保留當前篩選的個別區段，與卡片合併的路名數不同，缺值標為「資料不足」，使用UTF-8 BOM編碼。</p><p>向量底圖以公尺座標EPSG:3826進行裁切，再轉為經緯度供網頁顯示。背景圖形經輕度簡化，研究網格與候選投影未簡化。</p><p>地圖引擎：Leaflet 1.9.4（BSD-2-Clause，授權檔隨附）。網頁更新日期：2026-12-03。</p>`;
  $('sourceContent').insertAdjacentHTML('afterbegin',`<h3>道路相連，整段討論</h3><p>${esc(M.corridor_method)}</p><p>${esc(M.corridor_score_note)}</p><p>路廊長度不是可植樹長度；79組候選的權屬初篩不能外推到整段道路。此路廊彙整是網站新增的規劃呈現，並未變更原研究528格或79組候選。</p>`);
  if(M.road_assessment)$('sourceContent').insertAdjacentHTML('afterbegin',`<h3>道路條件：有資料才評估</h3><p>${esc(M.road_assessment.road_width_note)}</p><p>${esc(M.road_assessment.direction_note)}</p><p>${esc(M.road_assessment.structure_note)}</p><p>${esc(M.road_assessment.matching_note)}</p><p>${esc(M.road_assessment.sidewalk_note)}</p><p>${esc(M.road_assessment.marked_note)}</p><p>${esc(M.road_assessment.legal_note)}</p><p>人行道資源更新：${esc(M.road_assessment.sidewalk_resource_update)}。路廊顯示的是圖資初配及條件式建議，不表示已核定車道重整、停車移除、種植數量或工程範圍。</p>`);
  if(LOCAL)$('sourceContent').insertAdjacentHTML('afterbegin',`<h3>選點周邊：公園與歷史地表高熱</h3><p>${esc(LOCAL.meta.park_snapshot)}；共606個公園名錄點。${esc(LOCAL.meta.park_distance_note)}資料來源：<a href="${esc(LOCAL.meta.park_source_url)}" target="_blank" rel="noopener noreferrer">臺北市公園基本資料</a>。</p><p>${esc(LOCAL.meta.history_note)}${esc(LOCAL.meta.nonurban_note)}</p><p>${esc(LOCAL.meta.temperature_note)}${esc(LOCAL.meta.high_heat_note)}原始100m網格逐日觀測及日期QA表隨研究保存；未用最近格子的觀測外推到無資料選點。</p>`);
  $('sourceContent').insertAdjacentHTML('afterbegin',`<h3>平均地表溫度圖層</h3><p>以2025–2026年七個研究觀測日的有效Landsat日間地表溫度，逐100m網格取算術平均，各日等權。缺值排除，全部缺測顯示灰色；各格有效日數可能不同。不是年均、完整夏季均溫或氣溫，也不納入增綠排序。</p><p>觀測日：${LOCAL.research_dates.map(esc).join('、')}。逐日封裝值精度0.01°C，選點平均顯示0.1°C；來源 observed_heat_arrays.npz，沿用本頁研究網格及市界裁切範圍。</p>`);
  $('sourceContent').insertAdjacentHTML('afterbegin',`<h3>30公尺產品平均熱度</h3><p>由同七景Landsat Collection 2 Level-2 ST_B10的原始30m交付像元重新計算，沒有把100m結果切小。以場景metadata換算°C；沿用原研究的逐日100m有效範圍，於30m像元中心套用，並逐像元排除雲、陰影、雪、飽和、距雲不足1km、缺少有效熱品質及不合格反射率／光譜指標。有效日等權平均，全缺為灰色，市界外透明。有效日數可能不同，兩種尺度的空間彙整與邊界支持不同，不把差值當作實際增暖。</p><p>Landsat 8／9熱紅外原生解析度為100m，30m為交付產品像元大小，不代表獨立30m測溫。地圖影像只以最近鄰投影到Web Mercator，未平滑；選點讀取原UTM30m像元。100m研究排序與528格、79組候選維持原值。</p><p>來源：${window.HEAT30_META?.dates.join('、')||'資料不足'}；<a href="https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands" target="_blank" rel="noopener noreferrer">USGS品質旗標</a>。</p>`);
  $('sourceContent').insertAdjacentHTML('afterbegin', '<h3>公園外框</h3><p>新增493個已核對名錄的公園圖斑，兩版共用並可獨立開關；圖斑數不等於公園座數。座標完整沿用2026-10-28整理成果，原始邊界年份未確認；未加入待核對圖斑或354／154研究綠地單元。原606個公園名錄點保留，沒有以點位或緩衝圈補畫缺少的邊界。</p><p><a href="公園外框來源.json" target="_blank">公園外框來源與限制</a></p>');
  $('sourceContent').insertAdjacentHTML('afterbegin','<h3>NDVI植被圖層</h3><p>2025年7–9月Sentinel-2合成資料，原生10公尺。30m與100m沿用各版模型格值及缺值，與地表熱擇一顯示；不重新計算分數。</p><p><a href="NDVI圖層來源.json" target="_blank">NDVI完整來源</a> · <a href="assets/ndvi30.png" download>30m圖片</a> · <a href="assets/ndvi100.png" download>100m圖片</a></p>');
  $('sourceContent').insertAdjacentHTML('afterbegin','<h3>多測站氣溫與體感</h3><p>13個歷史測站；預設2025共同四個研究日10:00，保留七日與逐日查詢。各指標所選日期全部完整才取平均。依選點最近站或手動指定，最近僅為水平距離，非局地氣溫推估。2026其他站未封裝，不補用臺北站。舊站、無目標日紀錄與僅雨量站分開列於排除清單。</p><p><a href="多測站氣象來源.json" target="_blank">完整來源及缺測紀錄</a></p>');
  $('sourceContent').insertAdjacentHTML('afterbegin','<h3>應用評估與可調權重</h3><p>第三分頁以獨立偏好情境比較原固定1584個道路區段，支援100m／30m研究基礎。研究優先性、道路重要性、路寬、改善易行性可調相對權重，未更動兩版研究分數。道路重要性僅為道路／巷弄代理，易行性是假設初評，未含完整車流、管線、權屬或成本。缺項不當零；至少75%權重有資料才對已知項目配重，可另限完整資料。CSV保留原分數、分項、權重與資料覆蓋，網址可保存權重情境。</p><p><a href="應用評估規則.json" target="_blank">完整規則</a></p>');
  $('sourceButton').addEventListener('click', () => $('sourceDialog').showModal());
  $('closeSource').addEventListener('click', () => $('sourceDialog').close());
  $('sourceDialog').addEventListener('click', event => { if (event.target === $('sourceDialog')) { const r = $('sourceDialog').getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) $('sourceDialog').close(); } });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('sourceDialog').open) { closeDetail(); $('layersPanel').hidden = true; $('layersButton').setAttribute('aria-expanded', 'false'); } });
  window.addEventListener('resize', () => map.invalidateSize());
  function appendWeatherColumns(headers,rows){headers.push(...CwaWeather.exportHeaders);rows.forEach((row,i)=>{const p=state.filtered[i].properties;row.push(...CwaWeather.exportValues([p.latitude,p.longitude]));});}
  function fineGridHTML(f){const p=f.properties,q=p._fine;return `<div class="detail-head"><div class="detail-kicker">30公尺重評 · ${esc(q.id)}</div><h2>${esc(p.district)}</h2></div><div class="detail-body"><div class="metric-grid">${metric('30m優先分數',n(q.score))}${metric('原100m分數',n(q.parent_score))}${metric('有效觀測日數',n(q.count,0),'／7日')}${metric('逐日剔除入選',q.score===null?'資料不足':q.loo+'／7次')}${metric('觀測高熱頻率',q.count?pct(q.frequency,100):'資料不足')}${metric('NDVI 2025',n(q.ndvi,3))}${metric('NDVI有效覆蓋',pct(q.ndvi_fraction,100))}${metric('事件超門檻幅度',n(q.excess),'°C')}</div><p>原100m網格 #${q.parent}。同版70／30權重，固定原校準值；逐日剔除口徑與原版重新校準不同。分數差不是降溫效果，未新增30m LightGBM預測。</p><p>30m為交付產品像元，熱紅外原生100m；地形與水體資格沿用原100m背景。</p><div class="history-table-wrap"><table><caption>七個研究日 · 30m像元地表溫度</caption><thead><tr><th>日期</th><th>地表°C</th></tr></thead><tbody>${MODEL30_META.dates.map((d,i)=>`<tr><td>${d}</td><td>${n(q['day_'+i])}</td></tr>`).join('')}</tbody></table></div><p><a href="model30/模型規則與來源.json" target="_blank">完整模型規則與來源</a></p></div>`;}
  function fineCorridorHTML(f){const p=f.properties,q=p._fine;return `<div class="detail-head"><div class="detail-kicker">30公尺重評 · ${esc(p.corridor_id)}</div><h2>${esc(p.road_name)}</h2></div><div class="detail-body"><div class="metric-grid">${metric('30m沿線依據均分',n(q.score30))}${metric('原100m依據均分',n(q.score100))}${metric('完整路廊長度',n(q.length_m,0),'m')}${metric('新第一級支持長度',n(q.supported_m,0),'m')}${metric('可評分沿線',n(q.eligible_m,0),'m')}${metric('新第一級像元數',n(q.pixels,0),'個')}</div><p>依新第一級像元與道路交集長度加權；無新支持保持資料不足。綠線顯示固定完整路廊，並非全線熱度量測或可施工長度。原路網幾何、接續關係和道路條件沿用；未新增市有地重篩或會勘核准。</p>${streetObservationsHTML(p)}${roadAssessmentHTML(p)}<h3>接續道路</h3><div class="corridor-chips">${p.neighbor_ids.map(id=>corridorLookup.get(id)).filter(Boolean).map(f=>`<button data-route-id="${esc(key(f))}">${esc(f.properties.road_name)} · ${esc(key(f))}</button>`).join('')||'沒有已封裝的接續候選。'}</div><p>接續僅表示原路網節點連通，不保證行人通行或連續增綠可行。</p><p><a href="model30/模型規則與來源.json" target="_blank">30m評分來源</a></p></div>`;}
  function syncPlanning(){const on=$('layerPlanning').checked;for(const layer of [mainLayer,corridorLayer,corridorEvidenceLayer,roadPins]){if(on)layer.addTo(map);else map.removeLayer(layer);}$('legend').hidden=!on;}
  $('layerPlanning').onchange=syncPlanning;
  function focusSelectedDistrict(){districtFocus.clearLayers();const name=$('districtSelect').value;if(!name){home();return;}const f=D.districts.features.find(f=>f.properties.name===name);if(f){districtFocus.addData(f);map.fitBounds(districtFocus.getBounds(),{padding:[25,25],animate:false});}}
  $('districtSelect').addEventListener('change',focusSelectedDistrict);
  $('homeButton').addEventListener('click',()=>{$('districtSelect').value='';districtFocus.clearLayers();renderResults();home();});
  $('resetButton').addEventListener('click',()=>{districtFocus.clearLayers();state.limit=100;renderResults();});
  $('moreResults').onclick=()=>{state.limit+=100;renderResults();};
  function switchModel(model){
    if(!['100','30'].includes(model)||model===state.model)return;
    const savedLocation=selectedLocation?L.latLng(selectedLocation):null,savedId=state.selected,savedType=state.type,center=map.getCenter(),zoom=map.getZoom();
    closeDetail();state.model=model;D=model==='30'?AtlasModels.fine:AtlasModels.original;M=D.meta;state.limit=100;expandedRoadGroups.clear();corridorLookup.clear();D.corridors.features.forEach(f=>corridorLookup.set(key(f),f));
    $('activeModelName').textContent=AtlasModels.modelLabel(model);$('gridTotal').textContent=M.counts.grids.toLocaleString('zh-TW');$('gridTabName').textContent=model==='30'?'30m網格依據':'網格依據';$('roadTab').hidden=model==='30';
    for(const button of document.querySelectorAll('[data-model]')){const active=button.dataset.model===model;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
    if(state.type==='candidates'&&model==='30'){state.type='corridors';document.querySelectorAll('.tab').forEach(b=>{const active=b.dataset.type==='corridors';b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});}renderResults();
    $('corridorTotal').textContent=roadGrouping.group(D.corridors.features.filter(f=>isValue(f.properties.score))).length;syncPlanning();
    if(savedLocation){
      let id=savedType==='corridors'?savedId:null;
      if(savedType==='grids'){const p=model==='30'?AtlasModels.core.lookup(savedLocation.lat,savedLocation.lng):contextCore.lookup(savedLocation.lat,savedLocation.lng).grid;id=p?.id||String(p?.grid_id||'');}
      const feature=state.type===savedType?state.filtered.find(f=>key(f)===id):null;
      if(feature){state.selected=key(feature);selectedLayer.clearLayers().addData(feature);selectedLayer.setStyle({weight:state.type==='corridors'?7:3});if(state.type==='corridors'){expandedRoadGroups.add(roadGrouping.nameOf(feature));renderCorridorList();neighborLayer.addData({type:'FeatureCollection',features:feature.properties.neighbor_ids.map(id=>corridorLookup.get(id)).filter(Boolean)});} $('detailContent').innerHTML=detailHTML(feature);$('detailPanel').hidden=false;$('detailPanel').open=false;}
      // Keep the existing Google frame and camera; only research data changes.
      renderPointContext();
    }
    requestAnimationFrame(()=>{map.invalidateSize({pan:false});map.setView(center,zoom,{animate:false});});
    try{const url=new URL(location.href);url.searchParams.set('model',model);history.replaceState(null,'',url.href);}catch(_){}
  }
  for(const button of document.querySelectorAll('[data-model]')){button.onclick=()=>switchModel(button.dataset.model);button.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const model=e.key==='Home'?'100':e.key==='End'?'30':state.model==='100'?'30':'100';switchModel(model);document.querySelector(`[data-model="${model}"]`).focus();}};}
  function downloadFineCSV(){const roads=state.type==='corridors';let headers,rows;if(roads){headers=['路廊編號','路名','行政區','30m沿線依據均分','原100m沿線依據均分','分數差','完整長度_m','新第一級支持長度_m','可評分長度_m','新第一級像元數','研究版本'];rows=state.filtered.map(f=>{const p=f.properties,q=p._fine;return [p.corridor_id,p.road_name,p.district,q.score30,q.score100,q.delta,q.length_m,q.supported_m,q.eligible_m,q.pixels,M.version];});}else{headers=['30m像元編號','原100m_grid_id','行政區','30m分數','原100m分數','有效日數','高熱頻率','NDVI_2025','NDVI有效覆蓋','逐日剔除入選_固定校準','經度','緯度','研究版本'];rows=state.filtered.map(f=>{const q=f.properties._fine;return [q.id,q.parent,q.district,q.score,q.parent_score,q.count,q.frequency,q.ndvi,q.ndvi_fraction,q.score===null?null:q.loo,q.longitude,q.latitude,M.version];});}if(roads){headers.push('路廊類型','規劃條件初評','既有街景初判');rows.forEach((row,i)=>{const p=state.filtered[i].properties;row.push(p.road_kind,p.conditions?.assessment_title,!!SV.routes[p.corridor_id]);});}else{headers.push('熱度H','缺綠G','事件超門檻幅度_C','第一級');rows.forEach((row,i)=>{const q=state.filtered[i].properties._fine;row.push(q.heat,q.gap,q.excess,q.tier===5);});}headers.push(...CwaWeather.exportHeaders);rows.forEach((row,i)=>{const p=state.filtered[i].properties;row.push(...CwaWeather.exportValues([p.latitude,p.longitude]));});const csv='\uFEFF'+[headers,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`臺北增綠_30m_${roads?'道路':'網格'}_${rows.length}筆.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

  renderResults();
  if(new URLSearchParams(window.location.search).get('heat')==='30'&&heat30Core){heatResolution='30';heatEnabled=true;$('heatResolution').value='30';$('layerHeat').checked=true;renderSurfaceHeat();}
  // Resolve a bookmarked research base before activating the independent application view.
  if(new URLSearchParams(location.search).get('model')==='30')switchModel('30');
  function hideResearchForApplication(){for(const layer of [mainLayer,corridorLayer,corridorEvidenceLayer,roadPins])if(map.hasLayer(layer))map.removeLayer(layer);$('legend').hidden=true;}
  function applicationDetails(f,html){$('detailContent').innerHTML=html+roadAssessmentHTML(f.properties)+streetObservationsHTML(f.properties);$('detailPanel').hidden=false;$('detailPanel').open=false;}
  AtlasApplication.mount(map,{renderer:recommendationRenderer,model:()=>state.model,streetActive:()=>streetMode,streetLocation:ll=>showStreetLocation(ll),closeDetails:()=>closeDetail(),hideResearch:hideResearchForApplication,
    enter:()=>{closeDetail();hideResearchForApplication();if(selectedLocation)renderPointContext();},
    leave:()=>{closeDetail();renderResults();syncPlanning();if(selectedLocation)renderPointContext();},
    select:(f,html)=>{closeDetail();showStreetLocation(L.latLng(f.properties.latitude,f.properties.longitude));applicationDetails(f,html);},
    refresh:(f,html)=>{if(selectedLocation&&Math.abs(selectedLocation.lat-f.properties.latitude)<1e-7&&Math.abs(selectedLocation.lng-f.properties.longitude)<1e-7){renderPointContext();applicationDetails(f,html);}}
  });

  AtlasSketch.mount(map,{begin:()=>{finishDrag();setStreetMode(false);closeDetail();if(!$('streetCard').hidden)closeLocationPanel();map.closePopup();$('streetPerson').disabled=true;},end:()=>{$('streetPerson').disabled=false;},streetActive:()=>streetMode,streetLocation:ll=>showStreetLocation(ll)});
  if(new URLSearchParams(location.search).get('model')==='30')switchModel('30');
  if(['30','100'].includes(new URLSearchParams(location.search).get('ndvi'))){ndviResolution=new URLSearchParams(location.search).get('ndvi');$('ndviResolution').value=ndviResolution;ndviEnabled=true;$('layerNDVI').checked=true;heatEnabled=false;$('layerHeat').checked=false;renderSurfaceHeat();renderNDVI();}
  $('loadingNotice').hidden=true;
  // Read-only diagnostics used by the accompanying acceptance checks.
  window.TaipeiMapDiagnostics = () => ({ model:state.model,type: state.type, count: state.filtered.length, selected: state.selected, leaflet: L.version, bounds: map.getBounds().toBBoxString(), zoom: map.getZoom(), backgroundRoadCount: roadLayer.getLayers().length, villageBoundariesVisible: map.hasLayer(villageLayer), dataVersion: M.version });
})();
