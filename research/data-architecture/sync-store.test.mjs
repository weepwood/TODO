import test from 'node:test';
import assert from 'node:assert/strict';
import {createSyncFixture} from './sync-store.mjs';
const space='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',device='20000000-0000-4000-8000-000000000001';
const opId=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=(n,entityId,baseRevision,command,workspaceId=space)=>({workspaceId,deviceId:device,operationId:opId(n),entityId,baseRevision:String(baseRevision),command});
const rows=()=>['a','b','c'].map(id=>({id,title:id,notes:'',priority:0}));
const use=fn=>{const s=createSyncFixture();try{s.seed(space,rows());return fn(s)}finally{s.destroy()}};
test('committed entity and outbox survive reopen; retries preserve original receipt',()=>use(s=>{
 const a=op(1,'a',1,{type:'edit',patch:{notes:'hello',priority:2}});
 const [receipt]=s.applyBatch([a]);assert.equal(receipt.revision,'2');
 s.close();s.reopen();
 assert.equal(s.list(space)[0].notes,'hello');assert.equal(s.pending(space).length,1);
 assert.deepEqual(s.applyBatch([{...a,command:{type:'edit',patch:{priority:2,notes:'hello'}}}]),[receipt]);
 assert.equal(s.pending(space).length,1);
 assert.throws(()=>s.applyBatch([{...a,command:{type:'edit',patch:{notes:'changed'}}}]),/identity conflict/);
 s.simulateAck(space,a.operationId);s.close();s.reopen();
 assert.equal(s.pending(space).length,0);assert.deepEqual(s.applyBatch([a]),[receipt]);
 assert.equal(s.pending(space).length,0);
}));
test('batch failure rolls back task mutations and queued receipts together',()=>use(s=>{
 const before=s.list(space);const a=op(1,'a',1,{type:'edit',patch:{title:'new'}});
 assert.throws(()=>s.applyBatch([a,op(2,'b',99,{type:'delete'})]),/Revision conflict/);
 s.close();s.reopen();assert.deepEqual(s.list(space),before);assert.deepEqual(s.pending(space),[]);
 assert.equal(s.applyBatch([a])[0].revision,'2');
}));
test('soft delete requires explicit restore; purge blocks every future edit or restore',()=>use(s=>{
 s.applyBatch([op(1,'a',1,{type:'delete'})]);
 assert.throws(()=>s.applyBatch([op(2,'a',2,{type:'edit',patch:{title:'stale'}})]),/Deleted task/);
 assert.throws(()=>s.applyBatch([op(3,'a',1,{type:'restore'})]),/Revision conflict/);
 s.applyBatch([op(4,'a',2,{type:'restore'}),op(5,'a',3,{type:'delete'}),op(6,'a',4,{type:'purge'})]);
 const row=s.list(space)[0];assert.equal(row.lifecycle,'purged');assert.equal(row.title,'');assert.equal(row.notes,'');
 for(const command of [{type:'restore'},{type:'edit',patch:{title:'revive'}},{type:'delete'},{type:'purge'}])assert.throws(()=>s.applyBatch([op(7,'a',5,command)]),/Permanent deletion/);
 assert.equal(s.pending(space).length,4);
}));
test('workspace identities isolate equal task and operation ids',()=>use(s=>{
 s.seed(other,rows());
 s.applyBatch([op(1,'a',1,{type:'edit',patch:{title:'space A'}})]);
 s.applyBatch([op(1,'a',1,{type:'edit',patch:{title:'space B'}},other)]);
 assert.equal(s.list(space)[0].title,'space A');assert.equal(s.list(other)[0].title,'space B');
 s.simulateAck(space,opId(1));assert.equal(s.pending(space).length,0);assert.equal(s.pending(other).length,1);
 assert.throws(()=>s.applyBatch([op(2,'a',2,{type:'delete'}),op(3,'a',2,{type:'delete'},other)]),/Invalid batch/);
}));
test('moves affect a single rank and stale anchors are rejected',()=>use(s=>{
 const original=s.list(space);s.applyBatch([op(1,'c',1,{type:'move',afterId:'a',beforeId:'b'})]);
 const next=s.list(space);assert.deepEqual(next.map(x=>x.id),['a','c','b']);
 for(const id of ['a','b'])assert.deepEqual(next.find(x=>x.id===id),original.find(x=>x.id===id));
 assert.throws(()=>s.applyBatch([op(2,'a',1,{type:'move',afterId:'b',beforeId:'c'})]),/Stale move anchors/);
 assert.throws(()=>s.applyBatch([op(3,'c',2,{type:'move',afterId:'c',beforeId:'b'})]),/Stale move anchors/);
}));
test('acknowledgement simulation cannot skip earlier pending operations',()=>use(s=>{
 s.applyBatch([op(1,'a',1,{type:'delete'}),op(2,'b',1,{type:'delete'})]);
 assert.throws(()=>s.simulateAck(space,opId(2)),/Out-of-order/);
 assert.throws(()=>s.simulateAck(space,opId(99)),/Unknown/);
 s.simulateAck(space,opId(1));s.simulateAck(space,opId(1));s.simulateAck(space,opId(2));assert.deepEqual(s.pending(space),[]);
}));
test('no-op receipt is durable without incrementing revision; invalid values fail closed',()=>use(s=>{
 const a=op(1,'a',1,{type:'edit',patch:{title:'a'}});const [r]=s.applyBatch([a]);assert.equal(r.changed,false);assert.equal(r.revision,'1');
 assert.equal(s.pending(space).length,1);
 for(const bad of [op(2,'a',1,{type:'edit',patch:{priority:4}}),op(2,'a',1,{type:'edit',patch:{lifecycle:'active'}}),op(2,'a','9007199254740992',{type:'delete'}),{...op(2,'a',1,{type:'delete'}),workspaceId:space.toUpperCase().replace('1000','A000')}])assert.throws(()=>s.applyBatch([bad]));
 assert.equal(s.pending(space).length,1);
}));
