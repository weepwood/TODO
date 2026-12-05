import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {initialState} from '../../src/core/domain.js';
import {createDomainStore} from './domain-store.mjs';
import {createDurableSQLite} from './durable-sqlite.mjs';
import {bindDomainClient,drainDomain} from './domain-client.mjs';
process.env.TZ='UTC';
const space='10000000-0000-4000-8000-000000000001';
const dev=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(id)=>({type:'createTask',taskId:id,title:id,listId:'inbox',sectionId:null,tags:[],date:'2026-12-05',repeat:'daily',interval:1,points:5});
const at='2026-12-05T12:00:00.000Z';
test('persistent V2 client preserves whole domain transaction and stale intent through reopen',async()=>{
 const server=createDomainStore({now:()=>at}),store=createDurableSQLite();
 try{
  server.seed(space,[dev(1),dev(2)],initialState());
  const a=server.connect(space,dev(1)),b=server.connect(space,dev(2)),local=bindDomainClient(store,space,dev(1));
  await local.bootstrap(a.bootstrap());const q=await local.stage(op(1),[create('a'),{type:'complete',taskId:'a'}]);
  const receipt=a.push(q);store.close();store.reopen();assert.deepEqual(await local.nextPush(),q);
  await local.receiveReceipt(a.push(q));assert.deepEqual(a.push(q),receipt);
  const frame=a.pull('0').frames[0],before=await local.state();
  store.failNextCommit();await assert.rejects(local.receiveFrame(frame),/Injected/);assert.deepEqual(await local.state(),before);
  const bad=structuredClone(frame);bad.delta.put.pop();await assert.rejects(local.receiveFrame(bad),/Incomplete/);assert.deepEqual(await local.state(),before);
  await local.receiveFrame(frame);assert.deepEqual((await local.state()).state,a.bootstrap().state);
  await local.stage(op(2),[create('offline')]);
  b.push({workspaceId:space,deviceId:dev(2),operationId:op(99),baseCursor:'1',commands:[create('remote')]});
  server.compact(space,0);
  const result=await drainDomain(local,a);assert.equal(result.pending.blocked,'expired-baseline');assert.equal(result.pending.request.commands[0].taskId,'offline');assert.equal(result.cursor,'2');
  store.close();store.reopen();assert.deepEqual(await local.state(),result);
  await local.discardConflict();await local.stage(op(3),[create('offline')]);
  assert.deepEqual((await drainDomain(local,a)).state,a.bootstrap().state);
 }finally{store.destroy();server.destroy()}
});
const bundle=(await build({entryPoints:[fileURLToPath(new URL('./domain-idb.mjs',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'TodoV2Domain',platform:'browser',target:'es2022',define:{'import.meta.env':'{}'}})).outputFiles[0].text;
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 test(name+' full V2 create/complete transaction matches persistent SQLite after reload and abort',{skip:!existsSync(engine.executablePath())},async()=>{
  const browser=await engine.launch({headless:true}),server=createDomainStore({now:()=>at}),store=createDurableSQLite();
  try{
   server.seed(space,[dev(1),dev(2)],initialState());const a=server.connect(space,dev(1)),local=bindDomainClient(store,space,dev(1));
   const context=await browser.newContext({serviceWorkers:'block'});
   await context.route('**/*',r=>r.request().url()==='https://todo-sync-fixture.invalid/'?r.fulfill({contentType:'text/html',body:'<!doctype html><title>V2 fixture</title>'}):r.abort());
   const page=await context.newPage();await page.goto('https://todo-sync-fixture.invalid/');
   const init=async()=>{await page.addScriptTag({content:bundle});await page.evaluate(async({space,device})=>{window.store=await TodoV2Domain.openDurableIDB();window.client=TodoV2Domain.bindDomainClient(window.store,space,device)},{space,device:dev(1)})};
   await init();const call=(method,...args)=>page.evaluate(({method,args})=>window.client[method](...args),{method,args});
   const both=async(method,...args)=>{const expected=await local[method](...args);assert.deepEqual(await call(method,...args),expected);assert.deepEqual(await call('state'),await local.state());return expected};
   await both('bootstrap',a.bootstrap());const q=await both('stage',op(1),[create('a'),{type:'complete',taskId:'a'}]);
   const receipt=a.push(q);
   await page.evaluate(()=>window.store.close());await page.reload();await init();store.close();store.reopen();
   assert.deepEqual(await both('nextPush'),q);await both('receiveReceipt',a.push(q));assert.deepEqual(a.push(q),receipt);
   const frame=a.pull('0').frames[0];store.failNextCommit();await page.evaluate(()=>window.store.failNextCommit());
   await assert.rejects(local.receiveFrame(frame),/Injected/);await assert.rejects(call('receiveFrame',frame),/Injected/);
   assert.deepEqual(await call('state'),await local.state());await both('receiveFrame',frame);
   const final=await both('state');assert.equal(final.state.tasks.length,2);assert.equal(final.pending,null);
   await page.evaluate(()=>window.store.close());await context.close();
  }finally{store.destroy();server.destroy();await browser.close()}
 });
}
