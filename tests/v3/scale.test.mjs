import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {createV3Repository} from '../../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
for(const count of [10000,50000,100000])test('V3 SQLite '+count+' task bootstrap, paged query and bounded edit',async()=>{
 const store=sqliteFixture();const metrics={get:0,put:0,scan:0,remove:0};
 const instrument={transact:(scope,mode,fn)=>store.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...args)=>{metrics[k]++;return f(...args)}]))))};
 try{
  const repo=createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'});
  const rows=[{kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null}];
  for(let i=1;i<=count;i++)rows.push({kind:'task',id:id(i),workspaceId:w,listId:id(0),revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});
  let t=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows});const bootstrapMs=performance.now()-t;
  const start=Object.fromEntries(Object.keys(metrics).map(k=>[k,metrics[k]]));
  t=performance.now();await repo.execute('40000000-0000-4000-8000-000000000001',{type:'task.edit',id:id(count),baseRevision:'1',patch:{title:'Edited'}},at);const editMs=performance.now()-t;
  const delta=Object.fromEntries(Object.keys(metrics).map(k=>[k,metrics[k]-start[k]]));
  assert.equal(delta.scan,0);assert.ok(delta.get<=10&&delta.put<=10);
  t=performance.now();const page=await repo.listTasks(id(0),100,id(count-100));const pageMs=performance.now()-t;
  assert.equal(page.length,100);assert.equal(page.at(-1).title,'Edited');assert.equal((await repo.find(id(count))).title,'Edited');
  console.log('V3_SCALE '+JSON.stringify({count,bootstrapMs:+bootstrapMs.toFixed(2),editMs:+editMs.toFixed(2),pageMs:+pageMs.toFixed(2),recordOperations:delta}));
 }finally{store.destroy()}
});
