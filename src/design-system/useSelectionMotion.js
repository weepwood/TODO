import {useLayoutEffect,useRef} from 'react';
import {selectionMotion,selectionKeyframes} from './motion.js';

let input='pointer',listeners=0;
const onKey=()=>{input='keyboard'},onPointer=()=>{input='pointer'};
function listenInput(){
 if(!listeners++){document.addEventListener('keydown',onKey,true);document.addEventListener('pointerdown',onPointer,true)}
 return ()=>{if(!--listeners){document.removeEventListener('keydown',onKey,true);document.removeEventListener('pointerdown',onPointer,true);input='pointer'}};
}
const same=(a,b)=>a&&b&&['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<.5);
function localRect(root,el,rest=false){
 const r=el.getBoundingClientRect(),base=root.getBoundingClientRect();
 // Buttons have existing press feedback (centered scale). Measure their
 // unpressed layout, not a transient press frame; the moving layer itself
 // must always be measured at its actual animated visual rectangle.
 const style=rest?getComputedStyle(el):null;
 const scaled=style&&(style.transform!=='none'||style.scale&&style.scale!=='none');
 const w=scaled?el.offsetWidth:r.width,h=scaled?el.offsetHeight:r.height;
 return {x:r.left+(r.width-w)/2-base.left-root.clientLeft+root.scrollLeft,y:r.top+(r.height-h)/2-base.top-root.clientTop+root.scrollTop,w,h};
}
const visible=(root,r)=>r.w>0&&r.h>0&&r.x>=root.scrollLeft-1&&r.y>=root.scrollTop-1&&r.x+r.w<=root.scrollLeft+root.clientWidth+1&&r.y+r.h<=root.scrollTop+root.clientHeight+1;
function paint(layer,rect,style,marker){
 Object.assign(layer.style,{left:rect.x+'px',top:rect.y+'px',width:rect.w+'px',height:rect.h+'px',transform:'none',background:style.backgroundColor,borderRadius:style.borderRadius,boxShadow:style.boxShadow});
 const m=layer.firstElementChild;
 if(m){m.hidden=!marker;if(marker)Object.assign(m.style,{width:marker.width,height:marker.height,background:marker.backgroundColor,borderRadius:marker.borderRadius,left:marker.left,top:marker.top,bottom:marker.bottom,transform:marker.transform})}
}
// One reusable, non-interactive layer. Actual buttons retain DOM, focus, and hitboxes.
// The existing static CSS is authoritative before and after a transition.
export function useSelectionMotion({key,topology,kind='segment',enabled=true,axis='x'}){
 const rootRef=useRef(null),indicatorRef=useRef(null),previous=useRef(null),running=useRef(null),observed=useRef(null);
 function finish(){
  const r=running.current;running.current=null;if(r){r.animation.onfinish=null;r.animation.cancel()}
  const root=rootRef.current,layer=indicatorRef.current;
  if(root)root.removeAttribute('data-selection-moving');
  if(layer)layer.removeAttribute('style');
 }
 useLayoutEffect(()=>{
  const root=rootRef.current,layer=indicatorRef.current;if(!root||!layer||!enabled){finish();previous.current=null;return}
  const target=root.querySelector(kind==='sidebar'?'.nav-row[data-view-key].active':':scope > button[aria-pressed=true]');
  const next=target&&localRect(root,target,true),old=previous.current;
  previous.current=target?{key,topology,rect:next,target}:null;
  if(!target||!next||!visible(root,next)||!old||old.topology!==topology||!visible(root,old.rect)){finish();return}
  if(old.key===key){if(!same(old.rect,next))finish();return}
  // Wrapped segments deliberately snap rather than crossing rows diagonally.
  if(kind==='segment'&&Math.abs(old.rect.y-next.y)>Math.max(old.rect.h,next.h)/2){finish();return}
  const from=running.current?localRect(root,layer):old.rect;
  finish();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(typeof layer.animate!=='function'||same(from,next)||target.disabled)return;
  const style=getComputedStyle(kind==='mobile'?layer:target);
  const pseudo=kind==='sidebar'?'::before':kind==='segment'&&root.classList.contains('workspace-segment')?'::after':null;
  const marker=pseudo?getComputedStyle(target,pseudo):null;
  // Materialize values before setting the moving flag (computed styles may be live).
  const visual={backgroundColor:style.backgroundColor,borderRadius:style.borderRadius,boxShadow:style.boxShadow};
  const mark=marker?Object.fromEntries(['width','height','backgroundColor','borderRadius','left','top','bottom','transform'].map(k=>[k,marker[k]])):null;
  // Selected button backgrounds are immediate; reduced motion uses only a short fade
  // at the new location. The mobile indicator has its original static CSS endpoint.
  paint(layer,next,visual,mark);
  root.setAttribute('data-selection-moving','true');
  const keyboard=input==='keyboard',mobile=matchMedia('(max-width: 860px), (pointer: coarse)').matches;
  const frames=reduce?[{opacity:0},{opacity:1}]:selectionKeyframes(from,next,{axis,compression:keyboard?selectionMotion.keyboardCompression:selectionMotion.compression});
  const duration=reduce?selectionMotion.reduced:keyboard?selectionMotion.keyboard:mobile?selectionMotion.mobile:selectionMotion.desktop;
  let animation;try{animation=layer.animate(frames,{duration,easing:'linear',fill:'both'})}catch{finish();return}
  running.current={animation};animation.onfinish=()=>{if(running.current?.animation===animation)finish()};
 });
 useLayoutEffect(()=>{
  const root=rootRef.current;if(!root||!enabled)return;
  const release=listenInput(),media=matchMedia('(prefers-reduced-motion: reduce)'),snap=()=>{finish();const p=previous.current;if(p&&p.target.isConnected)p.rect=localRect(root,p.target,true)};
  const check=()=>{const p=previous.current;if(p&&(!p.target.isConnected||!same(p.rect,localRect(root,p.target,true))))snap()};
  const capture=()=>{const p=previous.current;if(!running.current&&p?.target.isConnected)p.rect=localRect(root,p.target,true)};
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(check):null;
  ro?.observe(root);observed.current=ro;
  window.addEventListener('resize',snap);root.addEventListener('scroll',snap,{passive:true});root.addEventListener('click',capture,true);root.addEventListener('keydown',capture,true);
  if(media.addEventListener)media.addEventListener('change',snap);else media.addListener(snap);
  return ()=>{release();ro?.disconnect();observed.current=null;window.removeEventListener('resize',snap);root.removeEventListener('scroll',snap);root.removeEventListener('click',capture,true);root.removeEventListener('keydown',capture,true);if(media.removeEventListener)media.removeEventListener('change',snap);else media.removeListener(snap);finish();previous.current=null};
 },[enabled]);
 useLayoutEffect(()=>{
  const ro=observed.current,target=previous.current?.target;if(!ro||!target)return;
  ro.observe(target);return ()=>ro.unobserve(target);
 },[key,topology,enabled]);
 return {rootRef,indicatorRef};
}
