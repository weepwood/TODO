import {acquireNativeTransition,assertNativeTransitionReady} from './services/native-transition.js';
import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {initialState,migrateState,STORAGE_KEY} from './core/domain.js';
import {scopedStorage} from './services/cloud-core.js';
import {createNativeActivationCoordinator} from './services/native-activation.js';
import {STORE_KEYS,migrationStore,createNativeStore,attachNativeLifecycle,createNativeWorkspaceRegistry} from './services/native-store.js';
import {native,mobileNative,desktopNative} from './platform/runtime.js';
import {requireMobileNotificationPermission} from './platform/android/notifications.js';
export {native,desktopNative,mobileNative} from './platform/runtime.js';
export {useNativeShortcut,useNativeShortcutStatus,useNativeQuit,nativeOpenCapture,useDirectCapture,useCliOperations} from './platform/desktop/native.jsx';
const nativeActivation=createNativeActivationCoordinator(invoke);
const nativeWorkspaces=createNativeWorkspaceRegistry(async scope=>{
 const raw=await invoke('native_load_store',{scope});
 const legacyStorage=scopedStorage(window.localStorage,scope==='guest'?null:scope);
 const existing=raw!=null,legacy={};
 if(!existing)for(const key of STORE_KEYS){const value=legacyStorage.getItem(key);if(value!==null)legacy[key]=value}
 const mirror=existing?null:await invoke('native_load',{scope});
 const saved=existing?JSON.parse(raw):null;
 if(existing&&saved==null)throw Error('SQLite 主存储记录无效');
 const values=migrationStore(saved,mirror,legacy);
 if(!values[STORAGE_KEY])values[STORAGE_KEY]=JSON.stringify(initialState());
 if(!existing)await invoke('native_write_store',{scope,store:JSON.stringify(values)});
 return createNativeStore(values,s=>invoke('native_write_store',{scope,store:JSON.stringify(s)}),()=>{},desktopNative?(s,receipt)=>invoke('native_cli_write_store',{scope,store:JSON.stringify(s),receipt}):null);
});
export async function prepareNativeTransition(){
 const releaseUI=acquireNativeTransition();let releaseStore;
 try{releaseStore=await nativeWorkspaces.prepareTransition();assertNativeTransitionReady();return()=>{releaseStore();releaseUI()}}
 catch(e){releaseStore?.();releaseUI();throw e}
}
export function useNativeHydration(uid){
 const [result,setResult]=useState({ready:!native,storage:null,error:'',pending:false,saveError:''});
 useEffect(()=>{if(!native)return;let cancelled=false,workspace,unsubscribe;const scope=uid||'guest',lease=nativeActivation.claim(scope);(async()=>{
  try{
   if(!await lease.ready||cancelled)return;
   workspace=nativeWorkspaces.claim(scope);
   const storage=await workspace.ready;
   if(cancelled||!storage||!lease.current())return;
   const activated=await lease.activate();
   if(!cancelled&&activated){
    const status=storage.getStatus();
    setResult({ready:true,storage,error:'',pending:status.pending,saveError:status.error});
    unsubscribe=storage.subscribe(status=>{if(!cancelled)setResult(old=>({...old,pending:status.pending,saveError:status.error}))});
   }
  }catch(e){if(!cancelled)setResult({ready:true,storage:null,error:String(e),pending:false,saveError:''})}
 })();return()=>{cancelled=true;unsubscribe?.();workspace?.release();lease.release().catch(()=>{})}},[uid]);
 return result
}
export function useNativeLifecycle(storage){useEffect(()=>{if(!native||!storage)return;let disposed=false,unlisten;const cleanup=attachNativeLifecycle(storage,document,window);if(!mobileNative)listen('todo-native-pause',()=>{if(!disposed)window.dispatchEvent(new Event('todo-native-pause'))}).then(fn=>{if(disposed)fn();else unlisten=fn}).catch(()=>{});return()=>{disposed=true;cleanup();unlisten?.()}},[storage])}
export async function nativeGuestState(){
 return nativeWorkspaces.readCommitted('guest',STORAGE_KEY,async()=>{
  const raw=await invoke('native_load_store',{scope:'guest'});
  if(raw!=null){const saved=JSON.parse(raw);if(saved==null)throw Error('SQLite 访客存储无效');return migrationStore(saved,null,{})[STORAGE_KEY]}
  const legacy={};for(const key of STORE_KEYS){const value=window.localStorage.getItem(key);if(value!==null)legacy[key]=value}
  const mirror=await invoke('native_load',{scope:'guest'});
  return migrationStore(null,mirror,legacy)[STORAGE_KEY]??null
 })
}
export async function nativeNotify(uid,event){if(!native)return;if(mobileNative)await requireMobileNotificationPermission(invoke);return invoke('native_notify',{scope:uid||'guest',taskId:event.taskId,at:event.at,title:event.title})}

export async function nativeRecoveryPayload(uid){
 const scope=uid||'guest',legacy=scopedStorage(window.localStorage,uid);
 const results=await Promise.allSettled([invoke('native_load_store',{scope}),invoke('native_load',{scope})]);
 const legacyStore={},errors=results.filter(r=>r.status==='rejected').map(r=>String(r.reason));
 for(const key of STORE_KEYS){try{const raw=legacy.getItem(key);if(raw!==null)legacyStore[key]=raw}catch(e){errors.push('旧存储 '+key+'：'+String(e))}}
 return {scope,sqliteStore:results[0].status==='fulfilled'?results[0].value:null,sqliteMirror:results[1].status==='fulfilled'?results[1].value:null,legacy:legacyStore[STORAGE_KEY]??null,legacyStore,errors};
}

export async function nativeTestNotification(){if(mobileNative)await requireMobileNotificationPermission(invoke,{request:true});return invoke("native_test_notification")}
