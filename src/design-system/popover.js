import {useLayoutEffect,useRef} from 'react';
import {useOverlayParentOpen} from './overlay-scope.js';
export {OverlayScope} from './overlay-scope.js';
// One transient popup consumes one native Back action. Nested popups close
// from the innermost outward, rather than discarding their parent draft.
const opened=[];
export const popoverGeometry=Object.freeze({sideOffset:6,align:'end',collisionPadding:12});
export function useTransientPopover(open,close){
 const current=useRef(close),parentOpen=useOverlayParentOpen();current.current=close;
 useLayoutEffect(()=>{
  if(!open)return;
  if(!parentOpen){current.current();return}
  const entry={close:()=>current.current()};opened.push(entry);
  const handler=e=>{if(!e.defaultPrevented&&opened.at(-1)===entry){e.preventDefault();entry.close()}};
  window.addEventListener('todo-close-transient',handler);
  return()=>{const i=opened.indexOf(entry);if(i>=0)opened.splice(i,1);window.removeEventListener('todo-close-transient',handler)};
 },[open,parentOpen]);
}

export {useAnchoredPopoverMotion} from './useAnchoredPopoverMotion.js';
