import {popoverMotion} from './motion.js';
const selector='[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=option]';
// Keep checked/disabled styling and semantics authoritative. Only transient
// highlight moves; no extra focusable or collection item is introduced.
export function attachMenuHighlight(root,input){
 let last=null,layer=null,animation=null,painted=null;
 const clear=()=>{painted?.removeAttribute('data-menu-motion-target');painted=null;animation?.cancel();animation=null;layer?.remove();layer=null;root.removeAttribute('data-menu-highlight-moving');last=null};
 const find=()=>Array.from(root.querySelectorAll(selector)).find(n=>(n.hasAttribute('data-highlighted')||n.dataset.active==='true')&&!n.hasAttribute('data-disabled')&&n.getAttribute('aria-disabled')!=='true');
 const rect=node=>{const r=node.getBoundingClientRect(),p=root.getBoundingClientRect();return {x:r.x-p.x-root.clientLeft+root.scrollLeft,y:r.y-p.y-root.clientTop+root.scrollTop,w:r.width,h:r.height}};
 const update=()=>{
  const next=find();
  if(root.dataset.state!=='open'||!next||root.hasAttribute('data-popup-moving')||matchMedia('(prefers-reduced-motion: reduce)').matches){clear();last=next;return}
  if(next===last)return;
  if(!last||!last.isConnected||!root.contains(last)||next.dataset.state==='checked'){clear();last=next;return}
  const a=rect(layer||last),b=rect(next),style=getComputedStyle(next);
  if(!a.w||!b.w||Math.abs(a.x-b.x)>Math.max(a.w,b.w)/2||b.y<root.scrollTop-1||b.y+b.h>root.scrollTop+root.clientHeight+1||style.backgroundColor==='rgba(0, 0, 0, 0)'){clear();last=next;return}
  const color=style.backgroundColor,radius=style.borderRadius;
  animation?.cancel();
  if(!layer){layer=document.createElement('span');layer.className='menu-motion-highlight';layer.setAttribute('aria-hidden','true');root.prepend(layer)}
  Object.assign(layer.style,{left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px',background:color,borderRadius:radius});
  painted?.removeAttribute('data-menu-motion-target');painted=next;next.setAttribute('data-menu-motion-target','true');
  root.setAttribute('data-menu-highlight-moving','true');
  last=next;
  try{const current=layer.animate([{transform:'translate('+(a.x-b.x)+'px,'+(a.y-b.y)+'px) scale('+a.w/b.w+','+a.h/b.h+')'},{transform:'none'}],{duration:input()==='keyboard'?popoverMotion.highlightKeyboard:matchMedia('(pointer:coarse)').matches?popoverMotion.highlightMobile:popoverMotion.highlight,easing:popoverMotion.ease,fill:'both'});animation=current;current.onfinish=()=>{if(animation===current){const keep=last;clear();last=keep}}}catch{clear();last=next}
 };
 const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'&&[...r.addedNodes,...r.removedNodes].some(n=>n!==layer&&!(n instanceof Element&&n.classList.contains('menu-motion-highlight'))))){clear();last=find();return}update()});
 observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-highlighted','data-active','data-state','data-popup-moving']});
 root.addEventListener('scroll',clear,true);window.addEventListener('resize',clear);
 last=find();
 return ()=>{observer.disconnect();root.removeEventListener('scroll',clear,true);window.removeEventListener('resize',clear);clear()};
}
