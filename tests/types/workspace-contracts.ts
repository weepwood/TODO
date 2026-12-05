import {initialState,newTask} from '../../src/core/domain.js';
import {canLink,reconcileTaskLinks,quickParse} from '../../src/core/advanced.ts';
import {validFieldValue,validCustomValues,saveFieldDefinition} from '../../src/core/task-custom-fields.ts';
import {changeTaskStatus} from '../../src/core/task-status.ts';
import {templateTask} from '../../src/core/task-workflow.ts';
import {prepareTaskCapture} from '../../src/core/task-defaults.ts';
import type {CustomValueRecord,StatusConfig} from '../../src/core/task-extensions.types.ts';
import type {WorkspaceBase} from '../../src/core/workspace.types.ts';
const workspace:WorkspaceBase=initialState();
const task=newTask('Synthetic');
workspace.tasks.push(task);
const next=reconcileTaskLinks(workspace,{...workspace,tasks:[{...task,parentId:null}]});
const version:2=next.version;
const raw:unknown=['a','b'];
if(validFieldValue('multi',raw)){const choices:string[]=raw;void choices}
const numeric:unknown=3;
if(validFieldValue('number',numeric)){const value:number=numeric;void value}
const record:CustomValueRecord={listId:'inbox',fieldId:'field:x',name:'Numeric',type:'number',value:3};
if(validCustomValues([record],workspace.lists)){void record}
const parsed=quickParse('Example !3');
const priority:0|1|2|3=parsed.priority;
const config:StatusConfig={rows:[{id:'custom:a',name:'A',stage:'todo',color:'#778396'}],defaultId:null};
saveFieldDefinition(workspace,'inbox',{id:'field:x',name:'Numeric',type:'number',options:[],archived:false},[]);
changeTaskStatus(workspace,task.id,'doing',[]);
prepareTaskCapture({text:'Synthetic',list:workspace.lists[0],today:'2026-12-05'});
// @ts-expect-error Relationship traversal only supports these two graph dimensions.
canLink(workspace.tasks,task.id,'other','listId');
// @ts-expect-error Numeric fields cannot store string values.
const wrongValue:CustomValueRecord={...record,value:'3'};
// @ts-expect-error Custom stages cannot complete a task.
const wrongStage:StatusConfig={rows:[{...config.rows[0],stage:'done'}],defaultId:null};
// @ts-expect-error Templates require the validated content fields.
templateTask({task:{title:'x'}},workspace,{listId:'inbox',title:'x'});
// @ts-expect-error The compatibility entrypoint has typed task arrays.
workspace.tasks.push({id:42});
void [version,priority,wrongValue,wrongStage];

import {mergePreview,applyTaskMerge} from '../../src/core/task-merge.ts';
import {scheduleFollowup} from '../../src/core/reminder-followups.ts';
import {validImportRuns} from '../../src/core/import-receipt-validation.ts';
import {saveOrganizationEntity} from '../../src/core/organization.ts';
const preview=mergePreview(workspace,[task.id,'other'],task.id,['notes']);
applyTaskMerge(workspace,preview,'2026-12-05T00:00:00Z');
const receipts:unknown=[];
if(validImportRuns(receipts)){for(const receipt of receipts){const stamp:string=receipt.at;void stamp}}
saveOrganizationEntity(workspace,{kind:'list',entity:{id:'l',name:'List'}});
// @ts-expect-error Content merge cannot transfer schedule fields.
mergePreview(workspace,[task.id,'other'],task.id,['date']);
// @ts-expect-error Follow-up delay is a number, not a string.
scheduleFollowup(workspace,'notice',{minutes:'5',id:'follow',now:0});
// @ts-expect-error Organization entities must use supported collections.
saveOrganizationEntity(workspace,{kind:'task',entity:{id:'x',name:'Task'}});
