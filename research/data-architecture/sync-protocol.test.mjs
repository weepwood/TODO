import test from 'node:test';
import assert from 'node:assert/strict';
import {createProtocolServer} from './sync-server.mjs';
import {createProtocolClient,drainClient} from './sync-client.mjs';
const space='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const dev=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const rows=()=>['a','b','c'].map(id=>({id,title:id,notes:'',priority:0}));
const use=fn=>{const s=createProtocolServer();try{s.seed(space,[1,2,3,4].map(dev),rows());return fn(s)}finally{s.destroy()}};
const make=(server,n,w=space)=>{const connection=server.connect(w,dev(n)),client=createProtocolClient(w,dev(n));client.receiveBootstrap(connection.bootstrap());return {connection,client}};
const edit=(client,n,entity,patch)=>client.stage(op(n),entity,{type:'edit',patch});
const converge=(server,clients,w=space)=>{const expected=server.connect(w,dev(1)).bootstrap();for(const {client,connection} of clients){const state=drainClient(client,connection);assert.deepEqual(state.confirmed,expected.rows);assert.equal(state.cursor,expected.cursor);assert.equal(state.pending.length,0)}};
test('offline disjoint fields on same entity merge, same-field changes preserve conflict',()=>use(s=>{
 const a=make(s,1),b=make(s,2),c=make(s,3);
 edit(a.client,1,'a',{title:'new title'});edit(b.client,2,'a',{notes:'offline notes'});edit(c.client,3,'a',{title:'other title'});
 drainClient(a.client,a.connection);drainClient(b.client,b.connection);drainClient(c.client,c.connection);
 converge(s,[a,b,c]);
 const state=c.client.state();assert.equal(state.confirmed[0].title,'new title');assert.equal(state.confirmed[0].notes,'offline notes');
 assert.equal(state.conflicts[0].receipt.reason,'field-conflict');assert.equal(state.conflicts[0].operation.command.patch.title,'other title');
 assert.throws(()=>edit(c.client,4,'a',{title:'retry'}),/Unresolved/);
 c.client.discardConflict(op(3));edit(c.client,4,'a',{title:'resolved'});drainClient(c.client,c.connection);converge(s,[a,b,c]);
}));
test('lost push reply, committed server restart and retry are idempotent',()=>use(s=>{
 const a=make(s,1),b=make(s,2),request=edit(a.client,1,'a',{priority:3});
 const first=a.connection.push(request);assert.equal(first.cursor,'1');
 s.close();s.reopen();
 const duplicate=a.connection.push(request);assert.deepEqual(duplicate,first);
 assert.throws(()=>a.connection.push({...request,command:{type:'edit',patch:{priority:2}}}),/identity conflict/);
 a.client.receiveReceipt(duplicate);assert.equal(a.client.state().pending.length,1);assert.equal(a.client.nextPush(),null);
 a.client.receivePull(a.connection.pull('0'));assert.equal(a.client.state().pending.length,0);
 a.client.receiveReceipt(first);converge(s,[a,b]);assert.equal(b.client.state().confirmed[0].revision,'2');
}));
test('server transaction failure rolls back entity, receipt and cursor together',()=>use(s=>{
 const a=make(s,1),request=edit(a.client,1,'b',{title:'edited'});
 assert.throws(()=>a.connection.push(request,{failBeforeCommit:true}),/Injected/);
 assert.equal(a.connection.bootstrap().cursor,'0');assert.equal(a.connection.bootstrap().rows[1].title,'b');
 const r=a.connection.push(request);assert.equal(r.cursor,'1');a.client.receiveReceipt(r);converge(s,[a]);
}));
test('delete/restore fence rejects old field edits, purge never revives',()=>use(s=>{
 const a=make(s,1),b=make(s,2),c=make(s,3);
 edit(b.client,1,'a',{notes:'offline'});
 a.client.stage(op(2),'a',{type:'delete'});drainClient(a.client,a.connection);
 a.client.stage(op(3),'a',{type:'restore'});drainClient(a.client,a.connection);
 drainClient(b.client,b.connection);assert.equal(b.client.state().conflicts[0].receipt.reason,'lifecycle-conflict');
 a.client.stage(op(4),'a',{type:'delete'});drainClient(a.client,a.connection);
 a.client.stage(op(5),'a',{type:'purge'});drainClient(a.client,a.connection);
 edit(c.client,6,'a',{title:'revive'});drainClient(c.client,c.connection);
 converge(s,[a,b,c]);assert.equal(c.client.state().confirmed[0].lifecycle,'purged');assert.equal(c.client.state().confirmed[0].title,'');
 assert.equal(c.client.state().conflicts[0].receipt.reason,'lifecycle-conflict');
}));
test('expired cursor recovery preserves original pending work and receipts',()=>use(s=>{
 const a=make(s,1),b=make(s,2),c=make(s,3);
 edit(b.client,1,'a',{notes:'offline note'});
 const request=edit(c.client,2,'c',{title:'committed before lost response'});const lost=c.connection.push(request);
 for(let i=0;i<5;i++){drainClient(a.client,a.connection);edit(a.client,10+i,'b',{title:'round '+i});drainClient(a.client,a.connection)}
 s.compact(space,1);
 const reset=b.connection.pull('0');assert.equal(reset.status,'reset-required');assert.equal(b.client.receivePull(reset),'reset-required');
 assert.equal(b.client.state().pending.length,1);assert.throws(()=>edit(b.client,30,'b',{title:'while resetting'}),/Bootstrap recovery/);
 b.client.receiveBootstrap(b.connection.bootstrap());assert.equal(b.client.nextPush().baseRevision,'1');
 drainClient(b.client,b.connection);
 assert.deepEqual(c.connection.push(request),lost);c.client.receiveReceipt(lost);assert.equal(c.client.state().pending.length,1);
 drainClient(c.client,c.connection);converge(s,[a,b,c]);
 assert.equal(c.client.state().confirmed[0].notes,'offline note');
}));
test('out-of-order, gapped, malformed or cross-scope replies cannot partially advance client',()=>use(s=>{
 const a=make(s,1),b=make(s,2);edit(a.client,1,'a',{title:'first'});drainClient(a.client,a.connection);
 edit(a.client,2,'b',{title:'second'});drainClient(a.client,a.connection);
 const first=b.connection.pull('0',1),second=b.connection.pull('1',1),before=b.client.state();
 assert.throws(()=>b.client.receivePull(second),/sequence/);assert.deepEqual(b.client.state(),before);
 assert.throws(()=>b.client.receivePull({...first,workspaceId:other}),/envelope/);assert.deepEqual(b.client.state(),before);
 const both=b.connection.pull('0',2);both.changes[1].row.revision='99';
 assert.throws(()=>b.client.receivePull(both),/revision/);assert.deepEqual(b.client.state(),before);
 b.client.receivePull(first);assert.throws(()=>b.client.receivePull(first),/sequence/);
 b.client.receivePull(second);converge(s,[a,b]);
}));
test('scope and version fence; no-op receipt does not allocate change cursor',()=>use(s=>{
 s.seed(other,[dev(1)],rows());const a=make(s,1),b=make(s,1,other);
 assert.throws(()=>s.connect(space,dev(99)),/Unregistered/);assert.throws(()=>s.connect(space,dev(1),0),/protocol/);
 const request=edit(a.client,1,'a',{title:'a'});
 assert.throws(()=>b.connection.push(request),/scope/);assert.throws(()=>s.connect(space,dev(2)).push(request),/scope/);
 const receipt=a.connection.push(request);assert.equal(receipt.changed,false);assert.equal(receipt.cursor,'0');
 assert.throws(()=>a.client.receiveReceipt({...receipt,deviceId:dev(2)}),/identity/);assert.equal(a.client.state().pending.length,1);
 a.client.receiveReceipt(receipt);assert.equal(a.client.state().pending.length,0);assert.equal(a.connection.pull('0').changes.length,0);
 edit(b.client,1,'a',{title:'other'});drainClient(b.client,b.connection);assert.equal(a.connection.bootstrap().rows[0].title,'a');
}));
test('stale ordering anchors conflict instead of replaying invalid move',()=>use(s=>{
 const a=make(s,1),b=make(s,2);
 a.client.stage(op(1),'a',{type:'move',afterId:'c',beforeId:null});
 b.client.stage(op(2),'c',{type:'move',afterId:'a',beforeId:'b'});
 drainClient(a.client,a.connection);drainClient(b.client,b.connection);converge(s,[a,b]);
 assert.equal(b.client.state().conflicts[0].receipt.reason,'move-conflict');
}));

