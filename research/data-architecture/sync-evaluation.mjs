// Deterministic reference workload shared by candidate adapters. Synthetic data only.
import assert from 'node:assert/strict';
export function runSyncEvaluation({server,makeClient,drain,space,devices,operationId,rounds=50,seed=1729}){
 let rng=seed>>>0;const rand=n=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return (rng>>>0)%n};
 const clients=devices.map(device=>{
  const connection=server.connect(space,device),client=makeClient(space,device);client.receiveBootstrap(connection.bootstrap());return {client,connection};
 });
 const model=new Map(clients[0].client.state().confirmed.map(row=>[row.id,structuredClone(row)]));
 const metrics={rounds,devices:clients.length,operations:0,accepted:0,conflicts:0,duplicateRetries:0,lostResponses:0,rollbacks:0,compactions:0,serverRestarts:0,convergenceChecks:0};
 for(let r=0;r<rounds;r++){
  const proposals=clients.map(({client,connection},i)=>{
   // Unique values make an accepted command a semantic change.
   const entityId=['a','b','c'][rand(3)],field=['title','notes'][rand(2)],value='round:'+r+'/device:'+i;
   const operation=client.stage(operationId(r*clients.length+i+1),entityId,{type:'edit',patch:{[field]:value}});
   return {client,connection,operation,entityId,field,value};
  });
  for(let i=proposals.length-1;i>0;i--){const j=rand(i+1);[proposals[i],proposals[j]]=[proposals[j],proposals[i]]}
  const seen=new Set();
  for(const p of proposals){
   metrics.operations++;
   const key=JSON.stringify([p.entityId,p.field]),expected=seen.has(key)?'conflict':'accepted';
   if(rand(5)===0){
    assert.throws(()=>p.connection.push(p.operation,{failBeforeCommit:true}),/Injected/);metrics.rollbacks++;
   }
   p.expected=expected;
   let receipt=p.connection.push(p.operation);assert.equal(receipt.status,expected);
   if(expected==='accepted'){seen.add(key);metrics.accepted++;assert.equal(receipt.changed,true);const row=model.get(p.entityId);row[p.field]=p.value;row.revision=String(Number(row.revision)+1)}
   else{metrics.conflicts++;assert.equal(receipt.reason,'field-conflict')}
   if(rand(3)===0){
    metrics.lostResponses++;
    if(rand(2)===0){server.close();server.reopen();metrics.serverRestarts++}
    const retry=p.connection.push(p.operation);assert.deepEqual(retry,receipt);receipt=retry;metrics.duplicateRetries++;
   }
   if(rand(4)===0){const retry=p.connection.push(p.operation);assert.deepEqual(retry,receipt);metrics.duplicateRetries++}
   p.client.receiveReceipt(receipt);
  }
  if(rand(3)===0){server.compact(space,rand(3));metrics.compactions++}
  const authoritative=clients[0].connection.bootstrap();
  // Independent expected-value model, not just replica equality against the implementation.
  assert.deepEqual(authoritative.rows,[...model.values()]);
  for(const p of proposals){
   const state=drain(p.client,p.connection,{pageSize:1});
   assert.deepEqual(state.confirmed,authoritative.rows);assert.equal(state.cursor,authoritative.cursor);assert.equal(state.pending.length,0);
   const conflict=state.conflicts.find(x=>x.operation.operationId===p.operation.operationId);
   assert.equal(Boolean(conflict),p.expected==='conflict');
   if(conflict){assert.deepEqual(conflict.operation,p.operation);p.client.discardConflict(p.operation.operationId)}
   metrics.convergenceChecks++;
  }
  assert.equal(Number(authoritative.cursor),metrics.accepted);
 }
 return metrics;
}
