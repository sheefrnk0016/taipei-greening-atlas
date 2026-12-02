/* One map and two immutable research releases; no score recalculation. */
(function(root){
 'use strict';
 const D=root.TAIPEI_DATA,M=root.MODEL30_META,C=root.Model30Core.create(M,root.MODEL30_BYTES,root.proj4),F=root.MODEL30_MAP;
 const baseRoads=new Map(D.corridors.features.map(f=>[f.properties.corridor_id,f]));
 function pixel(p){if(!p)return null;const f={type:'Feature',geometry:C.geometry(p),properties:{grid_id:p.id,district:p.district,village:null,near_road:null,score:p.score,heat_dates:p.count,hot_frequency:p.frequency,NDVI_2025:p.ndvi,event_excess_c:p.excess,loo_selected:p.score===null?null:p.loo,longitude:p.longitude,latitude:p.latitude,_fine:p}};f._search=[p.id,p.parent,p.district].join(' ').toLowerCase();return f;}
 const roads=F.corridors.features.map(f=>{const q=f.properties,old=baseRoads.get(q.id).properties,p={...old,corridor_id:q.id,score:q.score30,length_m:q.length_m,supported_length_m:q.supported_m,supported_fraction:q.length_m?q.supported_m/q.length_m:null,grid_count:q.pixels,grid_ids:[],stable_grid_count:null,district:q.districts.join('／'),district_names:q.districts,longitude:q.longitude,latitude:q.latitude,_fine:q};return {type:'Feature',geometry:f.geometry,properties:p,_search:[p.corridor_id,p.road_name,p.district,p.village,...p.endpoints].join(' ').toLowerCase()};});
 const fine={...D,meta:{...D.meta,version:M.version,grid_cutoff:M.summary.first_tier_cutoff,counts:{...D.meta.counts,grids:M.summary.first_tier_pixels,stable7:M.summary.first_tier_all_7_deletions},corridor_score_note:'以30m第一級像元與道路的交集長度加權；整段綠線標示固定道路範圍，不代表整段皆有支持。'},grids:{type:'FeatureCollection',features:C.first.map(i=>pixel(C.at(i)))},corridors:{type:'FeatureCollection',features:roads},corridorEvidence:{type:'FeatureCollection',features:roads.filter(f=>f.properties.score!==null)}};
 for(const type of ['grids','corridors'])fine[type].features.sort((a,b)=>(b.properties.score??-1)-(a.properties.score??-1)||String(a.properties.grid_id||a.properties.corridor_id).localeCompare(String(b.properties.grid_id||b.properties.corridor_id)));
 root.AtlasModels={original:D,fine,core:C,pixel,modelLabel:v=>v==='30'?'30公尺重評':'100公尺原版'};
})(window);
