import test from 'node:test';
import assert from 'node:assert/strict';
import {createProtocolServer} from './sync-server.mjs';
import {createDurableSQLite} from './durable-sqlite.mjs';
import {bindDurableClient,drainDurable,encodeRecords,decodeRecords} from './durable-client.mjs';
import {createProtocolClient} from './sync-client.mjs';
const space='10000000-0000-4000-8000-000000000001';
const dev=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const rows=['a','b','c'].map(id=>({id,title:id,notes:'',priority:0}));
async function use(fn){
 const server=createProtocolServer(),store=createDurableSQLite();
 try{server.seed(space,[dev(1),dev(2)],rows);const connection=server.connect(space,dev(1)),client=bindDurableClient(store,space,dev(1));await client.receiveBootstrap(connection.bootstrap());await fn({server,store,connection,client})}
 finally{store.destroy();server.destroy()}
}
test('durable pending, accepted receipts, cursor and finished id survive reopen',()=>use(async({store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'offline'});const sent=await client.nextPush();
 store.close();store.reopen();assert.deepEqual(await client.nextPush(),sent);
 const receipt=connection.push(sent);store.close();store.reopen();assert.deepEqual(connection.push(await client.nextPush()),receipt);
 await client.receiveReceipt(receipt);store.close();store.reopen();
 assert.equal((await client.state()).pending.length,1);assert.equal(await client.nextPush(),null);
 await drainDurable(client,connection);store.close();store.reopen();
 assert.equal((await client.state()).cursor,'1');assert.equal((await client.state()).pending.length,0);
 await client.receiveReceipt(receipt);assert.throws(()=>client.queueEdit(op(1),'a',{title:'reuse'}),/already used/);
}));
test('commit failure leaves old confirmed state, queue and cursor untouched',()=>use(async({store,connection,client})=>{
 const before=await client.state();store.failNextCommit();
 assert.throws(()=>client.queueEdit(op(1),'a',{title:'lost'}),/Injected/);assert.deepEqual(await client.state(),before);
 await client.queueEdit(op(1),'a',{title:'kept'});const r=connection.push(await client.nextPush());await client.receiveReceipt(r);
 const waiting=await client.state();store.failNextCommit();
 assert.throws(()=>client.receivePull(connection.pull('0')),/Injected/);
 store.close();store.reopen();assert.deepEqual(await client.state(),waiting);
 await drainDurable(client,connection);assert.equal((await client.state()).confirmed[0].title,'kept');
}));
test('three same-task offline edits preserve causality and stable sent request',()=>use(async({store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'first'});const first=await client.nextPush();
 await client.queueEdit(op(2),'a',{notes:'second'});await client.queueEdit(op(3),'a',{title:'third',priority:3});
 assert.deepEqual(await client.nextPush(),first);assert.equal((await client.state()).drafts.length,2);
 const receipt=connection.push(first);await client.receiveReceipt(receipt);
 store.close();store.reopen();await client.receivePull(connection.pull('0'));
 const second=await client.nextPush();assert.equal(second.operationId,op(2));assert.equal(second.baseRevision,'2');
 store.close();store.reopen();assert.deepEqual(await client.nextPush(),second);
 const final=await drainDurable(client,connection);assert.equal(final.confirmed[0].title,'third');assert.equal(final.confirmed[0].notes,'second');assert.equal(final.confirmed[0].priority,3);assert.equal(final.confirmed[0].revision,'4');assert.deepEqual(final.drafts,[]);
}));
test('intervening remote field merge blocks dependent drafts instead of silently overwriting',()=>use(async({server,store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'first'});await client.queueEdit(op(2),'a',{notes:'local notes'});await client.queueEdit(op(3),'a',{priority:3});
 const remote=server.connect(space,dev(2)),other=createProtocolClient(space,dev(2));other.receiveBootstrap(remote.bootstrap());
 remote.push(other.stage(op(99),'a',{type:'edit',patch:{notes:'remote notes'}}));
 const final=await drainDurable(client,connection);assert.equal(final.confirmed[0].title,'first');assert.equal(final.confirmed[0].notes,'remote notes');
 assert.deepEqual(final.drafts.map(d=>d.blocked),['unsafe-rebase','predecessor-conflict']);
 store.close();store.reopen();assert.deepEqual((await client.state()).drafts,final.drafts);
 assert.equal(await client.nextPush(),null);await client.discardDeferred('a');assert.deepEqual((await client.state()).drafts,[]);
}));
test('conflict, reset fence and deferred intent persist across restart',()=>use(async({server,store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'local'});await client.queueEdit(op(2),'a',{notes:'draft'});
 const remote=server.connect(space,dev(2)),other=createProtocolClient(space,dev(2));other.receiveBootstrap(remote.bootstrap());remote.push(other.stage(op(99),'a',{type:'edit',patch:{title:'remote'}}));
 server.compact(space,0);await client.receivePull(connection.pull('0'));
 store.close();store.reopen();assert.equal((await client.state()).resetRequired,true);
 const final=await drainDurable(client,connection);assert.equal(final.conflicts.length,1);assert.equal(final.drafts[0].blocked,'predecessor-conflict');
 store.close();store.reopen();assert.deepEqual(await client.state(),final);
}));
test('checkpoint manifest detects missing rows; cross-device restore fails closed',()=>use(async({store,client})=>{
 store.transact(space,dev(1),records=>{const bad=new Map(records);bad.delete(JSON.stringify(['confirmed','a']));return {records:bad}});
 assert.throws(()=>client.state(),/Incomplete checkpoint/);
 const isolated=bindDurableClient(store,space,dev(2));assert.equal((await isolated.state()).cursor,null);
}));
test('explicit discard retires deferred operation identities across reopen',()=>use(async({server,store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'local'});await client.queueEdit(op(2),'a',{notes:'discarded'});
 const remote=server.connect(space,dev(2));remote.push({workspaceId:space,deviceId:dev(2),operationId:op(99),entityId:'a',baseRevision:'1',command:{type:'edit',patch:{title:'remote'}}});
 await drainDurable(client,connection);await client.discardDeferred('a');await client.discardConflict(op(1));
 store.close();store.reopen();
 assert.throws(()=>client.queueEdit(op(2),'a',{notes:'new'}),/already used/);
 assert.throws(()=>client.stage(op(2),'a',{type:'delete'}),/already used/);
 await client.queueEdit(op(3),'a',{notes:'new'});await drainDurable(client,connection);
 assert.equal((await client.state()).confirmed[0].notes,'new');
}));
test('batch receipt consumption is all-or-nothing across local commit failures',()=>use(async({store,connection,client})=>{
 await client.queueEdit(op(1),'a',{title:'one'});await client.queueEdit(op(2),'b',{title:'two'});
 const before=await client.state(),batchId=op(90),ids=[op(1),op(2)];
 const reply=connection.pushBatch(batchId,before.pending.map(p=>p.operation));
 const bad=structuredClone(reply);bad.receipts[1].deviceId=dev(2);
 assert.throws(()=>client.receiveBatchReceipt(bad,batchId,ids),/identity/);
 assert.deepEqual(await client.state(),before);
 store.failNextCommit();assert.throws(()=>client.receiveBatchReceipt(reply,batchId,ids),/Injected/);assert.deepEqual(await client.state(),before);
 await client.receiveBatchReceipt(reply,batchId,ids);store.close();store.reopen();
 assert.equal((await client.state()).pending.every(p=>p.receipt?.status==='accepted'),true);
 const page=connection.pull('0',1);assert.equal(page.changes.length,2);
 await client.receivePull(page);assert.equal((await client.state()).pending.length,0);
 await client.receiveBatchReceipt(reply,batchId,ids);
}));
test('persisted batch membership never leaks individual operations after reopen or lost reply',()=>use(async({store,connection,client})=>{
 const batchId=op(90),members=[{operationId:op(1),entityId:'a',command:{type:'edit',patch:{title:'one'}}},{operationId:op(2),entityId:'b',command:{type:'edit',patch:{notes:'two'}}}];
 const batch=await client.stageBatch(batchId,members);assert.equal(await client.nextPush(),null);
 assert.throws(()=>client.queueEdit(batchId,'c',{title:'reuse'}),/already used/);
 store.close();store.reopen();assert.deepEqual(await client.nextBatch(),batch);
 const reply=connection.pushBatch(batchId,batch.operations);
 assert.throws(()=>client.receiveReceipt(reply.receipts[0]),/Batch receipt required/);
 store.close();store.reopen();assert.deepEqual(connection.pushBatch(batchId,(await client.nextBatch()).operations),reply);
 store.failNextCommit();assert.throws(()=>client.receiveBatchReceipt(reply,batchId,[op(1),op(2)]),/Injected/);
 assert.deepEqual(await client.nextBatch(),batch);
 await drainDurable(client,connection,{pageSize:1});assert.equal(await client.nextBatch(),null);assert.equal((await client.state()).pending.length,0);
 store.close();store.reopen();assert.equal((await client.state()).batches[0].receipt.cursor,'2');
}));
test('rejected batch is durable, cannot retry members individually, and discards only explicitly',()=>use(async({server,store,connection,client})=>{
 const batchId=op(90);
 await client.stageBatch(batchId,[{operationId:op(1),entityId:'a',command:{type:'edit',patch:{title:'local'}}},{operationId:op(2),entityId:'b',command:{type:'edit',patch:{title:'local b'}}}]);
 assert.throws(()=>client.queueEdit(op(3),'a',{notes:'dependent'}),/awaiting outcome/);
 const other=server.connect(space,dev(2));other.push({workspaceId:space,deviceId:dev(2),operationId:op(99),entityId:'b',baseRevision:'1',command:{type:'edit',patch:{title:'remote'}}});
 const final=await drainDurable(client,connection);
 assert.equal(final.confirmed.find(r=>r.id==='a').title,'a');assert.equal(final.batches[0].rejection.status,'rejected');
 assert.equal(await client.nextPush(),null);assert.equal(await client.nextBatch(),null);
 store.close();store.reopen();assert.deepEqual(await client.state(),final);
 await client.discardRejectedBatch(batchId);
 assert.equal((await client.state()).pending.length,0);
 assert.throws(()=>client.queueEdit(op(1),'a',{title:'reuse'}),/already used/);
}));
