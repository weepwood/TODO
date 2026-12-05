import {useCallback,useLayoutEffect,useRef} from 'react';
import {dialogMotion,dialogAnchorOffset} from '../design-system/motion.js';
let pointer=null,users=0,sequence=0;
const activeDialogs=new Map();
const mediaQuery='(prefers-reduced-motion: reduce)';
const canAnimate=()=>typeof Element.prototype.animate==='function'&&!matchMedia(mediaQuery).matches;
const capturePointer=e=>{const node=e.target.closest?.('button,[role=button],a,[role=menuitem]');pointer=node&&e.button===0?{node,at:performance.now()}:null};
const clearPointer=()=>{pointer=null};
const rect=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
function visible(node){if(!node?.isConnected)return false;const r=rect(node);return r.w>0&&r.h>0&&r.x<innerWidth&&r.y<innerHeight&&r.x+r.w>0&&r.y+r.h>0}
function stop(slot){const a=slot.current;slot.current=null;if(a){a.onfinish=null;a.cancel()}}
function sample(node){const s=getComputedStyle(node);return {transform:s.transform,opacity:Number(s.opacity)||0}}
function transform(base,extra){return (base==='none'?'':base+' ')+extra}
function finishClosing(except){for(const node of [...activeDialogs.keys(),...document.querySelectorAll('.overlay[data-dialog-motion=true][data-state=closed]')]){if(node!==except&&node.dataset.state==='closed')for(const a of node.getAnimations())if(a.animationName==='todo-dialog-presence-out'){try{a.finish()}catch{}}}}
// CSS Presence sentinel owns unmount; WAAPI owns only visual properties.
// Parent conditional unmount is never delayed, and no forceMount is used.
export function useDialogMotion({open,sheet,onCloseAutoFocus}){
 const latest=useRef({open,sheet,onCloseAutoFocus});latest.current={open,sheet,onCloseAutoFocus};
 const content=useRef(null),overlay=useRef(null),panelAnim=useRef(null),veilAnim=useRef(null),base=useRef(null),origin=useRef(null),order=useRef(0),last=useRef(open),gestureOwned=useRef(false),closeFrame=useRef(null);
 function play(slot,node,from,to,duration,hold=false){stop(slot);if(!node||!canAnimate()||node.dataset.dialogMotion!=='true')return;try{const a=node.animate([from,to],{duration,easing:dialogMotion.ease,fill:'both'});slot.current=a;a.onfinish=()=>{if(slot.current===a&&!hold)stop(slot)}}catch{}}
 function opening(node,fresh){
  if(!node||!latest.current.open||!canAnimate()||node.dataset.dialogMotion!=='true')return;
  delete node.dataset.dialogExitSettled;const prior=!fresh&&panelAnim.current?sample(node):null;stop(panelAnim);gestureOwned.current=false;closeFrame.current=null;
  const final=sample(node);base.current={transform:final.transform,rect:rect(node)};
  order.current=++sequence;activeDialogs.set(node,order.current);queueMicrotask(()=>finishClosing(node));
  if(fresh){const p=pointer;pointer=null;const active=document.activeElement;origin.current={focus:active instanceof HTMLElement&&active!==document.body?active:null,anchor:p&&performance.now()-p.at<500&&visible(p.node)?p.node:null};if(origin.current.anchor)origin.current.focus=origin.current.anchor}
  const mobile=latest.current.sheet;
  const offset=!mobile&&visible(origin.current?.anchor)?dialogAnchorOffset(rect(origin.current.anchor),base.current.rect):null;
  const from=prior||{transform:mobile?transform(final.transform,`translateY(${Math.max(1,base.current.rect.h)}px)`):transform(final.transform,offset?`translate(${offset.x}px, ${offset.y}px) scale(${offset.scale})`:'translateY(8px) scale(.985)'),opacity:0};
  node.dataset.dialogOrigin=mobile?'sheet':offset?'anchor':'center';
  play(panelAnim,node,from,{transform:final.transform,opacity:1},mobile?dialogMotion.sheetOpen:dialogMotion.open);
 }
 function showVeil(node,fresh){if(!node||!latest.current.open||!canAnimate()||node.dataset.dialogMotion!=='true')return;delete node.dataset.dialogExitSettled;const from=!fresh&&veilAnim.current?Number(getComputedStyle(node).opacity):0;play(veilAnim,node,{opacity:from},{opacity:1},latest.current.sheet?dialogMotion.sheetOverlay:dialogMotion.overlay)}
 function closing(){
  const node=content.current,veil=overlay.current;if(!node||!canAnimate()||node.dataset.dialogMotion!=='true')return;
  if([...activeDialogs].some(([n,k])=>k>order.current&&n.dataset.state==='open')){stop(panelAnim);stop(veilAnim);finishClosing(null);return}
  const mobile=latest.current.sheet,final=base.current?.transform||'none';
  const prepared=closeFrame.current?.node===node&&performance.now()-closeFrame.current.at<150?closeFrame.current:null;
  let from=prepared?.frame||sample(node);closeFrame.current=null;
  if(mobile&&gestureOwned.current){const release=parseFloat(node.style.getPropertyValue('--gesture-release'))||0;if(release>0)from={transform:transform(final,`translateY(${release}px)`),opacity:1}}
  // A close after drag/rebound uses the released offset, independent of the CSS translate reset.
  const offset=!mobile&&visible(origin.current?.anchor)?dialogAnchorOffset(rect(origin.current.anchor),base.current?.rect):null;
  const to={transform:mobile?transform(final,`translateY(${Math.max(1,node.offsetHeight)}px)`):transform(final,offset?`translate(${offset.x}px, ${offset.y}px) scale(${offset.scale})`:'translateY(8px) scale(.985)'),opacity:0};
  play(panelAnim,node,from,to,mobile?dialogMotion.sheetClose:dialogMotion.close,true);
  if(veil)play(veilAnim,veil,{opacity:prepared?.veil??(Number(getComputedStyle(veil).opacity)||0)},{opacity:0},mobile?dialogMotion.sheetOverlay:dialogMotion.overlay,true);
 }
 const contentRef=useCallback(node=>{const old=content.current;if(old===node)return;if(old){activeDialogs.delete(old);stop(panelAnim)}content.current=node;if(node)opening(node,true)},[]);
 const overlayRef=useCallback(node=>{if(overlay.current===node)return;stop(veilAnim);overlay.current=node;if(node)showVeil(node,true)},[]);
 useLayoutEffect(()=>{if(last.current===open)return;last.current=open;if(open){if(content.current)opening(content.current,false);if(overlay.current)showVeil(overlay.current,false)}else closing()},[open]);
 useLayoutEffect(()=>{
  if(users++===0){document.addEventListener('pointerdown',capturePointer,true);document.addEventListener('keydown',clearPointer,true)}
  const media=matchMedia(mediaQuery),reset=()=>{for(const node of [content.current,overlay.current])if(node?.dataset.state==='closed'){node.dataset.dialogExitSettled='true';for(const a of node.getAnimations())if(a.animationName==='todo-dialog-presence-out'){try{a.finish()}catch{}}}stop(panelAnim);stop(veilAnim)},preference=()=>{if(media.matches)reset()};
  window.addEventListener('resize',reset);if(media.addEventListener)media.addEventListener('change',preference);else media.addListener(preference);
  return()=>{if(--users===0){document.removeEventListener('pointerdown',capturePointer,true);document.removeEventListener('keydown',clearPointer,true);pointer=null}window.removeEventListener('resize',reset);if(media.removeEventListener)media.removeEventListener('change',preference);else media.removeListener(preference);reset();if(content.current)activeDialogs.delete(content.current)};
 },[]);
 function prepareClose(){const node=content.current;if(!node||!canAnimate())return;const frame=sample(node);if(latest.current.sheet&&gestureOwned.current){const offset=parseFloat(getComputedStyle(node).translate.split(' ')[1])||0;if(offset)frame.transform=transform(frame.transform,`translateY(${offset}px)`)}closeFrame.current={node,frame,veil:overlay.current?Number(getComputedStyle(overlay.current).opacity):undefined,at:performance.now()}}
 function interruptTouch(node){if(!canAnimate())return;gestureOwned.current=true;stop(panelAnim);stop(veilAnim)}
 function closeFocus(e){
  if([...activeDialogs].some(([n,k])=>k>order.current&&n.dataset.state==='open')){e.preventDefault();return}
  if(latest.current.onCloseAutoFocus){latest.current.onCloseAutoFocus(e);return}
  const focus=origin.current?.focus,active=document.activeElement;
  if(visible(focus)&&(!active||active===document.body||active===document.documentElement||content.current?.contains(active))){e.preventDefault();focus.focus({preventScroll:true})}
 }
 return {managed:canAnimate(),contentRef,overlayRef,interruptTouch,closeFocus,prepareClose};
}
