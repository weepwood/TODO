import {initialState} from '../../src/core/domain.js';
import {newTask} from '../../src/core/task-record.ts';
import {applyWorkspaceEdit,createWorkspaceEditor} from '../../src/core/workspace-edit.ts';
import {historyReducer} from '../../src/core/workspace-history.ts';
import {previewRules,validRule,validRun} from '../../src/core/workflow-rules.ts';
import {validActivity,recordTaskChanges} from '../../src/core/task-activity.ts';
import {previewBulkProperties} from '../../src/core/professional-workflow.ts';
import type {WorkflowRule,RulePatch} from '../../src/core/workflow.types.ts';
import type {TaskActivity} from '../../src/core/task-activity.types.ts';
const d=initialState(),t=newTask('Synthetic');
d.tasks.push(t);
const rule:WorkflowRule={id:'r',name:'R',list:'all',action:'high',condition:'any',enabled:true,trigger:'changed'};
const options={allowAutomation:true,rules:[rule]};
const meta={id:'edit',at:'2026-12-05T10:00:00Z',source:'manual' as const,trigger:'event' as const};
const result=applyWorkspaceEdit(d,s=>({...s,tasks:s.tasks.map(t=>({...t,title:'Edited'}))}),meta,options);
const state={data:result,past:[d],future:[]};
historyReducer(state,{type:'undo',meta});
historyReducer(state,{type:'cli',expected:result,next:d,result:{id:'request',status:'saved',result:{}}});
createWorkspaceEditor((fn,source,record)=>{const next=fn(d);const flag:false=record;void [next,source,flag]}, {...options,session:'session'});
const raw:unknown=[];
if(validActivity(raw)){const entries:TaskActivity[]=raw;void entries}
if(validRule(rule))previewRules(d,[rule],'2026-12-05');
if(validRun(raw)){const version:string=raw.id;void version}
recordTaskChanges(d,result,meta);
previewBulkProperties(d,[t.id],{priority:2});
// @ts-expect-error Automation can only modify allowed fields.
const unsafePatch:RulePatch={notes:'unexpected'};
// @ts-expect-error A time-triggered rule must have a time.
const invalidTimeRule:WorkflowRule={...rule,trigger:'time'};
// @ts-expect-error Task history requires explicit attribution metadata on undo.
historyReducer(state,{type:'undo'});
// @ts-expect-error CLI cancellation must have a structured failure result.
historyReducer(state,{type:'cli',expected:d,next:d,result:{id:'x',status:'cancelled',result:{}}});
// @ts-expect-error A workspace reducer cannot return a partial task.
applyWorkspaceEdit(d,s=>({...s,tasks:[{id:'bad'}]}),meta,options);
// @ts-expect-error Bulk editing cannot alter lifecycle directly.
previewBulkProperties(d,[t.id],{status:'completed'});
void [unsafePatch,invalidTimeRule];
