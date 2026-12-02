(function(root){
 'use strict';
 function insideRing(point,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
 function insidePolygon(point,polygon){return insideRing(point,polygon[0])&&!polygon.slice(1).some(r=>insideRing(point,r));}
 function create100(meta,rows,proj,districts){
  proj.defs('EPSG:3826','+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs');
  const data=new Map(rows.map(r=>[r[0],{grid_id:r[0],mean_c:r[1],valid_days:r[2]}]));
  function lookup(lat,lng){
   if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
   const inCity=districts.features.some(f=>(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates).some(p=>insidePolygon([lng,lat],p)));
   if(!inCity)return null;
   const [x,y]=proj('EPSG:4326',meta.crs,[lng,lat]),a=meta.transform,col=Math.floor((x-a[2])/a[0]),row=Math.floor((y-a[5])/a[4]);
   return row>=0&&col>=0&&row<meta.height&&col<meta.width?data.get(row*meta.width+col)||null:null;
  }
  return {lookup,get:id=>data.get(Number(id))||null,meta};
 }
 root.TaipeiLayerCore={create100};
})(typeof window==='undefined'?globalThis:window);
