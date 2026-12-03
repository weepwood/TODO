import React,{useRef} from 'react';
import {useDisclosureMotion} from './useDisclosureMotion.js';
// Preserve the native details/summary structure, open attribute, keyboard
// activation and toggle event. Only explicit summary activation is animated.
export function AnimatedDetails({children,onClickCapture,onToggle,...props}){
 const ref=useRef(null),{prepare}=useDisclosureMotion(ref,undefined,{native:true,triggerSelector:':scope > summary',bodySelector:':scope > .habit-management-body'});
 return <details {...props} ref={ref} onClickCapture={e=>{const summary=e.target.closest('summary');if(summary?.parentElement===e.currentTarget)prepare();onClickCapture?.(e)}} onToggle={e=>{if(e.target===e.currentTarget)onToggle?.(e)}}>{children}</details>
}
