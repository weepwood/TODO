import {dayKey,validDate} from './domain.js';
// Planned minutes are clipped day segments; actual time is saved cumulative
// focus seconds assigned by local start date, never a reconstructed interval.
export function planningComparison(segments,sessions,tasks,date){
 const rows=new Map(),owners=new Map(tasks.map(t=>[t.id,t]));
 const row=key=>{if(!rows.has(key)){const owner=owners.get(key);rows.set(key,{taskId:key,title:owner?.title||(key?'已移除任务':'未绑定任务'),available:!!owner&&!owner.deletedAt,plannedMinutes:0,actualSeconds:0,sessions:0})}return rows.get(key)};
 if(!validDate(date))return {plannedMinutes:0,actualSeconds:0,sessions:0,rows:[]};
 for(const s of segments||[])if(!s.external&&Number.isFinite(s.segmentMinutes)&&s.segmentMinutes>0)row(s.ownerId||s.id).plannedMinutes+=s.segmentMinutes;
 for(const s of sessions||[]){
  if(!['focus','stopwatch'].includes(s.mode)||!Number.isFinite(s.seconds)||s.seconds<=0||!Number.isFinite(Date.parse(s.startedAt))||dayKey(new Date(s.startedAt))!==date)continue;
  const r=row(s.taskId||null);r.actualSeconds+=s.seconds;r.sessions++;
 }
 const values=[...rows.values()].sort((a,b)=>b.actualSeconds-a.actualSeconds||b.plannedMinutes-a.plannedMinutes||a.title.localeCompare(b.title));
 return {plannedMinutes:values.reduce((n,r)=>n+r.plannedMinutes,0),actualSeconds:values.reduce((n,r)=>n+r.actualSeconds,0),sessions:values.reduce((n,r)=>n+r.sessions,0),rows:values};
}
