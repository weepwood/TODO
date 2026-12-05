import {reconcileTaskLinks} from './advanced.ts';
import {reconcileCustomStatuses} from './task-status.ts';
import {recordTaskChanges} from './task-activity.ts';
import type {WorkspaceBase} from './workspace.types.ts';
import type {ActivityMeta} from './task-activity.types.ts';
import type {WorkspaceEdit} from './workspace-edit.ts';
export type CliResult={id:string;status:'saved';result:Record<string,unknown>}|{id:string;status:'cancelled';result:{code:string;error:string}};
export interface CliReceipt {data:WorkspaceBase;result:CliResult}
export interface HistoryState {data:WorkspaceBase;past:WorkspaceBase[];future:WorkspaceBase[];sequence?:number;cliReceipt?:CliReceipt|null}
export type HistoryAction=(
 |{type:'edit'|'system'|'audit';value:WorkspaceEdit;meta?:ActivityMeta;record?:boolean}
 |{type:'undo'|'redo';meta:ActivityMeta}
 |{type:'cli';expected:WorkspaceBase;next:WorkspaceBase;result:CliResult}
 |{type:'cli-clear';id:string}
)&{sequence?:number};
export function historyReducer(state:HistoryState,action:HistoryAction):HistoryState{
 if(action.type==='cli-clear')return state.cliReceipt?.result.id===action.id?{...state,cliReceipt:null}:state;
 if(action.type==='cli'){
  // The exact prepared snapshot is checked again in the reducer. If a UI,
  // sync, reminder or timer update raced with preparation, nothing is applied.
  if(state.cliReceipt)return state;
  const same=state.data===action.expected&&reconcileTaskLinks(state.data,action.next)===action.next, data=same?action.next:state.data;
  const result:CliResult=same?action.result:{id:action.result.id,status:'cancelled',result:{code:'STALE_WORKSPACE',error:'工作空间已变化，请重新查询并提交新请求'}};
  return {...state,data,cliReceipt:{data,result},...(data!==state.data?{past:[],future:[]}:{})};
 }
 if(action.type==='undo'||action.type==='redo'){
  const undo=action.type==='undo',items=undo?state.past:state.future;if(!items.length)return state;
  const target=undo?items[items.length-1]:items[0],data=recordTaskChanges(state.data,target,action.meta,{restore:true});
  return undo?{...state,data,past:state.past.slice(0,-1),future:[state.data,...state.future]}:{...state,data,past:[...state.past,state.data],future:state.future.slice(1)};
 }
 if(action.type!=='edit'&&action.type!=='system'&&action.type!=='audit')return state;
 let data=typeof action.value==='function'?action.value(state.data):action.value;
 if(data===state.data)return state;
 data=reconcileTaskLinks(state.data,data);if(data===state.data)return state;
 data=reconcileCustomStatuses(data);
 if(action.meta&&action.record!==false)data=recordTaskChanges(state.data,data,action.meta);
 if(action.type==='system')return {...state,data,past:[],future:[]};
 if(action.type==='audit')return {...state,data};
 return {...state,data,past:[...state.past.slice(-29),state.data],future:[]};
}
