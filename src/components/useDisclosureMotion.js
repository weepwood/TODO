import {useLayoutEffect,useRef} from 'react';
import {disclosureMotion,disclosureDuration,disclosureFrames} from '../design-system/motion.js';
const owners=new WeakMap();
const allowed=()=>typeof Element.prototype.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
const size=node=>node.getBoundingClientRect().height;
const compact=node=>!!node.closest('.compact-mobile');
const px=value=>parseFloat(value)||0;
// Capture before the logical state changes, then animate the real layout box.
// No cloned editors, delayed commits, or extra interactive content. Closed
// content is inaccessible immediately; its container continues shrinking visually.
export function useDisclosureMotion(ref,expanded,{enabled=true,native=false,bodySelector,triggerSelector}={}){
 const pending=useRef(null),running=useRef(null),previous=useRef(expanded);
 function finish(){const r=running.current;running.current=null;if(!r)return;r.observer?.disconnect();r.resize?.disconnect();for(const a of r.animations){a.onfinish=null;a.cancel()}delete r.node.dataset.disclosureMoving;delete r.node.dataset.disclosureRetain;owners.delete(r.node)}
 function prepare(){
  const node=ref.current;if(!node)return;
  const active=document.activeElement,trigger=triggerSelector?node.querySelector(triggerSelector):null;
  if(active&&active!==trigger&&trigger&&node.contains(active)&&!trigger.contains(active)&&(native?node.open:expanded===true))trigger.focus({preventScroll:true});
  if(!enabled||!allowed()||node.closest('[data-dragging=true]')){pending.current=null;finish();return}
  // Nested transitions share real layout. Release an ancestor/descendant
  // before measuring rather than adding a second animated displacement.
  for(let p=node.parentElement;p;p=p.parentElement)owners.get(p)?.();
  for(const child of node.querySelectorAll('[data-disclosure-moving]'))owners.get(child)?.();
  pending.current={node,height:size(node),at:performance.now()};
 }
 function play(open){
  const node=ref.current,request=pending.current;pending.current=null;
  finish();if(!node||!request||request.node!==node||performance.now()-request.at>500||!enabled||!allowed()||node.closest('[data-dragging=true]'))return;
  const to=size(node),style=getComputedStyle(node),chrome=style.boxSizing==='border-box'?0:px(style.paddingTop)+px(style.paddingBottom)+px(style.borderTopWidth)+px(style.borderBottomWidth);
  const frames=disclosureFrames(request.height,to,chrome);if(!frames)return;
  const duration=disclosureDuration(open,compact(node));node.dataset.disclosureMoving=open?'open':'close';
  // A retained, inert inspector body may remain visible while shrinking.
  // Native details and conditional content keep their immediate hide semantics.
  if(!open&&node.matches('.detail-section-card')&&'inert' in HTMLElement.prototype)node.dataset.disclosureRetain='true';
  try{
   const a=node.animate(frames,{duration,easing:disclosureMotion.ease});const animations=[a];
   const body=bodySelector?node.querySelector(bodySelector):null;
   if(body&&(open&&!body.hidden||node.dataset.disclosureRetain==='true')&&!body.contains(document.activeElement)){try{animations.push(body.animate(open?[{opacity:.35},{opacity:1}]:[{opacity:1},{opacity:0}],{duration:compact(node)?disclosureMotion.fadeMobile:disclosureMotion.fade,easing:disclosureMotion.ease,fill:'forwards'}))}catch{}}
   const icon=!native&&triggerSelector?node.querySelector(triggerSelector+' svg'):null;
   if(icon&&node.matches('.detail-section-card')){try{animations.push(icon.animate([{transform:'rotate(180deg)'},{transform:'rotate(0deg)'}],{duration,easing:disclosureMotion.ease}))}catch{}}
   const entry={node,animations,observer:null,resize:null};running.current=entry;owners.set(node,finish);a.onfinish=()=>{if(running.current===entry)finish()};
   // Asynchronously replaced content should use its natural geometry, never
   // be clipped by stale measurements. Normal height motion needs no JS loop.
   if(typeof MutationObserver==='function'){entry.observer=new MutationObserver(()=>{if(running.current===entry)finish()});entry.observer.observe(node,{childList:true,subtree:true,characterData:true})}
   // Observe the natural content box, not the animating outer height.
   // On intrinsic content changes, settle rather than freeze stale geometry.
   if(body&&typeof ResizeObserver==='function'){const initial=body.getBoundingClientRect();entry.resize=new ResizeObserver(()=>{const r=body.getBoundingClientRect();if(running.current===entry&&(Math.abs(r.width-initial.width)>1||Math.abs(r.height-initial.height)>1))finish()});entry.resize.observe(body)}
  }catch{delete node.dataset.disclosureMoving;delete node.dataset.disclosureRetain}
 }
 useLayoutEffect(()=>{if(!enabled){pending.current=null;finish()}else if(!native&&previous.current!==expanded)play(expanded);previous.current=expanded},[expanded,enabled,native]);
 useLayoutEffect(()=>{
  const node=ref.current;if(native&&!node)return;
  let observer;const media=matchMedia('(prefers-reduced-motion: reduce)');
  if(native&&typeof MutationObserver==='function'){
   let was=node.open;observer=new MutationObserver(()=>{if(node.open!==was){was=node.open;play(was)}});observer.observe(node,{attributes:true,attributeFilter:['open']});
  }
  const reset=()=>{pending.current=null;finish()};const preference=()=>{if(media.matches)reset()};
  const pointer=e=>{if(e.target?.closest?.('.detail-section-drag,.panel-handle,.checklist-drag'))reset()};
  const focus=e=>{const active=running.current?.node;if(active?.contains(e.target)&&!e.target.closest('.detail-section-toggle,summary,.today-execution-head button'))finish()};
  window.addEventListener('resize',reset);document.addEventListener('pointerdown',pointer,true);document.addEventListener('focusin',focus,true);
  if(media.addEventListener)media.addEventListener('change',preference);else media.addListener(preference);
  return()=>{observer?.disconnect();window.removeEventListener('resize',reset);document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('focusin',focus,true);if(media.removeEventListener)media.removeEventListener('change',preference);else media.removeListener(preference);reset()};
 },[ref,enabled,native]);
 return {prepare};
}
