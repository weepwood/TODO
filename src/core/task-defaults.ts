import {blockMinutes} from './plan-block.ts';
import {newTask} from './task-record.ts';
import {shiftDay,validDate,validTime} from './civil-date.ts';
import type {TaskRecord} from './task-record.ts';
import type {TaskPriority} from './task-facts.types.ts';
import type {TaskCollection,WorkspaceCatalog,TaskList,FocusSessionBase} from './workspace.types.ts';
import type {ParsedTask} from './advanced.ts';
import {taskConflicts,quickParse} from './advanced.ts';
import {validPoints} from './points.ts';
export interface TaskDefaults {reminderTime:string;duration:number;priority:TaskPriority;points:number;date:'none'|'today'|'tomorrow';sectionId:string|null}
export function normalizeTaskDefaults(value:unknown):TaskDefaults{
 const v=(value||{}) as Record<string,unknown>;
 return {reminderTime:typeof v.reminderTime==='string'&&validTime(v.reminderTime)?v.reminderTime:'',duration:typeof v.duration==='number'&&Number.isInteger(v.duration)&&v.duration>=1&&v.duration<=1440?v.duration:30,priority:(v.priority===1||v.priority===2||v.priority===3?v.priority:0) satisfies TaskPriority,points:validPoints(v.points)?v.points:0,date:v.date==='today'||v.date==='tomorrow'?v.date:'none',sectionId:typeof v.sectionId==='string'&&v.sectionId.length<=256?v.sectionId:null};
}
export interface CaptureArgs {parsed:ParsedTask;list:TaskList;today:string;date?:string;time?:string;sectionId?:string|null;defaults?:unknown;now?:Date}
export function captureProperties({parsed,list,today,date='',time='',sectionId,defaults,now=new Date()}:CaptureArgs):Pick<TaskRecord,'date'|'reminderAt'|'time'|'priority'|'duration'|'points'|'sectionId'>{
 const pref=normalizeTaskDefaults(defaults),target=parsed.date||date||(pref.date==='today'?today:pref.date==='tomorrow'?shiftDay(today,1):'');
 const candidate=validDate(target)&&pref.reminderTime?target+'T'+pref.reminderTime:'';
 const reminderAt=candidate&&new Date(candidate)>now?candidate:'';
 const section=sectionId===undefined?pref.sectionId:sectionId;
 return {date:target,reminderAt,time:parsed.time||time,priority:parsed.priority||pref.priority,duration:pref.duration,...(parsed.points!==undefined||pref.points!==0?{points:parsed.points??pref.points}:{}),sectionId:section!==undefined&&list.sections?.some(s=>s.id===section)?section:null};
}
export function taskFromCapture(args:CaptureArgs):TaskRecord{const props=captureProperties(args);return {...newTask(args.parsed.title,args.list.id,props.date),...props}}
// Shared UI capture contract: a parsed title is required; metadata alone is not a task.
export function prepareTaskCapture({text,list,today,date='',time='',defaults,tags=[],now=new Date()}:Omit<CaptureArgs,'parsed'|'list'>&{text:unknown;list:TaskList|null|undefined;tags?:readonly string[]}):TaskRecord|null{
 if(!list||typeof text!=='string')return null;
 const parsed=quickParse(text,today);
 if(!parsed.title)return null;
 return {...taskFromCapture({parsed,list,today,date,time,defaults,now}),tags:[...new Set(tags)]};
}
export function appendCapturedTask<W extends TaskCollection&Pick<WorkspaceCatalog,'lists'|'tags'>>(data:W,task:TaskRecord|null|undefined):W{
 if(!task||data.tasks.some(t=>t.id===task.id))return data;
 const list=data.lists.find(l=>l.id===task.listId);
 if(!list||task.sectionId&&!list.sections?.some(s=>s.id===task.sectionId)||task.tags.some(id=>!data.tags.some(t=>t.id===id)))return data;
 return {...data,tasks:[...data.tasks,task]};
}

export function previewPostpone(tasks:readonly TaskRecord[],ids:readonly string[],days:number){
 const selected=new Set(ids),rows:{id:string;title:string;from:string;to:string;time:string;duration:number}[]=[];
 if(![1,3,7].includes(days))return {rows,ids:[...selected],skipped:selected.size,conflicts:0,conflictIds:[]};
 for(const t of tasks){if(!selected.has(t.id)||t.planLocked||t.planSegments?.length||t.deletedAt||t.status!=='pending'||t.repeat!=='none'||t.seriesId||t.previousId||!validDate(t.date))continue;
 const date=shiftDay(t.date,days);if(!validDate(date))continue;
 rows.push({id:t.id,title:t.title,from:t.date,to:date,time:t.time,duration:blockMinutes(t)});}
 const changes=new Map(rows.map(r=>[r.id,r.to]));
 const next=tasks.map(t=>{const date=changes.get(t.id);return date===undefined?t:{...t,date,anchor:Number(date.slice(-2))}});
 const conflicts=taskConflicts(next);
 const conflictIds=rows.filter(r=>conflicts.has(r.id)).map(r=>r.id);
 return {rows,ids:[...selected],skipped:selected.size-rows.length,conflicts:conflictIds.length,conflictIds};
}
export function applyPostpone<T extends TaskRecord>(tasks:T[],preview:ReturnType<typeof previewPostpone>,days:number):T[]{
 if(!preview.rows.length)return tasks;
 const current=previewPostpone(tasks,preview.ids,days);
 const byId=new Map(current.rows.map(r=>[r.id,r]));
 const conflicts=new Set(current.conflictIds);
 if(current.rows.length!==preview.rows.length||current.skipped!==preview.skipped||
  conflicts.size!==preview.conflictIds.length||preview.conflictIds.some(id=>!conflicts.has(id))||
  preview.rows.some(r=>{const c=byId.get(r.id);return !c||c.title!==r.title||c.from!==r.from||c.to!==r.to||c.time!==r.time||c.duration!==r.duration}))return tasks;
 const changes=new Map(preview.rows.map(r=>[r.id,r.to]));
 return tasks.map(t=>{const date=changes.get(t.id);return date===undefined?t:{...t,date,anchor:Number(date.slice(-2))}});
}
export function taskFocusSummary(sessions:readonly FocusSessionBase[],id:string){
 const records=sessions.filter(s=>s.taskId===id&&s.mode!=='break'&&Number.isFinite(s.seconds)&&s.seconds>=0);
 return {count:records.length,minutes:Math.round(records.reduce((n,s)=>n+s.seconds,0)/60)};
}
