import test from 'node:test';
import assert from 'node:assert/strict';
import {createProtocolServer} from './sync-server.mjs';
import {createProtocolClient,drainClient} from './sync-client.mjs';
import {runSyncEvaluation} from './sync-evaluation.mjs';
test('four-device seeded offline workload converges through retry, rollback and compaction',()=>{
 const server=createProtocolServer();
 const space='10000000-0000-4000-8000-000000000001';
 const devices=[1,2,3,4].map(n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0'));
 try{
  server.seed(space,devices,['a','b','c'].map(id=>({id,title:id,notes:'',priority:0})));
  const result=runSyncEvaluation({server,makeClient:createProtocolClient,drain:drainClient,space,devices,operationId:n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0')});
  assert.equal(result.operations,200);assert.equal(result.accepted+result.conflicts,200);
  for(const k of ['conflicts','duplicateRetries','lostResponses','rollbacks','compactions','serverRestarts'])assert.ok(result[k]>0,k);
  console.log('SYNC_EVALUATION',JSON.stringify(result));
 }finally{server.destroy()}
});
