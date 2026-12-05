import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState} from '../src/core/domain.js';
import {workspaceAssets,taskFieldKinds} from '../src/core/data/asset-catalog.ts';
import {inspectWorkspace} from '../src/core/data/preflight.ts';

test('V2 inventory covers factory fields and preflight leaves input unchanged',()=>{
 const state=initialState();const task=newTask('synthetic','inbox','2026-12-05','task-a');state.tasks.push(task);
 assert.ok(Object.keys(state).every(key=>Object.hasOwn(workspaceAssets,key)));
 assert.ok(Object.keys(task).every(key=>Object.hasOwn(taskFieldKinds,key)));
 const before=JSON.stringify(state);const r=inspectWorkspace(state);
 assert.equal(r.passesPreflight,true);assert.equal(r.counts.tasks,1);assert.equal(JSON.stringify(state),before);
 assert.equal(migrateState(state).tasks[0].id,task.id);
});
test('preflight flags references legacy migration would silently normalize',()=>{
 const state=initialState();state.tasks.push({...newTask('synthetic','missing','','task-a'),parentId:'missing-parent',tags:['missing-tag'],dependsOn:['missing-dep']});
 const before=JSON.stringify(state);const r=inspectWorkspace(state);
 assert.equal(r.passesPreflight,false);assert.equal(r.issues.filter(x=>x.code==='missing-reference').length,4);
 assert.equal(JSON.stringify(state),before);
 const migrated=migrateState(state);assert.equal(migrated.tasks[0].listId,'inbox');assert.equal(migrated.tasks[0].parentId,null);
});
test('preflight rejects duplicate IDs, cross-list section and cycles',()=>{
 const state=initialState();state.lists[1].sections=[{id:'section-x',name:'synthetic'}];
 state.tasks.push({...newTask('a','inbox','','a'),sectionId:'section-x',parentId:'b',dependsOn:['b','b']},
 {...newTask('b','inbox','','b'),parentId:'a',dependsOn:['a']},newTask('duplicate','inbox','','a'));
 const codes=inspectWorkspace(state).issues.map(x=>x.code);
 for(const code of ['duplicate-id','missing-reference','duplicate-reference','cycle'] as const)assert.ok(codes.includes(code));
});
test('unknown extensions are reviewed without leaking field names or values',()=>{
 const state={...initialState(),secretFutureField:'private sample',tasks:[{...newTask('synthetic','inbox','','a'),futureTaskField:'sensitive sample'}]};
 const r=inspectWorkspace(state);assert.equal(r.passesPreflight,false);assert.equal(r.issues.filter(x=>x.code==='unknown-field').length,2);
 assert.doesNotMatch(JSON.stringify(r),/secretFutureField|futureTaskField|private sample|sensitive sample/);
});
test('malformed collections fail closed without throwing',()=>{
 assert.equal(inspectWorkspace(null).passesPreflight,false);
 assert.equal(inspectWorkspace({...initialState(),tasks:[null,42,{id:''}],lists:null}).passesPreflight,false);
});

test('legacy validator remains authoritative for scalar and business constraints',()=>{
 const state=initialState();const task=newTask('synthetic','inbox','','a');state.tasks.push(task);
 const invalid={...state,tasks:[{...task,priority:99}]};
 const r=inspectWorkspace(invalid);
 assert.equal(r.passesPreflight,false);assert.ok(r.issues.some(x=>x.code==='legacy-validation'));
});
test('diagnostic indices refer to original arrays even when earlier rows are malformed',()=>{
 const state=initialState();const r=inspectWorkspace({...state,tasks:[null,{...newTask('synthetic','missing','','a')}]});
 assert.ok(r.issues.some(x=>x.path==='tasks[1].listId'&&x.code==='missing-reference'));
});
