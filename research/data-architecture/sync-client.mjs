// Deterministic protocol state machine. Persistence adapters commit its checkpoint atomically.
import {keys,uuid,id,checkOperation,canonical,compareRows,planTaskChange,revision} from './sync-command.mjs';
import {checkEnvelope,checkRow,checkReceipt,cursor} from './sync-protocol.mjs';
const copy=structuredClone;
export function createProtocolClient(space,device,initial=null){
 uuid('workspace',space);uuid('device',device);
 let head=null,rows=new Map(),reset=null;
 const pending=new Map(),finished=new Map(),conflicts=new Map();
 if(initial!==null){
  validateCheckpoint(initial,space,device);
  head=initial.cursor===null?null:cursor(initial.cursor);reset=initial.resetHead===null?null:cursor(initial.resetHead);
  rows=new Map(initial.confirmed.map(r=>[r.id,copy(r)]));
  for(const p of initial.pending)pending.set(p.operation.operationId,copy(p));
  for(const r of initial.finished)finished.set(r.operationId,copy(r));
  for(const p of initial.conflicts)conflicts.set(p.operation.operationId,copy(p));
 }
 const requireReady=()=>{if(head===null)throw Error('Bootstrap required')};
 const compareRow=(old,next,exact=false)=>{
  if(!old)return;
  const before=revision(old.revision),after=revision(next.revision);
  if(after<before||exact&&after!==before+1||after===before&&canonical(old)!==canonical(next))throw Error('Invalid row revision');
  if(old.lifecycle==='purged'&&canonical(old)!==canonical(next))throw Error('Tombstone changed');
 };
 function eligible(nextRows,nextHead){
  const ready=[];
  for(const [opId,p] of pending)if(p.receipt&&cursor(p.receipt.cursor)<=nextHead){
   const row=nextRows.get(p.operation.entityId);
   if(!row||revision(row.revision)<revision(p.receipt.revision))throw Error('Receipt not represented in confirmed state');
   ready.push(opId);
  }
  return ready;
 }
 const settle=ids=>{for(const opId of ids){const p=pending.get(opId);finished.set(opId,p.receipt);pending.delete(opId)}};
 function receiveBootstrap(message){
  checkEnvelope(message,space,['cursor','rows']);
  const nextHead=cursor(message.cursor);
  if(head!==null&&nextHead<head||reset!==null&&nextHead<reset)throw Error('Stale bootstrap');
  if(!Array.isArray(message.rows)||message.rows.length>100000)throw Error('Invalid bootstrap');
  const next=new Map();
  for(const row of message.rows){checkRow(row,space);if(next.has(row.id))throw Error('Duplicate row');compareRow(rows.get(row.id),row);next.set(row.id,copy(row))}
  // This prototype has no entity creation or physical removal after bootstrap.
  if(head!==null&&(rows.size!==next.size||[...rows.keys()].some(k=>!next.has(k))))throw Error('Bootstrap entity set changed');
  if(head!==null&&nextHead===head&&canonical([...rows.values()].sort(compareRows))!==canonical([...next.values()].sort(compareRows)))throw Error('Divergent bootstrap');
  const ready=eligible(next,nextHead);
  rows=next;head=nextHead;reset=null;settle(ready);
 }
 function receivePull(message){
  requireReady();
  if(message?.status==='reset-required'){
   checkEnvelope(message,space,['status','from','head','floor']);
   const floor=cursor(message.floor),serverHead=cursor(message.head);
   if(cursor(message.from)!==head||floor<=head||floor>serverHead)throw Error('Invalid reset');
   reset=Math.max(reset??0,serverHead);return 'reset-required';
  }
  checkEnvelope(message,space,['status','from','to','head','changes']);
  if(reset!==null)throw Error('Bootstrap recovery required');
  const from=cursor(message.from),to=cursor(message.to),serverHead=cursor(message.head);
  if(message.status!=='ok'||from!==head||to<from||to>serverHead||!Array.isArray(message.changes)||message.changes.length>199||message.changes.length!==to-from||to===from&&serverHead>from)throw Error('Invalid pull sequence');
  const next=new Map(rows);let groupEnd=from;
  for(const [i,change] of message.changes.entries()){
   if(!keys(change,['cursor','commitEnd','row'])||cursor(change.cursor)!==from+i+1)throw Error('Invalid change sequence');
   const seq=cursor(change.cursor),end=cursor(change.commitEnd);
   if(end<seq||end>to||end-seq>=100||seq<=groupEnd&&end!==groupEnd)throw Error('Incomplete commit group');
   groupEnd=end;
   const row=change.row;checkRow(row,space);if(!next.has(row.id))throw Error('Unknown changed entity');
   compareRow(next.get(row.id),row,true);next.set(row.id,copy(row));
  }
  const ready=eligible(next,to);
  rows=next;head=to;settle(ready);return 'ok';
 }
 function stage(operationId,entityId,command){
  requireReady();if(reset!==null)throw Error('Bootstrap recovery required');
  uuid('operation',operationId);id(entityId);
  if(pending.has(operationId)||finished.has(operationId)||conflicts.has(operationId))throw Error('Operation already used');
  if([...pending.values(),...conflicts.values()].some(p=>p.operation.entityId===entityId))throw Error('Unresolved entity operation');
  const row=rows.get(entityId);if(!row)throw Error('Unknown entity');
  const operation={workspaceId:space,deviceId:device,operationId,entityId,baseRevision:row.revision,command:copy(command)};
  checkOperation(operation);
  planTaskChange(row,command,()=>[...rows.values()].filter(r=>r.id!==entityId&&r.lifecycle==='active').sort(compareRows));
  pending.set(operationId,{operation,receipt:null});return copy(operation);
 }
 function receiveReceipt(receipt){
  requireReady();const opId=receipt?.operationId,p=pending.get(opId);
  if(!p){
   const existing=finished.get(opId)??conflicts.get(opId)?.receipt;
   if(existing&&canonical(existing)===canonical(receipt))return;
   throw Error('Unknown receipt');
  }
  checkReceipt(receipt,p.operation,space);
  if(p.receipt){if(canonical(p.receipt)!==canonical(receipt))throw Error('Receipt changed');return}
  if(receipt.status==='conflict'){
   pending.delete(opId);conflicts.set(opId,{operation:p.operation,receipt:copy(receipt)});return;
  }
  if(revision(receipt.revision)<revision(p.operation.baseRevision)||receipt.changed&&receipt.revision===p.operation.baseRevision)throw Error('Invalid receipt revision');
  if(cursor(receipt.cursor)<=head){
   const row=rows.get(p.operation.entityId);
   if(!row||revision(row.revision)<revision(receipt.revision))throw Error('Receipt not represented in confirmed state');
   pending.delete(opId);finished.set(opId,copy(receipt));
  }else p.receipt=copy(receipt);
 }
 // Consume a whole expected batch on a detached state first; no partial ack.
 function receiveBatchReceipt(reply,batchId,operationIds){
  checkEnvelope(reply,space,['batchId','deviceId','receipts','cursor']);
  uuid('operation',batchId);
  if(reply.batchId!==batchId||reply.deviceId!==device||!Array.isArray(operationIds)||!operationIds.length||operationIds.length>100||new Set(operationIds).size!==operationIds.length||!Array.isArray(reply.receipts)||reply.receipts.length!==operationIds.length)throw Error('Invalid batch receipt');
  const end=cursor(reply.cursor),candidate=createProtocolClient(space,device,checkpoint());
  for(const [i,r] of reply.receipts.entries()){
   if(r?.operationId!==operationIds[i]||r.status!=='accepted'||cursor(r.cursor)>end||i>0&&cursor(r.cursor)<cursor(reply.receipts[i-1].cursor))throw Error('Invalid batch member receipt');
   candidate.receiveReceipt(r);
  }
  if(reply.receipts.at(-1).cursor!==reply.cursor)throw Error('Invalid batch receipt cursor');
  const c=candidate.checkpoint();
  pending.clear();finished.clear();conflicts.clear();
  for(const p of c.pending)pending.set(p.operation.operationId,p);
  for(const r of c.finished)finished.set(r.operationId,r);
  for(const p of c.conflicts)conflicts.set(p.operation.operationId,p);
 }
 function discardConflict(opId){
  if(!conflicts.has(opId))throw Error('Unknown conflict');
  finished.set(opId,conflicts.get(opId).receipt);conflicts.delete(opId);
 }
 const confirmed=()=>copy([...rows.values()].sort(compareRows));
 // Local pending intentions are exposed separately: never overwrite confirmed remote data
 // while a conflict or accepted-but-not-pulled receipt remains unresolved.
 const state=()=>({cursor:head===null?null:String(head),resetRequired:reset!==null,confirmed:confirmed(),pending:copy([...pending.values()]),conflicts:copy([...conflicts.values()])});
 // Only the trusted batch-rejection adapter may retire never-committed members.
 function cancelRejectedMembers(ids){
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>!pending.has(id)||pending.get(id).receipt!==null))throw Error('Invalid rejected member state');
  for(const id of ids)pending.delete(id);
 }
 const nextPush=()=>reset!==null?null:copy([...pending.values()].find(p=>p.receipt===null)?.operation??null);
 const checkpoint=()=>({format:1,workspaceId:space,deviceId:device,cursor:head===null?null:String(head),resetHead:reset===null?null:String(reset),confirmed:confirmed(),pending:copy([...pending.values()]),finished:copy([...finished.values()]),conflicts:copy([...conflicts.values()])});
 return {stage,receiveBootstrap,receivePull,receiveReceipt,receiveBatchReceipt,cancelRejectedMembers,discardConflict,state,nextPush,checkpoint};
}
// Restoring a checkpoint validates cross-record identity, protocol and lifecycle.
export function validateCheckpoint(value,space,device){
 if(!keys(value,['format','workspaceId','deviceId','cursor','resetHead','confirmed','pending','finished','conflicts'])||value.format!==1||value.workspaceId!==space||value.deviceId!==device)throw Error('Invalid checkpoint scope');
 const head=value.cursor===null?null:cursor(value.cursor),reset=value.resetHead===null?null:cursor(value.resetHead);
 if(reset!==null&&(head===null||reset<=head))throw Error('Invalid checkpoint reset');
 for(const k of ['confirmed','pending','finished','conflicts'])if(!Array.isArray(value[k]))throw Error('Invalid checkpoint collection');
 if(head===null&&(reset!==null||['confirmed','pending','finished','conflicts'].some(k=>value[k].length)))throw Error('Unbootstrapped checkpoint contains data');
 const rows=new Map(),ops=new Set(),entities=new Set();
 for(const row of value.confirmed){checkRow(row,space);if(rows.has(row.id))throw Error('Duplicate checkpoint row');rows.set(row.id,row)}
 function receipt(r,o){checkReceipt(r,o,space);if(r.deviceId!==device)throw Error('Checkpoint device mismatch')}
 function operation(p,conflict){
  if(!keys(p,['operation','receipt']))throw Error('Invalid checkpoint operation');
  const o=p.operation;checkOperation(o);
  if(o.workspaceId!==space||o.deviceId!==device||!rows.has(o.entityId)||ops.has(o.operationId)||entities.has(o.entityId)||revision(o.baseRevision)>revision(rows.get(o.entityId).revision))throw Error('Invalid checkpoint operation identity');
  ops.add(o.operationId);entities.add(o.entityId);
  if(conflict&&p.receipt===null)throw Error('Missing conflict receipt');
  if(p.receipt!==null){
   receipt(p.receipt,o);
   if(conflict?p.receipt.status!=='conflict':p.receipt.status!=='accepted'||cursor(p.receipt.cursor)<=head||revision(p.receipt.revision)<revision(o.baseRevision)||p.receipt.changed&&p.receipt.revision===o.baseRevision)throw Error('Invalid checkpoint receipt state');
  }
 }
 for(const p of value.pending)operation(p,false);
 for(const p of value.conflicts)operation(p,true);
 for(const r of value.finished){
  if(!r||ops.has(r.operationId)||!rows.has(r.entityId))throw Error('Invalid finished receipt');
  uuid('operation',r.operationId);receipt(r,{operationId:r.operationId,deviceId:device,entityId:r.entityId});
  if(r.status==='accepted'&&(cursor(r.cursor)>head||revision(r.revision)>revision(rows.get(r.entityId).revision)))throw Error('Unrepresented finished receipt');
  ops.add(r.operationId);
 }
}
// Deterministic transport fixture. Lost response does not imply failed commit.
export function drainClient(client,connection,{pageSize=2,maxSteps=1000}={}){
 for(let i=0;i<maxSteps;i++){
  const state=client.state();
  if(state.cursor===null||state.resetRequired){client.receiveBootstrap(connection.bootstrap());continue}
  const operation=client.nextPush();
  if(operation){client.receiveReceipt(connection.push(operation));continue}
  const page=connection.pull(state.cursor,pageSize);
  if(client.receivePull(page)==='reset-required')continue;
  if(page.to===page.head){if(client.state().pending.length)throw Error('Unsettled receipt');return client.state()}
 }
 throw Error('Sync step limit');
}
