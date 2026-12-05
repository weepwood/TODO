import {STORAGE_KEY,BACKUP_KEY,migrateState,saveState} from '../core/domain.js';
import {canonical} from './cloud-core.js';
export const STORE_KEYS=[STORAGE_KEY,BACKUP_KEY,BACKUP_KEY+'-at',BACKUP_KEY+'-corrupt','todo-cloud-meta','todo-cloud-base','todo-conflict-backup','todo-field-merge-backup','todo-native-migration-backup'];
export function migrationStore(saved,mirror,legacy){
 if(saved!=null){if(!saved||typeof saved!=='object'||Array.isArray(saved)||typeof saved[STORAGE_KEY]!=='string'||!saved[STORAGE_KEY])throw Error('SQLite 主存储缺少工作空间');migrateState(JSON.parse(saved[STORAGE_KEY]));return saved}
 const output={...legacy},hasLegacy=Object.hasOwn(legacy,STORAGE_KEY);
 const local=hasLegacy?migrateState(JSON.parse(legacy[STORAGE_KEY])):null;
 if(mirror!=null){
  const db=migrateState(JSON.parse(mirror));
  if(hasLegacy){
   if(canonical(db)!==canonical(local)){
    // Old versions saved WebView first, then mirrored SQLite asynchronously.
    // Keep the browser version and retain the complete independent SQLite copy.
    output['todo-native-migration-backup']=mirror;
   }
  }else{output[STORAGE_KEY]=mirror;delete output['todo-cloud-meta']}
 }else if(!hasLegacy&&Object.keys(legacy).length)throw Error('旧工作空间主数据缺失，请导出恢复数据');
 return output
}
export function createNativeStore(initial,write,onStatus=()=>{},writeCli=null){
 let values={...initial},committed={...initial},running=false,error='',scheduled=false;let waiters=[],barriers=[],lastCli=null;const listeners=new Set([onStatus]);
 const same=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
 const getStatus=()=>({pending:running||scheduled||barriers.length>0||!same(values,committed),error});
 const status=()=>{const value=getStatus();for(const fn of listeners)fn(value)};
 async function drain(){
  if(running)return;scheduled=false;running=true;error='';status();
  try{while(barriers.length||!same(values,committed)){const barrier=barriers[0],snapshot=barrier?barrier.snapshot:{...values};if(barrier){await writeCli(snapshot,barrier.receipt);barriers.shift()}else await write(snapshot);committed=snapshot}}
  catch(e){error=String(e)}
  finally{running=false;const done=!error&&!barriers.length&&same(values,committed);for(const resolve of waiters.splice(0))resolve(done);status()}
 }
 function schedule(){if(running||scheduled)return;scheduled=true;status();queueMicrotask(drain)}
 const api={getItem:key=>values[key]??null,setItem(key,value){if(!STORE_KEYS.includes(key))throw Error('unsupported workspace storage key');const v=String(value);if(values[key]===v)return;values[key]=v;schedule()},removeItem(key){if(Object.hasOwn(values,key)){delete values[key];schedule()}},flush(){if(!running&&!scheduled&&!barriers.length&&same(values,committed))return Promise.resolve(true);return new Promise(resolve=>{waiters.push(resolve);schedule()})},retry:schedule,getStatus,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn)}};
 if(writeCli)api.stageCliWorkspace=(data,receipt)=>{
  if(lastCli===receipt.id)return;
  // saveState updates values synchronously; microtask drain cannot interleave.
  saveState(api,data);barriers.push({snapshot:{...values},receipt});lastCli=receipt.id;schedule();
 };
 return api;
}

// Native background events are best-effort flushes, not a guarantee of OS shutdown time.
export function attachNativeLifecycle(storage,doc,win){
 if(!storage?.flush)return ()=>{};
 let active=true,inFlight=false;
 const flush=()=>{const status=storage.getStatus?.();if(!active||inFlight||!status?.pending||status.error)return;
  inFlight=true;Promise.resolve().then(()=>storage.flush()).catch(()=>{}).finally(()=>{inFlight=false})};
 const visibility=()=>{if(doc.visibilityState==='hidden')flush()};
 doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',flush);win.addEventListener("blur",flush);win.addEventListener("todo-native-pause",flush);
 return ()=>{active=false;doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',flush);win.removeEventListener("blur",flush);win.removeEventListener("todo-native-pause",flush)};
}

// One mutable store per scope in the main WebView. Keep only active or
// uncommitted stores; a late callback from a retired lease cannot edit them.
export function createNativeWorkspaceRegistry(load){
 const entries=new Map();let transition=null;
 const writable=()=>{if(transition)throw Error("正在安全退出或安装更新，请稍后重试")};
 const collect=entry=>{
  if(!entry.owner&&entry.store&&!entry.store.getStatus().pending&&entries.get(entry.scope)===entry){
   entries.delete(entry.scope);entry.unsubscribe?.();
  }
 };
 async function flushAll(){
  try{const batch=[...entries.values()];const results=await Promise.all(batch.map(async entry=>(await entry.loading).flush()));return results.every(Boolean)&&[...entries.values()].every(entry=>entry.store&&!entry.store.getStatus().pending)}catch{return false}
 }
 return {
  claim(scope){
   writable();
   let entry=entries.get(scope);
   if(!entry){
    entry={scope,owner:null,store:null};entries.set(scope,entry);
    entry.loading=Promise.resolve().then(()=>load(scope)).then(store=>{
     entry.store=store;entry.unsubscribe=store.subscribe(()=>collect(entry));collect(entry);return store
    },error=>{if(entries.get(scope)===entry)entries.delete(scope);throw error});
   }
   const token={};entry.owner=token;
   const current=()=>entry.owner===token;
   const guard=()=>{if(!current())throw Error('工作空间作用域已切换');writable()};
   const ready=entry.loading.then(store=>current()?{
    getItem:store.getItem,getStatus:store.getStatus,
    setItem(...args){guard();return store.setItem(...args)},
    removeItem(...args){guard();return store.removeItem(...args)},
    flush:()=>current()?store.flush():Promise.resolve(false),
    retry(){guard();return store.retry()},
    ...(typeof store.stageCliWorkspace==='function'?{stageCliWorkspace(data,receipt){guard();return store.stageCliWorkspace(data,receipt)}}:{}),
    subscribe(fn){return store.subscribe(status=>{if(current())fn(status)})}
   }:null);
   return {ready,release(){if(current()){entry.owner=null;collect(entry)}}};
  },
  flushAll,
  async prepareTransition(){
   writable();const token={};transition=token;
   const release=()=>{if(transition===token)transition=null};
   try{if(!await flushAll())throw Error('SQLite 保存失败，已取消退出或安装，请重试保存');return release}
   catch(e){release();throw e}
  },
  async readCommitted(scope,key,readDisk){
   const entry=entries.get(scope);
   if(!entry){
    const raw=await readDisk();
    if(entries.has(scope))throw Error('访客工作空间已重新打开，请重试导入');
    return raw
   }
   const store=await entry.loading;
   if(!await store.flush()||store.getStatus().pending)throw Error('访客工作空间尚未安全保存，请重试保存后再导入');
   if(entries.has(scope)&&entries.get(scope)!==entry)throw Error('访客工作空间已变化，请重试导入');
   return store.getItem(key)
  }
 }
}
