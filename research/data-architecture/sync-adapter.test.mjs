import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createSyncFixture} from './sync-store.mjs';
const bundle=(await build({entryPoints:[fileURLToPath(new URL('./sync-idb.mjs',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'TodoSyntheticSync',platform:'browser',target:'es2022'})).outputFiles[0].text;
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',device='20000000-0000-4000-8000-000000000001';
const operationId=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=(n,id,rev,command,workspaceId=a)=>({workspaceId,deviceId:device,operationId:operationId(n),entityId:id,baseRevision:String(rev),command});
const rows=['a','b','c'].map(id=>({id,title:id,notes:'',priority:0}));
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 test(name+' IndexedDB vs SQLite: command, rollback, retry, ack and reopen parity',{skip:!existsSync(engine.executablePath())},async()=>{
  const browser=await engine.launch({headless:true});const sqlite=createSyncFixture();
  try{
   const context=await browser.newContext({serviceWorkers:'block'});
   await context.route('**/*',route=>route.request().url()==='https://todo-sync-fixture.invalid/'?route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic fixture</title>'}):route.abort());
   const page=await context.newPage();await page.goto('https://todo-sync-fixture.invalid/');
   await page.addScriptTag({content:bundle});await page.evaluate(async()=>{window.fixture=await TodoSyntheticSync.openSyncIDB()});
   const call=(method,...args)=>page.evaluate(({method,args})=>window.fixture[method](...args),{method,args});
   const compare=async()=>{
    for(const scope of [a,b]){
     assert.deepEqual(await call('list',scope),sqlite.list(scope));
     const withoutSeq=xs=>xs.map(({seq,...rest})=>rest);
     assert.deepEqual(withoutSeq(await call('pending',scope)),withoutSeq(sqlite.pending(scope)));
    }
   };
   const apply=async ops=>{assert.deepEqual(await call('applyBatch',ops),sqlite.applyBatch(ops));await compare()};
   const reject=async(ops,pattern)=>{assert.throws(()=>sqlite.applyBatch(ops),pattern);await assert.rejects(call('applyBatch',ops),pattern);await compare()};
   for(const scope of [a,b]){sqlite.seed(scope,rows);await call('seed',scope,rows)}
   const first=op(1,'a',1,{type:'edit',patch:{notes:'updated',priority:1}});
   await apply([first]);await apply([first]);
   await reject([{...first,command:{type:'edit',patch:{title:'collision'}}}],/identity conflict/);
   await reject([op(2,'a',2,{type:'edit',patch:{title:'rollback'}}),op(3,'b',99,{type:'delete'})],/Revision conflict/);
   await apply([op(2,'c',1,{type:'move',afterId:'a',beforeId:'b'})]);
   await apply([op(3,'a',2,{type:'delete'})]);
   await reject([op(4,'a',3,{type:'edit',patch:{title:'stale'}})],/Deleted task/);
   await apply([op(4,'a',3,{type:'restore'}),op(5,'a',4,{type:'delete'}),op(6,'a',5,{type:'purge'})]);
   await reject([op(7,'a',6,{type:'restore'})],/Permanent deletion/);
   await apply([op(1,'a',1,{type:'edit',patch:{title:'different workspace'}},b)]);
   assert.throws(()=>sqlite.simulateAck(a,operationId(2)),/Out-of-order/);
   await assert.rejects(call('simulateAck',a,operationId(2)),/Out-of-order/);
   for(const n of [1,2,3,4,5,6]){sqlite.simulateAck(a,operationId(n));await call('simulateAck',a,operationId(n))}
   await compare();
   sqlite.close();sqlite.reopen();await call('close');await page.reload();await page.addScriptTag({content:bundle});
   await page.evaluate(async()=>{window.fixture=await TodoSyntheticSync.openSyncIDB()});await compare();
   await apply([first]);
   await reject([op(8,'b',1,{type:'edit',patch:{title:'\ud800'}})],/Invalid edit/);
   // Two IndexedDB connections race on the same revision. Only one may commit.
   const contenders=[op(9,'b',1,{type:'edit',patch:{notes:'one'}},b),op(10,'b',1,{type:'edit',patch:{notes:'two'}},b)];
   const race=await page.evaluate(async candidates=>{
    const second=await TodoSyntheticSync.openSyncIDB();
    try{return (await Promise.allSettled([window.fixture.applyBatch([candidates[0]]),second.applyBatch([candidates[1]])])).map(r=>r.status)}finally{second.close()}
   },contenders);
   assert.equal(race.filter(x=>x==='fulfilled').length,1);
   sqlite.applyBatch([contenders[race.indexOf('fulfilled')]]);await compare();
   await call('close');await context.close();
  }finally{sqlite.destroy();await browser.close()}
 });
}
