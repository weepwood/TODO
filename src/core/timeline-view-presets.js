// Presentation snapshots only. Never include task IDs, milestone dates or other saved views.
export const MAX_TIMELINE_PRESETS=20;
export const TIMELINE_DISPLAY_OPTIONS=[['dependencies','显示依赖'],['phases','按阶段分组'],['showMilestones','显示里程碑'],['cpm','关键路径'],['risk','风险分析'],['overview','项目进度']];
export function normalizeTimelineView(raw){
 return {scale:['day','week','month'].includes(raw?.scale)?raw.scale:'day',zoom:Number.isFinite(raw?.zoom)?Math.max(60,Math.min(160,Math.round(raw.zoom))):100,completed:raw?.completed===true,cpmAssumeOneDay:raw?.cpmAssumeOneDay===true,...Object.fromEntries(TIMELINE_DISPLAY_OPTIONS.map(([k])=>[k,raw?.[k]===true]))};
}
export const BUILTIN_TIMELINE_VIEWS=[
 ['simple','日常任务安排',{}],
 ['execution','项目执行管理',{scale:'week',dependencies:true,phases:true,overview:true}],
 ['risk','项目风险审查',{scale:'week',dependencies:true,cpm:true,risk:true,overview:true}],
 ['long','长期交付规划',{scale:'month',phases:true,showMilestones:true,overview:true}]
].map(([id,name,view])=>({id,name,view:normalizeTimelineView(view)}));
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=100;
const cleanName=n=>typeof n==='string'?n.trim():'';
export function normalizeTimelinePresets(raw){
 const rows=[],ids=new Set(),names=new Set();
 for(const p of Array.isArray(raw)?raw:[]){
  const name=cleanName(p?.name);
  if(!validId(p?.id)||!name||name.length>40||ids.has(p.id)||names.has(name)||!p.view||typeof p.view!=='object'||Array.isArray(p.view))continue;
  ids.add(p.id);names.add(name);rows.push({id:p.id,name,view:normalizeTimelineView(p.view)});if(rows.length>=MAX_TIMELINE_PRESETS)break;
 }
 return rows;
}
export function saveTimelinePreset(rows,p){
 const name=cleanName(p?.name),old=rows.find(r=>r.id===p?.id);
 if(!validId(p?.id)||!name||name.length>40||!p.view||typeof p.view!=='object'||Array.isArray(p.view)||rows.some(r=>r.name===name&&r.id!==p.id)||!old&&rows.length>=MAX_TIMELINE_PRESETS)return rows;
 const next={id:p.id,name,view:normalizeTimelineView(p.view)};
 return old?rows.map(r=>r.id===p.id?next:r):[...rows,next];
}
export const matchesTimelineView=(a,b)=>JSON.stringify(normalizeTimelineView(a))===JSON.stringify(normalizeTimelineView(b));
