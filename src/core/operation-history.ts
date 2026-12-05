import {SCHEDULE_FIELDS as schedule,CLASSIFICATION_FIELDS as classification,LIFECYCLE_FIELDS as lifecycleKeys,HISTORY_FIELDS as safe} from './operation-history.types.ts';
import type {HistoryField,FieldEvidence,FieldChanges,HistoryRow,HistoryEntry,HistoryBody,HistoryJournal,HistorySelection,HistoryRequest,HistoryPreviewRequest,HistoryPreview,HistoryConflict,HistoryComparison,HistoryReference} from './operation-history.types.ts';
import type {TaskRecord} from './task-record.ts';
import type {WorkspaceBase} from './workspace.types.ts';
// Compensate selected, verified task fields, never replace a workspace snapshot.
import {validHistoryJournal} from './history-evidence.ts';
import {digest} from '../services/cloud-core.js';
import {sameRecord} from './record-equality.ts';
import {migrateState,STORAGE_KEY,dayKey} from './domain.js';
import {taskConflicts} from './advanced.ts';
import {calendarBusy} from './calendar-busy.ts';
import {expandPlanBlocks} from './plan-block.ts';
import {blockInterval} from './time-intervals.ts';
import {undoOrdinaryCompletion} from './task-review.js';
import {pointsWallet,programOf} from './points-program.js';
import {deadlineEnd} from './deadline.ts';

export const HISTORY_OPS=['history-list','history-show','history-preview','history-apply'];
const fail=(code:string,message:string):never=>{throw Object.assign(Error(message),{code})};
function check(v:unknown,c:string,m:string):asserts v{if(!v)fail(c,m)}
const shape=(r:unknown,keys:readonly string[])=>check(r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).every(k=>keys.includes(k)),'INVALID_ARGUMENT','历史操作参数无效');
const isField=(k:string):k is HistoryField=>safe.some(v=>v===k);
const field=(t:TaskRecord,k:HistoryField):FieldEvidence=>Object.hasOwn(t,k)?{present:true,value:t[k]}:{present:false};
const ordinary=(t:TaskRecord|undefined):t is TaskRecord=>!!t&&t.status==='pending'&&t.stage!=='doing'&&t.repeat==='none'&&!t.seriesId&&!t.previousId&&!t.seriesHold&&!t.planLocked;
const touches=(row:HistoryRow,keys:readonly string[])=>row.created||row.removed||row.unattributed||row.activityUncertain||row.activityEvidence?.some(k=>keys.includes(k))||Object.hasOwn(row.fields||{},'deletedAt')||row.protected?.some(k=>['status','stage','repeat','seriesId','previousId','seriesHold','planLocked','deletedAt','remindedAt','extraReminders','reminderAt','completedAt'].includes(k))||Object.keys(row.fields||{}).some(k=>keys.includes(k));
const executionUsed=(d:WorkspaceBase,t:TaskRecord)=>d.timer?.taskId===t.id||d.sessions?.some(s=>s.taskId===t.id);
const references=(x:TaskRecord,id:string)=>x.id!==id&&(x.parentId===id||x.dependsOn?.includes(id)||x.previousId===id);
const used=(d:WorkspaceBase,t:TaskRecord)=>executionUsed(d,t)||d.tasks.some(x=>!x.deletedAt&&references(x,t.id));
const delivered=(t:TaskRecord)=>!!t.remindedAt||t.extraReminders?.some(r=>r.sentAt);
const taskMap=(d:WorkspaceBase)=>new Map(d.tasks.map(t=>[t.id,t]));
// Evidence comes from native JSON, not a trusted TaskRecord. Only known fields
// may be changed on a detached candidate; migrateState validates before return.
const applyField=(t:TaskRecord,k:HistoryField,v:FieldEvidence)=>{if(v.present)Reflect.set(t,k,v.value);else Reflect.deleteProperty(t,k)};
const describe=field;
const selectionFor=(selection:HistorySelection[]|undefined,id:string):HistorySelection|undefined=>!selection?{id}:selection.find(s=>s.id===id);
const getTask=(map:ReadonlyMap<string,TaskRecord>,id:string):TaskRecord=>{const t=map.get(id);check(t,'UNSAFE_CHANGE','历史任务记录不存在');return t};
const getChange=(fields:FieldChanges|undefined,key:HistoryField):import('./operation-history.types.ts').FieldChange=>{const v=fields?.[key];check(v,'HISTORY_GAP','历史字段证据不完整');return v};
// Prove an exact creation record after undoing later selected fields. Activity
// is never deleted from the actual task. Only for proof, omit events attributed
// to later selected commits. Unattributed/remote events and lost history fail
// the original full-record hash check.
async function matchesCreation(task:TaskRecord,hash:string|undefined,laterSelected:readonly HistoryEntry[]):Promise<boolean>{
 if(await digest(task)===hash)return true;
 if(!Array.isArray(task.activity)||!laterSelected.length)return false;
 const ids=new Set(laterSelected.map(e=>e.requestId).filter(Boolean));
 const activity=task.activity.filter(e=>!ids.has(e.operation));
 if(activity.length===task.activity.length)return false;
 if(await digest({...task,activity})===hash)return true;
 if(!activity.length){const {activity:_,...without}=task;return await digest(without)===hash}
 return false;
}

