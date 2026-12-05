import {canonical,uuid} from '../../core/v3/contracts.ts';
import {openV3Application} from './application.ts';
import {openV3IndexedDB} from './indexeddb.ts';
import {checkScope} from './transport.ts';
import type {Scope,Transport} from './transport.ts';
export type V3Application=Awaited<ReturnType<typeof openV3Application>>;
export type V3Session={app:V3Application;close:()=>Promise<void>;native?:{invoke:<T>(cmd:string,args:Record<string,unknown>)=>Promise<T>}};
/** Bind only after the host has resolved an authenticated account and scope.
 * Keep the lock until all already-started operations settle. Do not silently
 * fall back to an unlocked writer, even if IndexedDB itself supports CAS. */
export async function openV3WebSession(owner:string,scope:Scope,transport:Transport,locks:LockManager|undefined=globalThis.navigator?.locks):Promise<V3Session>{
 if(owner!=='guest')uuid(owner,'account');checkScope(scope);
 if(!locks)throw Error('V3 workspace lock unavailable');
 const name='todo-v3-session:'+canonical([owner,scope.workspaceId,scope.deviceId]);
 let release!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve});
 let resolveSession!:(s:V3Session)=>void,rejectSession!:(e:unknown)=>void;
 const ready=new Promise<V3Session>((resolve,reject)=>{resolveSession=resolve;rejectSession=reject});
 const request=locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>{
  if(!lock)throw Error('V3 workspace already open');
  const store=await openV3IndexedDB(owner);
  try{
   const app=await openV3Application(store,scope,transport);
   let closing:Promise<void>|undefined;
   resolveSession({app,close:()=>closing??=(async()=>{try{await app.dispose()}finally{release()}await request})()});
   await held;
  }finally{store.close()}
 });
 void request.catch(rejectSession);
 return ready;
}