test('field ABA does not erase conflict evidence; rejected receipt survives restart',()=>use(s=>{
 const a=make(s,1),b=make(s,2),request=edit(b.client,1,'a',{title:'offline title'});
 edit(a.client,2,'a',{title:'changed'});drainClient(a.client,a.connection);
 edit(a.client,3,'a',{title:'a'});drainClient(a.client,a.connection);
 const rejected=b.connection.push(request);assert.equal(rejected.status,'conflict');assert.equal(rejected.reason,'field-conflict');
 s.close();s.reopen();assert.deepEqual(b.connection.push(request),rejected);
 b.client.receiveReceipt(rejected);converge(s,[a,b]);assert.equal(b.client.state().conflicts[0].operation.command.patch.title,'offline title');
}));
test('pull may precede receipt; duplicate and inconsistent receipts never clear unrelated pending work',()=>use(s=>{
 const a=make(s,1),request=edit(a.client,1,'a',{title:'new'});
 const receipt=a.connection.push(request);a.client.receivePull(a.connection.pull('0'));
 assert.equal(a.client.state().pending.length,1);
 assert.throws(()=>a.client.receiveReceipt({...receipt,revision:'99'}),/not represented/);
 assert.equal(a.client.state().pending.length,1);
 assert.throws(()=>a.client.receiveReceipt({...receipt,operationId:op(99)}),/Unknown receipt/);
 a.client.receiveReceipt(receipt);a.client.receiveReceipt(receipt);
 assert.equal(a.client.state().pending.length,0);assert.equal(a.client.state().confirmed[0].title,'new');
}));
test('recovery rejects stale bootstrap and keeps accepted receipt until its committed state is present',()=>use(s=>{
 const a=make(s,1),b=make(s,2),old=b.connection.bootstrap();
 const req=edit(b.client,1,'a',{title:'new'});const receipt=b.connection.push(req);b.client.receiveReceipt(receipt);
 edit(a.client,2,'b',{title:'another'});drainClient(a.client,a.connection);
 s.compact(space,0);const reset=b.connection.pull('0');b.client.receivePull(reset);
 assert.throws(()=>b.client.receiveBootstrap(old),/Stale bootstrap/);assert.equal(b.client.state().pending.length,1);
 const good=b.connection.bootstrap(),bad=structuredClone(good);bad.rows[0].revision='1';
 assert.throws(()=>b.client.receiveBootstrap(bad),/revision|represented/);assert.equal(b.client.state().pending.length,1);
 b.client.receiveBootstrap(good);assert.equal(b.client.state().pending.length,0);converge(s,[a,b]);
}));

