import React from 'react';
import {PropertyPopover} from '../../components/EditableProperty.jsx';
import {NumberField} from '../../ui.jsx';
import {taskProgress,tracksProgress,taskProgressQA} from '../../core/task-progress.js';

export function ProgressValue({task,compact=false}){
 const value=taskProgress(task);
 if(value===null)return <span className="muted">未记录</span>;
 return <span className={'task-progress-value'+(compact?' compact':'')} title={(task.status==='completed'?'已完成':task.manualProgress!==undefined?'手动进度':'检查清单进度')+' '+value+'%'}><progress aria-label={task.title+' 任务进度'} max={100} value={value}/><span>{value}%</span></span>;
}
export function TaskProgressEditor({task,onChange}){
 const manual=task.manualProgress!==undefined;
 if(!taskProgressQA)return <ProgressValue task={task}/>;
 return <PropertyPopover label="任务进度" value={<ProgressValue task={task}/>}>{close=><div className="task-progress-editor">
 <p className="muted small">进度与任务完成独立。100% 不会自动完成任务。</p>
 <button type="button" className="secondary compact" aria-pressed={!manual} onClick={()=>onChange(undefined,task.manualProgress)}>自动 · 检查清单</button>
 <button type="button" className="secondary compact" aria-pressed={manual} onClick={()=>onChange(taskProgress(task)??0,task.manualProgress)}>手动 · 百分比</button>
 {manual&&<NumberField label="手动任务进度" value={task.manualProgress} min={0} max={100} unit="%" onCommit={value=>onChange(value,task.manualProgress)}/>}
 {!manual&&!tracksProgress(task)&&<p className="muted small">添加检查项后自动计算进度。</p>}
 <button className="primary compact" type="button" onClick={close}>完成设置</button>
 </div>}</PropertyPopover>;
}
