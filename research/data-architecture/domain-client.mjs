// Persistent V2 command-batch client over the existing SQLite/IndexedDB adapter contract.
import {canonical,keys,uuid} from './sync-command.mjs';
import {cursor} from './sync-protocol.mjs';
import {encode,decode,prepareDomainDelta,finishDomainDelta,validateDomainState} from './domain-image.mjs';
const copy=structuredClone;
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const fingerprint=records=>canonical([...records].sort(([a],[b])=>a<b?-1:a>b?1:0));
function unpack(records,space,device){
 if(!records.size)return {workspaceId:space,deviceId:device,cursor:null,resetHead:null,pending:null,used:[],state:null};
 if(!records.has('domain-header'))throw Error('Missing domain checkpoint');
 const h=JSON.parse(records.get('domain-header'));
 if(!keys(h,['workspaceId','deviceId','cursor','resetHead','pending','used'])||h.workspaceId!==space||h.deviceId!==device||!Array.isArray(h.used))throw Error('Invalid domain checkpoint');
 cursor(h.cursor);if(h.resetHead!==null&&cursor(h.resetHead)<=cursor(h.cursor))throw Error('Invalid reset head');
 const ids=new Set();for(const op of h.used){uuid('operation',op);if(ids.has(op))throw Error('Duplicate retired identity');ids.add(op)}
 const rows=new Map();
 for(const [k,v] of records){if(k==='domain-header')continue;if(!k.startsWith('domain:'))throw Error('Foreign checkpoint record');rows.set(k.slice(7),v)}
 const state=decode(rows);validateDomainState(state);
 if(h.pending){
  const {request:r,receipt,blocked}=h.pending;
  if(!keys(h.pending,['request','receipt','blocked'])||!keys(r,['workspaceId','deviceId','operationId','baseCursor','commands'])||r.workspaceId!==space||r.deviceId!==device||cursor(r.baseCursor)>cursor(h.cursor)||!Array.isArray(r.commands)||!r.commands.length||r.commands.length>100||ids.has(r.operationId))throw Error('Invalid pending domain request');
  uuid('operation',r.operationId);
  if(blocked!==null&&!['revision-conflict','expired-baseline'].includes(blocked)||receipt!==null&&blocked!==null)throw Error('Invalid pending outcome');
  if(receipt!==null){checkReceipt(receipt,r);if(cursor(receipt.cursor)<=cursor(h.cursor))throw Error('Unsettled domain receipt')}
 }
 return {...h,state};
}
function pack(value){
 const {state,...header}=value,records=new Map([['domain-header',canonical(header)]]);
 for(const [k,v] of encode(state))records.set('domain:'+k,v);
 return records;
}
function checkReceipt(r,request){
 if(!keys(r,['workspaceId','operationId','cursor','changed'])||r.workspaceId!==request.workspaceId||r.operationId!==request.operationId||typeof r.changed!=='boolean'||cursor(r.cursor)<cursor(request.baseCursor)||r.changed&&r.cursor===request.baseCursor)throw Error('Invalid domain receipt');
}
function settle(s){
 if(s.pending?.receipt&&cursor(s.pending.receipt.cursor)<=cursor(s.cursor)){
  s.used.push(s.pending.request.operationId);s.pending=null;
 }
}
export function bindDomainClient(store,space,device){
 uuid('workspace',space);uuid('device',device);
 const transact=fn=>store.transact(space,device,records=>{
  const state=unpack(records,space,device),{next,result}=fn(state,records);
  return {records:next?pack(next):records,result:copy(result)};
 });
 const state=()=>transact(s=>({result:s}));
 function bootstrap(snapshot){
  return transact(s=>{
   if(!keys(snapshot,['workspaceId','cursor','state'])||snapshot.workspaceId!==space)throw Error('Invalid domain bootstrap');
   const h=cursor(snapshot.cursor);validateDomainState(snapshot.state);
   if(s.cursor!==null&&(h<cursor(s.cursor)||s.resetHead!==null&&h<cursor(s.resetHead)||h===cursor(s.cursor)&&canonical(snapshot.state)!==canonical(s.state)))throw Error('Stale domain bootstrap');
   s.state=copy(snapshot.state);s.cursor=snapshot.cursor;s.resetHead=null;settle(s);return {next:s};
  });
 }
 function stage(operationId,commands){
  return transact(s=>{
   uuid('operation',operationId);
   if(s.cursor===null||s.resetHead!==null||s.pending!==null||s.used.includes(operationId)||!Array.isArray(commands)||!commands.length||commands.length>100)throw Error('Domain command unavailable');
   // Persist the immutable request before making it available to transport.
   const request={workspaceId:space,deviceId:device,operationId,baseCursor:s.cursor,commands:copy(commands)};
   s.pending={request,receipt:null,blocked:null};return {next:s,result:request};
  });
 }
 const nextPush=()=>transact(s=>({result:s.resetHead===null&&s.pending?.receipt===null&&s.pending?.blocked===null?s.pending.request:null}));
 function receiveReceipt(r){
  return transact(s=>{
   if(!s.pending){if(s.used.includes(r?.operationId))return {};throw Error('Unknown domain receipt')}
   checkReceipt(r,s.pending.request);
   if(s.pending.blocked!==null)throw Error('Domain request blocked');
   if(s.pending.receipt!==null&&canonical(s.pending.receipt)!==canonical(r))throw Error('Domain receipt changed');
   s.pending.receipt=copy(r);settle(s);return {next:s};
  });
 }
 function block(request,reason){
  return transact(s=>{
   if(!s.pending||s.pending.receipt!==null||canonical(s.pending.request)!==canonical(request)||!['revision-conflict','expired-baseline'].includes(reason))throw Error('Invalid domain conflict');
   s.pending.blocked=reason;return {next:s};
  });
 }
 function discardConflict(){
  return transact(s=>{if(!s.pending?.blocked)throw Error('No blocked domain request');s.used.push(s.pending.request.operationId);s.pending=null;return {next:s}});
 }
 function requireReset(head){
  return transact(s=>{if(s.cursor===null||cursor(head)<=cursor(s.cursor))throw Error('Invalid domain reset');s.resetHead=String(Math.max(cursor(head),s.resetHead===null?0:cursor(s.resetHead)));return {next:s}});
 }
 async function receiveFrame(frame){
  // WebCrypto cannot run inside an IndexedDB transaction. Capture the exact
  // base, validate outside, then CAS the entire checkpoint on commit.
  const base=await transact((s,records)=>({result:{state:s,fingerprint:fingerprint(records)}}));
  if(base.state.cursor===null||base.state.resetHead!==null)throw Error('Domain bootstrap required');
  const prepared=prepareDomainDelta({workspaceId:space,cursor:base.state.cursor,state:base.state.state},frame);
  const digest=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prepared.digestInput)));
  if(digest!==prepared.expectedDigest)throw Error('Incomplete transaction delta');
  const snapshot=finishDomainDelta(prepared);
  return transact((s,records)=>{
   if(fingerprint(records)!==base.fingerprint)throw Error('Concurrent domain checkpoint change');
   s.state=snapshot.state;s.cursor=snapshot.cursor;settle(s);return {next:s};
  });
 }
 return {state,bootstrap,stage,nextPush,receiveReceipt,block,discardConflict,requireReset,receiveFrame};
}
export async function drainDomain(client,connection,{maxSteps=1000}={}){
 for(let i=0;i<maxSteps;i++){
  const s=await client.state();
  if(s.cursor===null||s.resetHead!==null){await client.bootstrap(connection.bootstrap());continue}
  const request=await client.nextPush();
  if(request){
   let receipt;
   try{receipt=connection.push(request)}catch(e){
    if(!['Domain revision conflict','Expired write baseline'].includes(e.message))throw e;
    await client.block(request,e.message==='Expired write baseline'?'expired-baseline':'revision-conflict');continue;
   }
   await client.receiveReceipt(receipt);continue;
  }
  const page=connection.pull(s.cursor,20);
  if(page.status==='reset-required'){await client.requireReset(page.head);continue}
  for(const frame of page.frames)await client.receiveFrame(frame);
  const current=await client.state();
  if(current.cursor===page.head){if(current.pending&&!current.pending.blocked)throw Error('Unsettled domain request');return current}
 }
 throw Error('Domain sync step limit');
}
