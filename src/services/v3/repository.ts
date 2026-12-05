import {canonical,counter,exact,nextCounter,uuid,validateCommand,validateCommit,validateOperation,validateRow,instant} from '../../core/v3/contracts.ts';
import type {Bootstrap,Command,Commit,Cursor,DeviceId,EntityId,EntityRow,Operation,OperationId,Receipt,WorkspaceId} from '../../core/v3/contracts.ts';
import {businessKey,requestedBusinessKey,walletContribution} from '../../core/v3/life-domain.ts';
import {decide,relationshipError,commandTargets,multiEntityCommand} from '../../core/v3/task-domain.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
type Meta={cursor:Cursor;sequence:Cursor};
type Pending={operation:Operation;at:string;receipt:Receipt|null;blocked:string|null;predicted:EntityRow[]};
type IdentityRecord={operation:Operation;sequence:Cursor;source:'capture'};
type Tail={operationId:OperationId;entityRevision:EntityRow['revision']};
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
const key=(prefix:string,id:string)=>prefix+id;
const get=async<T>(t:RecordTransaction,k:string):Promise<T|undefined>=>{const raw=await t.get(k);return raw===undefined?undefined:JSON.parse(raw) as T};
const put=(t:RecordTransaction,k:string,value:unknown)=>t.put(k,canonical(value));
const listIndex=(row:EntityRow)=>row.kind==='task'?'view-list:'+row.listId+':'+row.sortKey+':'+row.id:null;
const childIndex=(row:EntityRow)=>row.kind==='checklist'?'view-child:'+row.taskId+':checklist:'+row.sortKey+':'+row.id:row.kind==='reminder'||row.kind==='field-value'||row.kind==='attachment'?'view-child:'+row.taskId+':'+row.kind+':'+row.id:null;
const catalogIndex=(row:EntityRow)=>['list','folder','tag','section','habit','focus','series','reward','redemption','calendar','template','field'].includes(row.kind)?'view-kind:'+row.kind+':'+row.id:row.kind==='checkin'?'view-checkin:'+row.habitId+':'+row.day+':'+row.id:null;
const viewIndex=(row:EntityRow)=>listIndex(row)??childIndex(row)??catalogIndex(row);
function checkImmutable(old:EntityRow,row:EntityRow){
 if(old.kind!==row.kind||businessKey(old)!==businessKey(row)&&!(old.kind==='focus'&&row.kind==='focus'&&old.status==='running'&&row.status!=='running'))throw Error('immutable business identity changed');
 if(old.kind==='task'&&row.kind==='task'){
  const a=old.occurrence,b=row.occurrence;
  if((a===null)!==(b===null)||a&&b&&(a.seriesId!==b.seriesId||a.day!==b.day||a.ruleRevision!==b.ruleRevision||a.mode!==b.mode||a.previousId!==b.previousId||a.completedOn!==null&&a.completedOn!==b.completedOn))throw Error('immutable occurrence changed');
 }
 if(old.kind==='field'&&row.kind==='field'&&(old.listId!==row.listId||old.fieldType!==row.fieldType||old.options.some(o=>!row.options.includes(o))))throw Error('immutable field changed');
 if(old.kind==='attachment'&&row.kind==='attachment'&&(old.taskId!==row.taskId||old.name!==row.name||old.size!==row.size||old.sha256!==row.sha256))throw Error('immutable attachment changed');
 if(old.kind==='checkin'&&row.kind==='checkin'&&(old.habitId!==row.habitId||old.day!==row.day))throw Error('immutable checkin changed');
 if(old.kind==='series'&&row.kind==='series'&&(old.frequency==='completion')!==(row.frequency==='completion'))throw Error('immutable series mode changed');
 if(old.kind==='focus'&&row.kind==='focus'&&(old.taskId!==row.taskId||old.startedAt!==row.startedAt||old.status!=='running'&&canonical(old)!==canonical(row)))throw Error('immutable session changed');
 if(old.kind==='redemption'&&row.kind==='redemption'&&(old.rewardId!==row.rewardId||old.name!==row.name||old.cost!==row.cost||old.createdAt!==row.createdAt||old.refundedAt!==null&&old.refundedAt!==row.refundedAt))throw Error('immutable redemption changed');
}
async function updateBusiness(t:RecordTransaction,prefix:string,old:EntityRow|undefined,row:EntityRow|undefined){
 const a=old?businessKey(old):null,b=row?businessKey(row):null;
 if(a){const owner=await get<string>(t,prefix+a);if(owner!==old!.id)throw Error('invalid business index');if(a!==b)await t.remove(prefix+a)}
 if(b&&a!==b){const existing=await get<string>(t,prefix+b);if(existing!==undefined&&existing!==row!.id)throw Error('duplicate business identity');await put(t,prefix+b,row!.id)}
}
async function wallet(t:RecordTransaction){
 const n=await get<number>(t,'wallet:balance');if(typeof n!=='number'||!Number.isSafeInteger(n))throw Error('invalid wallet balance');return n;
}
async function updateWallet(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 const delta=(row?walletContribution(row):0)-(old?walletContribution(old):0);
 if(delta!==0){const n=await wallet(t)+delta;if(!Number.isSafeInteger(n))throw Error('wallet overflow');await put(t,'wallet:balance',n)}
}
async function writeView(t:RecordTransaction,row:EntityRow){
 const old=await get<EntityRow>(t,key('view:',row.id)),oldIndex=old?viewIndex(old):null,index=viewIndex(row);
 await updateBusiness(t,'view-business:',old,row);await updateWallet(t,old,row);
 if(oldIndex&&oldIndex!==index)await t.remove(oldIndex);
 if(index&&oldIndex!==index)await put(t,index,row.id);
 await put(t,key('view:',row.id),row);
}
async function removeView(t:RecordTransaction,id:EntityId){
 const old=await get<EntityRow>(t,key('view:',id)),index=old?viewIndex(old):null;
 if(!old)return;
 await updateBusiness(t,'view-business:',old,undefined);await updateWallet(t,old,undefined);
 if(index)await t.remove(index);
 await t.remove(key('view:',id));
}
const meta=async(t:RecordTransaction):Promise<Meta>=>{
 const m=await get<Meta>(t,'meta');if(!m||!exact(m,['cursor','sequence']))throw Error('bootstrap required');counter(m.cursor,'cursor');counter(m.sequence,'cursor');return m;
};
const entries=async<T>(t:RecordTransaction,prefix:string)=> (await t.scan(prefix)).map(([k,v])=>[k,JSON.parse(v) as T] as const);
function checkReceipt(r:unknown,op:Operation):asserts r is Receipt{
 if(!exact(r,['workspaceId','deviceId','generation','operationId','status','cursor','reason','entityRevision'])||r.workspaceId!==op.workspaceId||r.deviceId!==op.deviceId||r.generation!==op.generation||r.operationId!==op.operationId||typeof r.status!=='string'||!['accepted','conflict','rejected'].includes(r.status)||(r.status==='accepted'?r.reason!==null:typeof r.reason!=='string'||!r.reason))throw Error('invalid receipt');
 counter(r.cursor,'cursor');
 if(r.status==='accepted')counter(r.entityRevision,'revision');else if(r.entityRevision!==null)throw Error('invalid rejection revision');
}
async function requireEmpty(t:RecordTransaction){
 for(const prefix of ['confirmed:','view:','view-list:','view-child:','view-kind:','view-checkin:','view-business:','confirmed-business:','wallet:','outbox:','identity:','tail:','finished:','conflict:','batch-lock:']){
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
 if(c.type==='template.create'||c.type==='template.edit'||c.type==='field.create')await load(c.listId);
 if(c.type==='template.instantiate'){const r=await load(c.templateId);if(r?.kind==='template')await load(r.listId)}
 if(c.type==='field-value.create'){await load(c.fieldId);await load(c.taskId)}
 if(c.type==='field-value.edit'){const r=found.get(c.id);if(r?.kind==='field-value'){await load(r.fieldId);await load(r.taskId)}}
 if(c.type==='attachment.create')await load(c.taskId);
 if(c.type==='attachment.archive'){const r=found.get(c.id);if(r?.kind==='attachment')await load(r.taskId)}
 if(c.type==='task.create'||c.type==='section.create'||c.type==='series.create'||c.type==='series.edit')await load(c.listId);
 if(c.type==='habit.checkin')await load(c.habitId);
 if(c.type==='habit.correct'){const r=found.get(c.id);if(r?.kind==='checkin')await load(r.habitId)}
 if(c.type==='focus.start'&&c.taskId)await load(c.taskId);
 if(c.type==='series.materialize'){const r=await load(c.seriesId);if(r?.kind==='series')await load(r.listId)}
 if(c.type==='series.advance'){const task=found.get(c.id);if(task?.kind==='task'&&task.occurrence){const r=await load(task.occurrence.seriesId);if(r?.kind==='series')await load(r.listId);for(const id of task.dependsOn)await load(id)}}
 if(c.type==='reward.redeem')await load(c.rewardId);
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
 const business=new Map<string,EntityRow>(),k=requestedBusinessKey(c,id=>found.get(id));
 if(k){const id=await get<EntityId>(t,'view-business:'+k);if(id){const r=await load(id);if(!r||businessKey(r)!==k)throw Error('invalid business index');business.set(k,r)}}
 return {found,business,balance:c.type==='reward.redeem'?await wallet(t):0};
}
async function rebuild(t:RecordTransaction,identity:Identity,m:Meta,changed:EntityId[]=[]){
 const pending=await checkedPending(t,identity);
 // Only the affected entities are reconstructed, not the entire workspace.
 const affected=new Set<EntityId>(changed);
 for(const [,p] of pending)for(const row of p.predicted)affected.add(row.id);
 for(const id of affected)await removeView(t,id);
 for(const id of affected){const confirmed=await get<EntityRow>(t,key('confirmed:',id));if(confirmed)await writeView(t,confirmed)}
 const blocked=new Set<EntityId>(),unavailable=new Set<EntityId>();
 for(const [k,p] of pending){
  const o=p.operation,c=o.command;
  if(p.receipt?.status==='accepted'&&BigInt(p.receipt.cursor)<=BigInt(m.cursor)){
   const row=await get<EntityRow>(t,key('confirmed:',c.id));
   if(!row||p.receipt.entityRevision===null||BigInt(row.revision)<BigInt(p.receipt.entityRevision))throw Error('receipt not represented in confirmed state');
   if(multiEntityCommand(c)){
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
  const {found,business,balance}=await commandContext(t,c,identity.workspaceId);
  const d=decide(c,identity.workspaceId,id=>found.get(id),p.at,identity.deviceId,k=>business.get(k),balance);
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
   const chainDone=new Set<EntityId>();
   for(const r of rows.values()){
    if(r.kind!=='task'||r.occurrence?.mode!=='completion')continue;
    const path=new Set<EntityId>();let current:EntityRow|undefined=r;
    while(current?.kind==='task'&&current.occurrence?.mode==='completion'&&!chainDone.has(current.id)){
     if(path.has(current.id))throw Error('occurrence chain cycle');
     path.add(current.id);current=current.occurrence.previousId?rows.get(current.occurrence.previousId):undefined;
    }
    for(const id of path)chainDone.add(id);
   }
   const unique=new Set<string>();for(const r of rows.values()){const k=businessKey(r);if(k){if(unique.has(k))throw Error('duplicate business identity');unique.add(k)}}
   const visited=new Set<EntityId>();for(const r of rows.values()){const issue=relationshipError(r,id=>rows.get(id),visited);if(issue)throw Error(issue)}
   const prior=await entries<EntityRow>(t,'confirmed:');
   if(old&&cursor===old.cursor&&(rows.size!==prior.length||prior.some(([,r])=>canonical(rows.get(r.id)??null)!==canonical(r))))throw Error('divergent bootstrap');
   for(const [,r] of prior){
    const n=rows.get(r.id);
    if(!n||n.kind!==r.kind||BigInt(n.revision)<BigInt(r.revision)||n.revision===r.revision&&canonical(n)!==canonical(r))throw Error('bootstrap loses confirmed data');
    checkImmutable(r,n);
   }
   for(const [k] of await t.scan('confirmed:'))await t.remove(k);
   for(const [k] of await t.scan('view:'))await t.remove(k);
   for(const prefix of ['view-list:','view-child:','view-kind:','view-checkin:','view-business:','confirmed-business:'])for(const [k] of await t.scan(prefix))await t.remove(k);
   await put(t,'wallet:balance',0);
   for(const r of rows.values()){await put(t,key('confirmed:',r.id),r);await updateBusiness(t,'confirmed-business:',undefined,r);await writeView(t,r)}
   const m={cursor,sequence:old?.sequence??counter('0','cursor')};await rebuild(t,identity,m);await put(t,'meta',m);
  });
 }
 async function execute(operationId:OperationId,command:Command,at:string,source:'application'|'capture'='application'){
  return write(async t=>{
   const m=await meta(t);uuid(operationId,'operation');validateCommand(command);
   if(source!=='application'&&source!=='capture')throw Error('invalid operation source');
   const existing=await get<IdentityRecord|true>(t,key('identity:',operationId));
   if(existing!==undefined){
    if(source!=='capture')throw Error('operation identity already used');
    if(existing===true||!exact(existing,['operation','sequence','source'])||existing.source!==source)throw Error('operation identity already used');
    validateOperation(existing.operation);counter(existing.sequence,'cursor');
    if(existing.operation.workspaceId!==space||existing.operation.deviceId!==device||existing.operation.generation!==generation||existing.operation.operationId!==operationId||canonical(existing.operation.command)!==canonical(command))throw Error('operation identity already used');
    const p=await get<Pending>(t,key('outbox:',existing.sequence.padStart(19,'0'))),conflict=await get<Pending>(t,key('conflict:',operationId)),finished=await get<Receipt>(t,key('finished:',operationId));
    if(p&&canonical(p.operation)!==canonical(existing.operation)||conflict&&canonical(conflict.operation)!==canonical(existing.operation)||!p&&!conflict&&!finished)throw Error('operation evidence missing or mismatched');
    if(finished)checkReceipt(finished,existing.operation);
    return existing.operation;
   }
   for(const id of commandTargets(command)){
    if(await t.get(key('batch-lock:',id))!==undefined)throw Error('batch participant locked');
    if(multiEntityCommand(command)&&await t.get(key('tail:',id))!==undefined)throw Error('batch requires confirmed inputs');
   }
   const predecessor=await get<Tail>(t,key('tail:',command.id))??null;
   const operation:Operation={protocolVersion:1,...identity,operationId,predecessor,command:structuredClone(command)};
   validateOperation(operation);
   const {found,business,balance}=await commandContext(t,command,space);
   const d=decide(command,space,id=>found.get(id),at,device,k=>business.get(k),balance);
   if(d.status!=='accepted')throw Error(d.reason);
   m.sequence=nextCounter(m.sequence,'cursor');
   const p:Pending={operation,at,receipt:null,blocked:null,predicted:d.rows};
   await put(t,key('outbox:',m.sequence.padStart(19,'0')),p);
   const projected=d.rows.find(r=>r.id===command.id)??found.get(command.id);
   if(!projected)throw Error('missing projected entity');
   await put(t,key('tail:',command.id),{operationId,entityRevision:projected.revision});
   if(multiEntityCommand(command))for(const id of commandTargets(command))await put(t,key('batch-lock:',id),operationId);
   await put(t,key('identity:',operationId),source==='capture'?({operation,sequence:m.sequence,source} satisfies IdentityRecord):true);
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
    if(old)checkImmutable(old,row);
    const context=new Map<EntityId,EntityRow>(rows);
    const refs=(r:EntityRow):EntityId[]=>r.kind==='task'?[r.listId,...(r.sectionId?[r.sectionId]:[]),...(r.parentId?[r.parentId]:[]),...r.tagIds,...r.dependsOn,...(r.occurrence?[r.occurrence.seriesId,...(r.occurrence.previousId?[r.occurrence.previousId]:[])]:[])]:r.kind==='list'?(r.folderId?[r.folderId]:[]):r.kind==='section'||r.kind==='series'||r.kind==='template'||r.kind==='field'?[r.listId]:r.kind==='field-value'?[r.taskId,r.fieldId]:r.kind==='checklist'||r.kind==='reminder'||r.kind==='attachment'?[r.taskId]:r.kind==='checkin'?[r.habitId]:r.kind==='focus'?(r.taskId?[r.taskId]:[]):r.kind==='redemption'?[r.rewardId]:[];
    const queue=refs(row),seen=new Set<EntityId>([row.id]);
    for(let i=0;i<queue.length;i++){
     const id=queue[i];if(seen.has(id))continue;seen.add(id);
     const target=context.get(id)??await get<EntityRow>(t,key('confirmed:',id));
     if(target){validateRow(target,space);context.set(id,target);queue.push(...refs(target))}
    }
    const issue=relationshipError(row,id=>context.get(id));if(issue)throw Error(issue);
   }
   for(const row of commit.changes){const old=await get<EntityRow>(t,key('confirmed:',row.id));await updateBusiness(t,'confirmed-business:',old,row);await put(t,key('confirmed:',row.id),row)}
   m.cursor=commit.to;await rebuild(t,identity,m,commit.changes.map(r=>r.id));await put(t,'meta',m);
  });
 }
 const isInitialized=()=>read(async t=>{const raw=await t.get('meta');if(raw!==undefined){await meta(t);await wallet(t);return true}await requireEmpty(t);return false});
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
 const listCatalog=(kind:'list'|'folder'|'tag'|'section'|'habit'|'focus'|'series'|'reward'|'redemption'|'calendar'|'template'|'field',limit=100,afterId?:EntityId)=>read(t=>{
  if(!['list','folder','tag','section','habit','focus','series','reward','redemption','calendar','template','field'].includes(kind))throw Error('invalid catalog kind');
  return queryIndex(t,'view-kind:'+kind+':',limit,afterId);
 });
 const listChildren=(taskId:EntityId,kind:'checklist'|'reminder'|'field-value'|'attachment',limit=100,afterId?:EntityId)=>read(t=>{
  uuid(taskId,'entity');if(!['checklist','reminder','field-value','attachment'].includes(kind))throw Error('invalid child kind');
  return queryIndex(t,'view-child:'+taskId+':'+kind+':',limit,afterId);
 });
 const listCheckins=(habitId:EntityId,limit=100,afterId?:EntityId)=>read(t=>{uuid(habitId,'entity');return queryIndex(t,'view-checkin:'+habitId+':',limit,afterId)});
 const pointsBalance=()=>read(t=>wallet(t));
 const captureStatus=(operationId:OperationId)=>read(async t=>{
  uuid(operationId,'operation');await meta(t);
  const entry=await get<IdentityRecord|true>(t,key('identity:',operationId));
  if(!entry||entry===true)return null;
  if(!exact(entry,['operation','sequence','source']))throw Error('invalid operation identity');
  validateOperation(entry.operation);counter(entry.sequence,'cursor');
  if(entry.operation.operationId!==operationId||entry.operation.workspaceId!==space||entry.operation.deviceId!==device||entry.operation.generation!==generation)throw Error('invalid operation identity');
  const p=await get<Pending>(t,key('outbox:',entry.sequence.padStart(19,'0')));
  if(p){
   if(canonical(p.operation)!==canonical(entry.operation))throw Error('outbox identity mismatch');
   if(p.receipt)checkReceipt(p.receipt,p.operation);
   return {phase:p.receipt?.status==='accepted'?'awaiting-confirmation':p.receipt||p.blocked?'conflict':'queued',receipt:p.receipt};
  }
  const conflict=await get<Pending>(t,key('conflict:',operationId));
  if(conflict){if(canonical(conflict.operation)!==canonical(entry.operation))throw Error('conflict identity mismatch');if(conflict.receipt)checkReceipt(conflict.receipt,entry.operation);return {phase:'conflict',receipt:conflict.receipt}}
  const finished=await get<Receipt>(t,key('finished:',operationId));
  if(!finished)throw Error('operation evidence missing');checkReceipt(finished,entry.operation);
  return {phase:finished.status==='accepted'?'confirmed':'conflict',receipt:finished};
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
    if(multiEntityCommand(p.operation.command))for(const id of commandTargets(p.operation.command))await t.remove(key('batch-lock:',id));
    if(p.receipt)await put(t,key('finished:',p.operation.operationId),p.receipt);
   }
   for(const id of affected)await removeView(t,id);
   for(const id of affected){const r=await get<EntityRow>(t,key('confirmed:',id));if(r)await writeView(t,r)}
   await put(t,'meta',m);
  });
 }
 const conflicts=()=>read(async t=>(await entries<Pending>(t,'conflict:')).map(([,p])=>p));
 return {isInitialized,bootstrap,execute,nextPush,receiveReceipt,receiveCommit,find,list,listTasks,listCatalog,listChildren,listCheckins,pointsBalance,captureStatus,status,discardRejected,conflicts};
}
