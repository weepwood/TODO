import React,{useState} from 'react';
import {Bell} from 'lucide-react';
import {Modal,NumberField,Field} from '../ui.jsx';
import {MAX_DELIVERIES} from '../core/reminder-followups.js';
import './reminder-history.css';

function FollowupActions({notice,task,followup,onFollowup,onCancelFollowup,onComplete,blocked}){
 const [minutes,setMinutes]=useState(10);
 if(task.status!=='pending')return null;
 return <div className="reminder-followup-actions">
  {followup&&<p className="muted small" role="status">下次提醒 {new Date(followup.nextAt).toLocaleString()}{followup.interval?' · 剩余 '+followup.remaining+' 次':' · 单次'} <button type="button" disabled={blocked} className="text-link" onClick={()=>onCancelFollowup(task.id,followup.id)}>停止提醒</button></p>}
  <div className="reminder-followup-buttons">
   {[5,10,30].map(m=><button key={m} type="button" disabled={blocked} className="secondary compact" onClick={()=>onFollowup(notice.id,m,false)}>稍后 {m} 分钟</button>)}
   <Field label="自定义分钟"><NumberField label="自定义提醒分钟" min={1} max={1440} value={minutes} onCommit={setMinutes}/></Field>
   <button type="button" disabled={blocked} className="secondary compact" onClick={()=>onFollowup(notice.id,minutes,false)}>自定义稍后</button>
   <button type="button" disabled={blocked} className="secondary compact" onClick={()=>onFollowup(notice.id,minutes,true)}>持续提醒（最多 {MAX_DELIVERIES} 次）</button>
   <button type="button" disabled={blocked} className="text-link" onClick={()=>onComplete(task)}>完成任务</button>
  </div>
 </div>
}
export default function ReminderHistory({notifications,tasks,onOpen,onClose,followups=[],followupEnabled=false,blocked=false,onFollowup,onCancelFollowup,onComplete}){
 const active=new Map(tasks.filter(t=>!t.deletedAt).map(t=>[t.id,t])),queued=new Map(followups.map(r=>[r.taskId,r]));
 const latest=new Map(notifications.filter(n=>n.habitId===undefined&&active.has(n.taskId)).map(n=>[n.taskId,n.id]));
 return <Modal open onClose={onClose} title="提醒记录">{followupEnabled&&<p className="muted small">隔离测试：稍后提醒只安排当前任务；持续提醒最多 {MAX_DELIVERIES} 次。应用关闭时不会保证系统通知；重新打开时只补一次。</p>}
 {followupEnabled&&followups.length>0&&<section aria-label="待触发提醒" className="reminder-followup-queue"><h4>待触发提醒</h4>{followups.filter(r=>active.get(r.taskId)?.status==='pending').map(r=><div key={r.id} className="record-row"><span>{active.get(r.taskId).title} · {new Date(r.nextAt).toLocaleString()}</span><button className="text-link" disabled={blocked} onClick={()=>onCancelFollowup(r.taskId,r.id)}>取消待触发提醒</button></div>)}</section>}
 {!notifications.length&&<p className="muted">暂无提醒</p>}{[...notifications].reverse().map(n=><div key={n.id} className="reminder-history-item"><div className="record-row"><Bell size={15}/><span>{n.title}</span><small>{new Date(n.at).toLocaleString()}</small>{n.habitId===undefined&&active.has(n.taskId)&&<button type="button" className="text-link" onClick={()=>onOpen(active.get(n.taskId))}>打开任务</button>}</div>{n.habitId===undefined&&followupEnabled&&latest.get(n.taskId)===n.id&&active.has(n.taskId)&&<FollowupActions notice={n} task={active.get(n.taskId)} followup={queued.get(n.taskId)} {...{onFollowup,onCancelFollowup,onComplete,blocked}}/>}</div>)}</Modal>
}
