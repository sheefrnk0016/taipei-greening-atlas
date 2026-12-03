(function(root){
 'use strict';
 function create(proj){
  if(!proj.defs('EPSG:3826'))proj.defs('EPSG:3826','+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs');
  const xy=p=>proj('EPSG:4326','EPSG:3826',p),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function signedArea(points){const o=points[0];return points.reduce((s,a,i)=>{const b=points[(i+1)%points.length];return s+(a[0]-o[0])*(b[1]-o[1])-(b[0]-o[0])*(a[1]-o[1]);},0)/2;}
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function touches(a,b,p){return Math.abs(cross(a,b,p))<1e-6&&p[0]>=Math.min(a[0],b[0])-1e-7&&p[0]<=Math.max(a[0],b[0])+1e-7&&p[1]>=Math.min(a[1],b[1])-1e-7&&p[1]<=Math.max(a[1],b[1])+1e-7;}
  function intersects(a,b,c,d){const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);return ((x>0&&y<0||x<0&&y>0)&&(z>0&&w<0||z<0&&w>0))||touches(a,b,c)||touches(a,b,d)||touches(c,d,a)||touches(c,d,b);}
  function metrics(type,coords,complete=false){
   if(!['LineString','Polygon'].includes(type)||!Array.isArray(coords)||coords.length>2000)throw Error('不支援的繪圖格式。');
   if(coords.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error('座標格式不正確。');
   if(complete&&coords.length<(type==='Polygon'?3:2))throw Error(type==='Polygon'?'範圍至少需要3個頂點。':'折線至少需要2個頂點。');
   const pts=coords.map(xy);if(pts.some(p=>!p.every(Number.isFinite)))throw Error('座標無法投影。');
   let length=0;for(let i=1;i<pts.length;i++){const d=distance(pts[i-1],pts[i]);if(complete&&d<.01)throw Error('相鄰頂點太接近，請拖曳調整或撤回。');length+=d;}
   if(type==='LineString')return {length_m:length,area_m2:null,perimeter_m:null};
   if(coords.length<3)return {length_m:null,area_m2:null,perimeter_m:null};
   if(complete){
    if(distance(pts[0],pts.at(-1))<.01)throw Error('不用重複加入起點，按「完成」即可閉合。');
    for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){if(j===i+1||i===0&&j===pts.length-1)continue;if(intersects(pts[i],pts[(i+1)%pts.length],pts[j],pts[(j+1)%pts.length]))throw Error('範圍線交叉或重疊，請調整頂點。');}
    if(Math.abs(signedArea(pts))<.01)throw Error('範圍面積太小或頂點共線，請調整。');
   }
   return {length_m:null,area_m2:Math.abs(signedArea(pts)),perimeter_m:length+distance(pts.at(-1),pts[0])};
  }
  function feature(item){const m=metrics(item.type,item.coordinates,true);let ring=item.coordinates.map(p=>p.slice());if(item.type==='Polygon'){if(signedArea(ring.map(xy))<0)ring.reverse();ring.push(ring[0].slice());}return {type:'Feature',id:item.id,geometry:{type:item.type,coordinates:item.type==='Polygon'?[ring]:ring},properties:{name:item.name,...m,measurement_crs:'EPSG:3826',coordinate_crs:'EPSG:4326',method:'TWD97平面折線長度／面積；不含高程與道路自動吸附',created_at:item.createdAt,updated_at:item.updatedAt}};}
  function collection(items){return {type:'FeatureCollection',name:'臺北增綠_自繪測量',features:items.map(feature)};}
  function csv(items){const headers=['編號','名稱','類型','折線長度_m','範圍面積_m2','範圍周長_m','量測座標系','建立時間','更新時間'],cell=v=>{if(v===null||v===undefined)return '';let s=String(v);if(typeof v==='string'&&/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return '\uFEFF'+[headers,...items.map(i=>{const f=feature(i),m=f.properties;return [i.id,i.name,i.type==='Polygon'?'範圍':'折線',m.length_m,m.area_m2,m.perimeter_m,m.measurement_crs,i.createdAt,i.updatedAt];})].map(r=>r.map(cell).join(',')).join('\r\n');}
  return {metrics,feature,collection,csv,xy};
 }
 root.AtlasSketchCore={create};
})(typeof window==='undefined'?globalThis:window);
