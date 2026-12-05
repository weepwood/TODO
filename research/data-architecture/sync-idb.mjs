// Browser-only experiment with an isolated synthetic origin. Never opens production storage.
import {initialRanks} from '../../src/core/data/record-order.ts';
import {keys,uuid,id,revision,canonical,checkOperation,planTaskChange,validText,compareRows} from './sync-command.mjs';
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Aborted transaction'));tx.onerror=()=>{}});
const range=space=>IDBKeyRange.bound([space],[space,[]],false,true);
const cmp=compareRows;
export async function openSyncIDB(){
 if(location.origin!=='https://todo-sync-fixture.invalid')throw Error('Synthetic origin required');
 const q=indexedDB.open('todo-synthetic-sync-v1',1);
 q.onupgradeneeded=()=>{
  const db=q.result;db.createObjectStore('spaces',{keyPath:'id'});
  db.createObjectStore('tasks',{keyPath:['space','id']});
  db.createObjectStore('operations',{keyPath:['space','opId']});
 };
 const db=await request(q);
 async function tx(names,mode,fn){
  const t=db.transaction(names,mode),end=done(t);
  // Attach an early rejection observer so abort cannot become unhandled.
  end.catch(()=>{});
  try{const result=await fn(t);await end;return result}catch(e){try{t.abort()}catch{}await end.catch(()=>{});throw e}
 }
 function seed(space,rows){
  uuid('workspace',space);if(!Array.isArray(rows)||rows.length>100000)throw Error('Invalid seed');
  const ranks=initialRanks(rows.length);
  return tx(['spaces','tasks'],'readwrite',async t=>{
   await request(t.objectStore('spaces').add({id:space,nextSeq:1}));
   for(const [i,r] of rows.entries()){
    if(!keys(r,['id','title','notes','priority'])||!validText(r.title)||!validText(r.notes)||!Number.isInteger(r.priority)||r.priority<0||r.priority>3)throw Error('Invalid seed');
    await request(t.objectStore('tasks').add({space,id:id(r.id),title:r.title,notes:r.notes,priority:r.priority,rank:ranks[i],lifecycle:'active',revision:1}));
   }
  });
 }
 const list=space=>{uuid('workspace',space);return tx(['tasks'],'readonly',async t=>(await request(t.objectStore('tasks').getAll(range(space)))).sort(cmp).map(r=>({...r,revision:String(r.revision)})))};
 function applyBatch(ops){
  if(!Array.isArray(ops)||!ops.length||ops.length>100||ops.some(o=>o?.workspaceId!==ops[0]?.workspaceId))throw Error('Invalid batch');
  return tx(['spaces','tasks','operations'],'readwrite',async t=>{
   const receipts=[],tasks=t.objectStore('tasks'),operations=t.objectStore('operations'),spaces=t.objectStore('spaces');
   for(const o of ops){
    checkOperation(o);const space=o.workspaceId,entity=o.entityId,encoded=canonical(o);
    const previous=await request(operations.get([space,o.operationId]));
    if(previous){if(previous.request!==encoded)throw Error('Operation identity conflict');receipts.push(previous.receipt);continue}
    const row=await request(tasks.get([space,entity]));
    if(!row||row.revision!==revision(o.baseRevision))throw Error('Revision conflict');
    const peers=o.command.type==='move'?(await request(tasks.getAll(range(space)))).filter(x=>x.lifecycle==='active'&&x.id!==entity).sort(cmp):[];
    const {next,changed}=planTaskChange(row,o.command,()=>peers);
    if(changed){if(!Number.isSafeInteger(row.revision+1))throw Error('Revision exhaustion');next.revision++;await request(tasks.put(next))}
    const receipt={workspaceId:space,operationId:o.operationId,entityId:entity,revision:String(row.revision+Number(changed)),changed};
    const scope=await request(spaces.get(space));if(!scope||!Number.isSafeInteger(scope.nextSeq+1))throw Error('Sequence exhaustion');
    await request(operations.add({space,opId:o.operationId,seq:scope.nextSeq,request:encoded,receipt,uploaded:false}));
    scope.nextSeq++;await request(spaces.put(scope));receipts.push(receipt);
   }
   return receipts;
  });
 }
 const pending=space=>{uuid('workspace',space);return tx(['operations'],'readonly',async t=>(await request(t.objectStore('operations').getAll(range(space)))).filter(r=>!r.uploaded).sort((a,b)=>a.seq-b.seq).map(r=>({seq:r.seq,request:JSON.parse(r.request),receipt:r.receipt})))};
 function simulateAck(space,opId){
  uuid('workspace',space);uuid('operation',opId);
  return tx(['operations'],'readwrite',async t=>{
   const store=t.objectStore('operations'),row=await request(store.get([space,opId]));
   if(!row)throw Error('Unknown acknowledgement');if(row.uploaded)return;
   const head=(await request(store.getAll(range(space)))).filter(x=>!x.uploaded).sort((a,b)=>a.seq-b.seq)[0];
   if(head?.seq!==row.seq)throw Error('Out-of-order acknowledgement');
   row.uploaded=true;await request(store.put(row));
  });
 }
 return {seed,list,applyBatch,pending,simulateAck,close:()=>db.close()};
}
