import {timelineTaskWindow} from './project-timeline.js';
export const MAX_TIMELINE_EDGES=120;
export const MAX_RELATION_DETAILS=30;
// Direct prerequisite relations only. Match existing blockers semantics:
// deleted/missing prerequisites are not blockers, skipped is not completed.
export function dependencyTiming(from,to,periods){
 if(!from||!to||from.deletedAt||to.deletedAt||from.status==='completed'||to.status!=='pending')return 'unknown';
 const a=timelineTaskWindow(from,periods),b=timelineTaskWindow(to,periods);
 if(!a||!b)return 'unknown';
 if(a.end>b.start||a.end===b.start&&a.kind==='period'&&b.kind==='period')return 'overlap';
 return a.end===b.start?'same-day':'ordered';
}
export function timelineDependencies(tasks,rows,visible,{periods=false}={}){
 const byId=new Map(tasks.map(t=>[t.id,t])),pageIds=new Set(visible.map(r=>r.task.id)),rangeIds=new Set(rows.map(r=>r.task.id));
 const incidents=new Map(visible.map(r=>[r.task.id,{incoming:[],outgoing:[],blocked:0,conflicts:0,hidden:0}]));
 const edges=[];
 const location=id=>{
  if(pageIds.has(id))return 'visible';
  if(rangeIds.has(id))return 'page';
  const t=byId.get(id);
  if(!t)return 'missing';
  if(t.deletedAt)return 'deleted';
  if(!timelineTaskWindow(t,periods))return 'unscheduled';
  return 'outside';
 };
 for(const to of tasks){
  if(to.deletedAt)continue;
  for(const id of new Set(to.dependsOn||[])){
   if(id===to.id||!pageIds.has(id)&&!pageIds.has(to.id))continue;
   const from=byId.get(id),source=location(id),target=location(to.id);
   const blocked=!!from&&!from.deletedAt&&from.status!=='completed'&&to.status==='pending';
   const timing=dependencyTiming(from,to,periods);
   const edge={key:JSON.stringify([id,to.id]),fromId:id,toId:to.id,from,to,source,target,blocked,timing};
   edges.push(edge);
   const incoming=incidents.get(to.id),outgoing=incidents.get(id);
   if(incoming){incoming.incoming.push(edge);if(blocked)incoming.blocked++;if(timing==='overlap')incoming.conflicts++;if(source!=='visible')incoming.hidden++}
   if(outgoing){outgoing.outgoing.push(edge);if(target!=='visible')outgoing.hidden++}
  }
 }
 return {edges,incidents};
}
export function timelineEdgeSelection(graph,focusId){
 const relevant=focusId?graph.edges.filter(e=>e.fromId===focusId||e.toId===focusId):graph.edges;
 const visible=relevant.filter(e=>e.source==='visible'&&e.target==='visible');
 const sorted=[...visible].sort((a,b)=>Number(b.timing==='overlap')-Number(a.timing==='overlap')||Number(b.blocked)-Number(a.blocked));
 return {lines:sorted.slice(0,MAX_TIMELINE_EDGES),total:visible.length,omitted:Math.max(0,visible.length-MAX_TIMELINE_EDGES),hidden:relevant.length-visible.length};
}
// Coordinates relative to the scrolling grid. Route through a row gap when
// possible, not through the label column; endpoints always retain direction.
export function dependencyPath(a,b,minX=0,maxX=Infinity){
 const sx=a.right,sy=a.y,tx=b.left,ty=b.y;
 const x=Math.min(maxX,Math.max(minX,sx+8)),end=Math.max(minX,tx-7);
 if(x<=end){const mid=(x+end)/2;return `M ${sx} ${sy} H ${mid} V ${ty} H ${tx}`}
 const direction=ty>=sy?1:-1,midY=sy+direction*Math.min(25,Math.abs(ty-sy)/2);
 return `M ${sx} ${sy} H ${x} V ${midY} H ${end} V ${ty} H ${tx}`;
}
