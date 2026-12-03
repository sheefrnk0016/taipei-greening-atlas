(function(root){
 'use strict';
 function mount(map,hooks){
  const $=id=>document.getElementById(id),core=AtlasSketchCore.create(root.proj4),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=(v,n=1)=>v.toLocaleString('zh-TW',{maximumFractionDigits:n});
  const key='taipei-atlas-sketches-v1';let items=[],selected=null,draft=null,deleted=[],storageOK=true,down=null,lastMove=0,doubleZoom=false;
  const panel=$('sketchPanel'),container=map.getContainer();
  map.createPane('userSketches');map.getPane('userSketches').style.zIndex='395';map.getPane('userSketches').style.pointerEvents='none';
  const renderer=L.svg({pane:'userSketches'}),saved=L.featureGroup().addTo(map),preview=L.featureGroup().addTo(map),vertices=L.layerGroup().addTo(map);
  function sizeSketchSVG(){const svg=map.getPane('userSketches').querySelector('svg');if(svg){svg.style.width=svg.getAttribute('width')+'px';svg.style.height=svg.getAttribute('height')+'px';}}
  map.on('moveend zoomend resize',()=>requestAnimationFrame(sizeSketchSVG));
  function measureText(type,m){if(type==='LineString')return `長度約 ${m.length_m>=1000?num(m.length_m/1000,2)+' km':num(m.length_m)+' m'}`;if(m.area_m2===null)return '至少3個頂點後顯示面積';return `面積約 ${num(m.area_m2,0)} m²（${num(m.area_m2/10000,3)}公頃） · 周長約 ${num(m.perimeter_m)} m`;}
  try{const raw=localStorage.getItem(key);if(raw){const parsed=JSON.parse(raw);if(parsed.schema!==1||!Array.isArray(parsed.items)||parsed.items.length>100)throw Error('schema');const ids=new Set();for(const i of parsed.items){if(!i||typeof i.id!=='string'||ids.has(i.id)||typeof i.name!=='string'||i.name.length>80)throw Error('item');ids.add(i.id);core.metrics(i.type,i.coordinates,true);}items=parsed.items;}}catch(e){storageOK=false;}
  function save(){if(storageOK)try{localStorage.setItem(key,JSON.stringify({schema:1,items}));}catch(e){storageOK=false;}$('sketchStorage').textContent=storageOK?'繪圖自動保存在此瀏覽器；也可下載備份。':'瀏覽器儲存無法使用或舊資料無法讀取；未覆寫原資料，請下載備份。';}
  function selectedItem(){return items.find(i=>i.id===selected);}
  function open(){panel.hidden=false;$('sketchButton').setAttribute('aria-expanded','true');$('layersPanel').hidden=true;$('layersButton').setAttribute('aria-expanded','false');}
  function updateList(){
   $('sketchCount').textContent=`自繪${items.length}筆`;
   $('sketchList').innerHTML=items.length?items.map(i=>`<li><button type="button" data-sketch-id="${esc(i.id)}" aria-pressed="${i.id===selected}"><strong>${esc(i.name)}</strong><span>${measureText(i.type,core.metrics(i.type,i.coordinates,true))}</span></button></li>`).join(''):'<li class="sketch-empty">尚無自繪圖形</li>';
   $('sketchEdit').disabled=!selectedItem();$('sketchDelete').disabled=!selectedItem();for(const id of ['sketchGeoJSON','sketchCSV','sketchClear'])$(id).disabled=!items.length;$('sketchRestore').hidden=!deleted.length;
  }
  function renderSaved(){
   saved.clearLayers();if(!$('sketchVisible').checked)return;
   for(const item of items){if(draft?.editId===item.id)continue;const f=core.feature(item),layer=L.geoJSON(f,{renderer,pane:'userSketches',bubblingMouseEvents:false,style:{color:item.id===selected?'#193e8c':'#356bc5',weight:item.id===selected?4:3,fillOpacity:.13,interactive:true}});
    layer.bindTooltip(`${esc(item.name)} · ${measureText(item.type,core.metrics(item.type,item.coordinates,true))}`,{sticky:true,className:'sketch-tip'});layer.on('click',e=>{L.DomEvent.stopPropagation(e);if(hooks.streetActive()){hooks.streetLocation(e.latlng);return;}if(!draft)select(item.id,false);});layer.addTo(saved);sizeSketchSVG();
   }
  }
  function select(id,fit=true){if(draft)return;selected=id;const i=selectedItem();if(!i)return;open();$('sketchName').value=i.name;$('sketchStatus').textContent=measureText(i.type,core.metrics(i.type,i.coordinates,true));updateList();renderSaved();if(fit){const bounds=L.latLngBounds(i.coordinates.map(p=>[p[1],p[0]]));map.fitBounds(bounds,{padding:[60,60],maxZoom:18});}}
  function renderDraft(cursor=null,rebuild=true){
   preview.clearLayers();if(!draft){vertices.clearLayers();return;}
   const coords=draft.coordinates,pts=coords.map(p=>[p[1],p[0]]),ghost=cursor?[...pts,[cursor.lat,cursor.lng]]:pts;
   if(ghost.length>1){const shape=draft.type==='Polygon'&&ghost.length>=3?L.polygon(ghost,{renderer,pane:'userSketches',interactive:false,color:'#356bc5',weight:3,dashArray:'6 5',fillOpacity:.13}):L.polyline(ghost,{renderer,pane:'userSketches',interactive:false,color:'#356bc5',weight:3,dashArray:'6 5'});shape.addTo(preview);sizeSketchSVG();}
   if(rebuild){vertices.clearLayers();coords.forEach((p,index)=>{const marker=L.marker([p[1],p[0]],{draggable:true,autoPan:true,zIndexOffset:850,icon:L.divIcon({className:'sketch-vertex',html:`<span>${index+1}</span>`,iconSize:[24,24],iconAnchor:[12,12]}),title:`頂點${index+1}，可拖曳調整`}).addTo(vertices);marker.on('drag',e=>{const ll=e.target.getLatLng();draft.coordinates[index]=[ll.lng,ll.lat];renderDraft(null,false);});marker.on('click',e=>{L.DomEvent.stopPropagation(e);if(index===0&&draft.type==='Polygon'&&draft.coordinates.length>=3)finish();});});}
   let text;try{text=measureText(draft.type,core.metrics(draft.type,coords));}catch(e){text=e.message;}
   $('sketchStatus').textContent=`${coords.length}個頂點 · ${text}`;$('sketchUndoVertex').disabled=!coords.length;$('sketchFinish').disabled=coords.length<(draft.type==='Polygon'?3:2);
  }
  function finishMode(){draft=null;container.classList.remove('sketch-drawing');container.closest('.map-area').classList.remove('sketch-editing');panel.classList.remove('is-drafting');$('sketchDraftActions').hidden=true;vertices.clearLayers();preview.clearLayers();if(doubleZoom)map.doubleClickZoom.enable();hooks.end();renderSaved();updateList();}
  function begin(type,item=null){
   if(items.length>=100&&!item){$('sketchStatus').textContent='已達100筆，請先下載並刪除不需要的圖形。';return;}
   if(draft)cancel();hooks.begin();open();selected=item?.id||null;doubleZoom=map.doubleClickZoom.enabled();map.doubleClickZoom.disable();draft={type,editId:item?.id||null,coordinates:item?item.coordinates.map(p=>p.slice()):[]};$('sketchName').value=item?.name||`${type==='Polygon'?'範圍':'折線'} ${items.length+1}`;container.classList.add('sketch-drawing');container.closest('.map-area').classList.add('sketch-editing');panel.classList.add('is-drafting');$('sketchDraftActions').hidden=false;$('sketchVisible').checked=true;renderSaved();renderDraft();
  }
  function add(ll){if(!draft)return;if(draft.coordinates.length>=2000){$('sketchStatus').textContent='單筆最多2000個頂點。';return;}const p=[ll.lng,ll.lat],last=draft.coordinates.at(-1);if(last){const a=core.xy(last),b=core.xy(p);if(Math.hypot(a[0]-b[0],a[1]-b[1])<.01)return;}draft.coordinates.push(p);renderDraft();}
  function finish(){if(!draft)return;try{core.metrics(draft.type,draft.coordinates,true);}catch(e){$('sketchStatus').textContent=e.message;return;}const old=items.find(i=>i.id===draft.editId),now=new Date().toISOString(),item={id:old?.id||'draw-'+(root.crypto?.randomUUID?root.crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2)),name:$('sketchName').value.trim()||'未命名繪圖',type:draft.type,coordinates:draft.coordinates.map(p=>p.slice()),createdAt:old?.createdAt||now,updatedAt:now};if(old)items=items.map(i=>i.id===old.id?item:i);else items.push(item);selected=item.id;finishMode();save();select(item.id,false);}
  function cancel(){if(!draft)return;const editId=draft.editId;finishMode();selected=editId;updateList();renderSaved();$('sketchStatus').textContent='已取消本次繪圖，原圖形保留。';}
  function undo(){if(draft?.coordinates.length){draft.coordinates.pop();renderDraft();}}
  function download(text,mime,extension){const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement('a');a.href=url;a.download='臺北增綠_自繪測量.'+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const excluded=target=>target.closest('.leaflet-control,.leaflet-popup,.sketch-vertex');
  container.addEventListener('pointerdown',e=>{if(draft&&!excluded(e.target))down={x:e.clientX,y:e.clientY};},true);
  container.addEventListener('click',e=>{if(!draft||excluded(e.target))return;e.preventDefault();e.stopImmediatePropagation();const moved=down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>7;down=null;if(!moved&&e.detail<2)add(map.mouseEventToLatLng(e));},true);
  container.addEventListener('dblclick',e=>{if(!draft||excluded(e.target))return;e.preventDefault();e.stopImmediatePropagation();finish();},true);
  map.on('mousemove',e=>{if(!draft)return;const now=performance.now();if(now-lastMove<40)return;lastMove=now;renderDraft(e.latlng,false);});
  $('sketchButton').onclick=()=>{if(panel.hidden)open();else{cancel();panel.hidden=true;$('sketchButton').setAttribute('aria-expanded','false');}};
  $('sketchClose').onclick=()=>{cancel();panel.hidden=true;$('sketchButton').setAttribute('aria-expanded','false');};
  $('layersButton').addEventListener('click',()=>{cancel();panel.hidden=true;$('sketchButton').setAttribute('aria-expanded','false');});
  $('sketchLine').onclick=()=>begin('LineString');$('sketchArea').onclick=()=>begin('Polygon');$('sketchCancel').onclick=cancel;$('sketchFinish').onclick=finish;$('sketchUndoVertex').onclick=undo;$('sketchAddCenter').onclick=()=>add(map.getCenter());
  $('sketchList').onclick=e=>{const b=e.target.closest('[data-sketch-id]');if(b)select(b.dataset.sketchId);};
  $('sketchName').oninput=()=>{if(draft)return;const item=selectedItem();if(item){item.name=$('sketchName').value.trim()||'未命名繪圖';item.updatedAt=new Date().toISOString();save();updateList();renderSaved();}};
  $('sketchEdit').onclick=()=>{const i=selectedItem();if(i)begin(i.type,i);};
  $('sketchDelete').onclick=()=>{const item=selectedItem();if(!item)return;deleted=[item];items=items.filter(i=>i.id!==selected);selected=null;save();updateList();renderSaved();$('sketchStatus').textContent='已刪除，可按「復原刪除」。';};
  $('sketchClear').onclick=()=>{deleted=items;items=[];selected=null;save();updateList();renderSaved();$('sketchStatus').textContent='已清空，可按「復原刪除」。';};
  $('sketchRestore').onclick=()=>{const ids=new Set(items.map(i=>i.id)),restore=deleted.filter(i=>!ids.has(i.id));if(items.length+restore.length>100){$('sketchStatus').textContent='復原會超過100筆，請先下載並刪除不需要的圖形。';return;}items.push(...restore);deleted=[];save();updateList();renderSaved();$('sketchStatus').textContent='已復原刪除的圖形。';};
  $('sketchVisible').onchange=renderSaved;$('sketchGeoJSON').onclick=()=>download(JSON.stringify(core.collection(items),null,2),'application/geo+json;charset=utf-8','geojson');$('sketchCSV').onclick=()=>download(core.csv(items),'text/csv;charset=utf-8','csv');
  document.addEventListener('keydown',e=>{if(!draft||(e.key!=='Escape'&&e.target.closest('input,textarea,select,[contenteditable="true"]')))return;if(['Escape','Enter','Backspace'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();if(e.key==='Escape')cancel();else if(e.key==='Enter')finish();else undo();}},true);
  $('sketchInfo').innerHTML=AtlasInfoTip('測量與繪圖說明','點地圖新增頂點、拖曳頂點調整；按完成或雙擊結束，Esc取消。長度、面積以TWD97 EPSG:3826平面計算，未自動沿道路吸附或計入高程。自繪範圍與研究候選分開，不影響評分。');
  save();updateList();renderSaved();return {cancel};
 }
 root.AtlasSketch={mount};
})(typeof window==='undefined'?globalThis:window);
