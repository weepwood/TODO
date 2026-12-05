import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {splitV2Snapshot,joinV2Snapshot} from '../src/core/data/record-image.ts';
import {parseId,parseRevision,parseCursor} from '../src/core/data/identity-contract.ts';

test('protocol identities preserve legacy entity IDs and bigint precision',()=>{
 assert.equal(parseId('entity','inbox'),'inbox');
 assert.equal(parseId('entity','request:1'),'request:1');
 assert.equal(parseId('operation','inbox'),null);
 assert.equal(parseId('device','12345678-1234-4234-8234-123456789abc'),'12345678-1234-4234-8234-123456789abc');
 assert.equal(parseRevision('9223372036854775807'),'9223372036854775807');
 for(const invalid of ['9223372036854775808','01','-1',1,'1.0','0'])assert.equal(parseRevision(invalid),null);
 assert.equal(parseCursor('0'),'0');
});
test('record image round trip preserves nested fields, ordering, optional values',()=>{
 const state=initialState();
 state.tasks.push({...newTask('二','inbox','2026-12-05','b'),notes:'内容',tags:[],checklist:[{id:'c',text:'check',done:true}],links:[{name:'site',url:'https://example.com'}]},newTask('一','inbox','','a'));
 const raw=JSON.stringify(state),image=splitV2Snapshot(raw);
 assert.equal(image.counts.tasks,2);
 image.rows.reverse(); // transport ordering is irrelevant; persisted ordinal is not.
 assert.deepEqual(JSON.parse(joinV2Snapshot(image)),JSON.parse(raw));
});
test('manifest detects missing trailing record, missing root and tampered identity',()=>{
 const state=initialState();state.tasks.push(newTask('synthetic','inbox','','a'));
 const raw=JSON.stringify(state);
 const missing=splitV2Snapshot(raw);missing.rows=missing.rows.filter(r=>r.kind!=='tasks');
 assert.throws(()=>joinV2Snapshot(missing));
 const root=splitV2Snapshot(raw);delete root.root.theme;assert.throws(()=>joinV2Snapshot(root));
 const tampered=splitV2Snapshot(raw);tampered.rows.find(r=>r.kind==='tasks')!.id='other';assert.throws(()=>joinV2Snapshot(tampered));
});
test('invalid and unsupported snapshots fail closed before conversion',()=>{
 const state=initialState();state.tasks.push(newTask('synthetic','missing','','a'));
 assert.throws(()=>splitV2Snapshot(JSON.stringify(state)));
 assert.throws(()=>splitV2Snapshot(JSON.stringify({...initialState(),version:1})));
 assert.throws(()=>splitV2Snapshot(JSON.stringify({...initialState(),future:true})));
});
test('seeded randomized round trips preserve all legacy task fields',()=>{
 let seed=123456;const rand=(n:number)=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)%n};
 for(let i=0;i<100;i++){
  const s=initialState();s.tags=[{id:'t',name:'Tag'}];
  const count=rand(30)+1;
  for(let j=0;j<count;j++){
   const t=newTask('Task '+j,['inbox','work','personal'][rand(3)],rand(2)?'2026-12-05':'','id:'+j);
   t.priority=([0,1,2,3] as const)[rand(4)];t.tags=rand(2)?['t']:[];t.notes='note '+rand(1000);
   if(j&&rand(2))t.parentId=s.tasks[rand(j)].id;
   s.tasks.push(t);
  }
  const raw=JSON.stringify(s);assert.deepEqual(JSON.parse(joinV2Snapshot(splitV2Snapshot(raw))),JSON.parse(raw));
 }
});
