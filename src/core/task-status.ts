import type {CustomStatusRow,StatusConfig,CustomStageBinding,PendingStage} from './task-extensions.types.ts';
import type {TaskRecord} from './task-record.ts';
import type {TaskList} from './workspace.types.ts';
type StatusWorkspace={tasks:TaskRecord[];lists:TaskList[]};
import {isolatedQaEnabled} from './isolated-qa.ts';
// Custom columns refine pending stages; the existing completion contract remains authoritative.
export const taskStatusQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_TASK_STATUS_QA,['4178','4339','4340','4341','4342','4343','4344']);
const colors=['#778396','#6784da','#9279bb','#c18f48','#47a58d','#c46f78'];
export const STATUS_COLORS=colors;
const key=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=100;
const customKey=(s:unknown):s is string=>key(s)&&s.startsWith('custom:');
export function validStatusConfig(value:unknown):value is StatusConfig|undefined{
 if(value===undefined)return true;
 if(!value||typeof value!=='object')return false;const c=value as Record<string,unknown>;
 return Object.keys(c).length===2&&Array.isArray(c.rows)&&c.rows.length<=12&&new Set(c.rows.map(r=>r?.id)).size===c.rows.length&&new Set(c.rows.map(r=>typeof r?.name==='string'?r.name.trim():null)).size===c.rows.length&&c.rows.every(r=>r&&Object.keys(r).length===4&&customKey(r.id)&&typeof r.name==='string'&&r.name.trim()===r.name&&r.name.length>0&&r.name.length<=30&&!['待处理','进行中','已完成','完成'].includes(r.name)&&colors.includes(r.color)&&['todo','doing'].includes(r.stage))&&(c.defaultId===null||c.rows.some(r=>r.id===c.defaultId&&r.stage==='todo'));
}
export const hasCustomStatuses=(s:{lists?:readonly ({statusConfig?:unknown}|null)[];tasks?:readonly ({customStage?:unknown}|null)[];templates?:readonly ({task?:{customStage?:unknown}|null}|null)[]}|null|undefined):boolean=>!!(s?.lists?.some(l=>l?.statusConfig!==undefined)||s?.tasks?.some(t=>t?.customStage!==undefined)||s?.templates?.some(t=>t?.task?.customStage!==undefined));
export function validCustomStage(t:Pick<TaskRecord,'customStage'|'listId'|'status'|'stage'>,list:TaskList|null|undefined):boolean{
 const b=t.customStage;if(b===undefined)return true;
 if(!b||Object.keys(b).length!==2||b.listId!==t.listId||!customKey(b.id))return false;
 const r=list?.statusConfig?.rows.find(r=>r.id===b.id);
 return !!r&&(t.status!=='pending'||t.stage===r.stage);
}
export function statusOptions(list:TaskList|null|undefined):(Omit<CustomStatusRow,'color'>&{color?:string})[]{
 const c=list?.statusConfig,rows=c?.rows||[],def=rows.find(r=>r.id===c?.defaultId);
 return [def||{id:'todo',name:'待处理',stage:'todo'},{id:'doing',name:'进行中',stage:'doing'},...rows.filter(r=>r!==def)];
}
export function effectiveStatus(t:TaskRecord,list:TaskList|null|undefined){
 const options=statusOptions(list);
 if(t.status!=='pending')return null;
 const custom=validCustomStage(t,list)&&options.find(r=>r.id===t.customStage?.id);
 return custom||options.find(r=>r.id===(t.stage==='doing'?'doing':list?.statusConfig?.defaultId||'todo'))||options[0];
}
export function statusPatch(t:TaskRecord|null|undefined,list:TaskList|null|undefined,value:string):{stage:PendingStage;customStage:CustomStageBinding|undefined}|null{
 const r=statusOptions(list).find(r=>r.id===value);
 if(!r||!t||t.status!=='pending'||t.deletedAt||list?.id!==t.listId)return null;
 return {stage:r.stage,customStage:customKey(r.id)?{listId:list.id,id:r.id}:undefined};
}
export function changeTaskStatus<W extends StatusWorkspace>(s:W,id:string,value:string,expected:unknown):W{
 const t=s.tasks.find(t=>t.id===id),list=s.lists.find(l=>l.id===t?.listId);
 if(!t||JSON.stringify([t.listId,t.stage,t.customStage??null,list?.statusConfig??null])!==JSON.stringify(expected))return s;
 const patch=statusPatch(t,list,value);if(!patch||t.stage===patch.stage&&JSON.stringify(t.customStage??null)===JSON.stringify(patch.customStage??null))return s;
 const next={...t,...patch};if(next.customStage===undefined)delete next.customStage;
 return {...s,tasks:s.tasks.map(t=>t.id===id?next:t)};
}
export const statusSnapshot=(t:TaskRecord,list:TaskList|null|undefined)=>[t.listId,t.stage,t.customStage??null,list?.statusConfig??null];
// Normalize invalidated bindings from legacy moves, rules and list deletion; never match by label.
export function reconcileCustomStatuses<W extends StatusWorkspace>(s:W):W{
 if(!Array.isArray(s?.tasks)||!s.tasks.some(t=>t.customStage!==undefined))return s;
 const lists=new Map((s.lists||[]).map(l=>[l.id,l]));let changed=false;
 const tasks=s.tasks.map(t=>{if(validCustomStage(t,lists.get(t.listId)))return t;const next={...t};delete next.customStage;changed=true;return next});
 return changed?{...s,tasks}:s;
}
export function saveStatusConfig<W extends StatusWorkspace>(s:W,listId:string,config:unknown,expected:unknown):W{
 const list=s.lists.find(l=>l.id===listId);
 if(!list||!validStatusConfig(config)||JSON.stringify(list.statusConfig??null)!==JSON.stringify(expected??null))return s;
 const next={...list};if(config===undefined)delete next.statusConfig;else next.statusConfig=config;
 return reconcileCustomStatuses({...s,lists:s.lists.map(l=>l===list?next:l)});
}