// A history read must refer to the exact committed native workspace, not an
// earlier journal fetched while the asynchronous native store was draining.
export async function snapshotFingerprint(raw:string):Promise<string>{
 const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function readConsistentHistory<J extends HistoryJournal>(storage:{flush?:()=>Promise<boolean>;getItem:(key:string)=>string|null}|null|undefined,expected:WorkspaceBase,read:()=>Promise<J>):Promise<J>{
 check(storage&&storage.flush&&await storage.flush(),'STALE_WORKSPACE','本机保存尚未完成');
 const raw=storage.getItem(STORAGE_KEY);
 check(typeof raw==='string'&&sameRecord(JSON.parse(raw),expected),'STALE_WORKSPACE','工作空间已变化，请重新查询');
 const hash=await snapshotFingerprint(raw),journal=await read();
 check(validHistoryJournal(journal),'HISTORY_GAP','本机历史证据格式无效');
 check(journal?.workspaceFingerprint===hash&&storage.getItem(STORAGE_KEY)===raw,'STALE_WORKSPACE','历史与当前已保存工作空间不一致，请重新查询');
 return journal;
}
export async function buildHistoryPreview(d:WorkspaceBase,request:HistoryPreviewRequest,journal:HistoryJournal|undefined,now=new Date()):Promise<HistoryPreview>{
 shape(request,['op','version','afterVersion','groupId','selection']);
 check(request.op==='history-preview','INVALID_ARGUMENT','历史预览操作无效');
 check(validHistoryJournal(journal)&&journal.intact,'HISTORY_GAP','日志连续性未知，不能安全恢复');
 const selector=(['version','afterVersion','groupId'] as const).filter(k=>request[k]!==undefined);
 check(selector.length===1,'INVALID_ARGUMENT','请选择一个版本、操作组或目标历史时刻');
 const entries=journal.entries||[];
 const head=journal.head;
 const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
 let selected:HistoryEntry[];
 if(request.version!==undefined){check(integer(request.version)&&request.version>0,'INVALID_ARGUMENT','版本无效');selected=entries.filter(e=>e.version===request.version)}
 else if(request.groupId!==undefined){check(typeof request.groupId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request.groupId),'INVALID_ARGUMENT','操作组无效');const group=request.groupId.toLowerCase();selected=entries.filter(e=>e.groupId?.toLowerCase()===group)}
 else{check(integer(request.afterVersion)&&request.afterVersion<head,'INVALID_ARGUMENT','历史时刻无效');const afterVersion=request.afterVersion;selected=entries.filter(e=>e.version>afterVersion&&e.source==='cli')}
 check(selected.length,'HISTORY_NOT_FOUND','所选历史无可用操作');
 // Group and time restoration require the entire retained range, never silently truncate.
 const oldest=request.afterVersion!==undefined?request.afterVersion+1:Math.min(...selected.map(e=>e.version));
 check(request.groupId===undefined||entries.at(-1)?.version===1,'HISTORY_GAP','操作组可能已被截断，改为指定版本恢复');
 const candidates=entries.filter(e=>e.version>=oldest);
 check(candidates.length===head-oldest+1&&candidates.every((e,i)=>e.version===head-i&&!e.gap&&e.body&&!e.body.gap),'HISTORY_GAP','历史范围不连续或超出读取预算');
 const range=candidates.filter((e):e is HistoryEntry&{body:HistoryBody}=>!!e.body);

 const sel=request.selection;
 if(sel!==undefined){
  check(Array.isArray(sel)&&sel.length>=1&&sel.length<=50&&sel.every(s=>s&&typeof s==='object'&&!Array.isArray(s))&&new Set(sel.map(s=>s.id)).size===sel.length,'INVALID_ARGUMENT','选择范围无效');
  for(const s of sel){shape(s,['id','fields']);check(typeof s.id==='string'&&s.id.length>0&&selected.some(e=>e.body?.rows.some(r=>r.id===s.id))&&(s.fields===undefined||Array.isArray(s.fields)&&s.fields.length&&s.fields.every(k=>isField(k))&&new Set(s.fields).size===s.fields.length),'INVALID_ARGUMENT','选择字段无效')}
 }
 const chosen=new Set(selected.map(e=>e.version)),initial=taskMap(d),working=new Map(initial),conflicts:HistoryConflict[]=[],changed=new Set<string>(),blockedFields=new Map<string,Set<string>>(),trashCandidates=new Map<string,number>();
 const blocked=(id:string|null,version:number,reason:string,fields:readonly string[]=[],comparison?:HistoryComparison[])=>{conflicts.push({id,version,reason,fields,...(comparison?{comparison}:{})});if(id){const set=blockedFields.get(id)||new Set();for(const k of fields.length?fields:safe)set.add(k);blockedFields.set(id,set)}};
 for(const e of range){
  if(!chosen.has(e.version))continue;
  if(e.body.protectedWorkspace?.length)blocked(null,e.version,'工作空间级变化仅记录，不自动恢复',e.body.protectedWorkspace);
  for(const row of e.body.rows){
   const s=selectionFor(sel,row.id);if(!s)continue;
   const t=working.get(row.id);
   const later=range.filter(x=>x.version>e.version&&!chosen.has(x.version)).flatMap(x=>x.body.rows.filter(r=>r.id===row.id));
   if(row.lifecycle){
    // Explicit single-version restore only; don't mix lifecycle with group
    // or point-in-time restoration. All other fields and actual facts stay intact.
    const {activity,...business}=t||{};
    const f=row.lifecycle.fields;
    const valid=request.version===e.version&&e.body.rows.length===1&&!e.body.protectedWorkspace?.length&&!row.unattributed&&!later.length&&!s.fields?.some(k=>!lifecycleKeys.some(v=>v===k))&&(!s.fields||lifecycleKeys.every(k=>s.fields?.includes(k)))&&t&&!t.deletedAt&&t.repeat==='none'&&!t.seriesId&&!t.previousId&&!t.seriesHold&&!t.planLocked&&!t.parentId&&!t.dependsOn?.length&&!d.tasks.some(x=>references(x,t.id))&&!executionUsed(d,t)&&!t.reminderAt&&!t.extraReminders?.length&&!delivered(t)&&(!t.points||!programOf(d).redemptions.length)&&await digest(business)===row.lifecycle.afterHash&&lifecycleKeys.every(k=>sameRecord(field(t,k),f[k]?.after));
    if(!valid||!t){blocked(row.id,e.version,'完成状态恢复需要独立普通任务、完整证据且无执行、提醒、依赖或兑换影响',lifecycleKeys);continue}
    let out={...t};
    if(f.status.before.present&&f.status.before.value==='pending'){
     const reopened=undoOrdinaryCompletion([t],{id:t.id,completedAt:t.completedAt,stage:'todo'});
     if(reopened[0]===t){blocked(row.id,e.version,'原有完成撤销约束拒绝',lifecycleKeys);continue}
     out=reopened[0];
    }
    for(const k of lifecycleKeys)applyField(out,k,f[k].before);
    if(!((out.status==='pending'&&out.stage==='todo'&&out.completedAt===null)||(out.status==='completed'&&out.stage==='done'&&typeof out.completedAt==='string'&&Number.isFinite(Date.parse(out.completedAt))))){blocked(row.id,e.version,'历史完成状态不合法',lifecycleKeys);continue}
    const candidate={...d,tasks:d.tasks.map(x=>x.id===out.id?out:x)};
    if(pointsWallet(candidate,dayKey(now)).balance<Math.min(0,pointsWallet(d,dayKey(now)).balance)){blocked(row.id,e.version,'恢复会降低积分余额至负数',lifecycleKeys);continue}
    working.set(t.id,out);changed.add(t.id);continue;
   }
   if(!ordinary(t)||d.timer?.taskId===t.id){blocked(row.id,e.version,'任务不存在、已执行、重复或锁定');continue}
   if(row.removed){blocked(row.id,e.version,'永久删除不恢复');continue}
   if(row.unattributed){blocked(row.id,e.version,'同一次保存中来源无法明确，禁止自动恢复');continue}
   if(row.created){
    const laterSelected=range.filter(x=>x.version>e.version&&chosen.has(x.version)&&x.body.rows.some(r=>r.id===row.id));
    if(s.fields||t.deletedAt||executionUsed(d,t)||delivered(t)||later.length||blockedFields.get(row.id)?.size||!await matchesCreation(t,row.afterHash,laterSelected)){
     blocked(row.id,e.version,'新建任务已有后续使用、修改或不适合撤回');continue;
    }
    trashCandidates.set(row.id,e.version);continue;
   }
   if(row.activityUncertain){blocked(row.id,e.version,'活动记录缺失或存在未能归因的生命周期变化');continue}
   if(row.activityEvidence?.length)blocked(row.id,e.version,'活动记录显示额外字段编辑，保留当前值',row.activityEvidence);
   if(row.protected?.length){blocked(row.id,e.version,'受保护字段不恢复',row.protected);if(row.protected.some(k=>['status','stage','repeat','seriesId','previousId','seriesHold','planLocked','completedAt','points'].includes(k)))continue}
   const fields=Object.keys(row.fields||{}).filter(isField),requested=fields.filter(k=>!s.fields||s.fields?.includes(k));
   const groups:readonly (readonly HistoryField[])[]=[schedule,classification,['title'],['priority'],['deletedAt']];
   let out={...t},applied=false;
   for(const group of groups){
    const keys=fields.filter(k=>group.includes(k));if(!keys.some(k=>requested.includes(k)))continue;
    if(keys.some(k=>!requested.includes(k))){blocked(row.id,e.version,'关联字段必须一起恢复',keys);continue}
    if(group.some(k=>blockedFields.get(row.id)?.has(k))||later.some(r=>touches(r,group))||keys.some(k=>!sameRecord(field(t,k),getChange(row.fields,k).after))){blocked(row.id,e.version,'后续编辑冲突，保留当前值',keys,keys.map(k=>({field:k,before:getChange(row.fields,k).before,after:getChange(row.fields,k).after,current:field(t,k)})));continue}
    if(group===schedule&&(t.reminderAt||t.extraReminders?.length||row.protected?.some(k=>['reminderAt','remindedAt','extraReminders','repeat','status'].includes(k)))){blocked(row.id,e.version,'关联提醒或生命周期不可安全恢复',keys);continue}
    if(group[0]==='deletedAt'&&(used(d,t)||delivered(t)||row.protected?.length)){blocked(row.id,e.version,'任务已被使用或存在保护记录',keys);continue}
    if(t.deletedAt&&group[0]!=='deletedAt'){blocked(row.id,e.version,'任务已在回收站',keys);continue}
    for(const k of keys)applyField(out,k,getChange(row.fields,k).before);applied=true;
   }
   if(applied){working.set(row.id,out);changed.add(row.id)}
  }
 }
 // A dependency can be removed only if every live task referring to it
 // is itself proven and selected for trash. Iterate to a fixed point: if a
 // child is rejected, its parent/prerequisite may no longer be removable.
 let pruned=true;
 while(pruned){
  pruned=false;
  for(const [id,version] of trashCandidates){
   if([...working.values()].some(t=>!t.deletedAt&&!trashCandidates.has(t.id)&&references(t,id))){
    trashCandidates.delete(id);blocked(id,version,'仍有未撤回的子任务或依赖任务');pruned=true;
   }
  }
 }
 for(const id of trashCandidates.keys()){
  // Keep the task's last visible content inside the trash. Reconstructed
  // earlier fields are only evidence for the group withdrawal; restoring
  // this compensation later must recover the exact last visible content.
  working.set(id,{...getTask(initial,id),deletedAt:now.toISOString()});changed.add(id);
 }
 const next={...d,tasks:d.tasks.map(t=>getTask(working,t.id))};
 const rows=[...changed].flatMap(id=>{const a=getTask(initial,id),b=getTask(working,id),fields=safe.filter(k=>!sameRecord(field(a,k),field(b,k)));return fields.length?[{id,title:a.title,fields:Object.fromEntries(fields.map(k=>[k,{before:describe(a,k),after:describe(b,k)}]))}]:[]});
 // Reject rather than auto-fix any invalid classification or schedule.
 const conflictsNow=taskConflicts([...next.tasks,...calendarBusy(next.calendarEvents||[])]);
 for(const r of rows){
  const t=getTask(working,r.id),l=d.lists.find(l=>l.id===t.listId);
  check(l&&(!t.sectionId||l.sections.some(s=>s.id===t.sectionId))&&t.tags.every(id=>d.tags.some(tag=>tag.id===id)),'UNSAFE_CHANGE','历史分类已不存在');
  if(r.fields.deletedAt&&!t.deletedAt){
   const related=[t.parentId,...(t.dependsOn||[])].filter((id):id is string=>!!id);
   check(related.every(id=>working.has(id)&&!getTask(working,id).deletedAt),'UNSAFE_CHANGE','恢复任务仍存在未恢复的父任务或前置依赖');
  }
  if(r.fields.status&&t.status==='pending')check(!conflictsNow.has(t.id),'TIME_CONFLICT','重新打开任务会产生时间冲突');
  const scheduling=Object.keys(r.fields).some(k=>schedule.some(v=>v===k)||k==='deletedAt');
  if(scheduling&&!t.deletedAt){
   check(!conflictsNow.has(t.id),'TIME_CONFLICT','恢复会产生时间冲突');
   for(const b of expandPlanBlocks([t]).filter(x=>x.date&&x.time)){const [a,z]=blockInterval(b),due=deadlineEnd(t.deadline);check(Number.isFinite(a)&&a>=+now&&Number.isFinite(z)&&(due===null||z<=due),'TIME_CONFLICT','不能恢复过去或超过截止期限的时段')}
  }
 }
 migrateState(next);
 const pointsImpact=rows.some(r=>r.fields.status)?{before:pointsWallet(d,dayKey(now)).balance,after:pointsWallet(next,dayKey(now)).balance}:null;
 return {next:rows.length?next:d,rows,conflicts,versions:selected.map(e=>e.version),head,pointsImpact};
}
export async function prepareHistory(d:WorkspaceBase,r:HistoryRequest,id:string,now:Date,{journal,reference}:{journal?:HistoryJournal;reference?:HistoryReference}={}){
 if(r.op==='history-list'||r.op==='history-show'){
  shape(r,r.op==='history-list'?['op','limit']:['op','version']);
  check(validHistoryJournal(journal)&&journal.intact,'HISTORY_GAP','日志连续性未知');
  if(r.op==='history-show'){check(Number.isSafeInteger(r.version)&&r.version>0,'INVALID_ARGUMENT','版本无效');const entry=journal.entries.find(e=>e.version===r.version);check(entry,'HISTORY_NOT_FOUND','版本不存在或超出读取预算');return {next:d,result:{entry}}}
  const limit=r.limit??20;check(Number.isInteger(limit)&&limit>=1&&limit<=50,'INVALID_ARGUMENT','查询上限1–50');return {next:d,result:{head:journal.head,entries:journal.entries.slice(0,limit),retentionDays:30}};
 }
 if(r.op==='history-preview'){
  const p=await buildHistoryPreview(d,r,journal,now);
  return {next:d,result:{preview_id:id,request:r,generatedAt:now.toISOString(),workspaceVersion:await digest(d),rows:p.rows,conflicts:p.conflicts,versions:p.versions,head:p.head,pointsImpact:p.pointsImpact,proposal:await digest(p.rows)}};
 }
 shape(r,['op','previewId','confirm']);
 check(r.op==='history-apply'&&typeof r.previewId==='string','INVALID_ARGUMENT','历史恢复请求无效');
 check(r.confirm===true,'CONFIRM_REQUIRED','必须明确请求恢复，并在应用内确认');
 const old=reference?.result;
 check(reference?.kind==='history-preview'&&reference.status==='saved'&&reference.id===r.previewId&&old,'REFERENCE_INVALID','恢复预览不存在');
 const at=new Date(old.generatedAt);
 check(+now>=+at&&+now-+at<=15*60000,'REFERENCE_EXPIRED','请重新生成恢复预览');
 check(await digest(d)===old.workspaceVersion,'STALE_VERSION','工作空间已变化，请重新预览');
 const p=await buildHistoryPreview(d,old.request,journal,at);
 // Recheck time at apply, even if the original preview had future blocks.
 for(const row of p.rows){const t=p.next.tasks.find(t=>t.id===row.id);check(t,'UNSAFE_CHANGE','历史任务记录不存在');if(!t.deletedAt&&Object.keys(row.fields).some(k=>schedule.some(v=>v===k)||k==='deletedAt'))for(const b of expandPlanBlocks([t]).filter(x=>x.date&&x.time))check(blockInterval(b)[0]>=+now,'TIME_CONFLICT','预览时间段已过去')}
 if(p.pointsImpact)check(dayKey(now)===dayKey(at),'STALE_PREVIEW','积分统计日期已变化，请重新预览');
 check(p.rows.length&&p.head===old.head&&sameRecord(p.pointsImpact,old.pointsImpact??null)&&sameRecord(p.conflicts,old.conflicts)&&await digest(p.rows)===old.proposal,'STALE_PREVIEW','恢复范围已改变或没有安全变更');
 return {next:p.next,result:{preview_id:r.previewId,affected:p.rows.length,rows:p.rows,conflicts:p.conflicts,pointsImpact:p.pointsImpact},historyRecovery:true};
}
export function confirmationText(op:string,before:WorkspaceBase,after:WorkspaceBase):string{
 const old=taskMap(before),rows:string[]=[];
 const value=(obj:object,key:string):unknown=>Reflect.get(obj,key);
 for(const t of after.tasks){
  const a=old.get(t.id);
  if(!a){const {activity,...record}=t;rows.push('新建：'+t.title+'\n'+JSON.stringify(record,null,2));continue}
  const keys=[...new Set([...Object.keys(a),...Object.keys(t)])].filter(k=>k!=='activity'&&!sameRecord(value(a,k),value(t,k)));
  if(keys.length)rows.push(t.title+'\n'+keys.map(k=>k+': '+JSON.stringify(value(a,k)??null)+' → '+JSON.stringify(value(t,k)??null)).join('\n'));
 }
 const other=Object.keys(after).filter(k=>k!=='tasks'&&!sameRecord(value(before,k),value(after,k)));
 if(other.length)rows.push('其他工作空间字段：\n'+other.map(k=>k+': '+JSON.stringify(value(before,k)??null)+' → '+JSON.stringify(value(after,k)??null)).join('\n'));
 const message='确认本地 CLI 操作 '+op+'？\n\n'+rows.join('\n\n')+'\n\n请核对完整影响范围，取消将不保存。';
 check(message.length<=16000,'CONFIRM_TOO_LARGE','确认内容过长，请拆分操作');
 return message;
}
