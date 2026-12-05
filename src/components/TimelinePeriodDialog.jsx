import React,{useState} from 'react';
import {Field,Modal} from '../ui.jsx';
import {DateControl} from './DatePicker.jsx';
import {periodDays,validTaskPeriod,MAX_PERIOD_DAYS} from '../core/task-period.js';
import {timelinePeriodEditable,timelinePeriodSnapshot} from '../core/timeline-edit.js';
import {sameRecord} from '../core/record-equality.ts';

export default function TimelinePeriodDialog({draft,task,blocked,compact,open,onExited,onClose,onApply,onRestoreFocus}){
 const [start,setStart]=useState(draft.period.start),[end,setEnd]=useState(draft.period.end);
 const period={start,end},valid=validTaskPeriod(period),stale=!timelinePeriodEditable(task)||!sameRecord(draft.expected,timelinePeriodSnapshot(task)),changed=!sameRecord(period,draft.expected.period);
 return <Modal open={open} onExited={onExited} title="调整任务周期" className="task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={onClose} onCloseAutoFocus={e=>{e.preventDefault();onRestoreFocus()}}>
 <div className="task-period-editor">
 <strong>{task?.title||'任务已移除'}</strong>
 <p className="muted small">仅调整当前任务的执行周期，不改变计划日期、截止期限、提醒或预计工时。确认保存前不写入任务。</p>
 <Field label="开始日期"><DateControl label="时间线周期开始" value={start} onChange={setStart} draftMode/></Field>
 <Field label="结束日期"><DateControl label="时间线周期结束" value={end} onChange={setEnd} draftMode/></Field>
 {valid?<small>执行周期：{periodDays(period)} 个自然日</small>:<p role="alert" className="task-warning">请输入有效日期，结束不能早于开始，最长 {MAX_PERIOD_DAYS} 天。</p>}
 {valid&&task?.deadline&&end>task.deadline.slice(0,10)&&<p className="task-warning">周期结束晚于截止期限，请确认安排。</p>}
 {(stale||blocked)&&<p role="alert">任务或工作区状态已变化，无法保存；请关闭后重新编辑。</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!valid||!changed||stale||blocked} onClick={()=>onApply(draft.id,period,draft.expected)}>保存周期</button></div>
 </div></Modal>;
}
