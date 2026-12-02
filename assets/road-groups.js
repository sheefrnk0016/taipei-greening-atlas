(function(root){
  'use strict';
  function nameOf(f){return String(f.properties.road_name||'未具名道路').normalize('NFKC').trim();}
  function group(features){
    const groups=new Map();
    features.forEach((f,i)=>{
      const name=nameOf(f);if(!groups.has(name))groups.set(name,{name,members:[],first_index:i,max_score:null,districts:[]});
      const g=groups.get(name),p=f.properties;g.members.push(f);
      if(Number.isFinite(Number(p.score))&&p.score!==null)g.max_score=g.max_score===null?Number(p.score):Math.max(g.max_score,Number(p.score));
      for(const d of (p.district_names||[p.district]).filter(Boolean))if(!g.districts.includes(d))g.districts.push(d);
    });
    return [...groups.values()].sort((a,b)=>(b.max_score??-Infinity)-(a.max_score??-Infinity)||a.first_index-b.first_index);
  }
  root.TAIPEI_ROAD_GROUPS={group,nameOf};
})(typeof window==='undefined'?globalThis:window);
