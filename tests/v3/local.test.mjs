import test from 'node:test';
import assert from 'node:assert/strict';
import {counter,nextCounter,validateCommand,validateRow,canonical} from '../../src/core/v3/contracts.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {openV3Application} from '../../src/services/v3/application.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'};
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox'};
const task={kind:'task',id:id(2),workspaceId:w,listId:id(1),revision:'1',title:'Task',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const initial={workspaceId:w,cursor:'0',rows:[list,task]};
const ack=(request,cursor,entityRevision)=>({workspaceId:w,deviceId:d,generation:'1',operationId:request.operationId,status:'accepted',cursor,reason:null,entityRevision});
const use=async fn=>{const store=sqliteFixture();try{const repo=createV3Repository(store,scope);await repo.bootstrap(initial);await fn(repo,store)}finally{store.destroy()}};
test('wire validation exact fields, null safety, unicode and bigint boundary',()=>{
 assert.equal(nextCounter(counter('9007199254740992','cursor'),'cursor'),'9007199254740993');
 assert.throws(()=>nextCounter(counter('9223372036854775807','cursor'),'cursor'));
 assert.throws(()=>counter('01','revision'));assert.throws(()=>counter('0','revision'));
 assert.throws(()=>validateCommand({type:'task.edit',id:id(2),baseRevision:'1',patch:{status:'completed'}}));
 assert.throws(()=>validateCommand({type:'task.create',id:id(2),listId:id(1),title:'\ud800',notes:'',priority:0}));
 assert.throws(()=>validateCommand({type:'task.create',id:id(2),listId:id(1),title:'x\0',notes:'',priority:0}));
 assert.throws(()=>validateRow({...task,deletedAt:at},w));assert.throws(()=>canonical({x:undefined}));
});
test('local stage atomicity, persisted optimistic view and immutable causal sequence',()=>use(async(repo,store)=>{
 store.failNext();await assert.rejects(repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at),/injected/);
 assert.deepEqual(await repo.find(id(2)),task);assert.equal((await repo.status()).pending.length,0);
 const first=await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at);
 const second=await repo.execute(op(2),{type:'task.edit',id:id(2),baseRevision:'2',patch:{notes:'later'}},at);
 assert.deepEqual(second.predecessor,{operationId:op(1),entityRevision:'2'});
 store.close();store.reopen();assert.deepEqual(await repo.nextPush(),first);assert.equal((await repo.find(id(2))).notes,'later');
 await repo.receiveReceipt(ack(first,'1','2'));assert.equal(await repo.nextPush(),null);
 const frame={workspaceId:w,from:'0',to:'1',changes:[{...task,title:'changed',revision:'2'}]};
 store.failNext();await assert.rejects(repo.receiveCommit(frame),/injected/);assert.equal((await repo.status()).cursor,'0');
 await repo.receiveCommit(frame);assert.deepEqual(await repo.nextPush(),second);assert.equal((await repo.find(id(2))).notes,'later');
}));
test('accepted receipt without corresponding authority is rejected atomically',()=>use(async repo=>{
 const request=await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at);
 await assert.rejects(repo.receiveReceipt(ack(request,'0','2')),/not represented/);
 assert.deepEqual(await repo.nextPush(),request);
 const malformed={...ack(request,'1','2'),workspaceId:id(99)};
 await assert.rejects(repo.receiveReceipt(malformed),/invalid receipt/);
}));
test('bootstrap cannot silently erase or replace confirmed data at same cursor',()=>use(async repo=>{
 await assert.rejects(repo.bootstrap({...initial,rows:[list]}),/divergent bootstrap/);
 await assert.rejects(repo.bootstrap({...initial,rows:[list,{...task,title:'other',revision:'2'}]}),/divergent bootstrap/);
 assert.deepEqual(await repo.find(id(2)),task);
}));
test('paged list index and query isolate workspaces',()=>use(async(repo,store)=>{
 for(let i=3;i<8;i++)await repo.execute(op(i),{type:'task.create',id:id(i),listId:id(1),title:'item '+i,notes:'',priority:0},at);
 const a=await repo.listTasks(id(1),2),b=await repo.listTasks(id(1),2,a.at(-1).id);
 assert.deepEqual(a.map(r=>r.id),[id(2),id(3)]);assert.deepEqual(b.map(r=>r.id),[id(4),id(5)]);
 const other=createV3Repository(store,{...scope,workspaceId:id(90)});assert.equal(await other.isInitialized(),false);
}));
test('application opens existing workspace offline and notifies only committed changes',()=>use(async(repo,store)=>{
 const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,offline,()=>at);let count=0;app.subscribe(()=>count++);
 await app.execute({type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'offline'}},op(1));
 assert.equal(count,1);assert.equal((await app.find(id(2))).title,'offline');
 store.failNext();await assert.rejects(app.execute({type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'failed'}},op(2)),/injected/);assert.equal(count,1);
 await assert.rejects(app.sync(),/offline/);assert.equal((await app.status()).pending.length,1);
}));

test('missing header fails closed instead of initializing over orphaned operation records',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  await store.transact(canonical([w,d,'1']),'readwrite',tx=>tx.put('identity:'+op(1),'true'));
  await assert.rejects(repo.isInitialized(),/incomplete local workspace/);
  await assert.rejects(repo.bootstrap(initial),/incomplete local workspace/);
 }finally{store.destroy()}
});
