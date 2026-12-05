import {canonical,counter,exact,nextCounter,uuid,validateCommand,validateCommit,validateOperation,validateRow,instant} from '../../core/v3/contracts.ts';
import type {Bootstrap,Command,Commit,Cursor,DeviceId,EntityId,EntityRow,Operation,OperationId,Receipt,WorkspaceId} from '../../core/v3/contracts.ts';
import {decide} from '../../core/v3/task-domain.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
type Meta={cursor:Cursor;sequence:Cursor};
type Pending={operation:Operation;at:string;receipt:Receipt|null;blocked:string|null;predicted:EntityRow[]};
type Tail={operationId:OperationId;entityRevision:EntityRow['revision']};
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
const key=(prefix:string,id:string)=>prefix+id;
const get=async<T>(t:RecordTransaction,k:string):Promise<T|undefined>=>{const raw=await t.get(k);return raw===undefined?undefined:JSON.parse(raw) as T};
const put=(t:RecordTransaction,k:string,value:unknown)=>t.put(k,canonical(value));
const listIndex=(row:EntityRow)=>row.kind==='task'?'view-list:'+row.listId+':'+row.id:null;
async function writeView(t:RecordTransaction,row:EntityRow){
 const old=await get<EntityRow>(t,key('view:',row.id)),oldIndex=old?listIndex(old):null,index=listIndex(row);
 if(oldIndex&&oldIndex!==index)await t.remove(oldIndex);
 if(index&&oldIndex!==index)await put(t,index,row.id);
 await put(t,key('view:',row.id),row);
}
async function removeView(t:RecordTransaction,id:EntityId){
 const old=await get<EntityRow>(t,key('view:',id)),index=old?listIndex(old):null;
 if(index)await t.remove(index);
 await t.remove(key('view:',id));
}
const meta=async(t:RecordTransaction):Promise<Meta>=>{
 const m=await get<Meta>(t,'meta');if(!m||!exact(m,['cursor','sequence']))throw Error('bootstrap required');counter(m.cursor,'cursor');counter(m.sequence,'cursor');return m;
};
const entries=async<T>(t:RecordTransaction,prefix:string)=> (await t.scan(prefix)).map(([k,v])=>[k,JSON.parse(v) as T] as const);
function checkReceipt(r:unknown,op:Operation):asserts r is Receipt{
 if(!exact(r,['workspaceId','deviceId','generation','operationId','status','cursor','reason','entityRevision'])||r.workspaceId!==op.workspaceId||r.deviceId!==op.deviceId||r.generation!==op.generation||r.operationId!==op.operationId||!['accepted','conflict','rejected'].includes(String(r.status))||(r.status==='accepted'?r.reason!==null:typeof r.reason!=='string'||!r.reason))throw Error('invalid receipt');
 counter(r.cursor,'cursor');
 if(r.status==='accepted')counter(r.entityRevision,'revision');else if(r.entityRevision!==null)throw Error('invalid rejection revision');
}
async function requireEmpty(t:RecordTransaction){
 for(const prefix of ['confirmed:','view:','view-list:','outbox:','identity:','tail:','finished:','conflict:']){
  if((await t.scan(prefix,1)).length)throw Error('incomplete local workspace');
 }
}
async function checkedPending(t:RecordTransaction,identity:Identity){
 const pending=await entries<Pending>(t,'outbox:');
 for(const [k,p] of pending){
  if(!/^outbox:[0-9]{19}$/.test(k)||!exact(p,['operation','at','receipt','blocked','predicted'])||!instant(p.at)||!Array.isArray(p.predicted)||p.blocked!==null&&typeof p.blocked!=='string')throw Error('invalid outbox record');
  validateOperation(p.operation);
  if(p.operation.workspaceId!==identity.workspaceId||p.operation.deviceId!==identity.deviceId||p.operation.generation!==identity.generation)throw Error('outbox scope mismatch');
  if(p.receipt)checkReceipt(p.receipt,p.operation);
  for(const row of p.predicted)validateRow(row,identity.workspaceId);
 }
 return pending;
}
async function rebuild(t:RecordTransaction,identity:Identity,m:Meta){
 const pending=await checkedPending(t,identity);
 // Only the affected entities are reconstructed, not the entire workspace.
 const affected=new Set<EntityId>();
 for(const [,p] of pending)for(const row of p.predicted)affected.add(row.id);
 for(const id of affected){const confirmed=await get<EntityRow>(t,key('confirmed:',id));if(confirmed)await writeView(t,confirmed);else await removeView(t,id)}
 const blocked=new Set<EntityId>(),unavailable=new Set<EntityId>();
 for(const [k,p] of pending){
  const o=p.operation,c=o.command;
  if(p.receipt?.status==='accepted'&&BigInt(p.receipt.cursor)<=BigInt(m.cursor)){
   const row=await get<EntityRow>(t,key('confirmed:',c.id));
   if(!row||p.receipt.entityRevision===null||BigInt(row.revision)<BigInt(p.receipt.entityRevision))throw Error('receipt not represented in confirmed state');
   const tail=await get<Tail>(t,key('tail:',c.id));if(tail?.operationId===o.operationId)await t.remove(key('tail:',c.id));
   await t.remove(k);await put(t,key('finished:',o.operationId),p.receipt);continue;
  }
  if(p.receipt&&p.receipt.status!=='accepted'||p.blocked!==null||blocked.has(c.id)||c.type==='task.create'&&blocked.has(c.listId)){
   p.blocked=p.blocked??p.receipt?.reason??'predecessor-conflict';blocked.add(c.id);await put(t,k,p);continue;
  }
  if(unavailable.has(c.id)||c.type==='task.create'&&unavailable.has(c.listId)){unavailable.add(c.id);continue}
  // Already committed but not yet confirmed: keep the original optimistic intent.
  const found=new Map<EntityId,EntityRow>();
  for(const id of [c.id,...(c.type==='task.create'?[c.listId]:[])]){
   const r=await get<EntityRow>(t,key('view:',id));if(r)found.set(id,r)
  }
  const d=decide(c,identity.workspaceId,id=>found.get(id),p.at);
  // Do not block a sent request merely because its corresponding frame arrived
  // before its receipt. Keep immutable operation available for idempotent retry.
  if(d.status!=='accepted'){unavailable.add(c.id);continue}
  for(const r of d.rows)await writeView(t,r);
 }
}
export function createV3Repository(store:RecordStore,identity:Identity){
 const {workspaceId:space,deviceId:device,generation}=identity;
 uuid(space,'workspace');uuid(device,'device');counter(generation,'revision');
 const scope=canonical([space,device,generation]);
 const read=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>store.transact(scope,'readonly',fn);
 const write=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>store.transact(scope,'readwrite',fn);
 async function bootstrap(b:Bootstrap){
  return write(async t=>{
   if(!exact(b,['workspaceId','cursor','rows'])||b.workspaceId!==space||!Array.isArray(b.rows))throw Error('invalid bootstrap');
   const cursor=counter(b.cursor,'cursor'),raw=await t.get('meta'),old=raw===undefined?null:await meta(t);
   if(!old)await requireEmpty(t);
   if(old&&BigInt(cursor)<BigInt(old.cursor))throw Error('stale bootstrap');
   const rows=new Map<EntityId,EntityRow>();
   for(const r of b.rows){validateRow(r,space);if(rows.has(r.id))throw Error('duplicate bootstrap row');rows.set(r.id,r)}
   for(const r of rows.values())if(r.kind==='task'&&rows.get(r.listId)?.kind!=='list')throw Error('invalid task list');
   const prior=await entries<EntityRow>(t,'confirmed:');
   if(old&&cursor===old.cursor&&(rows.size!==prior.length||prior.some(([,r])=>canonical(rows.get(r.id)??null)!==canonical(r))))throw Error('divergent bootstrap');
   for(const [,r] of prior){
    const n=rows.get(r.id);
    if(!n||n.kind!==r.kind||BigInt(n.revision)<BigInt(r.revision)||n.revision===r.revision&&canonical(n)!==canonical(r))throw Error('bootstrap loses confirmed data');
   }
   for(const [k] of await t.scan('confirmed:'))await t.remove(k);
   for(const [k] of await t.scan('view:'))await t.remove(k);
   for(const [k] of await t.scan('view-list:'))await t.remove(k);
   for(const r of rows.values()){await put(t,key('confirmed:',r.id),r);await writeView(t,r)}
   const m={cursor,sequence:old?.sequence??counter('0','cursor')};await rebuild(t,identity,m);await put(t,'meta',m);
  });
 }
 async function execute(operationId:OperationId,command:Command,at:string){
  return write(async t=>{
   const m=await meta(t);uuid(operationId,'operation');validateCommand(command);
   if(await t.get(key('identity:',operationId))!==undefined)throw Error('operation identity already used');
   const predecessor=await get<Tail>(t,key('tail:',command.id))??null;
   const operation:Operation={protocolVersion:1,...identity,operationId,predecessor,command:structuredClone(command)};
   validateOperation(operation);
   const found=new Map<EntityId,EntityRow>();
   for(const id of [command.id,...(command.type==='task.create'?[command.listId]:[])]){
    const r=await get<EntityRow>(t,key('view:',id));if(r){validateRow(r,space);found.set(id,r)}
   }
   const d=decide(command,space,id=>found.get(id),at);
   if(d.status!=='accepted')throw Error(d.reason);
   m.sequence=nextCounter(m.sequence,'cursor');
   const p:Pending={operation,at,receipt:null,blocked:null,predicted:d.rows};
   await put(t,key('outbox:',m.sequence.padStart(19,'0')),p);
   const projected=d.rows.find(r=>r.id===command.id)??found.get(command.id);
   if(!projected)throw Error('missing projected entity');
   await put(t,key('tail:',command.id),{operationId,entityRevision:projected.revision});
   await put(t,key('identity:',operationId),true);
   for(const r of d.rows)await writeView(t,r);
   await put(t,'meta',m);
   return operation;
  });
 }
 async function nextPush(){
  return read(async t=>{
   await meta(t);const pending=await checkedPending(t,identity);
   // Preserve causal order. A conflict blocks its dependants and subsequent
   // operations until explicitly resolved, rather than silently skipping it.
   const first=pending[0]?.[1];
   return first&&!first.receipt&&!first.blocked?first.operation:null;
  });
 }
 async function receiveReceipt(receipt:Receipt){
  return write(async t=>{
   const m=await meta(t),pending=await checkedPending(t,identity);
   const pair=pending.find(([,p])=>p.operation.operationId===receipt.operationId);
   if(!pair){const old=await get<Receipt>(t,key('finished:',receipt.operationId));if(old&&canonical(old)===canonical(receipt))return;throw Error('unknown receipt')}
   const [k,p]=pair;
   if(k!==pending[0][0])throw Error('out-of-order receipt');
   checkReceipt(receipt,p.operation);
   if(p.receipt&&canonical(p.receipt)!==canonical(receipt))throw Error('receipt changed');
   p.receipt=receipt;
   if(receipt.status!=='accepted')p.blocked=receipt.reason;
   await put(t,k,p);await rebuild(t,identity,m);
  });
 }
 async function receiveCommit(commit:Commit){
  return write(async t=>{
   const m=await meta(t);validateCommit(commit,space,m.cursor);
   const rows=new Map(commit.changes.map(r=>[r.id,r]));
   for(const row of commit.changes){
    const old=await get<EntityRow>(t,key('confirmed:',row.id));
    if(old&&(old.kind!==row.kind||row.revision!==nextCounter(old.revision,'revision'))||!old&&row.revision!=='1')throw Error('invalid entity revision');
    if(row.kind==='task'){
     const list=rows.get(row.listId)??await get<EntityRow>(t,key('confirmed:',row.listId));
     if(list?.kind!=='list')throw Error('missing list');
    }
   }
   for(const row of commit.changes){await put(t,key('confirmed:',row.id),row);await writeView(t,row)}
   m.cursor=commit.to;await rebuild(t,identity,m);await put(t,'meta',m);
  });
 }
 const isInitialized=()=>read(async t=>{const raw=await t.get('meta');if(raw!==undefined){await meta(t);return true}await requireEmpty(t);return false});
 const find=(id:EntityId)=>read(async t=>{uuid(id,'entity');const r=await get<EntityRow>(t,key('view:',id));if(r)validateRow(r,space);return r});
 const list=()=>read(async t=>(await entries<EntityRow>(t,'view:')).map(([,r])=>{validateRow(r,space);return r}));
 const listTasks=(listId:EntityId,limit=100,afterId?:EntityId)=>read(async t=>{
  uuid(listId,'entity');if(afterId!==undefined)uuid(afterId,'entity');
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  const prefix='view-list:'+listId+':';
  const keys=await t.scan(prefix,limit,afterId===undefined?undefined:prefix+afterId);
  const rows=[];
  for(const [k,raw] of keys){
   const id=uuid(JSON.parse(raw),'entity');if(k!==prefix+id)throw Error('invalid list index');
   const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='task'||r.listId!==listId)throw Error('invalid list index');rows.push(r);
  }
  return rows;
 });
 const status=()=>read(async t=>({cursor:(await meta(t)).cursor,pending:(await checkedPending(t,identity)).map(([,p])=>p)}));
 async function discardRejected(){
  return write(async t=>{
   const m=await meta(t),pending=await checkedPending(t,identity),first=pending[0];
   if(!first?.[1].receipt||first[1].receipt.status==='accepted')throw Error('terminal rejection required');
   // All subsequent requests may depend on the rejected operation. Preserve
   // them as recoverable conflicts, never transmit them with an altered base.
   const affected=new Set<EntityId>();
   for(const [k,p] of pending){
    for(const r of p.predicted)affected.add(r.id);
    await put(t,key('conflict:',p.operation.operationId),p);await t.remove(k);await t.remove(key('tail:',p.operation.command.id));
    if(p.receipt)await put(t,key('finished:',p.operation.operationId),p.receipt);
   }
   for(const id of affected){const r=await get<EntityRow>(t,key('confirmed:',id));if(r)await writeView(t,r);else await removeView(t,id)}
   await put(t,'meta',m);
  });
 }
 const conflicts=()=>read(async t=>(await entries<Pending>(t,'conflict:')).map(([,p])=>p));
 return {isInitialized,bootstrap,execute,nextPush,receiveReceipt,receiveCommit,find,list,listTasks,status,discardRejected,conflicts};
}
