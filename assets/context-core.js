/* Pure spatial/data helpers, shared by the UI and source-reconciliation checks. */
(function(root){
  'use strict';
  function create(data,proj){
    proj.defs('EPSG:3826','+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs');
    const cellMap=new Map(data.grids.map(row=>[`${row[1]},${row[2]}`,row]));
    const gridMap=new Map(data.grids.map(row=>[String(row[0]),row]));
    const parkMap=new Map(data.parks.map(p=>[p.id,p]));
    function inRing(point,ring){
      let inside=false;const [x,y]=point;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [ax,ay]=ring[j],[bx,by]=ring[i];
        const cross=(x-ax)*(by-ay)-(y-ay)*(bx-ax);
        if(Math.abs(cross)<1e-5&&x>=Math.min(ax,bx)-1e-5&&x<=Math.max(ax,bx)+1e-5&&y>=Math.min(ay,by)-1e-5&&y<=Math.max(ay,by)+1e-5)return true;
        if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
      }
      return inside;
    }
    function inside(point,g){
      const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
      return polygons.some(rings=>inRing(point,rings[0])&&!rings.slice(1).some(ring=>inRing(point,ring)));
    }
    function lookup(latitude,longitude,radius=500){
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude))throw new Error('Invalid location');
      if(latitude<24||latitude>26||longitude<120||longitude>123)return {latitude,longitude,x:null,y:null,radius,grid:null,parks:[],history:null};
      const [x,y]=proj('EPSG:4326','EPSG:3826',[longitude,latitude]);
      let row=cellMap.get(`${Math.floor(x/100)*100+50},${Math.floor(y/100)*100+50}`)||null;
      if(row&&data.grid_clips[String(row[0])]&&!inside([x,y],data.grid_clips[String(row[0])]))row=null;
      const parks=data.parks.map(p=>({...p,distance_m:Math.hypot(p.x-x,p.y-y)})).filter(p=>p.distance_m<=radius).sort((a,b)=>a.distance_m-b.distance_m||a.id.localeCompare(b.id));
      let grid=null,history=null;
      if(row){
        grid=Object.fromEntries(data.meta.grid_columns.map((k,i)=>[k,row[i]]));
        const long=data.history[String(grid.grid_id)],recent=data.research_series[String(grid.grid_id)],entry=long||recent;
        const dates=long?data.historical_dates:data.research_dates,q80=long?data.historical_q80:data.research_q80;
        if(entry){
          const records=dates.map((date,i)=>({date,lst_c:entry[0][i],hot:entry[0][i]===null?null:!!(entry[1]&(1<<i)),q80_c:q80[i]}));
          const valid=records.filter(r=>r.lst_c!==null),peak=entry[2]===null?null:records[entry[2]];
          history={records,valid_count:valid.length,total_dates:dates.length,hot_count:valid.filter(r=>r.hot).length,peak,scope:long?'historical_urban':'research_seven',scope_label:long?'2017–2026年18個合格夏季觀測日':'2025–2026年七日研究觀測',note:long?data.meta.history_note:data.meta.nonurban_note};
        }
      }
      return {latitude,longitude,x,y,radius,grid,parks,history};
    }
    function gridGeometry(grid){
      if(!grid)return null;
      const clip=data.grid_clips[String(grid.grid_id)];
      const coords=clip||{type:'Polygon',coordinates:[[[grid.x-50,grid.y-50],[grid.x+50,grid.y-50],[grid.x+50,grid.y+50],[grid.x-50,grid.y+50],[grid.x-50,grid.y-50]]]};
      function convert(c){return typeof c[0]==='number'?proj('EPSG:3826','EPSG:4326',c):c.map(convert);}
      return {type:coords.type,coordinates:convert(coords.coordinates)};
    }
    return {lookup,gridGeometry,getPark:id=>parkMap.get(id)||null,getGrid:id=>gridMap.get(String(id))||null,project:(lon,lat)=>proj('EPSG:4326','EPSG:3826',[lon,lat])};
  }
  root.TAIPEI_CONTEXT_CORE={create};
})(typeof window==='undefined'?globalThis:window);
