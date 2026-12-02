import React,{useId,useLayoutEffect,useState,useRef} from 'react';
import {ArrowRight,Link2} from 'lucide-react';
import {dependencyPath,MAX_RELATION_DETAILS} from '../core/timeline-dependencies.js';

export function TimelineDependencyLines({lines,geometry,criticalEdges}){
 const [drawing,setDrawing]=useState({width:0,height:0,paths:[]}),marker=useId(),svg=useRef(null);
 useLayoutEffect(()=>{
  const el=svg.current?.parentElement;if(!el)return;
  const measure=()=>{
   const base=el.getBoundingClientRect(),bars=new Map();
   for(const bar of el.querySelectorAll('[data-timeline-bar]')){
    const r=bar.getBoundingClientRect();bars.set(bar.dataset.timelineBar,{left:r.left-base.left,right:r.right-base.left,y:r.top-base.top+r.height/2});
   }
   const minX=el.querySelector('.timeline-header-name')?.offsetWidth||0;
   setDrawing({width:base.width,height:base.height,paths:lines.flatMap(edge=>{
    const a=bars.get(edge.fromId),b=bars.get(edge.toId);
    return a&&b?[{edge,d:dependencyPath(a,b,minX,base.width)}]:[];
   })});
  };
  measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;
  observer?.observe(el);for(const row of el.querySelectorAll('.timeline-row'))observer?.observe(row);
  window.addEventListener('resize',measure);
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure)};
 },[lines,geometry]);
 return <svg ref={svg} className="timeline-dependency-lines" aria-hidden="true" width={drawing.width} height={drawing.height} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
 <defs>{['normal','conflict'].map(kind=><marker key={kind} id={marker+'-'+kind} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path className={'dependency-arrow-'+kind} d="M0 0 L6 3 L0 6 Z"/></marker>)}</defs>
 {drawing.paths.map(({edge,d})=><path key={edge.key} data-dependency-from={edge.fromId} data-dependency-to={edge.toId} data-conflict={edge.timing==='overlap'||undefined} data-critical-edge={criticalEdges?.has(edge.key)||undefined} className={edge.timing==='overlap'?'dependency-conflict':'dependency-normal'} d={d} fill="none" markerEnd={`url(#${marker}-${edge.timing==='overlap'?'conflict':'normal'})`}/>)}
 </svg>;
}
const locations={visible:'当前页',page:'其他页',missing:'任务已不存在',deleted:'回收站',unscheduled:'未安排',outside:'日期范围外或被筛选'};
function EdgeItem({edge,incoming,select}){
 const other=incoming?edge.from:edge.to,where=incoming?edge.source:edge.target;
 return <li className="timeline-relation-item">
 <ArrowRight size={14} aria-hidden="true"/>
 <div>{other&&!other.deletedAt?<button type="button" className="text-link" onClick={()=>select(other.id)}>{other.title}</button>:<span>{other?.title||'已不存在的任务'}</span>}
 <small>{locations[where]}{edge.blocked?' · 前置未完成':''}{edge.timing==='overlap'?' · 计划日期冲突':edge.timing==='same-day'?' · 同日顺序未确定':''}{where==='deleted'||where==='missing'?' · 不阻塞':''}</small></div></li>;
}
export function TimelineRelationDetails({task,incident,select,onClear}){
 if(!task||!incident)return null;
 const groups=[['前置任务',incident.incoming,true],['后续任务',incident.outgoing,false]];
 return <section className="timeline-relation-details" aria-label="任务依赖详情">
 <div className="timeline-relation-heading"><strong><Link2 size={15}/> {task.title} · 直接依赖</strong><button type="button" className="secondary compact" onClick={onClear}>显示全部连线</button></div>
 {groups.map(([label,edges,incoming])=><div key={label}><h3>{label} · {edges.length}</h3>{edges.length?<ul>{edges.slice(0,MAX_RELATION_DETAILS).map(edge=><EdgeItem key={edge.key} edge={edge} incoming={incoming} select={select}/>)}</ul>:<small className="muted">无</small>}{edges.length>MAX_RELATION_DETAILS&&<small>另有 {edges.length-MAX_RELATION_DETAILS} 项，请在任务详情查看。</small>}</div>)}
 </section>;
}
