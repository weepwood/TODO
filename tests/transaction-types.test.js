import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {applyWorkspaceEdit} from '../src/core/workspace-edit.ts';
import {historyReducer} from '../src/core/workspace-history.ts';
import {createWorkspacePersister} from '../src/components/useWorkspaceMutations.ts';
import {validRun} from '../src/core/workflow-rules.ts';
import {validActivity} from '../src/core/task-activity.ts';
const at='2026-12-05T10:00:00.000Z',meta={id:'edit',at,source:'manual',session:'synthetic',trigger:'event'};
test('typed transaction preserves locked scheduling and excludes note content from activity',()=>{
 const task={...newTask('Synthetic','inbox','2026-12-05','task'),planLocked:true,planMinutes:30,time:'09:00'};
 const d={...initialState(),tasks:[task]};
 const rule={id:'r',name:'Change',list:'all',condition:'any',action:'tomorrow',enabled:true,trigger:'changed'};
 const next=applyWorkspaceEdit(d,s=>({...s,tasks:[{...task,date:'2026-12-06',notes:'PRIVATE_SYNTHETIC_NOTE',title:'Updated'}]}),meta,{allowAutomation:true,rules:[rule]});
 assert.equal(next.tasks[0].date,task.date);assert.equal(next.tasks[0].title,'Updated');
 assert.equal(next.tasks[0].notes,'PRIVATE_SYNTHETIC_NOTE');
 assert(validActivity(next.tasks[0].activity));assert(!JSON.stringify(next.tasks[0].activity).includes('PRIVATE_SYNTHETIC_NOTE'));
 assert.equal(next.workflowRuns,undefined);
 const undo=historyReducer({data:next,past:[d],future:[]},{type:'undo',meta:{...meta,id:'undo',source:'undo'}});
 assert.equal(undo.data.tasks[0].title,task.title);assert(undo.data.tasks[0].activity.some(e=>e.source==='undo'));
});
test('CLI receipt staging precedes subsequent workspace snapshots; rejected stage retains previous draft',()=>{
 const d=initialState(),next={...d,theme:'dark'},receipt={data:d,result:{id:'request',status:'saved',result:{}}};
 const calls=[],draft={current:{current:next,staged:null}},errors=[];
 const storage={stageCliWorkspace:(data,result)=>calls.push(['receipt',data,result]),stageWorkspace:data=>calls.push(['snapshot',data])};
 assert.equal(createWorkspacePersister(storage,next,false,draft,e=>errors.push(e),receipt)(),true);
 assert.deepEqual(calls,[['receipt',d,receipt.result],['snapshot',next]]);
 assert.equal(draft.current.staged,next);
 const failed={...next,theme:'light'};
 assert.equal(createWorkspacePersister({...storage,stageCliWorkspace(){throw Error('revoked')}},failed,false,draft,e=>errors.push(e),receipt)(),false);
 assert.equal(draft.current.staged,next);assert.equal(calls.length,2);assert.match(errors.at(-1),/保存失败/);
});
test('malformed workflow undo markers and array patches cannot qualify as typed run records',()=>{
 const run={id:'r',at,trigger:'event',changes:[{id:'task',title:'Synthetic',before:{priority:0},after:{priority:3}}]};
 assert.equal(validRun(run),true);assert.equal(validRun({...run,undone:false}),true);
 for(const undone of ['false',0,{},null])assert.equal(validRun({...run,undone}),false);
 assert.equal(validRun({...run,changes:[{...run.changes[0],before:[],after:[]}]}),false);
});
