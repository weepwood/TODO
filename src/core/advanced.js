import {blockInterval,busyRanges,elapsedWindow,representableStart} from './time-intervals.js';
import {expandPlanBlocks} from './plan-block.js';
import {validPoints} from './points.ts';
import {dayKey,shiftDay,validDate,id,civilWeekday} from './domain.js';
export function nextWeekday(date,days,interval=1,origin=date){
 const selected=new Set(days);const monday=k=>shiftDay(k,-((civilWeekday(k)+6)%7));
 const start=monday(origin);
 for(let i=1;i<=interval*7+7;i++){const k=shiftDay(date,i);const week=Math.round((Date.parse(monday(k)+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/604800000);if(week%interval===0&&selected.has(civilWeekday(k)))return k}
 return null
}
export const offsetDate=(at,from,to)=>{if(!at||!validDate(from)||!validDate(to))return at||'';const diff=Math.round((Date.parse(at.slice(0,10)+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);const date=shiftDay(to,diff);return validDate(date)?date+at.slice(10):''};
export function blockers(tasks,task){return (task?.dependsOn||[]).map(id=>tasks.find(t=>t.id===id)).filter(t=>t&&!t.deletedAt&&t.status!=='completed')}
export function canLink(tasks,source,target,field='dependsOn'){
 if(!target)return true;if(source===target)return false;const seen=new Set(),stack=[target];
 while(stack.length){const id=stack.pop();if(id===source)return false;if(seen.has(id))continue;seen.add(id);const t=tasks.find(x=>x.id===id);if(t)stack.push(...(field==='parentId'?(t.parentId?[t.parentId]:[]):t.dependsOn||[]))}
 return true
}
// One global cycle check for imported task graphs. Missing references retain
// the legacy canLink semantics; migration already removes them. No recursion.
export function acyclicTaskLinks(tasks,field='dependsOn'){
 const byId=new Map(tasks.map(t=>[t.id,t])),degree=new Map(tasks.map(t=>[t.id,0]));
 const links=t=>field==='parentId'?(t.parentId?[t.parentId]:[]):t.dependsOn||[];
 for(const t of tasks)for(const target of links(t))if(degree.has(target))degree.set(target,degree.get(target)+1);
 const ready=[];for(const [id,n] of degree)if(n===0)ready.push(id);
 let visited=0;while(ready.length){const id=ready.pop();visited++;for(const target of links(byId.get(id)))if(degree.has(target)){const n=degree.get(target)-1;degree.set(target,n);if(n===0)ready.push(target)}}
 return visited===byId.size;
}
// An open relation selector may outlive the state from which it was opened.
export function validRelationPatch(tasks,current,expected,fields){
 const active=id=>tasks.some(t=>t.id===id&&!t.deletedAt&&t.status==='pending');
 if(Object.hasOwn(fields,'parentId')){
  if(current.parentId!==expected.parentId)return false;
  const parent=fields.parentId;
  if(parent!==null&&parent!==current.parentId&&(!active(parent)||!canLink(tasks,current.id,parent,'parentId')))return false;
 }
 if(Object.hasOwn(fields,'dependsOn')){
  const deps=fields.dependsOn,old=current.dependsOn||[];
  if(!Array.isArray(deps)||JSON.stringify(old)!==JSON.stringify(expected.dependsOn||[]))return false;
  if(deps.some(id=>!old.includes(id)&&(!active(id)||!canLink(tasks,current.id,id))))return false;
 }
 return true;
}
// Validate relationship changes against the committed graph, not the
// render-time select options. Only detach links to records actually removed
// by this transaction; reject newly introduced missing targets.
export function reconcileTaskLinks(before,after){
 if(before.tasks===after.tasks)return after;
 const prior=new Map(before.tasks.map(t=>[t.id,t])),ids=new Set(after.tasks.map(t=>t.id));
 if(ids.size!==after.tasks.length)return before;
 const removed=new Set([...prior.keys()].filter(id=>!ids.has(id)));
 let changed=removed.size>0,normalized=false,invalid=false;
 const tasks=after.tasks.map(t=>{
  const old=prior.get(t.id);if(old===t&&!removed.size)return t;
  const parent=t.parentId??null,deps=t.dependsOn??[];
  if(!Array.isArray(deps)||deps.some(id=>typeof id!=='string')){invalid=true;return t}
  if(parent!==null&&!ids.has(parent)&&!removed.has(parent)){invalid=true;return t}
  if(deps.some(id=>!ids.has(id)&&!removed.has(id))){invalid=true;return t}
  const nextParent=removed.has(parent)?null:parent,nextDeps=[...new Set(deps.filter(id=>!removed.has(id)))];
  const same=old&&(old.parentId??null)===nextParent&&JSON.stringify(old.dependsOn??[])===JSON.stringify(nextDeps);
  if(!same)changed=true;
  if(parent===nextParent&&deps.length===nextDeps.length)return t;
  normalized=true;return {...t,parentId:nextParent,dependsOn:nextDeps}
 });
 if(invalid||changed&&(!acyclicTaskLinks(tasks,'parentId')||!acyclicTaskLinks(tasks)))return before;
 return normalized?{...after,tasks}:after;
}
export function descendants(tasks,tid){const result=[],seen=new Set([tid]),queue=[tid];while(queue.length){const parent=queue.pop();for(const t of tasks)if(t.parentId===parent&&!seen.has(t.id)){seen.add(t.id);result.push(t);queue.push(t.id)}}return result}
export function taskConflicts(tasks,{clipStart=-Infinity,clipEnd=Infinity}={}){const ranges=expandPlanBlocks(tasks).filter(t=>!t.deletedAt&&t.status==='pending'&&t.date&&t.time).map(t=>{const [start,end]=blockInterval(t);return {id:t.id,ownerId:t.ownerId,start:Math.max(start,clipStart),end:Math.min(end,clipEnd)}}).filter(r=>Number.isFinite(r.start)&&r.end>r.start).sort((a,b)=>a.start-b.start);const conflicts=new Set();let max=null;for(const r of ranges){if(max&&r.start<max.end){conflicts.add(r.id);conflicts.add(max.id);if(r.ownerId)conflicts.add(r.ownerId);if(max.ownerId)conflicts.add(max.ownerId)}if(!max||r.end>max.end)max=r}return conflicts}
export function habitStreak(days,today=dayKey()){const set=new Set(days);let d=set.has(today)?today:shiftDay(today,-1),n=0;while(set.has(d)){n++;d=shiftDay(d,-1)}return n}
export function nextSlot(tasks,date,duration=30,start='09:00',end='18:00'){
 const budget=elapsedWindow(busyRanges(tasks),date,start,end);if(!budget||!Number.isFinite(duration)||duration<=0)return null;
 for(const [a,b] of budget.free){const slot=representableStart(date,a,b,duration);if(slot)return slot.time}return null
}
export function quickParse(raw,today=dayKey()){
 let title=raw.trim(),date='',time='',priority=0;const flags=title.match(/(?:^|\s)!([1-3])(?=\s|$)/);if(flags){priority=+flags[1];title=title.replace(flags[0],' ')}
 const relative=title.match(/(?:^|\s)(今天|明天|后天)(?=\s|$)/);if(relative){date=shiftDay(today,['今天','明天','后天'].indexOf(relative[1]));title=title.replace(relative[0],' ')}
 const explicit=title.match(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/);if(explicit&&validDate(explicit[1])){date=explicit[1];title=title.replace(explicit[0],' ')}
 const clock=title.match(/(?:^|\s)([01]\d|2[0-3]):([0-5]\d)(?=\s|$)/);if(clock){time=clock[1]+':'+clock[2];title=title.replace(clock[0],' ');date=date||today}
 const match=title.match(/(?:^|\s)积分([+-]?\d+)(?=\s|$)/);let points;if(match&&validPoints(Number(match[1]))){points=Number(match[1]);title=title.replace(match[0],' ')}
 return {title:title.trim(),date,time,priority,...(points===undefined?{}:{points})}
}
