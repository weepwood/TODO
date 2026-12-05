// Shared synchronous transition, persisted atomically by the chosen adapter.
import {createProtocolClient,validateCheckpoint} from './sync-client.mjs';
import {checkOperation,canonical,keys,uuid,revision,planTaskChange} from './sync-command.mjs';
import {checkRow} from './sync-protocol.mjs';
const copy=structuredClone;
const empty=(space,device)=>({checkpoint:createProtocolClient(space,device).checkpoint(),drafts:[],retired:[]});
function predicted(row,command){
 const {next,changed}=planTaskChange(row,command,()=>[]);
 if(!Number.isSafeInteger(revision(row.revision)+Number(changed)))throw Error('Revision exhaustion');
 return {...next,revision:String(revision(row.revision)+Number(changed))};
}
function validate(value,space,device){
 if(!keys(value,['checkpoint','drafts','retired'])||!Array.isArray(value.drafts)||!Array.isArray(value.retired))throw Error('Invalid durable state');
 validateCheckpoint(value.checkpoint,space,device);
 const c=value.checkpoint,known=new Map(),ids=new Set();
 for(const p of [...c.pending,...c.conflicts])known.set(p.operation.operationId,p.operation.entityId);
 for(const r of c.finished)known.set(r.operationId,r.entityId);
 for(const k of known.keys())ids.add(k);
 for(const op of value.retired){uuid('operation',op);if(ids.has(op))throw Error('Duplicate retired operation');ids.add(op)}
 const last=new Map();
 for(const d of value.drafts){
  if(!keys(d,['operationId','entityId','afterOperationId','expectedBefore','command','blocked'])||d.command?.type!=='edit'||![null,'predecessor-conflict','unsafe-rebase'].includes(d.blocked))throw Error('Invalid deferred edit');
  checkRow(d.expectedBefore,space);
  checkOperation({workspaceId:space,deviceId:device,operationId:d.operationId,entityId:d.entityId,baseRevision:d.expectedBefore.revision,command:d.command});
  if(d.expectedBefore.id!==d.entityId||ids.has(d.operationId)||known.get(d.afterOperationId)!==d.entityId||last.has(d.entityId)&&last.get(d.entityId)!==d.afterOperationId)throw Error('Invalid deferred identity');
  ids.add(d.operationId);known.set(d.operationId,d.entityId);last.set(d.entityId,d.operationId);
 }
}
function promote(client,drafts){
 const c=client.checkpoint();const finished=new Map(c.finished.map(r=>[r.operationId,r]));
 const conflicts=new Set(c.conflicts.map(p=>p.operation.operationId));
 const blocked=new Set();
 for(const d of [...drafts]){
  if(d.blocked!==null){blocked.add(d.operationId);continue}
  if(conflicts.has(d.afterOperationId)||blocked.has(d.afterOperationId)){d.blocked='predecessor-conflict';blocked.add(d.operationId);continue}
  const receipt=finished.get(d.afterOperationId);
  if(!receipt)continue;
  const row=client.state().confirmed.find(r=>r.id===d.entityId);
  if(receipt.status!=='accepted'){d.blocked='predecessor-conflict';blocked.add(d.operationId);continue}
  if(client.state().resetRequired)continue;
  // Exact projected predecessor result only. No silent overwrite if server merged
  // an intervening remote edit (even if it touched a different field).
  if(receipt.revision!==d.expectedBefore.revision||canonical(row)!==canonical(d.expectedBefore)){
   d.blocked='unsafe-rebase';blocked.add(d.operationId);continue;
  }
  client.stage(d.operationId,d.entityId,d.command);
  drafts.splice(drafts.indexOf(d),1);
 }
}
export function transition(value,space,device,method,args){
 const state=copy(value??empty(space,device));validate(state,space,device);
 const client=createProtocolClient(space,device,state.checkpoint),drafts=state.drafts,retired=state.retired;
 let result;
 if(method==='queueEdit'){
  const [operationId,entityId,patch]=args,command={type:'edit',patch};
  const c=client.checkpoint();
  if(client.state().resetRequired)throw Error('Bootstrap recovery required');
  uuid('operation',operationId);
  if(retired.includes(operationId)||drafts.some(d=>d.operationId===operationId)||c.pending.some(p=>p.operation.operationId===operationId)||c.conflicts.some(p=>p.operation.operationId===operationId)||c.finished.some(r=>r.operationId===operationId))throw Error('Operation already used');
  if(c.conflicts.some(p=>p.operation.entityId===entityId)||drafts.some(d=>d.entityId===entityId&&d.blocked!==null))throw Error('Unresolved entity conflict');
  const previous=drafts.filter(d=>d.entityId===entityId).at(-1),pending=c.pending.find(p=>p.operation.entityId===entityId);
  if(previous||pending){
   let before,afterOperationId;
   if(previous){before=predicted(previous.expectedBefore,previous.command);afterOperationId=previous.operationId}
   else{
    const row=c.confirmed.find(r=>r.id===entityId);
    if(pending.operation.command.type!=='edit'||row.revision!==pending.operation.baseRevision)throw Error('Wait for predecessor confirmation');
    before=predicted(row,pending.operation.command);afterOperationId=pending.operation.operationId;
   }
   checkOperation({workspaceId:space,deviceId:device,operationId,entityId,baseRevision:before.revision,command});
   drafts.push({operationId,entityId,afterOperationId,expectedBefore:before,command:copy(command),blocked:null});
   result={status:'deferred',operationId};
  }else result={status:'queued',operation:client.stage(operationId,entityId,command)};
 }else if(method==='stage'){
  if(retired.includes(args[0]))throw Error('Operation already used');
  if(drafts.some(d=>d.entityId===args[1]||d.operationId===args[0]))throw Error('Deferred edits exist');
  result=client.stage(...args);
 }else if(method==='discardDeferred'){
  const entityId=args[0],related=drafts.filter(d=>d.entityId===entityId);
  if(!related.length||related.some(d=>d.blocked===null))throw Error('Only blocked deferred edits can be discarded');
  for(const d of related)retired.push(d.operationId);
  for(let i=drafts.length-1;i>=0;i--)if(drafts[i].entityId===entityId)drafts.splice(i,1);
 }else if(['receiveBootstrap','receivePull','receiveReceipt','discardConflict'].includes(method)){
  result=client[method](...args);
 }else if(method==='state'||method==='nextPush'){
  result=method==='state'?{...client.state(),drafts:copy(drafts)}:client.nextPush();
 }else throw Error('Unknown durable transition');
 if(!['state','nextPush'].includes(method))promote(client,drafts);
 const next={checkpoint:client.checkpoint(),drafts,retired};validate(next,space,device);
 return {next,result:copy(result)};
}
// Independent records: header plus rows, queue items, receipts, conflicts, deferred edits.
// Array order is preserved explicitly; all writes occur in one adapter transaction.
export function encodeRecords(state){
 const {checkpoint:c,drafts,retired}=state,{confirmed,pending,finished,conflicts,...header}=c;
 const sections={confirmed,pending,finished,conflicts,drafts,retired};
 const records=new Map([['header',JSON.stringify({...header,counts:Object.fromEntries(Object.entries(sections).map(([k,v])=>[k,v.length]))})]]);
 for(const [kind,items] of Object.entries(sections))for(const [ordinal,item] of items.entries()){
  const id=kind==='retired'?item:kind==='confirmed'?item.id:kind==='pending'||kind==='conflicts'?item.operation.operationId:item.operationId;
  records.set(JSON.stringify([kind,id]),JSON.stringify({ordinal,item}));
 }
 return records;
}
export function decodeRecords(records){
 if(!records.size)return null;
 if(!records.has('header'))throw Error('Missing checkpoint header');
 const {counts,...header}=JSON.parse(records.get('header'));
 const sections={confirmed:[],pending:[],finished:[],conflicts:[],drafts:[],retired:[]};
 for(const [key,body] of records){
  if(key==='header')continue;
  const [kind,id]=JSON.parse(key),r=JSON.parse(body);
  if(!Object.hasOwn(sections,kind)||!Number.isSafeInteger(r.ordinal)||r.ordinal<0)throw Error('Invalid checkpoint record');
  const actual=kind==='retired'?r.item:kind==='confirmed'?r.item.id:kind==='pending'||kind==='conflicts'?r.item.operation.operationId:r.item.operationId;
  if(id!==actual||key!==JSON.stringify([kind,id]))throw Error('Checkpoint record identity mismatch');
  sections[kind].push(r);
 }
 if(!keys(counts,Object.keys(sections)))throw Error('Invalid checkpoint manifest');
 for(const [kind,items] of Object.entries(sections)){
  items.sort((a,b)=>a.ordinal-b.ordinal);
  if(items.length!==counts[kind]||items.some((r,i)=>r.ordinal!==i))throw Error('Incomplete checkpoint');
  sections[kind]=items.map(r=>r.item);
 }
 const {drafts,retired,...collections}=sections;return {checkpoint:{...header,...collections},drafts,retired};
}
export function bindDurableClient(store,space,device){
 uuid('workspace',space);uuid('device',device);
 const call=(method,...args)=>store.transact(space,device,records=>{
  const {next,result}=transition(decodeRecords(records),space,device,method,args);
  return {records:['state','nextPush'].includes(method)?records:encodeRecords(next),result};
 });
 return Object.fromEntries(['queueEdit','stage','discardDeferred','receiveBootstrap','receivePull','receiveReceipt','discardConflict','state','nextPush'].map(m=>[m,(...args)=>call(m,...args)]));
}
export async function drainDurable(client,connection,{pageSize=2,maxSteps=1000}={}){
 for(let i=0;i<maxSteps;i++){
  const s=await client.state();
  if(s.cursor===null||s.resetRequired){await client.receiveBootstrap(connection.bootstrap());continue}
  const op=await client.nextPush();if(op){await client.receiveReceipt(connection.push(op));continue}
  const page=connection.pull(s.cursor,pageSize);
  if(await client.receivePull(page)==='reset-required')continue;
  const next=await client.state();
  if(page.to===page.head&&!await client.nextPush()){
   if(next.pending.length)throw Error('Unsettled receipt');
   return next;
  }
 }
 throw Error('Sync step limit');
}
