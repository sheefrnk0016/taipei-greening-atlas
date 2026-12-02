/* Mean of available daily Landsat observations, with explicit missingness. */
(function(root){
  'use strict';
  const breaks=[30,35,40,45,50,55];
  const colors=['#4575b4','#91bfdb','#e0f3f8','#fee090','#fdae61','#f46d43','#a50026'];
  function color(value){
    if(value===null||!Number.isFinite(value))return '#9ca3af';
    const i=breaks.findIndex(b=>value<b);
    return colors[i===-1?colors.length-1:i];
  }
  function average(values){
    const valid=values.filter(v=>typeof v==='number'&&Number.isFinite(v));
    return {mean_c:valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null,valid_days:valid.length};
  }
  function create(data,core){
    const rows=data.grids.map(row=>({id:String(row[0]),x:row[1],y:row[2],...average(data.research_series[String(row[0])]?.[0]||[])}));
    const byId=new Map(rows.map(row=>[row.id,row]));
    const geometryCache=new Map();
    const summary={total:rows.length,valid:rows.filter(row=>row.mean_c!==null).length};
    summary.missing=summary.total-summary.valid;
    function visible(west,south,east,north){
      const corners=[[west,south],[east,south],[west,north],[east,north]].map(([x,y])=>core.project(x,y));
      const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
      const minX=Math.min(...xs)-50,maxX=Math.max(...xs)+50,minY=Math.min(...ys)-50,maxY=Math.max(...ys)+50;
      return rows.filter(r=>r.x>=minX&&r.x<=maxX&&r.y>=minY&&r.y<=maxY).map(row=>{
        if(!geometryCache.has(row.id))geometryCache.set(row.id,core.gridGeometry({grid_id:row.id,x:row.x,y:row.y}));
        return {type:'Feature',properties:{grid_id:row.id,mean_c:row.mean_c,valid_days:row.valid_days},geometry:geometryCache.get(row.id)};
      });
    }
    return {visible,get:id=>byId.get(String(id))||null,summary};
  }
  root.TAIPEI_HEAT_LAYER={average,color,create};
})(typeof window==='undefined'?globalThis:window);
