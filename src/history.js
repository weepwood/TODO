import {reconcileTaskLinks} from './core/advanced.js';
import {nativeTransitionActive,registerNativeTransitionGuard} from './services/native-transition.js';
import {reconcileCustomStatuses} from './core/task-status.js';
import {useReducer,useCallback,useRef,useLayoutEffect} from 'react';
import {recordTaskChanges} from './core/task-activity.js';
export function historyReducer(state,action){
 if(action.type==='cli-clear')return state.cliReceipt?.result.id===action.id?{...state,cliReceipt:null}:state;
 if(action.type==='cli'){
  // The exact prepared snapshot is checked again in the reducer. If a UI,
  // sync, reminder or timer update raced with preparation, nothing is applied.
  if(state.cliReceipt)return state;
  const same=state.data===action.expected&&reconcileTaskLinks(state.data,action.next)===action.next, data=same?action.next:state.data;
  const result=same?action.result:{id:action.result.id,status:'cancelled',result:{code:'STALE_WORKSPACE',error:'工作空间已变化，请重新查询并提交新请求'}};
  return {...state,data,cliReceipt:{data,result},...(data!==state.data?{past:[],future:[]}:{})};
 }
 if(action.type==='undo'||action.type==='redo'){
  const undo=action.type==='undo',items=undo?state.past:state.future;if(!items.length)return state;
  const target=undo?items.at(-1):items[0],data=recordTaskChanges(state.data,target,action.meta,{restore:true});
  return undo?{...state,data,past:state.past.slice(0,-1),future:[state.data,...state.future]}:{...state,data,past:[...state.past,state.data],future:state.future.slice(1)};
 }
 let data=typeof action.value==='function'?action.value(state.data):action.value;
 if(data===state.data)return state;
 data=reconcileTaskLinks(state.data,data);if(data===state.data)return state;
 data=reconcileCustomStatuses(data);
 if(action.meta&&action.record!==false)data=recordTaskChanges(state.data,data,action.meta);
 if(action.type==='system')return {...state,data,past:[],future:[]};
 if(action.type==='audit')return {...state,data};
 return {...state,data,past:[...state.past.slice(-29),state.data],future:[]};
}
export function useHistory(initial,{trackTransition=false}={}){
 const session=useRef(null);if(!session.current)session.current=crypto.randomUUID();
 const sent=useRef(0),applied=useRef(0);
 const [state,dispatch]=useReducer(sequencedHistoryReducer,null,()=>({data:initial(),past:[],future:[],sequence:0}));
 const guardedDispatch=useCallback(action=>{if(!trackTransition)dispatch(action);else if(!nativeTransitionActive())dispatch({...action,sequence:++sent.current})},[trackTransition]);
 useLayoutEffect(()=>{applied.current=state.sequence},[state.sequence]);
 useLayoutEffect(()=>{if(trackTransition)return registerNativeTransitionGuard(()=>sent.current===applied.current)},[trackTransition]);
 const actions=useHistoryActions(guardedDispatch,session);
 return {data:state.data,...actions,canUndo:!!state.past.length,canRedo:!!state.future.length,session:session.current,cliReceipt:state.cliReceipt}
}
function sequencedHistoryReducer(state,action){const result=historyReducer(state,action);return action.sequence===undefined?result:{...result,sequence:action.sequence}}
// Stable actions must not retain the initializer's original App render.
function useHistoryActions(dispatch,session){
 const meta=source=>({id:crypto.randomUUID(),at:new Date().toISOString(),source,session:session.current});
 const edit=useCallback((value,source='manual',record=true)=>dispatch({type:'edit',value,meta:meta(source),record}),[]);
 const system=useCallback((value,source)=>dispatch({type:'system',value,...(source?{meta:meta(source)}:{})}),[]);
 const audit=useCallback(value=>dispatch({type:'audit',value}),[]);
 const undo=useCallback(()=>dispatch({type:'undo',meta:meta('undo')}),[]);
 const redo=useCallback(()=>dispatch({type:'redo',meta:meta('redo')}),[]);
 const cliApply=useCallback((expected,next,result)=>dispatch({type:"cli",expected,next,result}),[]);
 const clearCliReceipt=useCallback(id=>dispatch({type:"cli-clear",id}),[]);
 return {edit,system,audit,undo,redo,cliApply,clearCliReceipt}
}
