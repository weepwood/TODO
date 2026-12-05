// Synthetic server fixture. Own temporary SQLite file; no network, real authentication or production data.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initialRanks} from '../../src/core/data/record-order.ts';
import {keys,uuid,id,revision,canonical,checkOperation,planTaskChange,validText,compareRows} from './sync-command.mjs';
import {VERSION,cursor,envelope} from './sync-protocol.mjs';
const schema=`
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,head INTEGER NOT NULL DEFAULT 0,floor INTEGER NOT NULL DEFAULT 0,CHECK(floor>=0 AND head>=floor AND head<=9007199254740991)) STRICT;
 CREATE TABLE IF NOT EXISTS devices(space TEXT NOT NULL REFERENCES spaces(id),id TEXT NOT NULL,PRIMARY KEY(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS entities(space TEXT NOT NULL REFERENCES spaces(id),id TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),stamps TEXT NOT NULL CHECK(json_valid(stamps)),PRIMARY KEY(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS receipts(space TEXT NOT NULL,op TEXT NOT NULL,device TEXT NOT NULL,request TEXT NOT NULL CHECK(json_valid(request)),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,op),FOREIGN KEY(space,device) REFERENCES devices(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS batches(space TEXT NOT NULL,batch TEXT NOT NULL,device TEXT NOT NULL,request TEXT NOT NULL CHECK(json_valid(request)),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,batch),FOREIGN KEY(space,device) REFERENCES devices(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS rejected_members(space TEXT NOT NULL REFERENCES spaces(id),op TEXT NOT NULL,PRIMARY KEY(space,op)) STRICT;
 CREATE TABLE IF NOT EXISTS changes(space TEXT NOT NULL REFERENCES spaces(id),seq INTEGER NOT NULL,end_seq INTEGER NOT NULL CHECK(end_seq>=seq),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,seq)) STRICT;
`;
const fields=['title','notes','priority','rank','lifecycle'];
const domainErrors=new Map([['Permanent deletion','lifecycle-conflict'],['Deleted task','lifecycle-conflict'],['Not active','lifecycle-conflict'],['Not deleted','lifecycle-conflict'],['Stale move anchors','move-conflict'],['Invalid rank bounds','move-conflict'],['Rank exhaustion','rank-exhausted']]);
export function createProtocolServer(){
 const dir=mkdtempSync(join(tmpdir(),'todo-protocol-server-')),path=join(dir,'server.sqlite');
 let db;
 const reopen=()=>{if(db)throw Error('Already open');db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');db.exec(schema)};
 const close=()=>{if(db){db.close();db=null}};
 const destroy=()=>{close();rmSync(dir,{recursive:true,force:true})};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const meta=space=>{const m=db.prepare('SELECT head,floor FROM spaces WHERE id=?').get(space);if(!m)throw Error('Unknown workspace');return m};
 const all=space=>db.prepare('SELECT body FROM entities WHERE space=?').all(space).map(r=>JSON.parse(r.body)).sort(compareRows);
 const get=(space,entity)=>{const r=db.prepare('SELECT body,stamps FROM entities WHERE space=? AND id=?').get(space,entity);if(!r)throw Error('Unknown entity');return {row:JSON.parse(r.body),stamps:JSON.parse(r.stamps)}};
 function seed(space,devices,rows){
  uuid('workspace',space);if(!Array.isArray(devices)||!devices.length||!Array.isArray(rows)||rows.length>100000)throw Error('Invalid seed');
  const ranks=initialRanks(rows.length);
  return tx(()=>{
   db.prepare('INSERT INTO spaces(id) VALUES(?)').run(space);
   for(const device of devices)db.prepare('INSERT INTO devices VALUES(?,?)').run(space,uuid('device',device));
   for(const [i,r] of rows.entries()){
    if(!keys(r,['id','title','notes','priority'])||!validText(r.title)||!validText(r.notes)||!Number.isInteger(r.priority)||r.priority<0||r.priority>3)throw Error('Invalid seed');
    db.prepare('INSERT INTO entities VALUES(?,?,?,?)').run(space,id(r.id),JSON.stringify({space,...r,rank:ranks[i],lifecycle:'active',revision:'1'}),JSON.stringify(Object.fromEntries(fields.map(f=>[f,1]))));
   }
  });
 }
 const authorized=(space,device)=>{if(!db.prepare('SELECT 1 FROM devices WHERE space=? AND id=?').get(space,device))throw Error('Unregistered synthetic device')};
 function connect(space,device,protocol=VERSION){
  uuid('workspace',space);uuid('device',device);if(protocol!==VERSION)throw Error('Unsupported protocol');authorized(space,device);
  const bootstrap=()=>tx(()=>{authorized(space,device);return envelope(space,{cursor:String(meta(space).head),rows:all(space)})});
  const pull=(from,limit=100)=>tx(()=>{
   authorized(space,device);const start=cursor(from),{head,floor}=meta(space);
   if(!Number.isInteger(limit)||limit<1||limit>100||start>head)throw Error('Invalid pull');
   if(start<floor)return envelope(space,{status:'reset-required',from,head:String(head),floor:String(floor)});
   if(start>floor&&db.prepare('SELECT end_seq FROM changes WHERE space=? AND seq=?').get(space,start)?.end_seq!==start)throw Error('Cursor inside transaction');
   const first=db.prepare('SELECT seq,end_seq FROM changes WHERE space=? AND seq>? ORDER BY seq LIMIT ?').all(space,start,limit);
   const end=first.at(-1)?.end_seq??start;
   const changes=db.prepare('SELECT seq,end_seq,body FROM changes WHERE space=? AND seq>? AND seq<=? ORDER BY seq').all(space,start,end).map(r=>({cursor:String(r.seq),commitEnd:String(r.end_seq),row:JSON.parse(r.body)}));
   return envelope(space,{status:'ok',from,to:changes.at(-1)?.cursor??from,head:String(head),changes});
  });
  const applyOne=operation=>{
   checkOperation(operation);
   if(operation.workspaceId!==space||operation.deviceId!==device)throw Error('Operation scope mismatch');
   authorized(space,device);
    if(db.prepare('SELECT 1 FROM rejected_members WHERE space=? AND op=?').get(space,operation.operationId)||db.prepare('SELECT 1 FROM batches WHERE space=? AND batch=?').get(space,operation.operationId))throw Error('Operation identity conflict');
    const request=canonical(operation),prior=db.prepare('SELECT request,body FROM receipts WHERE space=? AND op=?').get(space,operation.operationId);
    if(prior){if(prior.request!==request)throw Error('Operation identity conflict');return JSON.parse(prior.body)}
    const {row,stamps}=get(space,operation.entityId),base=revision(operation.baseRevision),current=revision(row.revision);
    const command=operation.command;let reason=null,next=row,changed=false;
    if(base>current)reason='revision-conflict';
    else if(base<current){
     if(command.type!=='edit')reason='revision-conflict';
     else if(stamps.lifecycle>base||row.lifecycle!=='active')reason='lifecycle-conflict';
     else if(Object.keys(command.patch).some(f=>stamps[f]>base))reason='field-conflict';
    }
    if(!reason){
     try{({next,changed}=planTaskChange(row,command,()=>all(space).filter(r=>r.lifecycle==='active'&&r.id!==row.id)))}
     catch(e){reason=domainErrors.get(e.message);if(!reason)throw e}
    }
    let head=meta(space).head;
    if(changed&&!reason){
     if(!Number.isSafeInteger(head+1)||!Number.isSafeInteger(current+1))throw Error('Counter exhaustion');
     next.revision=String(current+1);
     for(const f of fields)if(row[f]!==next[f])stamps[f]=current+1;
     db.prepare('UPDATE entities SET body=?,stamps=? WHERE space=? AND id=?').run(JSON.stringify(next),JSON.stringify(stamps),space,row.id);
     head++;
     db.prepare('INSERT INTO changes VALUES(?,?,?,?)').run(space,head,head,JSON.stringify(next));
     db.prepare('UPDATE spaces SET head=? WHERE id=?').run(head,space);
    }
    const receipt=envelope(space,{operationId:operation.operationId,deviceId:device,entityId:row.id,status:reason?'conflict':'accepted',cursor:String(head),revision:reason?row.revision:next.revision,changed:!reason&&changed,reason});
    db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?)').run(space,operation.operationId,device,request,JSON.stringify(receipt));
    return receipt;
  };
  const push=(operation,{failBeforeCommit=false}={})=>tx(()=>{
   const receipt=applyOne(operation);
   if(failBeforeCommit)throw Error('Injected server transaction failure');
   return receipt;
  });
  // A terminal domain rejection is itself durable. Infrastructure errors
  // still roll back everything, allowing a byte-identical retry.
  const pushBatch=(batchId,operations,{failBeforeCommit=false}={})=>{
   uuid('operation',batchId);
   if(!Array.isArray(operations)||!operations.length||operations.length>100)throw Error('Invalid batch');
   const ids=new Set();
   for(const o of operations){
    checkOperation(o);
    if(o.workspaceId!==space||o.deviceId!==device||o.operationId===batchId||ids.has(o.operationId))throw Error('Invalid batch member');
    ids.add(o.operationId);
   }
   const reply=tx(()=>{
    authorized(space,device);
    const request=canonical(operations),prior=db.prepare('SELECT device,request,body FROM batches WHERE space=? AND batch=?').get(space,batchId);
    if(prior){if(prior.device!==device||prior.request!==request)throw Error('Batch identity conflict');return JSON.parse(prior.body)}
    const used=id=>db.prepare('SELECT 1 FROM receipts WHERE space=? AND op=?').get(space,id)||db.prepare('SELECT 1 FROM rejected_members WHERE space=? AND op=?').get(space,id);
    for(const o of operations)if(used(o.operationId))throw Error('Batch member already submitted');
    if(used(batchId))throw Error('Batch identity conflict');
    const start=meta(space).head,receipts=[];
    let rejected=null;
    db.exec('SAVEPOINT batch_domain');
    for(const o of operations){
     const receipt=applyOne(o);
     if(receipt.status!=='accepted'){rejected=envelope(space,{batchId,deviceId:device,status:'rejected',operationId:o.operationId,reason:receipt.reason,cursor:String(start)});break}
     receipts.push(receipt);
    }
    let result;
    if(rejected){
     db.exec('ROLLBACK TO batch_domain; RELEASE batch_domain');
     for(const o of operations)db.prepare('INSERT INTO rejected_members VALUES(?,?)').run(space,o.operationId);
     result=rejected;
    }else{
     db.exec('RELEASE batch_domain');
     const end=meta(space).head;
     db.prepare('UPDATE changes SET end_seq=? WHERE space=? AND seq>?').run(end,space,start);
     result=envelope(space,{batchId,deviceId:device,receipts,cursor:String(end)});
    }
    db.prepare('INSERT INTO batches VALUES(?,?,?,?,?)').run(space,batchId,device,request,JSON.stringify(result));
    if(failBeforeCommit)throw Error('Injected server transaction failure');
    return result;
   });
   if(reply.status==='rejected')throw Object.assign(Error('Batch conflict: '+reply.reason),{batchRejection:reply,operationId:reply.operationId,reason:reply.reason});
   return reply;
  };
  // Bounded maintenance transaction: all affected non-purged rows move together.
  const rebalance=(batchId,expectedCursor)=>{
   uuid('operation',batchId);const base=cursor(expectedCursor),request=canonical({type:'rebalance',expectedCursor});
   return tx(()=>{
    authorized(space,device);
    const prior=db.prepare('SELECT device,request,body FROM batches WHERE space=? AND batch=?').get(space,batchId);
    if(prior){if(prior.device!==device||prior.request!==request)throw Error('Batch identity conflict');return JSON.parse(prior.body)}
    if(db.prepare('SELECT 1 FROM rejected_members WHERE space=? AND op=?').get(space,batchId)||db.prepare('SELECT 1 FROM receipts WHERE space=? AND op=?').get(space,batchId))throw Error('Batch identity conflict');
    const start=meta(space).head;if(base!==start)throw Error('Stale rebalance baseline');
    const rows=all(space).filter(r=>r.lifecycle!=='purged');
    if(rows.length>100)throw Error('Rebalance exceeds fixture bound');
    const ranks=initialRanks(rows.length);let head=start;
    for(const [i,row] of rows.entries()){
     if(row.rank===ranks[i])continue;
     const {stamps}=get(space,row.id),next=revision(row.revision)+1;
     if(!Number.isSafeInteger(next)||!Number.isSafeInteger(head+1))throw Error('Counter exhaustion');
     row.rank=ranks[i];row.revision=String(next);stamps.rank=next;head++;
     db.prepare('UPDATE entities SET body=?,stamps=? WHERE space=? AND id=?').run(JSON.stringify(row),JSON.stringify(stamps),space,row.id);
     db.prepare('INSERT INTO changes VALUES(?,?,?,?)').run(space,head,head,JSON.stringify(row));
    }
    db.prepare('UPDATE changes SET end_seq=? WHERE space=? AND seq>?').run(head,space,start);
    db.prepare('UPDATE spaces SET head=? WHERE id=?').run(head,space);
    const reply=envelope(space,{batchId,deviceId:device,cursor:String(head),changed:head!==start});
    db.prepare('INSERT INTO batches VALUES(?,?,?,?,?)').run(space,batchId,device,request,JSON.stringify(reply));return reply;
   });
  };
  return {bootstrap,pull,push,pushBatch,rebalance};
 }
 function compact(space,keep){
  uuid('workspace',space);if(!Number.isSafeInteger(keep)||keep<0)throw Error('Invalid retention');
  return tx(()=>{const {head,floor}=meta(space),target=Math.max(floor,head-keep),next=db.prepare('SELECT max(seq) n FROM changes WHERE space=? AND seq<=? AND seq=end_seq').get(space,target).n??floor;db.prepare('DELETE FROM changes WHERE space=? AND seq<=?').run(space,next);db.prepare('UPDATE spaces SET floor=? WHERE id=?').run(next,space)});
 }
 try{reopen()}catch(e){destroy();throw e}
 return {seed,connect,compact,close,reopen,destroy};
}
