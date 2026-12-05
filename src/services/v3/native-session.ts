import {canonical,uuid} from '../../core/v3/contracts.ts';
import {openV3Application} from './application.ts';
import {createV3NativeStore} from './native-sqlite.ts';
import {checkScope} from './transport.ts';
import type {Scope,Transport} from './transport.ts';
import type {RecordStore} from './record-store.ts';
import type {V3Session} from './web-session.ts';
type Invoke=<T>(cmd:string,args:Record<string,unknown>)=>Promise<T>;
// Native IPC uses optimistic CAS. Serialize application transactions within
// this session so a background sync cannot race a foreground page read.
export function serializeRecordStore(store:RecordStore):RecordStore{
 let tail:Promise<unknown>=Promise.resolve();
 return {transact(scope,mode,fn){
  const work=tail.then(()=>store.transact(scope,mode,fn));
  tail=work.catch(()=>{});return work;
 }};
}
export async function openV3NativeSession(owner:string,scope:Scope,transport:Transport,invoke:Invoke):Promise<V3Session>{
 uuid(owner,'account');checkScope(scope);
 const lease=await invoke<string>('native_v3_session_open',{owner,scope:canonical([scope.workspaceId,scope.deviceId,scope.generation])});
 uuid(lease,'lease');
 const release=()=>invoke<void>('native_v3_session_close',{lease});
 try{
  const app=await openV3Application(serializeRecordStore(createV3NativeStore(owner,invoke,lease)),scope,transport);
  let closing:Promise<void>|undefined;
  return {app,native:{invoke:<T>(cmd:string,args:Record<string,unknown>)=>invoke<T>(cmd,{...args,owner,scope:canonical([scope.workspaceId,scope.deviceId,scope.generation]),lease})},close:()=>closing??=(async()=>{try{await app.dispose()}finally{await release()}})()};
 }catch(e){await release();throw e}
}
