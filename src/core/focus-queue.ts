import type {FocusQueue,FocusQueueItem,QueueRun,QueueRunItem,QueueRunProgress,QueueHistory,QueueEndReason} from './focus.types.ts';
import type {WorkspaceBase,TimerBase} from './workspace.types.ts';
type QueueWorkspace=Pick<WorkspaceBase,'tasks'|'sessions'|'focusConfig'|'timer'|'queueHistory'>;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const integer=(v:unknown,min:number,max=Infinity):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
import {seriesSafetyKeys} from './series-control.ts';
import {validDate} from './civil-date.ts';
import {pomodoroPlan,taskFocusSeconds,focusSecondsByTask} from './pomodoro-planner.ts';
import {blockers} from './advanced.ts';
export const FOCUS_QUEUE_KEY='todo-focus-queue-v1';
export function normalizeQueue(value:unknown,date:string):FocusQueue{
 if(!validDate(date)||!record(value)||value.date!==date||!Array.isArray(value.items))return {date,items:[]};
 const seen=new Set<string>(),items:FocusQueueItem[]=[];
 for(const i of value.items as unknown[]){
  if(!record(i)||typeof i.id!=='string'||i.id.length>512||!i.id||seen.has(i.id))continue;
  seen.add(i.id);items.push({id:i.id,skipped:i.skipped===true});
  if(items.length===100)break;
 }
 return {date,items};
}
export function readFocusQueue(storage:Pick<Storage,'getItem'>|null|undefined,date:string):FocusQueue{
 const raw=storage?.getItem(FOCUS_QUEUE_KEY);
 if(!raw)return {date,items:[]};
 return normalizeQueue(JSON.parse(raw),date);
}
export function queueItems(queue:{items:readonly FocusQueueItem[]},data:QueueWorkspace){
 const tasks=new Map(data.tasks.map(t=>[t.id,t])),held=seriesSafetyKeys(data.tasks);
 return queue.items.map(item=>{
  const task=tasks.get(item.id),eligible=task?.status==='pending'&&!task.deletedAt&&!task.seriesHold&&!held.has(task.seriesId||task.id)&&!blockers(data.tasks,task).length;
  const actual=taskFocusSeconds(data.sessions,item.id),budget=Math.max(0,(task?.duration||0)*60);
  const plan=task?pomodoroPlan(task,data.sessions,data.focusConfig):null;
  const done=actual>=budget&&budget>0;
  return {...item,task,actual,budget,plan,done,eligible:!!eligible&&!item.skipped&&!done,active:data.timer?.taskId===item.id};
 });
}
export function moveQueue(queue:FocusQueue,id:string,delta:number):FocusQueue{
 const i=queue.items.findIndex(x=>x.id===id),to=i+delta;if(i<0||to<0||to>=queue.items.length)return queue;
 const items=queue.items.slice();items.splice(to,0,items.splice(i,1)[0]);return {...queue,items};
}

// Explicit carry-over, never silently restart yesterday's queue.
export function previousQueue(storage:Pick<Storage,'getItem'>|null|undefined,date:string):FocusQueue|null{
 const raw=storage?.getItem(FOCUS_QUEUE_KEY);if(!raw)return null;
 const q:unknown=JSON.parse(raw);return record(q)&&typeof q.date==='string'&&validDate(q.date)&&q.date<date?normalizeQueue(q,q.date):null;
}
export function carryQueue(queue:{items:readonly FocusQueueItem[]},data:QueueWorkspace,date:string):FocusQueue{
 return {date,items:queueItems(queue,data).filter(i=>i.eligible).map(i=>({id:i.id,skipped:false}))};
}
function validRunItem(i:unknown):i is QueueRunItem{
 return record(i)&&typeof i.id==='string'&&i.id.length<=512&&integer(i.baseline,0)&&integer(i.target,60,86400);
}
export function validQueueRun(run:unknown):run is QueueRun{
 return record(run)&&typeof run.id==='string'&&run.id.length<=100&&(run.startedAt===undefined||stamp(run.startedAt))&&integer(run.goal,60,86400)&&Array.isArray(run.items)&&run.items.length>0&&run.items.length<=100&&run.items.every(validRunItem)&&new Set(run.items.map(i=>i.id)).size===run.items.length;
}
export function makeQueueRun(queue:{items:readonly FocusQueueItem[]},data:QueueWorkspace,goal:number,id:string):QueueRun|null{
 const items=queueItems(queue,data).filter(i=>i.eligible&&i.budget-i.actual>=60).map(i=>({id:i.id,baseline:i.actual,target:Math.floor(i.budget-i.actual)}));
 const run={id,goal,items};return validQueueRun(run)?run:null;
}
export function queueRunProgress(run:unknown,data:QueueWorkspace):QueueRunProgress{
 if(!validQueueRun(run))return {actual:0,remaining:0,next:null};
 const totals=focusSecondsByTask(run.startedAt?data.sessions.filter(s=>s.queueRunId===run.id):data.sessions);
 const rows=run.items.map(i=>{const actual=run.startedAt?(totals.get(i.id)||0):Math.max(0,(totals.get(i.id)||0)-i.baseline);return {...i,actual,remaining:Math.max(0,i.target-actual)}});
 const actual=rows.reduce((n,i)=>n+Math.min(i.actual,i.target),0),remaining=Math.max(0,run.goal-actual);
 const held=seriesSafetyKeys(data.tasks),next=rows.find(i=>{
  const t=data.tasks.find(t=>t.id===i.id);return i.remaining>=60&&t?.status==='pending'&&!t.deletedAt&&!held.has(t.seriesId||t.id)&&!blockers(data.tasks,t).length;
 });
 return {actual,remaining,next:remaining>=60&&next?{...next,remaining:Math.min(next.remaining,remaining)}:null};
}

const endReasons=['goal','exhausted','manual','discard','sleep'] as const;
function validReceipt(r:unknown):r is QueueHistory{
 return record(r)&&typeof r.id==='string'&&r.id.length<=100&&stamp(r.startedAt)&&stamp(r.endedAt)&&Date.parse(r.endedAt)>=Date.parse(r.startedAt)&&integer(r.goal,60,86400)&&integer(r.actual,0)&&endReasons.some(k=>k===r.reason)&&integer(r.tasks,1,100);
}
export function validQueueHistory(rows:unknown):rows is QueueHistory[]{
 return Array.isArray(rows)&&rows.length<=100&&rows.every(validReceipt)&&new Set(rows.map(r=>r.id)).size===rows.length;
}
export function finishQueueRun<W extends QueueWorkspace>(state:W,timer:TimerBase|null|undefined,at:number,reason:QueueEndReason|'natural'):W{
 const run=timer?.queueRun;if(!run?.startedAt||!validQueueRun(run))return state;
 const startedAt=run.startedAt,endedAt=new Date(Math.max(Date.parse(startedAt),at)).toISOString(),progress=queueRunProgress(run,state);
 const receipt:QueueHistory={id:run.id,startedAt,endedAt,goal:run.goal,actual:progress.actual,tasks:run.items.length,reason:reason==='natural'?(progress.remaining===0?'goal':'exhausted'):reason};
 if(state.queueHistory?.some(r=>r.id===run.id)||!validQueueHistory([receipt]))return state;
 return {...state,queueHistory:[receipt,...(state.queueHistory||[])].slice(0,100)};
}
