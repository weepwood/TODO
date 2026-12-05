// In-memory client protocol model. Does not replace the durable SQLite/IDB adapters.
import {keys,uuid,id,checkOperation,canonical,compareRows,planTaskChange,revision} from './sync-command.mjs';
import {checkEnvelope,checkRow,checkReceipt,cursor} from './sync-protocol.mjs';
const copy=structuredClone;
export function createProtocolClient(space,device){
 uuid('workspace',space);uuid('device',device);
 let head=null,rows=new Map(),reset=null;
 const pending=new Map(),finished=new Map(),conflicts=new Map();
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
  if(message.status!=='ok'||from!==head||to<from||to>serverHead||!Array.isArray(message.changes)||message.changes.length>100||message.changes.length!==to-from||to===from&&serverHead>from)throw Error('Invalid pull sequence');
  const next=new Map(rows);
  for(const [i,change] of message.changes.entries()){
   if(!keys(change,['cursor','row'])||cursor(change.cursor)!==from+i+1)throw Error('Invalid change sequence');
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
 function discardConflict(opId){
  if(!conflicts.has(opId))throw Error('Unknown conflict');
  finished.set(opId,conflicts.get(opId).receipt);conflicts.delete(opId);
 }
 const confirmed=()=>copy([...rows.values()].sort(compareRows));
 // Local pending intentions are exposed separately: never overwrite confirmed remote data
 // while a conflict or accepted-but-not-pulled receipt remains unresolved.
 const state=()=>({cursor:head===null?null:String(head),resetRequired:reset!==null,confirmed:confirmed(),pending:copy([...pending.values()]),conflicts:copy([...conflicts.values()])});
 const nextPush=()=>copy([...pending.values()].find(p=>p.receipt===null)?.operation??null);
 return {stage,receiveBootstrap,receivePull,receiveReceipt,discardConflict,state,nextPush};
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
