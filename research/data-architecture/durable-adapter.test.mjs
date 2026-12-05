import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createProtocolServer} from './sync-server.mjs';
import {createDurableSQLite} from './durable-sqlite.mjs';
import {bindDurableClient,drainDurable} from './durable-client.mjs';
const bundle=(await build({entryPoints:[fileURLToPath(new URL('./durable-idb.mjs',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'TodoDurable',platform:'browser',target:'es2022'})).outputFiles[0].text;
const space='10000000-0000-4000-8000-000000000001';
const dev=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 test(name+' durable protocol records match SQLite through reload, abort, retry and causal edits',{skip:!existsSync(engine.executablePath())},async()=>{
  const browser=await engine.launch({headless:true}),server=createProtocolServer(),sqlite=createDurableSQLite();
  try{
   server.seed(space,[dev(1),dev(2)],['a','b','c'].map(id=>({id,title:id,notes:'',priority:0})));
   const connection=server.connect(space,dev(1)),remote=server.connect(space,dev(2)),local=bindDurableClient(sqlite,space,dev(1));
   const context=await browser.newContext({serviceWorkers:'block'});
   await context.route('**/*',r=>r.request().url()==='https://todo-sync-fixture.invalid/'?r.fulfill({contentType:'text/html',body:'<!doctype html><title>Durable protocol fixture</title>'}):r.abort());
   const page=await context.newPage();await page.goto('https://todo-sync-fixture.invalid/');
   const init=async()=>{await page.addScriptTag({content:bundle});await page.evaluate(async({space,device})=>{window.store=await TodoDurable.openDurableIDB();window.client=TodoDurable.bindDurableClient(window.store,space,device)},{space,device:dev(1)})};
   await init();
   const call=(method,...args)=>page.evaluate(({method,args})=>window.client[method](...args),{method,args});
   const compare=async()=>assert.deepEqual(await call('state'),await local.state());
   const both=async(method,...args)=>{const expected=await local[method](...args);assert.deepEqual(await call(method,...args),expected);await compare();return expected};
   await both('receiveBootstrap',connection.bootstrap());
   await both('queueEdit',op(1),'a',{title:'first'});const original=await both('nextPush');
   await both('queueEdit',op(2),'a',{notes:'second'});await both('queueEdit',op(3),'a',{priority:2});
   await page.evaluate(()=>window.store.close());await page.reload();await init();sqlite.close();sqlite.reopen();await compare();
   assert.deepEqual(await both('nextPush'),original);
   const accepted=connection.push(original);assert.deepEqual(connection.push(original),accepted);
   await both('receiveReceipt',accepted);
   sqlite.failNextCommit();await page.evaluate(()=>window.store.failNextCommit());
   const changes=connection.pull('0');
   assert.throws(()=>local.receivePull(changes),/Injected/);await assert.rejects(call('receivePull',changes),/Injected/);await compare();
   await both('receivePull',changes);const next=await both('nextPush');assert.equal(next.operationId,op(2));
   // Remote update causes safe first merge but unsafe dependent rebasing.
   remote.push({workspaceId:space,deviceId:dev(2),operationId:op(99),entityId:'a',baseRevision:'2',command:{type:'edit',patch:{priority:1}}});
   const second=connection.push(next);assert.equal(second.status,'accepted');await both('receiveReceipt',second);
   server.compact(space,0);await both('receivePull',connection.pull('1'));
   await page.evaluate(()=>window.store.close());await page.reload();await init();await compare();
   await both('receiveBootstrap',connection.bootstrap());
   const final=await both('state');assert.equal(final.drafts[0].blocked,'unsafe-rebase');assert.equal(final.confirmed[0].notes,'second');assert.equal(final.confirmed[0].priority,1);
   await both('discardDeferred','a');
   // Concurrent connections share the transaction, not a stale cached checkpoint.
   const results=await page.evaluate(async({space,device,ids})=>{
    const second=await TodoDurable.openDurableIDB(),client=TodoDurable.bindDurableClient(second,space,device);
    try{return (await Promise.allSettled([window.client.queueEdit(ids[0],'b',{notes:'one'}),client.queueEdit(ids[1],'c',{notes:'two'})])).map(r=>r.status)}finally{second.close()}
   },{space,device:dev(1),ids:[op(10),op(11)]});
   assert.deepEqual(results,['fulfilled','fulfilled']);
   const browserState=await call('state');assert.equal(browserState.pending.length,2);
   for(const p of browserState.pending)await local.queueEdit(p.operation.operationId,p.operation.entityId,p.operation.command.patch);
   await compare();
   for(;;){
    const operation=await both('nextPush');if(!operation)break;
    await both('receiveReceipt',connection.push(operation));
   }
   await both('receivePull',connection.pull((await local.state()).cursor));
   assert.equal((await local.state()).pending.length,0);
   const batchId=op(50),items=[{operationId:op(51),entityId:'b',command:{type:'edit',patch:{title:'batch b'}}},{operationId:op(52),entityId:'c',command:{type:'edit',patch:{title:'batch c'}}}];
   const batch=await both('stageBatch',batchId,items);assert.equal(await both('nextPush'),null);
   await page.evaluate(()=>window.store.close());await page.reload();await init();await compare();
   assert.deepEqual(await both('nextBatch'),batch);
   const reply=connection.pushBatch(batchId,batch.operations);
   await both('receiveBatchReceipt',reply,batchId,[op(51),op(52)]);
   const group=connection.pull((await local.state()).cursor,1);assert.equal(group.changes.length,2);
   await both('receivePull',group);assert.equal((await local.state()).pending.length,0);
   const rejected=await both('stageBatch',op(60),[{operationId:op(61),entityId:'b',command:{type:'edit',patch:{title:'conflicting'}}}]);
   const row=connection.bootstrap().rows.find(r=>r.id==='b');
   remote.push({workspaceId:space,deviceId:dev(2),operationId:op(100),entityId:'b',baseRevision:row.revision,command:{type:'edit',patch:{title:'remote'}}});
   let rejection;try{connection.pushBatch(rejected.batchId,rejected.operations)}catch(e){rejection=e.batchRejection}
   assert.ok(rejection);await both('receiveBatchRejection',rejection);assert.equal(await both('nextBatch'),null);
   await both('discardRejectedBatch',op(60));await both('receivePull',connection.pull((await local.state()).cursor));assert.equal((await local.state()).pending.length,0);
   await page.evaluate(()=>window.store.close());await context.close();
  }finally{sqlite.destroy();server.destroy();await browser.close()}
 });
}
