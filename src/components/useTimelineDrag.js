import {useEffect,useRef,useState} from 'react';
import {timelinePeriodProposal,timelinePeriodSnapshot} from '../core/timeline-edit.js';

// Specialized day-based geometry: pointer capture and edge scrolling only,
// no mutations until the independent date confirmation dialog is submitted.
export function useTimelineDrag({scroll,width,enabled,onDrop}){
 const active=useRef(null),frame=useRef(0),suppress=useRef(false),[preview,setPreview]=useState(null);
 function stop(suppressClick=true){
  const a=active.current;active.current=null;
  cancelAnimationFrame(frame.current);frame.current=0;
  if(a?.target.hasPointerCapture(a.pointerId))a.target.releasePointerCapture(a.pointerId);
  if(a?.moved&&suppressClick)suppress.current=true;
  setPreview(null);
 }
 function update(a){
  const el=scroll.current;if(!el)return;
  const dx=a.x-a.startX+el.scrollLeft-a.startScroll;
  if(Math.abs(dx)>=4)a.moved=true;
  if(!a.moved)return;
  const delta=Math.round(dx/a.width),period=timelinePeriodProposal(a.period,a.mode,delta);
  if(a.delta===delta)return;
  a.delta=delta;a.proposal=period;
  setPreview({id:a.id,period,mode:a.mode,delta});
 }
 function tick(){
  const a=active.current,el=scroll.current;if(!a||!el)return;if(!a.target.isConnected){stop();return}
  if(a.moved){
   const rect=el.getBoundingClientRect(),name=el.querySelector('.timeline-header-name'),left=rect.left+(name?.offsetWidth||0),edge=36;
   const speed=a.x<left+edge?-Math.min(18,(left+edge-a.x)*.4):a.x>rect.right-edge?Math.min(18,(a.x-rect.right+edge)*.4):0;
   if(speed)el.scrollLeft+=speed;
   update(a);
  }
  frame.current=requestAnimationFrame(tick);
 }
 useEffect(()=>{if(!enabled||active.current&&active.current.width!==width)stop()},[enabled,width]);
 useEffect(()=>{const key=e=>{if(e.key==='Escape'&&active.current){e.preventDefault();e.stopPropagation();stop()}};const blur=()=>{if(active.current)stop()};window.addEventListener('keydown',key,true);window.addEventListener('blur',blur);return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('blur',blur);cancelAnimationFrame(frame.current);active.current=null}},[]);
 function handlers(task,mode,allowed){
  return {
   onPointerDown:e=>{
    suppress.current=false;
    if(!enabled||!allowed||e.pointerType!=='mouse'||e.button!==0||active.current||!scroll.current||!task.taskPeriod)return;
    const target=e.currentTarget;target.setPointerCapture(e.pointerId);
    active.current={id:task.id,expected:timelinePeriodSnapshot(task),period:{...task.taskPeriod},mode,pointerId:e.pointerId,target,width,startX:e.clientX,x:e.clientX,startScroll:scroll.current.scrollLeft,moved:false,delta:0,proposal:null};
    frame.current=requestAnimationFrame(tick);
   },
   onPointerMove:e=>{const a=active.current;if(a?.pointerId===e.pointerId){a.x=e.clientX;update(a)}},
   onPointerUp:e=>{const a=active.current;if(a?.pointerId!==e.pointerId)return;a.x=e.clientX;update(a);stop();if(a.moved&&a.delta&&a.proposal)onDrop({id:a.id,expected:a.expected,period:a.proposal})},
   onPointerCancel:e=>{if(active.current?.pointerId===e.pointerId)stop()},
   onLostPointerCapture:e=>{if(active.current?.pointerId===e.pointerId)stop()}
  };
 }
 const consumeClick=e=>{if(e.detail!==0&&suppress.current){suppress.current=false;e.preventDefault();return true}return false};
 return {preview,handlers,consumeClick,cancel:stop};
}
