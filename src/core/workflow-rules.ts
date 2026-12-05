import {nextSlot} from './advanced.ts';
import {calendarBusy} from './calendar-busy.ts';
import {blockMinutes} from './plan-block.ts';
import {deadlineInRange} from './deadline.ts';
import {id} from './task-record.ts';
import {validDate,validTime,shiftDay,dayKey} from './civil-date.ts';
import {RULE_CONDITIONS,RULE_ACTIONS,RULE_TRIGGERS,RULE_FIELDS} from './workflow.types.ts';
import type {WorkflowRule,RuleCondition,RuleField,RulePatch,RulePreview,RuleDiagnostic,RuleState,RunMeta,WorkflowRun} from './workflow.types.ts';
import type {TaskRecord} from './task-record.ts';
import type {TaskCollection,WorkspaceCatalog,CalendarEventBase} from './workspace.types.ts';
import type {PlanTask} from './task-scheduling.types.ts';
type RuleWorkspace=TaskCollection&Pick<WorkspaceCatalog,'lists'>&{calendarEvents:CalendarEventBase[];workflowRuns?:WorkflowRun[]};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const member=<T extends string>(values:readonly T[],v:unknown):v is T=>values.some(k=>k===v);
export const RULE_KEY='todo-workflow-rules-v1';
export function validRule(r:unknown):r is WorkflowRule{
 return record(r)&&typeof r.id==='string'&&typeof r.name==='string'&&r.name.trim().length>0&&r.name.length<=80&&typeof r.list==='string'&&member(RULE_CONDITIONS,r.condition)&&member(RULE_ACTIONS,r.action)&&typeof r.enabled==='boolean'&&(r.extra===undefined||member(RULE_CONDITIONS,r.extra))&&(r.match===undefined||r.match==='all'||r.match==='any')&&(r.trigger===undefined||member(RULE_TRIGGERS,r.trigger))&&(r.trigger!=='time'||validTime(r.at))&&(r.tag===undefined||typeof r.tag==='string');
}
export function readRules(storage:Pick<Storage,'getItem'>):RuleState{
 const raw=storage.getItem(RULE_KEY);
 if(!raw)return {rules:[],auto:false,lastRun:'',snapshot:'none',snapshotAt:'21:00'};
 const s:unknown=JSON.parse(raw);
 if(!record(s)||!Array.isArray(s.rules)||s.rules.length>20||!s.rules.every(validRule)||new Set(s.rules.map(r=>r.id)).size!==s.rules.length||typeof s.auto!=='boolean'||typeof s.lastRun!=='string'||s.receipts!==undefined&&(!record(s.receipts)||Object.keys(s.receipts).length>20||Object.values(s.receipts).some(v=>!validDate(v)))||s.snapshot!==undefined&&!member(['none','day','week','month'],s.snapshot)||s.snapshotAt!==undefined&&!validTime(s.snapshotAt))throw Error('规则存储异常，保留原数据');
 // The validator covers required fields and legacy optional defaults.
 return {snapshot:'none',snapshotAt:'21:00',...s} as RuleState;
}
export function writeRules(storage:Pick<Storage,'setItem'>,state:RuleState):RuleState{
 const receipts=Object.fromEntries(Object.entries(state.receipts||{}).filter(([key,date])=>state.rules.some(r=>r.id===key)&&validDate(date)));
 const next={...state,receipts};storage.setItem(RULE_KEY,JSON.stringify(next));return next
}
export const newRule=():WorkflowRule=>({id:id(),name:'新规则',list:'all',condition:'overdue',action:'tomorrow',enabled:true,trigger:'daily'});
const ordinary=(t:TaskRecord)=>!t.deletedAt&&t.status==='pending'&&t.repeat==='none'&&!t.seriesId&&!t.previousId&&!t.seriesHold;
function condition(c:RuleCondition,t:TaskRecord,today:string,byId:ReadonlyMap<string,TaskRecord>,busy:readonly PlanTask[]):boolean{switch(c){case 'capacity-tight':return (!t.date||t.date<=today)&&!t.time&&!nextSlot(busy.filter(x=>x.id!==t.id),today,blockMinutes(t),'09:00','18:00');case 'due-today':case 'due-overdue':case 'due-next7':return deadlineInRange(t,today,c);case 'overdue':return validDate(t.date)&&t.date<today;case 'unscheduled':return !t.date;case 'today':return t.date===today;case 'high':return t.priority===3;case 'doing':return t.stage==='doing';case 'todo':return t.stage==='todo';case 'unblocked':return !!t.dependsOn?.length&&t.dependsOn.every(i=>byId.get(i)?.status==='completed'&&!byId.get(i)?.deletedAt);default:return true}}
export function previewRules(data:RuleWorkspace,rules:readonly WorkflowRule[],today:string,ids:ReadonlySet<string>|null=null,diagnostics:RuleDiagnostic[]|null=null):RulePreview[]{
 if(!validDate(today))return [];
 const lists=new Set(data.lists.map(l=>l.id)),byId=new Map(data.tasks.map(t=>[t.id,t])),active=rules.filter(r=>validRule(r)&&r.enabled&&(r.list==='all'||lists.has(r.list)));
 const rows=[],busy=[...data.tasks,...calendarBusy(data.calendarEvents)];
 for(const t of data.tasks){
  if(!ordinary(t)||ids&&!ids.has(t.id))continue;
  const matches=active.filter(r=>(r.list==='all'||r.list===t.listId)&&(!r.tag||t.tags.includes(r.tag))&&(()=>{const a=condition(r.condition,t,today,byId,busy);return !r.extra?a:r.match==='any'?a||condition(r.extra,t,today,byId,busy):a&&condition(r.extra,t,today,byId,busy)})());
  const patch:RulePatch={},used:string[]=[],claimed:Partial<Record<RuleField,{value:RulePatch[RuleField];name:string}>>={};
  for(const r of matches){let next:RulePatch={};if(r.action==='high'||r.action==='low')next={priority:r.action==='high'?3:1};else if(r.action==='doing'||r.action==='todo')next={stage:r.action};else if(r.action==='clear-date')next={date:'',anchor:null};else if(r.action!=='closeout'||validDate(t.date)&&t.date<=today){const date=r.action==='today'?today:shiftDay(today,1);if(validDate(date))next={date,anchor:Number(date.slice(-2))}}
   const field=Object.keys(next).find((k):k is RuleField=>member(RULE_FIELDS,k));if(!field)continue;
   if(field==='stage'&&t.customStage){diagnostics?.push({id:r.id,taskId:t.id,title:t.title,reason:'自定义状态由用户管理'});continue}
   if(field==='date'&&t.planLocked){diagnostics?.push({id:r.id,taskId:t.id,title:t.title,reason:'时间块已锁定'});continue}
   const claim=claimed[field];if(claim){if(claim.value!==next[field])diagnostics?.push({id:r.id,taskId:t.id,title:t.title,reason:'与优先规则 '+claim.name+' 冲突'});continue}
   claimed[field]={value:next[field],name:r.name};if(t[field]!==next[field]){Object.assign(patch,next);used.push(r.name)}}
  if(used.length)rows.push({id:t.id,title:t.title,date:t.date,priority:t.priority,listId:t.listId,patch,rules:used});
 }
 return rows;
}
export function applyRules<W extends RuleWorkspace>(data:W,rows:readonly RulePreview[],rules:readonly WorkflowRule[],today:string):W{
 if(!rows.length)return data;
 const current=new Map(previewRules(data,rules,today).map(r=>[r.id,r]));
 if(rows.some(r=>{const c=current.get(r.id);return !c||JSON.stringify(c)!==JSON.stringify(r)}))return data;
 const patches=new Map(rows.map(r=>[r.id,r.patch]));
 return {...data,tasks:data.tasks.map(t=>patches.has(t.id)?{...t,...patches.get(t.id)}:t)};
}
function validField(k:RuleField,v:unknown):boolean{
 return k==='date'?v===''||validDate(v):k==='anchor'?v===null||typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=31:k==='priority'?v===0||v===1||v===2||v===3:v==='todo'||v==='doing'||v==='done';
}
function validRunChange(c:unknown):c is WorkflowRun['changes'][number]{
 if(!record(c)||typeof c.id!=='string'||typeof c.title!=='string'||!record(c.before)||!record(c.after))return false;
 const before=c.before,after=c.after,keys=Object.keys(before);
 return keys.length>0&&keys.every(k=>member(RULE_FIELDS,k)&&Object.hasOwn(after,k)&&validField(k,before[k])&&validField(k,after[k]))&&Object.keys(after).every(k=>Object.hasOwn(before,k));
}
export function validRun(r:unknown):r is WorkflowRun{
 return record(r)&&typeof r.id==='string'&&typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))&&member(['event','scheduled','manual'],r.trigger)&&(r.undone===undefined||typeof r.undone==='boolean')&&Array.isArray(r.changes)&&r.changes.length<=500&&r.changes.every(validRunChange)&&new Set(r.changes.map(c=>c.id)).size===r.changes.length;
}
function runChanges(rows:readonly RulePreview[],byId:ReadonlyMap<string,TaskRecord>):WorkflowRun['changes']{
 return rows.flatMap(r=>{
  const task=byId.get(r.id);if(!task)return [];
  const before:RulePatch={};
  const copy=<K extends RuleField>(key:K)=>{before[key]=task[key]};
  for(const key of Object.keys(r.patch))if(member(RULE_FIELDS,key))copy(key);
  return [{id:r.id,title:r.title,before,after:r.patch}];
 });
}
export function recordRun<W extends RuleWorkspace>(data:W,rows:readonly RulePreview[],rules:readonly WorkflowRule[],today:string,meta:RunMeta):W{
 if(!rows.length||rows.length>500)return data;
 const next=applyRules(data,rows,rules,today);if(next===data)return data;
 const byId=new Map(data.tasks.map(t=>[t.id,t]));
 const changes=runChanges(rows,byId);if(changes.length!==rows.length)return data;
 const run={...meta,changes};if(!validRun(run))return data;
 return {...next,workflowRuns:[run,...(data.workflowRuns||[])].slice(0,30)};
}
export function canUndoRun(data:RuleWorkspace,runId:string):boolean{
 const run=(data.workflowRuns||[]).find(r=>r.id===runId);if(!validRun(run)||run.undone)return false;
 const byId=new Map(data.tasks.map(t=>[t.id,t]));
 return !run.changes.some(c=>{const t=byId.get(c.id);return !t||!ordinary(t)||t.planLocked&&Object.hasOwn(c.before,'date')||Object.entries(c.after).some(([k,v])=>!member(RULE_FIELDS,k)||t[k]!==v)});
}
export function undoRun<W extends RuleWorkspace>(data:W,runId:string):W{
 if(!canUndoRun(data,runId))return data;
 const runs=data.workflowRuns||[],run=runs.find(r=>r.id===runId);if(!run)return data;
 const map=new Map(run.changes.map(c=>[c.id,c.before]));
 return {...data,tasks:data.tasks.map(t=>map.has(t.id)?{...t,...map.get(t.id)}:t),workflowRuns:runs.map(r=>r.id===runId?{...r,undone:true as const}:r)};
}
export function eventRules<W extends RuleWorkspace>(before:W,after:W,rules:readonly WorkflowRule[],today:string,meta:RunMeta):W{
 if(before.tasks===after.tasks)return after;
 const old=new Map(before.tasks.map(t=>[t.id,t])),created=new Set<string>(),changed=new Set<string>(),completed=new Set<string>();
 for(const t of after.tasks){const b=old.get(t.id);if(!b){created.add(t.id);continue}if(b.status==='pending'&&t.status==='completed'&&!t.deletedAt)completed.add(t.id);if(ordinary(t)&&(['title','date','deadline','time','duration','priority','stage','listId','sectionId','tags','dependsOn'] as const).some(k=>JSON.stringify(b[k])!==JSON.stringify(t[k])))changed.add(t.id)}
 const byId=new Map(after.tasks.map(t=>[t.id,t]));
 const dependents=new Set(after.tasks.filter(t=>ordinary(t)&&t.dependsOn?.some(i=>completed.has(i))&&t.dependsOn.every(i=>byId.get(i)?.status==='completed'&&!byId.get(i)?.deletedAt)).map(t=>t.id));
 const groups={created,changed,completed:dependents};let result=after;
 const buckets=new Map<string,{rules:WorkflowRule[];ids:Set<string>}>(),rows:RulePreview[]=[];
 for(const t of after.tasks){const selected=rules.filter(r=>r.trigger!==undefined&&member(['created','changed','completed'] as const,r.trigger)&&groups[r.trigger].has(t.id));if(!selected.length)continue;const key=JSON.stringify(selected.map(r=>r.id));const bucket=buckets.get(key);if(bucket)bucket.ids.add(t.id);else buckets.set(key,{rules:selected,ids:new Set([t.id])})}
 for(const bucket of buckets.values())rows.push(...previewRules(after,bucket.rules,today,bucket.ids));
 if(rows.length>500)return after;
 // Per-task triggered rules may differ; record directly from verified precomputed rows.
 if(rows.length){const changes=runChanges(rows,byId);if(changes.length!==rows.length)return after;const run={...meta,changes};if(validRun(run)){const patches=new Map(rows.map(r=>[r.id,r.patch]));result={...after,tasks:after.tasks.map(t=>patches.has(t.id)?{...t,...patches.get(t.id)}:t),workflowRuns:[run,...(after.workflowRuns||[])].slice(0,30)}}}
 return result;
}
export function dueScheduledRules(rules:readonly WorkflowRule[],now:Date,receipts:Record<string,string>={}):WorkflowRule[]{
 const day=dayKey(now),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
 return rules.filter(r=>validRule(r)&&r.enabled&&((r.trigger||'daily')==='daily'||r.trigger==='time'&&time>=r.at)&&receipts[r.id]!==day);
}

export function ruleConflicts(data:RuleWorkspace,rules:readonly WorkflowRule[],today:string):RuleDiagnostic[]{
 const issues:RuleDiagnostic[]=[];previewRules(data,rules,today,null,issues);return issues.slice(0,100);
}
