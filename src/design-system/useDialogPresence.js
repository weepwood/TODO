import {useCallback,useLayoutEffect,useRef,useState} from 'react';

// Retain an already-open owner only while Radix Presence is exiting.
// No timeout, cloned DOM, or deferred business action. A new open wins.
export function useDialogPresence(open,{requireMount=false}={}){
 const [retained,setRetained]=useState(false),[lastOpen,setLastOpen]=useState(open),[session,setSession]=useState(0),latest=useRef({open,session});
 if(requireMount&&lastOpen!==open){setLastOpen(open);if(open)setSession(n=>n+1)}latest.current={open,session};
 useLayoutEffect(()=>{if(open&&!requireMount)setRetained(true)},[open,requireMount]);
 const onPresented=useCallback(()=>{if(latest.current.open&&latest.current.session===session)setRetained(true)},[session]);
 const onExited=useCallback(()=>{if(!latest.current.open&&latest.current.session===session)setRetained(false)},[session]);
 return {present:open||retained,onExited,onPresented,session};
}
