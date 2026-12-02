import React,{useMemo,useState} from 'react';
import {planningComparison} from '../core/planning-comparison.js';
const elapsed=seconds=>Math.floor(seconds/60)+' 分 '+Math.floor(seconds%60)+' 秒';
export function PlanningComparison({date,segments,data,select}){
 const [open,setOpen]=useState(false),[limit,setLimit]=useState(20);
 const result=useMemo(()=>open?planningComparison(segments,data.sessions,data.tasks,date):null,[open,segments,data.sessions,data.tasks,date]);
 return <details className="planner-comparison" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>计划与实际专注</summary>{result&&<div className="planner-comparison-content">
 <p className="muted small">计划为当前日期的任务时间块占位；实际为当天开始的已保存累计专注（不含休息及运行中计时）。暂停区间与历史计划快照未记录，不能据此还原实际时间轴或判断任务完成率。</p>
 <div className="planner-comparison-totals"><span>计划 <strong>{Math.round(result.plannedMinutes*10)/10} 分钟</strong></span><span>实际 <strong>{elapsed(result.actualSeconds)}</strong> · {result.sessions} 次</span></div>
 {result.rows.length>0?<div className="planner-comparison-rows"><div className="planner-comparison-row muted small"><span>任务</span><span>计划占位</span><span>累计专注</span></div>{result.rows.slice(0,limit).map(r=><div className="planner-comparison-row" key={JSON.stringify(r.taskId)}>{r.available?<button type="button" className="text-link" onClick={()=>select(r.taskId)}>{r.title}</button>:<span>{r.title}</span>}<span>{Math.round(r.plannedMinutes*10)/10} 分钟</span><span>{elapsed(r.actualSeconds)}</span></div>)}</div>:<p className="muted small">当天没有计划或已保存的专注记录。</p>}
 {result.rows.length>limit&&<button type="button" className="secondary compact" onClick={()=>setLimit(n=>n+20)}>显示更多（{limit}/{result.rows.length}）</button>}
 </div>}</details>;
}