test('unconfirmed work on different entities remains separate and same entity is explicitly fenced',()=>use(s=>{
 const a=make(s,1),request=edit(a.client,1,'a',{notes:'first'});edit(a.client,2,'b',{title:'second'});
 assert.throws(()=>edit(a.client,3,'a',{priority:2}),/Unresolved/);
 const reply=a.connection.push(request);a.client.receiveReceipt(reply);
 assert.equal(a.client.state().pending.length,2);assert.equal(a.client.nextPush().operationId,op(2));
 drainClient(a.client,a.connection);assert.equal(a.client.state().confirmed[0].notes,'first');assert.equal(a.client.state().confirmed[1].title,'second');
 assert.equal(a.client.state().pending.length,0);
}));
test('atomic batch commits multiple operations once, retries exact batch after restart',()=>use(s=>{
 const a=make(s,1),one=edit(a.client,1,'a',{title:'one'}),two=edit(a.client,2,'b',{notes:'two'});
 const reply=a.connection.pushBatch(op(90),[one,two]);
 assert.equal(reply.cursor,'2');assert.deepEqual(reply.receipts.map(r=>r.cursor),['1','2']);
 s.close();s.reopen();assert.deepEqual(a.connection.pushBatch(op(90),[one,two]),reply);
 assert.throws(()=>a.connection.pushBatch(op(90),[two,one]),/Batch identity conflict/);
 assert.throws(()=>a.connection.pushBatch(op(91),[one,two]),/already submitted/);
 for(const receipt of reply.receipts)a.client.receiveReceipt(receipt);
 converge(s,[a]);
}));
test('batch conflict or injected failure rolls back prior entity, log and receipts',()=>use(s=>{
 const a=make(s,1),one=edit(a.client,1,'a',{title:'one'}),two=edit(a.client,2,'b',{notes:'two'});
 assert.throws(()=>a.connection.pushBatch(op(90),[one,{...two,baseRevision:'99'}]),/Batch conflict/);
 assert.equal(a.connection.bootstrap().cursor,'0');assert.equal(a.connection.bootstrap().rows[0].title,'a');
 const bad=[one,{...two,baseRevision:'99'}];
 s.close();s.reopen();assert.throws(()=>a.connection.pushBatch(op(90),bad),/Batch conflict/);
 assert.throws(()=>a.connection.push(one),/identity conflict/);
 const fresh=[{...one,operationId:op(3)},{...two,operationId:op(4)}];
 assert.throws(()=>a.connection.pushBatch(op(91),fresh,{failBeforeCommit:true}),/Injected/);
 assert.equal(a.connection.pull('0').changes.length,0);
 const accepted=a.connection.pushBatch(op(91),fresh);assert.equal(accepted.cursor,'2');
}));
test('pull pages and compaction never split a committed batch',()=>use(s=>{
 const a=make(s,1),b=make(s,2),one=edit(a.client,1,'a',{title:'one'}),two=edit(a.client,2,'b',{title:'two'});
 const reply=a.connection.pushBatch(op(90),[one,two]);
 const page=b.connection.pull('0',1);
 assert.equal(page.to,'2');assert.equal(page.changes.length,2);assert.deepEqual(page.changes.map(c=>c.commitEnd),['2','2']);
 const cut={...page,to:'1',changes:page.changes.slice(0,1)},before=b.client.state();
 assert.throws(()=>b.client.receivePull(cut),/Incomplete commit/);assert.deepEqual(b.client.state(),before);
 assert.throws(()=>b.connection.pull('1'),/inside transaction/);
 s.compact(space,1);assert.equal(b.connection.pull('0',1).changes.length,2);
 b.client.receivePull(page);for(const r of reply.receipts)a.client.receiveReceipt(r);converge(s,[a,b]);
 s.compact(space,0);assert.equal(b.connection.pull('0').status,'reset-required');
}));
test('batch and single operation identities cannot collide',()=>use(s=>{
 const a=make(s,1),one=edit(a.client,1,'a',{title:'one'}),two=edit(a.client,2,'b',{title:'two'});
 a.connection.pushBatch(op(90),[one]);
 assert.throws(()=>a.connection.push({...two,operationId:op(90)}),/identity conflict/);
 assert.throws(()=>a.connection.pushBatch(op(1),[two]),/Batch identity conflict/);
}));
test('bounded rank rebalance preserves order and rejects stale workspace baseline',()=>use(s=>{
 const a=make(s,1),b=make(s,2);
 a.client.stage(op(1),'c',{type:'move',afterId:'a',beforeId:'b'});drainClient(a.client,a.connection);
 assert.throws(()=>a.connection.rebalance(op(90),'0'),/Stale rebalance/);
 const before=a.connection.bootstrap(),r=a.connection.rebalance(op(90),before.cursor);
 assert.equal(r.changed,true);assert.deepEqual(a.connection.rebalance(op(90),before.cursor),r);
 assert.deepEqual(a.connection.bootstrap().rows.map(x=>x.id),before.rows.map(x=>x.id));
 converge(s,[a,b]);
}));
