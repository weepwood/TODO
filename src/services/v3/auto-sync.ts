import {SyncTransportError} from './transport.ts';
import {AccountChanged} from './account-host.ts';
import type {V3Application} from './web-session.ts';
export type AutoSyncState={phase:'idle'|'syncing'|'offline'|'error'|'blocked';message:string};
type SyncApp=Pick<V3Application,'sync'|'subscribe'|'syncState'>;
export function startV3AutoSync(app:SyncApp,environment:{online:()=>boolean;visible:()=>boolean;listen:(wake:()=>void)=>()=>void;report:(s:AutoSyncState)=>void},policy={debounce:800,poll:15000,maxBackoff:120000}){
 let stopped=false,running:Promise<void>|null=null,timer:ReturnType<typeof setTimeout>|undefined,failures=0,terminal=false;
 const report=(phase:AutoSyncState['phase'],message='')=>{if(!stopped)environment.report({phase,message})};
 const schedule=(delay:number)=>{if(stopped||terminal)return;clearTimeout(timer);timer=setTimeout(()=>{void run()},delay)};
 const run=async()=>{
  if(stopped||terminal||running)return;
  if(!environment.visible()){schedule(policy.poll);return}
  if(!environment.online()){report('offline');schedule(policy.poll);return}
  report('syncing');
  running=(async()=>{
   try{await app.sync();failures=0;const state=await app.syncState();if(state.first?.blocked){report('blocked','存在待处理的同步冲突')}else report('idle')}
   catch(e){
    if(e instanceof AccountChanged||e instanceof SyncTransportError&&!e.retryable){terminal=true;report('blocked',String(e.message))}
    else{failures++;report('error',e instanceof Error?e.message:'同步失败')}
   }
  })();
  try{await running}finally{running=null;schedule(Math.min(policy.maxBackoff,policy.poll*2**Math.min(failures,8)))}
 };
 const wake=()=>{if(!running&&!terminal)schedule(policy.debounce)};
 const unsub=app.subscribe(wake),unlisten=environment.listen(wake);schedule(0);
 return {retry(){terminal=false;failures=0;wake()},async close(){stopped=true;clearTimeout(timer);unsub();unlisten();await running}};
}
