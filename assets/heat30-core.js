/* Query the original product grid; 30m delivered pixels are not native TIRS resolution. */
(function(root){
  'use strict';
  function create(meta,bytes,proj){
    proj.defs('EPSG:32651','+proj=utm +zone=51 +datum=WGS84 +units=m +no_defs');
    const size=meta.width*meta.height,view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.byteLength!==size*3)throw new Error('30m pixel payload length mismatch');
    const [a,b,c,d,e,f]=meta.transform;
    if(b!==0||d!==0||a!==30||e!==-30)throw new Error('Unexpected native 30m product grid');
    function pixel(row,col){
      if(row<0||row>=meta.height||col<0||col>=meta.width)return null;
      const index=row*meta.width+col,days=view.getUint8(size*2+index);
      if(days===255)return null;
      const value=view.getInt16(index*2,true);
      return {mean_c:value===-32768?null:value/100,valid_days:days,row,col};
    }
    function lookup(latitude,longitude){
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return null;
      const [x,y]=proj('EPSG:4326',meta.crs,[longitude,latitude]);
      return pixel(Math.floor((y-f)/e),Math.floor((x-c)/a));
    }
    return {lookup,pixel,meta};
  }
  root.TAIPEI_HEAT30_CORE={create};
})(typeof window==='undefined'?globalThis:window);
