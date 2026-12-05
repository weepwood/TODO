import React,{useEffect,useState} from 'react';
import {Modal} from '../ui.jsx';
import {Segmented} from '../design-system/Controls.jsx';
import {previewPostpone} from '../core/task-defaults.ts';

export function BulkPostpone({open=true,onExited,onPresented,tasks,ids,blocked,onClose,onApply,onApplied}){
 const [days,setDays]=useState(1),[receipt,setReceipt]=useState(null),[error,setError]=useState('');
 const p=previewPostpone(tasks,ids,days);
 useEffect(()=>{
  if(!open||!receipt)return;
  const byId=new Map(tasks.map(t=>[t.id,t]));
  const applied=receipt.rows.every(r=>{const t=byId.get(r.id);return t&&!t.deletedAt&&t.status==='pending'&&t.date===r.to&&t.time===r.time});
  setReceipt(null);
  if(applied)onApplied('已延期 '+receipt.rows.length+' 项'+(receipt.skipped?'，跳过 '+receipt.skipped+' 项':'')+'，可撤销');
  else setError('未能确认本次延期，请核对最新预览后重试。');
 },[open,receipt,tasks,onApplied]);
 function submit(){
  if(blocked||receipt||!p.rows.length)return;
  setError('');
  if(onApply(p,days))setReceipt(p);
  else setError('工作区暂不可修改，请稍后重试。');
 }
 return <Modal open={open} onExited={onExited} onPresented={onPresented} onClose={onClose}
  title="批量延期" className="bulk-postpone-dialog"
  description="只移动有计划日期、未锁定的普通待办。时间、时长和独立提醒保持不变；重复、多段与历史任务会跳过。">
  <Segmented label="延期天数" value={String(days)} onValueChange={v=>{setDays(+v);setError('')}}
   options={[{value:'1',label:'一天'},{value:'3',label:'三天'},{value:'7',label:'一周'}].map(option=>({...option,disabled:!!receipt}))}/>
  <p className="muted small" role="status">可延期 {p.rows.length} 项 · 跳过 {p.skipped} 项 · 延期后有冲突 {p.conflicts} 项（仅任务间）</p>
  {blocked&&<p className="muted small">工作区暂不可修改。</p>}
  <div className="postpone-preview">{p.rows.slice(0,100).map(r=><div className="record-row" key={r.id}><span>{r.title}</span><small>{r.from} → {r.to}</small></div>)}
   {p.rows.length>100&&<p>其余 {p.rows.length-100} 项将一起处理。</p>}
  </div>
  {error&&<p role="alert">{error}</p>}
  <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>取消</button>
   <button type="button" className="primary" disabled={blocked||!!receipt||!p.rows.length} onClick={submit}>应用延期</button>
  </div>
 </Modal>
}
