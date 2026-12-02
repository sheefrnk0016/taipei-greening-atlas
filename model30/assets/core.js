(function(root){
 'use strict';
 function create(meta,bytes,proj){
  if(bytes.length!==meta.payload_bytes)throw Error('30m資料長度不符');
  proj.defs('EPSG:32651','+proj=utm +zone=51 +datum=WGS84 +units=m +no_defs');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),cols=new Map(meta.columns.map(c=>[c.name,c]));
  function value(name,index){const c=cols.get(name),n=c.dtype==='<i4'?view.getInt32(c.offset+index*4,true):c.dtype==='u1'?view.getUint8(c.offset+index):view.getInt16(c.offset+index*2,true);return n===c.missing?null:n/c.scale;}
  function get(row,col){
   if(!Number.isInteger(row)||!Number.isInteger(col)||row<0||col<0||row>=meta.height||col>=meta.width)return null;
   const index=row*meta.width+col;if(value('count',index)===255)return null;
   const p={row,col,index,id:`P30-${String(row).padStart(4,'0')}-${String(col).padStart(4,'0')}`};
   for(const c of meta.columns)p[c.name]=value(c.name,index);
   p.district=meta.district_names[p.district]||'資料不足';
   const a=meta.transform,xy=[a[2]+(col+.5)*30,a[5]-(row+.5)*30];const ll=proj(meta.crs,'EPSG:4326',xy);p.longitude=ll[0];p.latitude=ll[1];return p;
  }
  function lookup(lat,lng){if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;const [x,y]=proj('EPSG:4326',meta.crs,[lng,lat]),a=meta.transform;return get(Math.floor((y-a[5])/a[4]),Math.floor((x-a[2])/a[0]));}
  function geometry(p){const a=meta.transform,x=a[2]+p.col*30,y=a[5]-p.row*30;return {type:'Polygon',coordinates:[[[x,y],[x+30,y],[x+30,y-30],[x,y-30],[x,y]].map(xy=>proj(meta.crs,'EPSG:4326',xy))]};}
  const first=[],eligible=[],city=[];
  for(let i=0;i<meta.width*meta.height;i++){const tier=value('tier',i);if(tier>0)city.push(i);if(tier>=3){eligible.push(i);if(tier===5)first.push(i);}}
  function brief(i){const row=Math.floor(i/meta.width),col=i%meta.width;return {row,col,index:i,id:`P30-${String(row).padStart(4,'0')}-${String(col).padStart(4,'0')}`,score:value('score',i),count:value('count',i),parent:value('parent',i),district:meta.district_names[value('district',i)]||'資料不足',tier:value('tier',i)};}
  return {get,lookup,geometry,first,eligible,city,brief,at:i=>get(Math.floor(i/meta.width),i%meta.width),meta};
 }
 root.Model30Core={create};
})(typeof window==='undefined'?globalThis:window);
