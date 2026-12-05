import type {WorkspaceBase} from '../core/workspace.types.ts';
import type {EditOptions,RawEdit} from '../core/workspace-edit.ts';
import type {CliReceipt,CliResult} from '../core/workspace-history.ts';
type SnapshotStage={stageWorkspace(data:WorkspaceBase):void};
type LegacyStorage=Pick<Storage,'getItem'|'setItem'>;
type PersistStorage=(SnapshotStage|LegacyStorage)&Partial<SnapshotStage&LegacyStorage>&{
 stageCliWorkspace?:(data:WorkspaceBase,result:CliResult)=>void;
 getStatus?:()=>{pending:boolean;error?:unknown};
};
type DraftRef={current:{current:WorkspaceBase;staged:WorkspaceBase|null}};
type PersistenceArgs={storage:PersistStorage;data:WorkspaceBase;blocked:boolean;storageError:unknown;pilot:boolean;native:boolean;reportError:(message:string)=>void;cliReceipt?:CliReceipt|null;clearCliReceipt?:(id:string)=>void};
import {registerNativeTransitionGuard} from '../services/native-transition.js';
import {useMemo,useRef,useEffect,useLayoutEffect} from 'react';
import {saveState} from '../core/domain.js';
import {createWorkspaceEditor} from '../core/workspace-edit.ts';
export {createWorkspaceEditor,applyWorkspaceEdit} from '../core/workspace-edit.ts';

// Keep memoized callbacks outside the App render's lexical environment.
// Otherwise alternating memoized callbacks can retain earlier renders and
// their derived task arrays even after the bounded undo window has expired.
export function useWorkspaceEdit(rawEdit:RawEdit,{session,allowAutomation,rules}:EditOptions&{session:string}){
 return useMemo(()=>createWorkspaceEditor(rawEdit,{session,allowAutomation,rules}),[rawEdit,session,allowAutomation,rules]);
}

export function createWorkspacePersister(storage:PersistStorage,data:WorkspaceBase,blocked:boolean,draft:DraftRef,reportError:(message:string)=>void,cliReceipt?:CliReceipt|null):()=>boolean{
 return ()=>{
  if(blocked)return false;
  try{
   if(cliReceipt&&storage.stageCliWorkspace)storage.stageCliWorkspace(cliReceipt.data,cliReceipt.result);
   if(storage.stageWorkspace)storage.stageWorkspace(data);else if(storage.getItem&&storage.setItem)saveState(storage,data);else throw Error('workspace storage unavailable');
   draft.current.staged=data;reportError('');return true;
  }catch(e){
   reportError(e&&typeof e==='object'&&'name' in e&&e.name==='QuotaExceededError'?'本地存储空间不足，当前修改尚未保存。请先导出数据。':'本地保存失败，当前修改尚未保存。请先导出数据。');return false;
  }
 };
}
export function useWorkspacePersistence({storage,data,blocked,storageError,pilot,native,reportError,cliReceipt,clearCliReceipt}:PersistenceArgs){
 const draft=useRef<DraftRef['current']>({current:data,staged:null});
 draft.current.current=data;
 useLayoutEffect(()=>{if(native){const release=registerNativeTransitionGuard(()=>blocked||draft.current.current===draft.current.staged);return()=>{release()}}},[native,blocked]);
 const persist=useMemo(()=>createWorkspacePersister(storage,data,blocked,draft,reportError,cliReceipt),[storage,data,blocked,reportError,cliReceipt]);
 useEffect(()=>{if(persist()&&cliReceipt&&storage.stageCliWorkspace)clearCliReceipt?.(cliReceipt.result.id)},[persist,cliReceipt,storage,clearCliReceipt]);
 useEffect(()=>{
  if(native||(!pilot&&(!storageError||blocked)))return;
  const guard=(e:BeforeUnloadEvent)=>{
   if(pilot&&!storageError&&draft.current.current===draft.current.staged&&!storage.getStatus?.().pending&&!storage.getStatus?.().error)return;
   e.preventDefault();e.returnValue='';
  };
  window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);
 },[native,pilot,storageError,blocked,storage]);
 return persist;
}
