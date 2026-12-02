import React,{useEffect,useRef,useState} from 'react';
import {Modal,Field} from '../ui.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {CheckInput} from '../design-system/Controls.jsx';
import {listAttachments} from '../attachments.js';
import {MERGE_FIELDS,defaultMergeFields,mergePreview} from '../core/task-merge.js';
export function TaskMergeDialog({data,ids,scope,compact,blocked,showCustomFields,onClose,onApply}){
 const [primaryId,setPrimaryId]=useState(ids[0]),[fields,setFields]=useState(()=>defaultMergeFields().filter(k=>showCustomFields||k!=='customValues'));
 const [attachment,setAttachment]=useState({pending:true,issues:[]}),[submitted,setSubmitted]=useState(null),[error,setError]=useState(''),[checking,setChecking]=useState(false);
 const alive=useRef(true);
 const preview=mergePreview(data,ids,primaryId,fields),selected=ids.map(id=>data.tasks.find(t=>t.id===id)).filter(Boolean);
 const scan=async()=>{const rows=await Promise.all(ids.map(id=>listAttachments(scope,id)));return rows.flatMap((items,i)=>items.length?[selected.find(t=>t.id===ids[i])?.title+'：有本机附件']:[])};
 useEffect(()=>{alive.current=true;scan().then(issues=>{if(alive.current)setAttachment({pending:false,issues})},()=>{if(alive.current)setAttachment({pending:false,issues:['无法确认本机附件，请稍后重试']})});return()=>{alive.current=false}},[]);
 useEffect(()=>{if(!submitted)return;const primary=data.tasks.find(t=>t.id===submitted.primaryId);
 if(primary&&submitted.ids.filter(id=>id!==submitted.primaryId).every(id=>data.tasks.find(t=>t.id===id)?.deletedAt===submitted.at)){onClose(submitted.primaryId);return}
 setSubmitted(null);setError('未确认合并，任务或关联条件可能已变化，请重新打开预览。');
 },[data,submitted]);
 const commit=async()=>{if(checking||submitted||blocked||preview.issues.length||attachment.pending||attachment.issues.length)return;setChecking(true);setError('');
 try{const issues=await scan();if(!alive.current)return;if(issues.length){setAttachment({pending:false,issues});return}const at=new Date().toISOString();setSubmitted({...preview,at});onApply(preview,at)}
 catch{if(alive.current)setError('无法确认附件状态，未执行合并')}
 finally{if(alive.current)setChecking(false)}};
 const issues=[...preview.issues,...attachment.issues];
 return <Modal open title="合并任务" className="task-period-dialog task-merge-dialog" sheet={compact} dismissOnOutside={false} onClose={()=>onClose()} onCloseAutoFocus={e=>{e.preventDefault();document.querySelector('[data-merge-trigger]')?.focus()}}>
 <div className="custom-field-form">
 <p className="muted small">将所选内容复制到主任务，其余任务完整移入回收站。主任务身份、计划、工时和积分不变。可使用撤销恢复本次操作。</p>
 <Field label="主任务"><SmartSelect aria-label="合并主任务" value={primaryId} onValueChange={setPrimaryId}>{selected.map(t=><SelectOption key={t.id} value={t.id}>{t.title}</SelectOption>)}</SmartSelect></Field>
 <div className="merge-source-list"><small className="muted">移入回收站 · {selected.length-1} 项</small>{selected.filter(t=>t.id!==primaryId).map(t=><div key={t.id}>{t.title}</div>)}</div>
 <section className="advanced-view-section"><h3>合并内容</h3>{MERGE_FIELDS.filter(([k])=>showCustomFields||k!=='customValues').map(([k,label])=><label className="custom-field-choice" key={k}><CheckInput checked={fields.includes(k)} onChange={e=>setFields(v=>e.target.checked?[...v,k]:v.filter(x=>x!==k))}/><span>{label}</span>{preview.counts&&fields.includes(k)&&<small className="muted merge-count">+{preview.counts[k]||0}</small>}</label>)}</section>
 {!!preview.conflicts?.length&&<p className="task-warning">有 {preview.conflicts.length} 项属性冲突：优先保留主任务或先合入的值，其他值仍在原任务中。</p>}
 {attachment.pending&&<p role="status" className="muted small">正在检查本机附件…</p>}
 {!!issues.length&&<div className="merge-issues" role="alert"><strong>暂不能合并</strong>{issues.map((v,i)=><p key={i}>{v}</p>)}</div>}
 {error&&<p role="alert">{error}</p>}
 <p className="muted small">未选择的内容及原任务历史保留在回收站。恢复原任务不会自动删除已复制内容；完整撤销请使用工作台撤销。</p>
 <div className="dialog-actions"><button className="secondary" type="button" onClick={()=>onClose()}>取消</button><button className="primary" type="button" disabled={blocked||checking||!!submitted||attachment.pending||!!issues.length} onClick={commit}>{checking||submitted?'正在合并…':'合并并移入回收站'}</button></div>
 </div></Modal>;
}
