import {canonical,counter,exact,nextCounter,uuid,validateCommand,validateCommit,validateOperation,validateRow,instant} from '../../core/v3/contracts.ts';
import type {Bootstrap,Command,Commit,Cursor,DeviceId,EntityId,EntityRow,Operation,OperationId,Receipt,WorkspaceId} from '../../core/v3/contracts.ts';
import {decide,relationshipError,commandTargets} from '../../core/v3/task-domain.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
type Meta={cursor:Cursor;sequence:Cursor};
type Pending={operation:Operation;at:string;receipt:Receipt|null;blocked:string|null;predicted:EntityRow[]};
type Tail={operationId:OperationId;entityRevision:EntityRow['revision']};
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
const key=(prefix:string,id:string)=>prefix+id;
const get=async<T>(t:RecordTransaction,k:string):Promise<T|undefined>=>{const raw=await t.get(k);return raw===undefined?undefined:JSON.parse(raw) as T};
const put=(t:RecordTransaction,k:string,value:unknown)=>t.put(k,canonical(value));
const listIndex=(row:EntityRow)=>row.kind==='task'?'view-list:'+row.listId+':'+row.sortKey+':'+row.id:null;
const childIndex=(row:EntityRow)=>row.kind==='checklist'?'view-child:'+row.taskId+':checklist:'+row.sortKey+':'+row.id:row.kind==='reminder'?'view-child:'+row.taskId+':reminder:'+row.id:null;
const catalogIndex=(row:EntityRow)=>['list','folder','tag','section'].includes(row.kind)?'view-kind:'+row.kind+':'+row.id:null;
const viewIndex=(row:EntityRow)=>listIndex(row)??childIndex(row)??catalogIndex(row);
async function writeView(t:RecordTransaction,row:EntityRow){
 const old=await get<EntityRow>(t,key('view:',row.id)),oldIndex=old?viewIndex(old):null,index=viewIndex(row);
 if(oldIndex&&oldIndex!==index)await t.remove(oldIndex);
 if(index&&oldIndex!==index)await put(t,index,row.id);
 await put(t,key('view:',row.id),row);
}
async function removeView(t:RecordTransaction,id:EntityId){
 const old=await get<EntityRow>(t,key('view:',id)),index=old?viewIndex(old):null;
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
 for(const prefix of ['confirmed:','view:','view-list:','view-child:','view-kind:','outbox:','identity:','tail:','finished:','conflict:','batch-lock:']){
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
async function commandContext(t:RecordTransaction,c:Command,space:WorkspaceId){
 const found=new Map<EntityId,EntityRow>();
 const load=async(id:EntityId)=>{if(found.has(id))return found.get(id);const r=await get<EntityRow>(t,key('view:',id));if(r){validateRow(r,space);found.set(id,r)}return r};
 for(const id of commandTargets(c))await load(id);
 if(c.type==='task.create'||c.type==='section.create')await load(c.listId);
 if(c.type==='list.organize'&&c.folderId)await load(c.folderId);
 if(c.type==='checklist.create'||c.type==='reminder.create')await load(c.taskId);
 if(c.type==='checklist.edit'||c.type==='reminder.edit'){const r=found.get(c.id);if(r?.kind==='checklist'||r?.kind==='reminder')await load(r.taskId)}
 if(c.type==='task.complete'||c.type==='task.completeBatch')for(const id of commandTargets(c)){
  const r=found.get(id);if(r?.kind==='task')for(const d of r.dependsOn)await load(d);
 }
 if(c.type==='task.organize'){
  for(const id of [c.listId,...(c.sectionId?[c.sectionId]:[]),...c.tagIds])await load(id);
  const queue=[...(c.parentId?[c.parentId]:[]),...c.dependsOn],seen=new Set<EntityId>([c.id]);
  for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id))continue;seen.add(id);const r=await load(id);if(r?.kind==='task')queue.push(...(r.parentId?[r.parentId]:[]),...r.dependsOn)}
 }
 return found;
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
   if(c.type==='task.completeBatch'){
    for(const r of p.predicted){const actual=await get<EntityRow>(t,key('confirmed:',r.id));if(!actual||actual.kind!==r.kind||BigInt(actual.revision)<BigInt(r.revision))throw Error('incomplete batch confirmation');await t.remove(key('batch-lock:',r.id))}
   }
   const tail=await get<Tail>(t,key('tail:',c.id));if(tail?.operationId===o.operationId)await t.remove(key('tail:',c.id));
   await t.remove(k);await put(t,key('finished:',o.operationId),p.receipt);continue;
  }
  if(p.receipt&&p.receipt.status!=='accepted'||p.blocked!==null||commandTargets(c).some(id=>blocked.has(id))||c.type==='task.create'&&blocked.has(c.listId)){
   p.blocked=p.blocked??p.receipt?.reason??'predecessor-conflict';for(const id of commandTargets(c))blocked.add(id);await put(t,k,p);continue;
  }
  if(commandTargets(c).some(id=>unavailable.has(id))||c.type==='task.create'&&unavailable.has(c.listId)){for(const id of commandTargets(c))unavailable.add(id);continue}
  // Already committed but not yet confirmed: keep the original optimistic intent.
  const found=await commandContext(t,c,identity.workspaceId);
  const d=decide(c,identity.workspaceId,id=>found.get(id),p.at);
  // Do not block a sent request merely because its corresponding frame arrived
  // before its receipt. Keep immutable operation available for idempotent retry.
  if(d.status!=='accepted'){for(const id of commandTargets(c))unavailable.add(id);continue}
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
   const visited=new Set<EntityId>();for(const r of rows.values()){const issue=relationshipError(r,id=>rows.get(id),visited);if(issue)throw Error(issue)}
   const prior=await entries<EntityRow>(t,'confirmed:');
   if(old&&cursor===old.cursor&&(rows.size!==prior.length||prior.some(([,r])=>canonical(rows.get(r.id)??null)!==canonical(r))))throw Error('divergent bootstrap');
   for(const [,r] of prior){
    const n=rows.get(r.id);
    if(!n||n.kind!==r.kind||BigInt(n.revision)<BigInt(r.revision)||n.revision===r.revision&&canonical(n)!==canonical(r))throw Error('bootstrap loses confirmed data');
   }
   for(const [k] of await t.scan('confirmed:'))await t.remove(k);
   for(const [k] of await t.scan('view:'))await t.remove(k);
   for(const prefix of ['view-list:','view-child:','view-kind:'])for(const [k] of await t.scan(prefix))await t.remove(k);
   for(const r of rows.values()){await put(t,key('confirmed:',r.id),r);await writeView(t,r)}
   const m={cursor,sequence:old?.sequence??counter('0','cursor')};await rebuild(t,identity,m);await put(t,'meta',m);
  });
 }
 async function execute(operationId:OperationId,command:Command,at:string){
  return write(async t=>{
   const m=await meta(t);uuid(operationId,'operation');validateCommand(command);
   if(await t.get(key('identity:',operationId))!==undefined)throw Error('operation identity already used');
   for(const id of commandTargets(command)){
    if(await t.get(key('batch-lock:',id))!==undefined)throw Error('batch participant locked');
    if(command.type==='task.completeBatch'&&await t.get(key('tail:',id))!==undefined)throw Error('batch requires confirmed inputs');
   }
   const predecessor=await get<Tail>(t,key('tail:',command.id))??null;
   const operation:Operation={protocolVersion:1,...identity,operationId,predecessor,command:structuredClone(command)};
   validateOperation(operation);
   const found=await commandContext(t,command,space);
   const d=decide(command,space,id=>found.get(id),at);
   if(d.status!=='accepted')throw Error(d.reason);
   m.sequence=nextCounter(m.sequence,'cursor');
   const p:Pending={operation,at,receipt:null,blocked:null,predicted:d.rows};
   await put(t,key('outbox:',m.sequence.padStart(19,'0')),p);
   const projected=d.rows.find(r=>r.id===command.id)??found.get(command.id);
   if(!projected)throw Error('missing projected entity');
   await put(t,key('tail:',command.id),{operationId,entityRevision:projected.revision});
   if(command.type==='task.completeBatch')for(const id of commandTargets(command))await put(t,key('batch-lock:',id),operationId);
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
    const context=new Map<EntityId,EntityRow>(rows);
    const refs=(r:EntityRow):EntityId[]=>r.kind==='task'?[r.listId,...(r.sectionId?[r.sectionId]:[]),...(r.parentId?[r.parentId]:[]),...r.tagIds,...r.dependsOn]:r.kind==='list'?(r.folderId?[r.folderId]:[]):r.kind==='section'?[r.listId]:r.kind==='checklist'||r.kind==='reminder'?[r.taskId]:[];
    const queue=refs(row),seen=new Set<EntityId>([row.id]);
    for(let i=0;i<queue.length;i++){
     const id=queue[i];if(seen.has(id))continue;seen.add(id);
     const target=context.get(id)??await get<EntityRow>(t,key('confirmed:',id));
     if(target){validateRow(target,space);context.set(id,target);queue.push(...refs(target))}
    }
    const issue=relationshipError(row,id=>context.get(id));if(issue)throw Error(issue);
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
  let after:string|undefined;
  if(afterId!==undefined){const r=await get<EntityRow>(t,key('view:',afterId));if(r?.kind!=='task'||r.listId!==listId)throw Error('invalid page anchor');after=listIndex(r)!}
  const keys=await t.scan(prefix,limit,after);
  const rows=[];
  for(const [k,raw] of keys){
   const id=uuid(JSON.parse(raw),'entity');
   const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='task'||r.listId!==listId||k!==listIndex(r))throw Error('invalid list index');rows.push(r);
  }
  return rows;
 });
 const queryIndex=async(t:RecordTransaction,prefix:string,limit:number,afterId?:EntityId)=>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  let after:string|undefined;
  if(afterId!==undefined){uuid(afterId,'entity');const row=await get<EntityRow>(t,key('view:',afterId));if(!row||!(after=viewIndex(row)??undefined)||!after.startsWith(prefix))throw Error('invalid page anchor')}
  const result:EntityRow[]=[];
  for(const [k,raw] of await t.scan(prefix,limit,after)){
   const id=uuid(JSON.parse(raw),'entity'),row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
   if(viewIndex(row)!==k)throw Error('invalid view index');result.push(row);
  }
  return result;
 };
 const listCatalog=(kind:'list'|'folder'|'tag'|'section',limit=100,afterId?:EntityId)=>read(t=>{
  if(!['list','folder','tag','section'].includes(kind))throw Error('invalid catalog kind');
  return queryIndex(t,'view-kind:'+kind+':',limit,afterId);
 });
 const listChildren=(taskId:EntityId,kind:'checklist'|'reminder',limit=100,afterId?:EntityId)=>read(t=>{
  uuid(taskId,'entity');if(kind!=='checklist'&&kind!=='reminder')throw Error('invalid child kind');
  return queryIndex(t,'view-child:'+taskId+':'+kind+':',limit,afterId);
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
    if(p.operation.command.type==='task.completeBatch')for(const id of commandTargets(p.operation.command))await t.remove(key('batch-lock:',id));
    if(p.receipt)await put(t,key('finished:',p.operation.operationId),p.receipt);
   }
   for(const id of affected){const r=await get<EntityRow>(t,key('confirmed:',id));if(r)await writeView(t,r);else await removeView(t,id)}
   await put(t,'meta',m);
  });
 }
 const conflicts=()=>read(async t=>(await entries<Pending>(t,'conflict:')).map(([,p])=>p));
 return {isInitialized,bootstrap,execute,nextPush,receiveReceipt,receiveCommit,find,list,listTasks,listCatalog,listChildren,status,discardRejected,conflicts};
}
