import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState as legacyInitial,newTask,migrateState} from '../src/core/domain.js';
import {initialState} from '../src/core/workspace-record.ts';
import {validImportRuns} from '../src/core/import-receipt-validation.ts';
import {reconcileTaskLinks} from '../src/core/advanced.ts';
import {applyTaskMerge} from '../src/core/task-merge.ts';

test('typed initial workspace preserves original storage shape and independent collections',()=>{
 assert.equal(legacyInitial,initialState);
 const d=initialState(),other=initialState();
 assert.deepEqual(migrateState(d),d);
 d.tasks.push(newTask('Synthetic'));
 assert.equal(other.tasks.length,0);
 assert.notEqual(d.lists[0].sections,other.lists[0].sections);
});
test('relationship reconciliation preserves unrelated state and rejects new missing references atomically',()=>{
 const a=newTask('A','inbox','','a'),b={...newTask('B','inbox','','b'),parentId:'a',dependsOn:['a']};
 const d={...initialState(),tasks:[a,b],futureExtension:{version:7}};
 const next=reconcileTaskLinks(d,{...d,tasks:[b]});
 assert.deepEqual(next.tasks,[{...b,parentId:null,dependsOn:[]}]);
 assert.equal(next.futureExtension,d.futureExtension);
 assert.equal(reconcileTaskLinks(d,{...d,tasks:[a,{...b,dependsOn:['missing']}]}),d);
});
test('import receipts reject coercible timestamps and malformed entries',()=>{
 const receipt={id:'run',at:'2026-12-05T00:00:00.000Z',entries:[{id:'a',signature:'x'}]};
 assert.equal(validImportRuns([receipt]),true);
 for(const at of [0,1,[],['2026-12-05'],null,{},'invalid']){
  assert.equal(validImportRuns([{...receipt,at}]),false);
 }
 assert.equal(validImportRuns([{...receipt,entries:[null]}]),false);
 assert.equal(validImportRuns([receipt,receipt]),false);
 assert.throws(()=>migrateState({...initialState(),importRuns:[{...receipt,at:0}]}),/导入事务记录无效/);
});
test('incomplete task merge preview cannot write or throw',()=>{
 const d=initialState();
 assert.equal(applyTaskMerge(d,{issues:[]},'2026-12-05T00:00:00Z'),d);
});
