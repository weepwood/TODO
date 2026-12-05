import type {PlanTiming,PlanTask,PlanSegment} from './task-scheduling.types.ts';
import {uniqueWallInstant} from './wall-time.ts';
// A task estimate is not its calendar occupancy. Legacy tasks use the estimate
// until an explicit block length is chosen. Locks protect scheduling tools.
export const blockMinutes=(t:Pick<PlanTiming,'duration'|'planMinutes'>):number=>typeof t.planMinutes==='number'&&Number.isInteger(t.planMinutes)&&t.planMinutes>=1&&t.planMinutes<=1440?t.planMinutes:t.duration;
export const validBlock=(t:{planMinutes?:unknown;planSegments?:unknown;planLocked?:unknown}):boolean=>(t.planMinutes===undefined||t.planMinutes===null||typeof t.planMinutes==='number'&&Number.isInteger(t.planMinutes)&&t.planMinutes>=1&&t.planMinutes<=1440)&&validPlanSegments(t.planSegments)&&(t.planLocked===undefined||typeof t.planLocked==='boolean');
export function blockPatch<F extends Partial<PlanTiming>&{anchor?:number|null}>(task:PlanTiming&{anchor?:number|null},fields:F):(F&{planMinutes?:number|null})|null{
 if(Object.hasOwn(fields,'planSegments')&&!validPlanSegments(fields.planSegments))return null;
 const date=fields.date??task.date,time=fields.time??task.time;if(date&&time&&(date!==task.date||time!==task.time)&&uniqueWallInstant(date,time)===null)return null;
 if(task.planLocked&&(['date','time','planMinutes','planSegments','anchor'] as const).some(k=>Object.hasOwn(fields,k)&&JSON.stringify(fields[k])!==JSON.stringify(task[k])))return null;
 return fields.planLocked===true?{...fields,planMinutes:Math.max(1,Math.min(1440,Math.round(blockMinutes(task))))}:fields;
}

// Supplemental segments use local wall-clock times and a task-scoped identity.
const dateValid=(s:unknown):s is string=>typeof s==='string'&&s.slice(0,4)>='1900'&&s.slice(0,4)<='9998'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const timeValid=(s:unknown):s is string=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validPlanSegments(rows:unknown):rows is PlanSegment[]|undefined{
 return rows===undefined||Array.isArray(rows)&&rows.length<=30&&new Set(rows.map((r:unknown)=>r&&typeof r==='object'?Reflect.get(r,'id'):undefined)).size===rows.length&&rows.every((value:unknown)=>{if(!value||typeof value!=='object')return false;const r=value as Record<string,unknown>;return typeof r.id==='string'&&r.id.length>0&&r.id.length<=100&&dateValid(r.date)&&timeValid(r.time)&&typeof r.minutes==='number'&&Number.isInteger(r.minutes)&&r.minutes>=1&&r.minutes<=1440});
}
export function expandPlanBlocks<T extends PlanTask>(tasks:readonly T[]):T[]{
 return tasks.flatMap(t=>[t,...(t.planSegments||[]).map(s=>({...t,id:'plan-segment:'+JSON.stringify([t.id,s.id]),ownerId:t.id,segmentId:s.id,date:s.date,time:s.time,duration:s.minutes,planMinutes:s.minutes,planSegments:[],planLocked:!!t.planLocked}))]);
}
export function protectLockedTasks<W extends {tasks:PlanTask[]}>(before:{tasks:PlanTask[]},after:W):W{
 if(before.tasks===after.tasks)return after;
 const byId=new Map(before.tasks.filter(t=>t.planLocked&&t.status==='pending'&&!t.deletedAt).map(t=>[t.id,t]));
 let changed=false;
 const tasks=after.tasks.map(t=>{const old=byId.get(t.id);if(!old||t.status!=='pending'||t.deletedAt)return t;
  const fields=['date','time','anchor','planMinutes','planSegments'] as const;
  if(!fields.some(k=>JSON.stringify(old[k])!==JSON.stringify(t[k]))&&!(old.planMinutes==null&&blockMinutes(old)!==blockMinutes(t)))return t;
  changed=true;const next={...t};const restore=<K extends typeof fields[number]>(k:K)=>{if(old[k]===undefined)delete next[k];else next[k]=old[k]};for(const k of fields)restore(k);if(old.planMinutes==null&&blockMinutes(old)!==blockMinutes(t))next.planMinutes=Math.round(blockMinutes(old));return next;
 });return changed?{...after,tasks}:after;
}

// Compare the entire segment list at commit, not just its ID.
export function editPlanSegments(task:PlanTask|null|undefined,expected:unknown,next:unknown):{planSegments:PlanSegment[]|undefined}|null{
 if(!task||task.status!=='pending'||task.deletedAt||task.planLocked||JSON.stringify(task.planSegments||[])!==JSON.stringify(expected)||!validPlanSegments(next))return null;
 return {planSegments:next};
}

// Resolve a rendered block back to its owning task. Supplemental IDs are never
// persisted as task IDs. Commit compares the entire scheduling snapshot.
export function planBlockSnapshot(task:PlanTask|null|undefined,segmentId:string|null=null){
 if(!task||task.deletedAt||task.status!=='pending'||task.planLocked)return null;
 const segment=segmentId===null?null:(task.planSegments||[]).find(s=>s.id===segmentId);
 if(segmentId!==null&&!segment)return null;
 return {id:task.id,segmentId,date:segment?.date??task.date,time:segment?.time??task.time,duration:segment?.minutes??blockMinutes(task),segments:task.planSegments||[],mainDate:task.date,mainTime:task.time,mainMinutes:blockMinutes(task)};
}
export function changePlanBlock<W extends {tasks:PlanTask[]}>(data:W,expected:ReturnType<typeof planBlockSnapshot>|undefined,fields:Partial<Pick<PlanTiming,'date'|'time'|'planMinutes'>>):W{
 const task=data.tasks.find(t=>t.id===expected?.id),current=planBlockSnapshot(task,expected?.segmentId);
 if(!current||JSON.stringify(current)!==JSON.stringify(expected))return data;
 const date=fields.date??current.date,time=fields.time??current.time,minutes=fields.planMinutes??current.duration;
 if(time&&(date!==current.date||time!==current.time)&&uniqueWallInstant(date,time)===null)return data
 if(!dateValid(date)||(!timeValid(time)&&(time!==''||current.segmentId!==null))||!Number.isInteger(minutes)||minutes<1||minutes>1440)return data;
 if(date===current.date&&time===current.time&&minutes===current.duration)return data;
 const patch=current.segmentId===null?{date,time,anchor:Number(date.slice(-2)),...(Object.hasOwn(fields,'planMinutes')?{planMinutes:minutes}:{})}:editPlanSegments(task,current.segments,current.segments.map(s=>s.id===current.segmentId?{...s,date,time,minutes}:s));
 if(!patch)return data;
 return {...data,tasks:data.tasks.map(t=>t===task?{...t,...patch}:t)};
}
