import {useCallback,useRef} from 'react';
import {useOverlayParentOpen} from './overlay-scope.js';

// Radix owns positioning and Presence. Animate the actual surface as one
// unit (opacity only), never a second painted background or moving hitbox.
// Modal menus/selects close synchronously to release their focus/scroll lock.
export function useAnchoredPopoverMotion({exit=false}={}){
 const parentOpen=useOverlayParentOpen(),parent=useRef(parentOpen),cleanup=useRef(null);parent.current=parentOpen;
 const contentRef=useCallback(el=>{
  cleanup.current?.();cleanup.current=null;if(!el)return;
  let owned=false,previousHidden=null,previousInert=false;
  const release=()=>{if(!owned)return;owned=false;el.inert=previousInert;if(previousHidden===null)el.removeAttribute('aria-hidden');else el.setAttribute('aria-hidden',previousHidden)};
  const sync=()=>{if(el.dataset.state==='closed'){if(!owned){owned=true;previousInert=el.inert;previousHidden=el.getAttribute('aria-hidden')}el.inert=true;el.setAttribute('aria-hidden','true')}else release()};
  const observer=new MutationObserver(sync);observer.observe(el,{attributes:true,attributeFilter:['data-state']});sync();
  cleanup.current=()=>{observer.disconnect();release()};
 },[]);
 return {trigger:{},content:{ref:contentRef,'data-anchored-popup':'true','data-popup-fade-exit':exit||undefined,'data-overlay-parent-closed':!parentOpen||undefined,...(exit?{onCloseAutoFocus:e=>{if(!parent.current)e.preventDefault()}}:{})}};
}
