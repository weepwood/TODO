import {historyReducer} from './core/workspace-history.ts';
export {historyReducer} from './core/workspace-history.ts';
import {nativeTransitionActive,registerNativeTransitionGuard} from './services/native-transition.js';
import {useReducer,useCallback,useRef,useLayoutEffect} from 'react';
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
