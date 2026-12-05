import type {TaskRecord} from './task-record.ts';
import type {TaskCollection,TaskList,ReminderFollowup,FocusSessionBase,TimerBase} from './workspace.types.ts';
import {isolatedQaEnabled} from './isolated-qa.ts';
// A conservative content merge. Source records remain in trash, with their IDs
// and history intact. No schedule, lifecycle or relationship is transferred.
import {sameRecord} from './record-equality.ts';
import {validCustomValues,fieldKey} from './task-custom-fields.ts';
export const taskMergeQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_TASK_MERGE_QA,['4178','4344']);
export const MERGE_LIMIT=20;
export type MergeField='checklist'|'notes'|'tags'|'links'|'customValues';
export const MERGE_FIELDS:[MergeField,string][]=[['checklist','检查清单'],['notes','备注'],['tags','标签'],['links','关联链接'],['customValues','自定义属性']];
export const defaultMergeFields=()=>MERGE_FIELDS.map(([key])=>key);
type MergeWorkspace=TaskCollection&{lists:TaskList[];timer?:TimerBase|null;sessions?:FocusSessionBase[];reminderFollowUps?:ReminderFollowup[]};
function reasons(t:TaskRecord,primary:TaskRecord,related:{series:Set<string>;edges:Set<string>},focus:Set<string|null|undefined>,followups:Set<string>):string[]{
 const out=[];
 if(t.status!=='pending'||t.deletedAt)out.push('不是有效待办');
 if(t.listId!==primary.listId)out.push('不在同一清单');
 if(t.repeat!=='none'||t.seriesId||t.previousId||t.seriesHold||related.series.has(t.id))out.push('属于重复系列');
 if(t.parentId||t.dependsOn?.length||related.edges.has(t.id))out.push('存在父子或依赖关系');
 if(focus.has(t.id))out.push('存在专注记录或运行队列');
 if(followups.has(t.id))out.push('存在稍后或持续提醒');
 if(t.planLocked)out.push('规划已锁定');
 if(t.id!==primary.id&&(t.time||t.planSegments?.length||t.deadline||t.taskPeriod||t.reminderAt||t.extraReminders?.length||t.relativeReminders?.length))out.push('有独立时间安排或提醒');
 if(t.id!==primary.id&&t.points)out.push('有独立积分');
 return out;
}
export interface MergePreview {issues:string[];primaryId:string;ids:string[];fields:MergeField[];expected:TaskRecord[];definition:TaskList|undefined;next:TaskRecord;counts:Partial<Record<MergeField,number>>;conflicts:string[]}
export type MergeResult=MergePreview|{issues:string[];next?:never};
export function mergePreview(s:MergeWorkspace,ids:readonly string[],primaryId:string,fields:MergeField[]):MergeResult{
 const issues=[],unique=[...new Set(ids||[])];
 if(unique.length<2||unique.length>MERGE_LIMIT||!unique.includes(primaryId)||!Array.isArray(fields)||!fields.length||new Set(fields).size!==fields.length||fields.some(k=>!defaultMergeFields().includes(k)))return {issues:['请选择2–20个任务、主任务和合并内容']};
 const selected=unique.map(id=>s.tasks.find(t=>t.id===id)).filter((t):t is TaskRecord=>t!==undefined),primary=selected.find(t=>t.id===primaryId);
 if(!primary||selected.length!==unique.length)return {issues:['所选任务已变化']};
 const sources=selected.filter(t=>t!==primary),related={series:new Set<string>(),edges:new Set<string>()};
 for(const t of s.tasks){if(t.seriesId)related.series.add(t.seriesId);if(t.previousId)related.series.add(t.previousId);if(t.parentId)related.edges.add(t.parentId);for(const id of t.dependsOn||[])related.edges.add(id)}
 const focus=new Set([s.timer?.taskId,...(s.timer?.queueRun?.items||[]).map(x=>x.id),...(s.sessions||[]).map(x=>x.taskId)]);
 const followups=new Set((s.reminderFollowUps||[]).map(x=>x.taskId));
 for(const t of selected)for(const reason of reasons(t,primary,related,focus,followups))issues.push(t.title+'：'+reason);
 const next:TaskRecord={...primary},counts:Partial<Record<MergeField,number>>={},conflicts:string[]=[];
 if(fields.includes('checklist')){
  const rows=[...primary.checklist],used=new Set(rows.map(c=>c.id));
  for(const source of sources)for(const c of source.checklist){
   let key=c.id,n=0;while(used.has(key))key='merged:'+source.id+':'+c.id+':'+(++n);
   used.add(key);rows.push({...c,id:key});
  }
  if(rows.length>500)issues.push('合并后检查项超过500项');
  next.checklist=rows;counts.checklist=rows.length-primary.checklist.length;
 }
 if(fields.includes('notes')){
  const chunks=sources.filter(t=>t.notes.trim()).map(t=>'---\n来源：'+t.title.replace(/[\r\n]+/g,' ')+'\n\n'+t.notes);
  const notes=[primary.notes,...chunks].filter(Boolean).join('\n\n');
  if(notes.length>50000)issues.push('合并后备注超过50000字符');
  next.notes=notes;counts.notes=chunks.length;
 }
 if(fields.includes('tags')){
  next.tags=[...new Set([...primary.tags,...sources.flatMap(t=>t.tags)])];
  counts.tags=next.tags.length-primary.tags.length;
 }
 if(fields.includes('links')){
  const rows=[...(primary.links||[])],seen=new Set(rows.map(l=>JSON.stringify([l.name,l.url])));
  for(const l of sources.flatMap(t=>t.links||[])){const key=JSON.stringify([l.name,l.url]);if(!seen.has(key)){seen.add(key);rows.push({...l})}}
  if(rows.length>30)issues.push('合并后关联链接超过30个');
  if(rows.length||primary.links!==undefined)next.links=rows;
  counts.links=rows.length-(primary.links||[]).length;
 }
 if(fields.includes('customValues')){
  const rows=[...(primary.customValues||[])],seen=new Map(rows.map(r=>[fieldKey(r.listId,r.fieldId),r]));
  // Only current, active definitions may be copied. Historical records stay on sources.
  const defs=s.lists.find(l=>l.id===primary.listId)?.customFields||[];
  for(const source of sources)for(const r of source.customValues||[]){
   const f=defs.find(f=>f.id===r.fieldId&&!f.archived);
   if(r.listId!==primary.listId||!f)continue;
   const key=fieldKey(r.listId,r.fieldId),old=seen.get(key);
   if(old){if(!sameRecord(old.value,r.value))conflicts.push(source.title+' · '+f.name);continue}
   seen.set(key,r);rows.push({...r});
  }
  if(!validCustomValues(rows,s.lists))issues.push('合并后自定义属性超出容量或定义无效');
  if(rows.length||primary.customValues!==undefined)next.customValues=rows;
  counts.customValues=rows.length-(primary.customValues||[]).length;
 }
 return {issues,primaryId,ids:unique,fields:[...fields],expected:selected,definition:s.lists.find(l=>l.id===primary.listId),next,counts,conflicts};
}
export function applyTaskMerge<W extends MergeWorkspace>(s:W,preview:MergeResult|null|undefined,at:string):W{
 if(!preview||!preview.next||preview.issues?.length||!Number.isFinite(Date.parse(at)))return s;
 const fresh=mergePreview(s,preview.ids,preview.primaryId,preview.fields);
 if(!fresh.next||fresh.issues.length||!sameRecord(fresh.expected,preview.expected)||!sameRecord(fresh.definition,preview.definition)||!sameRecord(fresh.next,preview.next))return s;
 const ids=new Set(fresh.ids),merged=fresh.next;
 return {...s,tasks:s.tasks.map(t=>t.id===fresh.primaryId?merged:ids.has(t.id)?{...t,deletedAt:at}:t)};
}
