import type {WorkspaceBase} from './workspace.types.ts';
import type {ActivityMeta,ActivitySource} from './task-activity.types.ts';
import type {WorkflowRule,RunMeta} from './workflow.types.ts';
import {reconcileCustomStatuses} from './task-status.ts';
import {pruneFollowups} from './reminder-followups.ts';
import {id} from './task-record.ts';
import {dayKey} from './civil-date.ts';
import {protectLockedTasks} from './plan-block.ts';
import {recordTaskChanges} from './task-activity.ts';
import {eventRules} from './workflow-rules.ts';
export type WorkspaceEdit=WorkspaceBase|((state:WorkspaceBase)=>WorkspaceBase);
export type EditMeta=ActivityMeta&Pick<RunMeta,'trigger'>;
export interface EditOptions {allowAutomation:boolean;rules:readonly WorkflowRule[]}
export type RawEdit=(value:(state:WorkspaceBase)=>WorkspaceBase,source:ActivitySource,record:false)=>void;
export function applyWorkspaceEdit(d:WorkspaceBase,value:WorkspaceEdit,meta:EditMeta,{allowAutomation,rules}:EditOptions):WorkspaceBase{
   const next=reconcileCustomStatuses(pruneFollowups(protectLockedTasks(d,typeof value==='function'?value(d):value)));
   const recorded=recordTaskChanges(d,next,meta);
   if(!allowAutomation||typeof value!=='function')return recorded;
   const automated=eventRules(d,next,rules,dayKey(new Date(meta.at)),{id:meta.id,at:meta.at,trigger:meta.trigger});
   if(automated===next)return recorded;
   const byId=new Map(recorded.tasks.map(t=>[t.id,t]));
   const result={...automated,tasks:automated.tasks.map(t=>{const r=byId.get(t.id);return r?.activity?{...t,activity:r.activity}:t})};
   return recordTaskChanges(recorded,reconcileCustomStatuses(pruneFollowups(result)),{...meta,id:meta.id+':auto',source:'automation'});
}
export function createWorkspaceEditor(rawEdit:RawEdit,{session,allowAutomation,rules}:EditOptions&{session:string}){
 return (value:WorkspaceEdit,source:ActivitySource='manual',typingSession?:string)=>{
  const meta={id:id(),at:new Date().toISOString(),trigger:'event' as const,source,session:typingSession||session};
  rawEdit(d=>applyWorkspaceEdit(d,value,meta,{allowAutomation,rules}),source,false);
 };
}
