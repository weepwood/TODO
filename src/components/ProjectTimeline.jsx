import React,{useMemo,useState,useRef,useLayoutEffect} from 'react';
import {ChevronLeft,ChevronRight,CalendarDays,ZoomIn,ZoomOut} from 'lucide-react';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {DateControl} from './DatePicker.jsx';
import {CheckInput,Segmented} from '../design-system/Controls.jsx';
import {shiftDay} from '../core/domain.js';
import {timelineWindow,timelineProjection,timelinePage,readTimelinePreferences,normalizeTimelinePreferences,TIMELINE_PREFS_KEY,TIMELINE_SCALES,timelineDayWidth,timelineStartFor,timelineAnchor,timelineScrollFor,timelineTicks} from '../core/project-timeline.js';
import './project-timeline.css';

function Pager({page,onChange,label}){
 return page.pages>1&&<nav className="timeline-pagination" aria-label={label}><button type="button" className="secondary compact" aria-label={label+'上一页'} disabled={page.index===0} onClick={()=>onChange(page.index-1)}><ChevronLeft size={15}/></button><span>{page.index+1} / {page.pages} 页</span><button type="button" className="secondary compact" aria-label={label+'下一页'} disabled={page.index>=page.pages-1} onClick={()=>onChange(page.index+1)}><ChevronRight size={15}/></button></nav>;
}
export default function ProjectTimeline({data,today,select,selected,showPeriods,showProgress,storage}){
 const [prefs,setPrefs]=useState(()=>readTimelinePreferences(storage)),[prefsError,setPrefsError]=useState(false);
 const [start,setStart]=useState(()=>timelineStartFor(shiftDay(today,-7),prefs.scale)||today),[listId,setListId]=useState(''),[completed,setCompleted]=useState(false),[page,setPage]=useState(0),[unPage,setUnPage]=useState(0);
 const scroll=useRef(null),restoreAnchor=useRef(null),scope=data.lists.some(l=>l.id===listId)?listId:'';
 const days=TIMELINE_SCALES[prefs.scale].days,width=timelineDayWidth(prefs);
 const window=useMemo(()=>timelineWindow(timelineStartFor(start,prefs.scale),days),[start,prefs.scale,days]);
 const ticks=useMemo(()=>timelineTicks(window,prefs.scale,today),[window,prefs.scale,today]);
 useLayoutEffect(()=>{const anchor=restoreAnchor.current;restoreAnchor.current=null;if(anchor&&scroll.current)scroll.current.scrollLeft=timelineScrollFor(window,anchor,width)},[window,width]);
 const result=useMemo(()=>timelineProjection(data.tasks,window,{listId:scope,completed,periods:showPeriods,progress:showProgress}),[data.tasks,window,scope,completed,showPeriods,showProgress]);
 const visible=timelinePage(result.rows,page),unscheduled=timelinePage(result.unscheduled,unPage),lists=new Map(data.lists.map(l=>[l.id,l]));
 const changeStart=v=>{if(!timelineWindow(v,days))return;restoreAnchor.current=null;setStart(v);setPage(0);if(scroll.current)scroll.current.scrollLeft=0};
 const changePreferences=patch=>{
  const next=normalizeTimelinePreferences({...prefs,...patch});
  if(next.scale===prefs.scale&&next.zoom===prefs.zoom)return;
  const anchor=timelineAnchor(window,scroll.current?.scrollLeft||0,width);
  try{storage.setItem(TIMELINE_PREFS_KEY,JSON.stringify(next));setPrefsError(false)}catch{setPrefsError(true);return}
  restoreAnchor.current=anchor;
  if(next.scale!==prefs.scale){setStart(timelineStartFor(anchor.date,next.scale));setPage(0)}
  setPrefs(next);
 };
 const move=delta=>changeStart(shiftDay(window.start,delta*days));
 const changeScope=v=>{setListId(v);setPage(0);setUnPage(0)};
 return <div className="project-timeline">
 <div className="timeline-toolbar">
 <SmartSelect aria-label="时间线清单" value={scope} onValueChange={changeScope}><SelectOption value="">全部清单</SelectOption>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect>
 <div className="timeline-date-nav"><button type="button" className="icon-button" aria-label="上一时间段" disabled={!timelineWindow(shiftDay(window.start,-days),days)} onClick={()=>move(-1)}><ChevronLeft size={18}/></button><DateControl label="时间线开始日期" value={window.start} onChange={changeStart}/><button type="button" className="icon-button" aria-label="下一时间段" disabled={!timelineWindow(shiftDay(window.start,days),days)} onClick={()=>move(1)}><ChevronRight size={18}/></button><button type="button" className="secondary compact" onClick={()=>changeStart(timelineStartFor(today,prefs.scale))}>今天</button></div>
 <label className="custom-field-choice timeline-completed"><CheckInput checked={completed} onChange={e=>{setCompleted(e.target.checked);setPage(0);setUnPage(0)}}/>显示已完成</label>
 </div>
 <div className="timeline-scale-toolbar">
 <Segmented label="时间线尺度" options={[{value:'day',label:'日'},{value:'week',label:'周'},{value:'month',label:'月'}]} value={prefs.scale} onValueChange={scale=>changePreferences({scale})}/>
 <div className="timeline-zoom"><button className="icon-button" type="button" aria-label="缩小时间线" disabled={prefs.zoom<=60} onClick={()=>changePreferences({zoom:prefs.zoom-10})}><ZoomOut size={16}/></button><input type="range" min="60" max="160" step="1" value={prefs.zoom} aria-label="时间线缩放" aria-valuetext={prefs.zoom+'%'} onChange={e=>changePreferences({zoom:Number(e.target.value)})}/><button className="icon-button" type="button" aria-label="放大时间线" disabled={prefs.zoom>=160} onClick={()=>changePreferences({zoom:prefs.zoom+10})}><ZoomIn size={16}/></button><button type="button" className="secondary compact timeline-zoom-value" aria-label="重置时间线缩放" onClick={()=>changePreferences({zoom:100})}>{prefs.zoom}%</button></div>
 {prefsError&&<small role="alert">显示设置保存失败，原配置未改变</small>}
 </div>
 <div className="timeline-summary" role="status"><span>{window.start} — {window.end} · {days} 天</span><span>{result.rows.length} 项在范围内 · {result.outside} 项在范围外 · {result.unscheduled.length} 项未安排</span></div>
 <div className="timeline-legend">{showPeriods&&<span><i className="timeline-legend-period"/>任务周期</span>}<span><i className="timeline-legend-plan"/>计划日期</span>{showProgress&&<span><i className="timeline-legend-progress"/>已记录进度</span>}<small className="muted">{showPeriods?'优先显示任务周期；未设置时显示计划日期。':'当前仅显示计划日期；周期功能未启用。'} 截止期限不作为执行周期。{prefs.scale==='week'?' 周刻度显示每段起始日。':''}</small></div>
 <div className="timeline-scroll" ref={scroll} data-scale={prefs.scale} data-window-start={window.start} data-day-width={width} style={{'--timeline-day-width':width+'px'}} tabIndex={0} role="region" aria-label="项目甘特时间线，可横向滚动">
 <div className="timeline-grid" style={{'--timeline-days':window.days}}>
 <div className="timeline-row timeline-header"><div className="timeline-name timeline-header-name">任务</div>{ticks.map(t=><div key={t.key} className="timeline-date" data-today={t.today||undefined} data-weekend={t.weekend||undefined} style={{gridColumn:(t.offset+2)+' / span '+t.length}} aria-label={t.start+' 至 '+t.end} title={t.start+' — '+t.end}>{prefs.scale==='day'?<><small>{t.start.slice(5,7)}月</small><span>{Number(t.start.slice(8))}</span></>:prefs.scale==='week'?<span>{Number(t.start.slice(5,7))}/{Number(t.start.slice(8))}</span>:<span>{t.length*width>=90?t.start.slice(0,4)+'年':''}{Number(t.start.slice(5,7))}月</span>}</div>)}</div>
 {visible.rows.map(r=><div key={r.task.id} className="timeline-row" data-timeline-task={r.task.id} data-selected={selected===r.task.id||undefined}>
 <div className="timeline-name"><button className="timeline-task-name" type="button" aria-label={'查看任务 '+r.task.title} onClick={()=>select(r.task.id)}><span>{r.task.title}</span><small>{lists.get(r.task.listId)?.name||'未归属清单'}{r.length*width<34&&r.progress!==null?' · '+r.progress+'%':''}</small></button></div>
 <div className="timeline-track" aria-hidden="true">{ticks.map(t=><span key={t.key} style={{gridColumn:(t.offset+1)+' / span '+t.length}} data-weekend={t.weekend||undefined}/>)}{window.dates.includes(today)&&<i className="timeline-today-marker" style={{gridColumn:(window.dates.indexOf(today)+1)}}/>}</div>
 <button type="button" className={'timeline-bar timeline-bar-'+r.kind} data-timeline-bar={r.task.id} data-narrow={r.length*width<34||undefined} data-clipped-start={r.clippedStart||undefined} data-clipped-end={r.clippedEnd||undefined} style={{gridColumn:(r.offset+2)+' / span '+r.length}} aria-label={r.task.title+' · '+r.start+(r.end===r.start?'':' 至 '+r.end)+(r.progress===null?'':' · 进度 '+r.progress+'%')} title={r.task.title+' · '+r.start+' — '+r.end+(r.progress===null?'':' · '+r.progress+'%')} onClick={()=>select(r.task.id)}>
 {r.progress!==null&&<span className="timeline-progress-fill" style={{width:r.progress+'%'}}/>}{r.length*width>=34&&<span className="timeline-bar-text">{r.progress!==null?r.progress+'%':r.kind==='plan'?'计划':'周期'}</span>}
 </button></div>)}
 {!visible.rows.length&&<div className="timeline-empty"><CalendarDays size={22}/><span>当前时间段没有任务</span><small>切换清单或日期范围，未安排任务见下方。</small></div>}
 </div></div>
 <Pager page={visible} onChange={setPage} label="时间线任务"/>
 {result.unscheduled.length>0&&<details className="timeline-unscheduled"><summary>未安排任务 · {result.unscheduled.length} 项</summary><div>{unscheduled.rows.map(t=><button type="button" key={t.id} className="secondary timeline-unplanned-task" onClick={()=>select(t.id)}><span>{t.title}</span><small>{lists.get(t.listId)?.name||'未归属清单'}</small></button>)}</div><Pager page={unscheduled} onChange={setUnPage} label="未安排任务"/></details>}
 </div>;
}
