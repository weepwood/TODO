import React,{useState} from 'react';
import {RISK_LEVELS,RISK_LABELS} from '../core/timeline-risk.js';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
const PAGE=20;
export default function TimelineRisk({analysis,scopeName,select,cpmReady,usesMilestones}){
 const [filter,setFilter]=useState('attention'),[page,setPage]=useState(0);
 const rows=analysis.rows.filter(r=>filter==='all'||filter==='attention'&&['high','watch'].includes(r.level)||r.level===filter),pages=Math.max(1,Math.ceil(rows.length/PAGE)),index=Math.min(page,pages-1);
 return <section className="timeline-risk-panel" aria-label="项目风险分析">
 <div className="timeline-cpm-heading"><strong>项目风险分析</strong><small>{scopeName||'全部清单'} · {analysis.total} 项待办</small></div>
 <div className="timeline-risk-metrics">{RISK_LEVELS.map(k=><div key={k} data-risk-count={k}><small>{RISK_LABELS[k]}</small><strong>{analysis.counts[k]}</strong></div>)}</div>
 <small className="muted">按规则提示，不是延期概率。临近节点为今天至未来 3 天；进度差为已过自然日比例高于记录进度至少 20 个百分点；剩余工时与截止前全部自然时间比较，不代表实际工作容量。未触发风险不等于安全。</small>
 <small className="muted">{cpmReady?'同级风险中，CPM 关键任务优先。理论时差不直接用于预测延期。':'关键路径未计算，不标记关键任务。'}{usesMilestones?' 纳入本机里程碑。':' 未启用里程碑显示，不纳入本机节点。'}</small>
 <details className="timeline-risk-details"><summary>风险任务与原因</summary>
 <SmartSelect aria-label="风险筛选" value={filter} onValueChange={v=>{setFilter(v);setPage(0)}}><SelectOption value="attention">高风险与待关注</SelectOption><SelectOption value="all">全部待办</SelectOption>{RISK_LEVELS.map(k=><SelectOption key={k} value={k}>{RISK_LABELS[k]}</SelectOption>)}</SmartSelect>
 <div className="timeline-risk-rows">{rows.slice(index*PAGE,(index+1)*PAGE).map(r=><div key={r.task.id} className="timeline-risk-item" data-risk-task={r.task.id} data-level={r.level}><div><button className="text-link" type="button" onClick={()=>select(r.task.id)}>{r.task.title}</button><small>{RISK_LABELS[r.level]}{r.critical?' · CPM 关键':''}</small></div>{r.reasons.length?<ul>{r.reasons.map(reason=><li key={reason.code}>{reason.label}</li>)}</ul>:<small className="muted">{r.level==='unknown'?'没有计划、周期、截止或里程碑日期，无法判断日期风险。':'当前规则未发现风险；仍需人工确认。'}</small>}</div>)}</div>
 {!rows.length&&<p className="muted small">当前筛选没有任务。</p>}
 {pages>1&&<div className="timeline-pagination"><button className="secondary compact" type="button" disabled={!index} onClick={()=>setPage(index-1)}>上一页</button><span>{index+1} / {pages}</span><button className="secondary compact" type="button" disabled={index>=pages-1} onClick={()=>setPage(index+1)}>下一页</button></div>}
 </details>
 </section>;
}
