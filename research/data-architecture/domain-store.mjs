// Isolated V2 transaction and delta fixture, reusing real domain commands.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {canonical,keys,uuid} from './sync-command.mjs';
import {cursor} from './sync-protocol.mjs';
import {applyDomainCommand} from './domain-commands.mjs';
import {encode,decode,serialize,prepareDomainDelta,finishDomainDelta,validateDomainState} from './domain-image.mjs';
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
function patch(before,after){
 return {put:[...after].filter(([k,v])=>before.get(k)!==v),remove:[...before.keys()].filter(k=>!after.has(k)),digest:hash(serialize(after))};
}
export function applyDomainDelta(snapshot,frame){
 const prepared=prepareDomainDelta(snapshot,frame);
 if(createHash('sha256').update(prepared.digestInput).digest('hex')!==prepared.expectedDigest)throw Error('Incomplete transaction delta');
 return finishDomainDelta(prepared);
}
export function createDomainStore({now=()=>new Date().toISOString()}={}){
 if(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()!==0||new Date('2026-07-01T00:00:00Z').getTimezoneOffset()!==0)throw Error('Synthetic UTC timezone required');
 const dir=mkdtempSync(join(tmpdir(),'todo-domain-txn-')),path=join(dir,'domain.sqlite');let db;
 const reopen=()=>{if(db)throw Error('Already open');db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,head INTEGER NOT NULL DEFAULT 0,floor INTEGER NOT NULL DEFAULT 0) STRICT;
 CREATE TABLE IF NOT EXISTS devices(space TEXT NOT NULL REFERENCES spaces(id),id TEXT NOT NULL,retired INTEGER NOT NULL DEFAULT 0 CHECK(retired IN(0,1)),PRIMARY KEY(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS records(space TEXT NOT NULL REFERENCES spaces(id),key TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,key)) STRICT;
 CREATE TABLE IF NOT EXISTS retired_tasks(space TEXT NOT NULL REFERENCES spaces(id),id TEXT NOT NULL,PRIMARY KEY(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS operations(space TEXT NOT NULL REFERENCES spaces(id),id TEXT NOT NULL,device TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),PRIMARY KEY(space,id),FOREIGN KEY(space,device) REFERENCES devices(space,id)) STRICT;
 CREATE TABLE IF NOT EXISTS frames(space TEXT NOT NULL REFERENCES spaces(id),seq INTEGER NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,seq)) STRICT;`)};
 const close=()=>{if(db){db.close();db=null}},destroy=()=>{close();rmSync(dir,{recursive:true,force:true})};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const meta=space=>{const r=db.prepare('SELECT head,floor FROM spaces WHERE id=?').get(space);if(!r)throw Error('Unknown space');return r};
 const read=space=>new Map(db.prepare('SELECT key,body FROM records WHERE space=?').all(space).map(r=>[r.key,r.body]));
 const authorized=(space,device)=>{if(db.prepare('SELECT retired FROM devices WHERE space=? AND id=?').get(space,device)?.retired!==0)throw Error('Device expired or unregistered')};
 const write=(space,before,after)=>{
  const put=db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(space,key) DO UPDATE SET body=excluded.body'),remove=db.prepare('DELETE FROM records WHERE space=? AND key=?');
  for(const k of before.keys())if(!after.has(k))remove.run(space,k);
  for(const [k,v] of after)if(before.get(k)!==v)put.run(space,k,v);
 };
 function seed(space,devices,state){
  uuid('workspace',space);validateDomainState(state);const data=encode(state);
  return tx(()=>{db.prepare('INSERT INTO spaces(id) VALUES(?)').run(space);for(const d of devices)db.prepare('INSERT INTO devices(space,id) VALUES(?,?)').run(space,uuid('device',d));write(space,new Map(),data)});
 }
 function connect(space,device){
  uuid('workspace',space);uuid('device',device);authorized(space,device);
  return {
   bootstrap:()=>tx(()=>{authorized(space,device);return {workspaceId:space,cursor:String(meta(space).head),state:decode(read(space))}}),
   pull:(from,limit=20)=>tx(()=>{
    authorized(space,device);const n=cursor(from),{head,floor}=meta(space);
    if(n>head||!Number.isInteger(limit)||limit<1||limit>100)throw Error('Invalid pull');
    if(n<floor)return {status:'reset-required',head:String(head)};
    return {status:'ok',head:String(head),frames:db.prepare('SELECT body FROM frames WHERE space=? AND seq>? ORDER BY seq LIMIT ?').all(space,n,limit).map(r=>JSON.parse(r.body))};
   }),
   push:(request,{failBeforeCommit=false}={})=>{
    if(!keys(request,['workspaceId','deviceId','operationId','baseCursor','commands'])||request.workspaceId!==space||request.deviceId!==device||!Array.isArray(request.commands)||!request.commands.length||request.commands.length>100)throw Error('Invalid domain request');
    uuid('operation',request.operationId);const base=cursor(request.baseCursor),digest=hash(request);
    return tx(()=>{
     authorized(space,device);
     const prior=db.prepare('SELECT device,digest,receipt FROM operations WHERE space=? AND id=?').get(space,request.operationId);
     if(prior){if(prior.device!==device||prior.digest!==digest||prior.receipt===null)throw Error('Operation identity retired or reused');return JSON.parse(prior.receipt)}
     const {head,floor}=meta(space);if(base<floor)throw Error('Expired write baseline');if(base!==head)throw Error('Domain revision conflict');
     const before=read(space);let state=decode(before),retired=db.prepare('SELECT id FROM retired_tasks WHERE space=?').all(space).map(r=>r.id);
     const previousRetired=new Set(retired),at=now();
     // Distinct subcommand identities prevent activity and redemption collisions.
     for(const [i,c] of request.commands.entries()){
      const sub=hash([request.operationId,i]),subId=sub.slice(0,8)+'-'+sub.slice(8,12)+'-'+sub.slice(12,16)+'-'+sub.slice(16,20)+'-'+sub.slice(20,32);
      ({state,retired}=applyDomainCommand(state,c,{at,operationId:subId,deviceId:device,retired}));
     }
     const after=encode(state),delta=patch(before,after),changed=delta.put.length>0||delta.remove.length>0||retired.some(id=>!previousRetired.has(id));
     const next=head+Number(changed);
     if(!Number.isSafeInteger(next))throw Error('Counter exhaustion');
     if(changed){
      write(space,before,after);db.prepare('UPDATE spaces SET head=? WHERE id=?').run(next,space);
      db.prepare('INSERT INTO frames VALUES(?,?,?)').run(space,next,JSON.stringify({workspaceId:space,from:String(head),to:String(next),delta}));
     }
     for(const id of retired)if(!previousRetired.has(id))db.prepare('INSERT INTO retired_tasks VALUES(?,?)').run(space,id);
     const receipt={workspaceId:space,operationId:request.operationId,cursor:String(next),changed};
     db.prepare('INSERT INTO operations VALUES(?,?,?,?,?)').run(space,request.operationId,device,digest,JSON.stringify(receipt));
     if(failBeforeCommit)throw Error('Injected domain commit failure');
     return receipt;
    });
   }
  };
 }
 function compact(space,keep){
  if(!Number.isSafeInteger(keep)||keep<0)throw Error('Invalid retention');
  return tx(()=>{const {head,floor}=meta(space),next=Math.max(floor,head-keep);db.prepare('DELETE FROM frames WHERE space=? AND seq<=?').run(space,next);db.prepare('UPDATE spaces SET floor=? WHERE id=?').run(next,space)});
 }
 // Explicit irreversible device retirement, not a clock-based production TTL.
 function retireDevice(space,device){
  return tx(()=>{authorized(space,device);db.prepare('UPDATE devices SET retired=1 WHERE space=? AND id=?').run(space,device);db.prepare('UPDATE operations SET receipt=NULL WHERE space=? AND device=?').run(space,device)});
 }
 try{reopen()}catch(e){destroy();throw e}
 return {seed,connect,compact,retireDevice,close,reopen,destroy};
}
