import {useCallback,useRef,useEffect} from 'react';
import {popoverMotion,popupOrigin,popupTransform,popupStagger} from './motion.js';
import {attachMenuHighlight} from './useMenuHighlightMotion.js';

let modality='pointer',users=0;
const key=()=>{modality='keyboard'},pointer=()=>{modality='pointer'};
const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
const items='[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=option]';
const contentNodes=el=>[...new Set([...el.children,...el.querySelectorAll(items)])];
function clearExitPaint(el){for(const n of el.querySelectorAll('[data-popup-exit-item]')){n.removeAttribute('data-popup-exit-item');n.style.removeProperty('--popup-exit-opacity')}}
function effectiveOpacity(n,root){let opacity=1;for(let el=n;el&&el!==root;el=el.parentElement)opacity*=Number(getComputedStyle(el).opacity);return opacity}
const media=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile=()=>matchMedia('(max-width:860px), (pointer:coarse)').matches;
function listen(){
 if(!users++){document.addEventListener('keydown',key,true);document.addEventListener('pointerdown',pointer,true)}
 return ()=>{if(!--users){document.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',pointer,true);modality='pointer'}};
}
// One non-interactive paint layer within the existing Radix wrapper. No
// forceMount, cloned controls, deferred business updates or positioning fork.
export function useAnchoredPopoverMotion({exit=false,highlight=false,context=false}={}){
 const anchor=useRef(null),point=useRef(null),node=useRef(null),cleanup=useRef(null),reentry=useRef(null),reentryOpacity=useRef(null),surfaceRef=useRef(null),retained=useRef(false),returnFocus=useRef(false);
 useEffect(listen,[]);
 const triggerRef=useCallback(el=>{anchor.current=el},[]);
 const capture=useCallback(e=>{
  if(context){point.current={x:e.clientX-4,y:e.clientY-4,w:8,h:8};return}
  const el=node.current;if(!exit||!e.detail||!el||!el.isConnected||!el.style.getPropertyValue('--popup-close-to'))return;
  // Only an explicit pointer toggle on the same nonmodal trigger may
  // retain the panel for its visual exit. Escape/outside/commit snap.
  if(el.dataset.state==='open'){
   const current=getComputedStyle(surfaceRef.current||el).transform;
   const to=rect(el),from=popupOrigin(anchor.current&&rect(anchor.current),to,el.dataset.side);if(!from)return;
   el.style.setProperty('--popup-close-to',popupTransform(from,to));
   for(const n of contentNodes(el)){n.style.setProperty('--popup-exit-opacity',getComputedStyle(n).opacity);n.dataset.popupExitItem='true'}
   el.style.setProperty('--popup-close-from',current==='none'?'translate(0px,0px) scale(1)':current);
   el.dataset.popupExit='true';
  }else if(el.dataset.state==='closed'){reentry.current=rect(el);reentryOpacity.current=new Map(contentNodes(el).map(n=>[n,effectiveOpacity(n,el)]))}
 },[exit,context]);
 const contextCapture=useCallback(e=>{if(context&&modality!=='keyboard')point.current={x:e.clientX-4,y:e.clientY-4,w:8,h:8}},[context]);
 const contentRef=useCallback(el=>{
  cleanup.current?.();cleanup.current=null;node.current=el;if(!el){reentry.current=null;reentryOpacity.current=null;retained.current=false;return}
  const wrapper=el.closest('[data-radix-popper-content-wrapper]');
  let animation=null,surface=null,children=[],started=false,target=null,frame=0,disposed=false,priorState=null;
  const stop=()=>{
   animation?.cancel();animation=null;for(const a of children)a.cancel();children=[];surface?.remove();surface=null;surfaceRef.current=null;
   el.removeAttribute('data-popup-moving');el.removeAttribute('data-popup-surface');
  };
  const source=()=>{
   if(context&&modality!=='keyboard'&&point.current)return point.current;
   const a=anchor.current||(el.id?[...document.querySelectorAll('[aria-controls]')].find(n=>n.getAttribute('aria-controls')===el.id):null);
   return a?.isConnected?rect(a):null;
  };
  const start=()=>{
   if(disposed||el.dataset.state!=='open'||started)return;
   // Radix positions its wrapper asynchronously; its initial transform
   // is deliberately offscreen. Observe placement, never animate that frame.
   const r=rect(el);
   if(!r.w||!r.h||r.y+r.h<0||r.x+r.w<0||wrapper?.style.transform==='translate(0, -200%)')return;
   started=true;target=r;
   const from=reentry.current||popupOrigin(source(),r,el.dataset.side),priorOpacity=reentryOpacity.current;reentry.current=null;reentryOpacity.current=null;
   const reduced=media(),keyboard=modality==='keyboard',duration=reduced?popoverMotion.reduced:keyboard?popoverMotion.keyboard:mobile()?popoverMotion.mobile:popoverMotion.desktop;
   if(typeof el.animate!=='function'||(!from&&!reduced)||!wrapper&&!reduced)return;
   const origin=popupOrigin(source(),r,el.dataset.side);
   if(origin)el.style.setProperty('--popup-close-to',popupTransform(origin,r));
   el.style.setProperty('--popup-exit-duration',(mobile()?popoverMotion.exitMobile:popoverMotion.exitDesktop)+'ms');
   try{
    if(!reduced){
     // Animate the one painted surface, not the Radix hitbox. The wrapper
     // remains positioned by Radix and the items retain their final geometry.
     const visual=getComputedStyle(el),w=rect(wrapper);
     surface=document.createElement('span');surface.className='anchored-popup-surface';surface.setAttribute('aria-hidden','true');
     Object.assign(surface.style,{left:r.x-w.x+'px',top:r.y-w.y+'px',width:r.w+'px',height:r.h+'px',backgroundColor:visual.backgroundColor,borderTop:visual.borderTop,borderRight:visual.borderRight,borderBottom:visual.borderBottom,borderLeft:visual.borderLeft,borderRadius:visual.borderRadius,boxShadow:visual.boxShadow});
     wrapper.prepend(surface);surfaceRef.current=surface;
    }
    el.dataset.popupMoving='true';if(surface)el.dataset.popupSurface='true';
    animation=(surface||el).animate(reduced?[{opacity:0},{opacity:1}]:[{transform:popupTransform(from,r)},{transform:'none'}],{duration,easing:popoverMotion.ease,fill:'both'});
    if(!reduced){
     // Fade only visible rows/groups, never every date cell or all 100
     // search results. Preserve focus and finish immediately on input.
     const candidates=[...el.querySelectorAll(items)],nodes=candidates.length?candidates:[...el.children].filter(n=>!n.classList.contains('menu-motion-highlight'));
     const visible=nodes.filter(n=>{const b=n.getBoundingClientRect(),p=el.getBoundingClientRect();return b.height>0&&b.bottom>p.top&&b.top<p.bottom});
     const timing=popupStagger(visible.length,duration,keyboard);
     visible.forEach((n,i)=>{if(n.contains(document.activeElement))return;const t=timing[i]||timing.at(-1)||{delay:Math.round(duration*.5),duration:Math.round(duration*.35)};children.push(n.animate([{opacity:priorOpacity?.get(n)??0},{opacity:1}],{...t,fill:'both'}))});
    }
    animation.onfinish=stop;
   }catch{stop()}
  };
  const update=()=>{
   if(disposed)return;
   const state=el.dataset.state;
   if(state!==priorState){
    if(state==='closed'){
     stop();started=false;
     if(el.dataset.popupExit==='true'){el.inert=true;if(el.contains(document.activeElement))anchor.current?.focus({preventScroll:true})}
    }
    else if(state==='open'){
     const reopening=priorState==='closed';
     retained.current=reopening;returnFocus.current=false;stop();started=false;el.inert=false;el.removeAttribute('data-popup-exit');clearExitPaint(el);
     if(reopening){
      const focus=el.querySelector('input:not([disabled]),button:not([disabled]),[tabindex="0"]');
      focus?.focus({preventScroll:true});
     }
    }
    priorState=state;
   }
   if(state==='open'&&!started)start();
   else if(state==='open'&&animation&&target&&wrapper){const w=wrapper.getBoundingClientRect();if(Math.abs(w.x-target.x)>2||Math.abs(w.y-target.y)>2)stop()}
  };
  const observer=new MutationObserver(update);observer.observe(el,{attributes:true,attributeFilter:['data-state','data-side','data-align']});if(wrapper)observer.observe(wrapper,{attributes:true,attributeFilter:['style']});
  const settle=()=>{if(el.dataset.state==='open'&&animation)stop()};
  const revealFocus=e=>{for(const a of children)if(a.effect?.target?.contains(e.target))a.cancel()};
  const move=e=>{if(e.pointerType==='mouse')modality='pointer'};
  // Never delay keyboard navigation, typing, clicks, or scroll to complete
  // a visual effect. Finish the entrance before a nested popup measures.
  el.addEventListener('pointerdown',settle,true);el.addEventListener('keydown',settle,true);el.addEventListener('wheel',settle,{passive:true,capture:true});el.addEventListener('focusin',revealFocus);el.addEventListener('pointermove',move,true);
  window.addEventListener('resize',settle);const reduced=matchMedia('(prefers-reduced-motion: reduce)');reduced.addEventListener?.('change',settle);
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(animation&&target&&(Math.abs(el.offsetWidth-target.w)>1||Math.abs(el.offsetHeight-target.h)>1))stop()}):null;ro?.observe(el);
  const unhighlight=highlight?attachMenuHighlight(el,()=>modality):null;
  update();frame=requestAnimationFrame(update);
  cleanup.current=()=>{disposed=true;observer.disconnect();ro?.disconnect();cancelAnimationFrame(frame);unhighlight?.();stop();clearExitPaint(el);el.removeEventListener('pointerdown',settle,true);el.removeEventListener('keydown',settle,true);el.removeEventListener('wheel',settle,true);el.removeEventListener('focusin',revealFocus);el.removeEventListener('pointermove',move,true);window.removeEventListener('resize',settle);reduced.removeEventListener?.('change',settle)};
 },[highlight,context]);
 return {trigger:{ref:triggerRef,...(context?{onPointerDownCapture:capture,onContextMenuCapture:contextCapture}:{onClickCapture:capture})},content:{ref:contentRef,'data-anchored-popup':'true',...(exit?{
  onEscapeKeyDown:()=>{if(retained.current)returnFocus.current=true},
  onCloseAutoFocus:e=>{if(returnFocus.current&&anchor.current?.isConnected){e.preventDefault();anchor.current.focus({preventScroll:true})}returnFocus.current=false}
 }: {})}};
}
