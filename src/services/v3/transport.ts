import {counter,exact,validateOperation,uuid} from '../../core/v3/contracts.ts';
import type {Bootstrap,Commit,Cursor,DeviceId,Operation,Receipt,WorkspaceId} from '../../core/v3/contracts.ts';
export type Scope={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
export type HandshakeRequest={protocolVersion:1;workspaceId:WorkspaceId;deviceId:DeviceId;createWorkspace:boolean};
export type Handshake=Scope&{protocolVersion:1};
export type Pull={status:'ok';head:Cursor;commits:Commit[]}|{status:'reset-required';head:Cursor};
export interface Transport{
 bootstrap():Promise<Bootstrap>;
 push(op:Operation):Promise<Receipt>;
 pull(cursor:Cursor,limit:number):Promise<Pull>;
 ack(cursor:Cursor):Promise<void>;
}
export function checkScope(v:unknown):asserts v is Scope{
 if(!exact(v,['workspaceId','deviceId','generation']))throw Error('invalid scope');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');counter(v.generation,'revision');
}
// Fetch adapter. The URL must be configured by the application; credentials
// are resolved at request time, never stored in the outbox.
function requester(base:URL,token:()=>Promise<string>,fetcher:typeof fetch,publishableKey?:string){
 if(base.username||base.password||base.search||base.hash)throw Error('invalid sync endpoint');
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('secure transport required');
 const call=async<T>(route:string,payload:unknown):Promise<T>=>{
  const access=await token();if(!access||/[\r\n]/.test(access))throw Error('authentication required');
  const url=new URL(base.href.replace(/\/$/,'')+'/'+route);
  const r=await fetcher(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:'Bearer '+access,...(publishableKey?{apikey:publishableKey}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('sync HTTP '+r.status);
  return await r.json() as T;
 };
 return call;
}
export async function handshakeV3(base:URL,request:HandshakeRequest,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string):Promise<Handshake>{
 const response=await requester(base,token,fetcher,publishableKey)<Handshake>('handshake',request);
 if(!exact(response,['protocolVersion','workspaceId','deviceId','generation'])||response.protocolVersion!==1||response.workspaceId!==request.workspaceId||response.deviceId!==request.deviceId)throw Error('invalid handshake reply');
 checkScope({workspaceId:response.workspaceId,deviceId:response.deviceId,generation:response.generation});return response;
}
export function createV3Transport(base:URL,scope:Scope,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string):Transport&{revoke(target:DeviceId):Promise<void>}{
 checkScope(scope);const call=requester(base,token,fetcher,publishableKey);
 return {
  async revoke(target){uuid(target,'device');await call('revoke',{...scope,targetDeviceId:target})},
  bootstrap:()=>call<Bootstrap>('bootstrap',scope),
  async ack(cursor){counter(cursor,'cursor');await call('ack',{...scope,cursor})},
  push(op){validateOperation(op);if(op.workspaceId!==scope.workspaceId||op.deviceId!==scope.deviceId||op.generation!==scope.generation)throw Error('scope mismatch');return call<Receipt>('push',op)},
  async pull(cursor,limit){
   counter(cursor,'cursor');if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid page size');
   const p=await call<Pull>('pull',{...scope,cursor,limit});
   if(p.status==='reset-required'){
    if(!exact(p,['status','head'])||BigInt(counter(p.head,'cursor'))<=BigInt(cursor))throw Error('invalid reset');
   }else if(!exact(p,['status','head','commits'])||p.status!=='ok'||!Array.isArray(p.commits)||p.commits.length>limit||BigInt(counter(p.head,'cursor'))<BigInt(cursor))throw Error('invalid pull');
   return p;
  }
 };
}
