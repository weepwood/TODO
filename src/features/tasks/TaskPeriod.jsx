import {useDialogPresence} from '../../design-system/useDialogPresence.js';
import React,{useState,useRef} from 'react';
import {ChevronDown} from 'lucide-react';
import {DateControl} from '../../components/DatePicker.jsx';
import {Field,Modal} from '../../ui.jsx';
import {dayKey} from '../../core/domain.js';
import {validTaskPeriod,periodLabel,periodDays,MAX_PERIOD_DAYS} from '../../core/task-period.js';
export function TaskPeriod({task,onChange,compact=false}){
 const [open,setOpen]=useState(false),[session,setSession]=useState(0),trigger=useRef(null),close=()=>setOpen(false);const presence=useDialogPresence(open);
 const value=task.taskPeriod?<span className="task-period-summary" title={periodLabel(task.taskPeriod)}><span>{task.taskPeriod.start.slice(5)}–{task.taskPeriod.end.slice(5)}</span><small>{periodDays(task.taskPeriod)} 天</small></span>:periodLabel(undefined);
 return <><button type="button" ref={trigger} className="property-trigger" aria-label="任务周期" aria-haspopup="dialog" aria-expanded={open} onClick={()=>{setSession(n=>n+1);setOpen(true)}}><span>{value}</span><ChevronDown size={14} aria-hidden="true"/></button><Modal open={open} onExited={presence.onExited} title="任务周期" className="task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>{presence.present&&<PeriodEditor key={session} task={task} onChange={onChange} close={close}/>}</Modal></>;
}
function PeriodEditor({task,onChange,close}){
 const [expected]=useState(task.taskPeriod??null),[start,setStart]=useState(task.taskPeriod?.start||task.date||dayKey()),[end,setEnd]=useState(task.taskPeriod?.end||task.date||dayKey());
 const period={start,end},valid=validTaskPeriod(period),stale=JSON.stringify(task.taskPeriod??null)!==JSON.stringify(expected);
 return <div className="task-period-editor">
 <p className="muted small">起止日均包含在执行周期内，不占用具体工作时段，也不改变计划日期或截止期限。</p>
 <Field label="开始日期"><DateControl label="周期开始日期" value={start} onChange={setStart} draftMode/></Field>
 <Field label="结束日期"><DateControl label="周期结束日期" value={end} onChange={setEnd} draftMode/></Field>
 {valid?<small>执行周期：{periodDays(period)} 个自然日</small>:<p role="alert" className="task-warning">请输入有效日期，结束日期不能早于开始日期，最长 {MAX_PERIOD_DAYS} 个自然日。</p>}
 {task.deadline&&valid&&end>task.deadline.slice(0,10)&&<p className="task-warning">周期结束晚于截止期限，请确认安排。</p>}
 {stale&&<p role="alert">周期已变化，请重新打开编辑。</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="button" className="secondary" disabled={stale||!expected} onClick={()=>{onChange(undefined,expected);close()}}>清除周期</button><button type="button" className="primary" disabled={!valid||stale} onClick={()=>{onChange(period,expected);close()}}>保存周期</button></div>
 </div>;
}
