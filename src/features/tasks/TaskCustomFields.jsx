import React,{useRef,useState} from 'react';
import {Pencil,ChevronRight} from 'lucide-react';
import {Field,Modal} from '../../ui.jsx';
import {SmartSelect,SelectOption} from '../../components/SmartSelect.jsx';
import {DateControl} from '../../components/DatePicker.jsx';
import {CheckInput} from '../../design-system/Controls.jsx';
import {taskFieldRows,valueSnapshot,validFieldValue,fieldValueLabel,fieldKey} from '../../core/task-custom-fields.ts';
export function TaskCustomFields({task,lists,locked,compact,onChange}){
 const {rows,historical}=taskFieldRows(task,lists),[edit,setEdit]=useState(null),[shown,setShown]=useState(false),[session,setSession]=useState(0),trigger=useRef(null),list=lists.find(l=>l.id===task.listId);
 const close=()=>setShown(false);
 if(!rows.length&&!historical.length)return null;
 const active=edit&&rows.find(r=>r.field.id===edit.id);
 return <details className="task-custom-fields"><summary><ChevronRight size={14}/><span>自定义属性</span><small className="muted">{rows.filter(r=>r.record).length}/{rows.length} 已填写{historical.length?' · '+historical.length+' 历史':''}</small></summary>
 <div className="custom-field-values">{rows.map(({field:f,record})=><div className="custom-field-value-row" key={f.id}><span>{f.name}</span>{locked?<span className="custom-field-value">{fieldValueLabel(f.type,record?.value)}</span>:<button type="button" className="custom-field-value" aria-label={'编辑 '+f.name} onClick={e=>{trigger.current=e.currentTarget;setSession(n=>n+1);setShown(true);setEdit({id:f.id,expected:valueSnapshot(task,list,f.id)})}}><span>{fieldValueLabel(f.type,record?.value)}</span><Pencil size={13} aria-hidden="true"/></button>}</div>)}
 {historical.length>0&&<div className="custom-field-history"><small className="muted">历史属性 · 原清单或已归档</small>{historical.map(({field:f,record:r})=><div key={fieldKey(r.listId,r.fieldId)} className="custom-field-value-row"><span>{f.name}<small className="muted">{lists.find(l=>l.id===r.listId)?.name||'原清单已移除'}</small></span><span className="custom-field-value">{fieldValueLabel(r.type,r.value)}</span></div>)}</div>}
 </div>
 <Modal open={shown} onExited={()=>setEdit(null)} title={active?.field.name||'编辑属性'} className="custom-field-dialog task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>{edit&&(active?<ValueEditor key={session} field={active.field} expected={edit.expected} current={valueSnapshot(task,list,edit.id)} locked={locked} close={close} onChange={v=>onChange(edit.id,v,edit.expected)}/>:<p role="alert">属性已移除或归档，请关闭。</p>)}</Modal>
 </details>;
}
function ValueEditor({field:f,expected,current,locked,close,onChange}){
 const original=expected.record?.value,[draft,setDraft]=useState(original??(f.type==='multi'?[]:f.type==='boolean'?false:''));
 const value=f.type==='number'?(String(draft).trim()===''?undefined:Number(draft)):f.type==='text'||f.type==='url'?String(draft).trim():draft;
 const valid=validFieldValue(f.type,value,f.options),stale=locked||JSON.stringify(expected)!==JSON.stringify(current);
 return <div className="custom-field-form">
 {f.type==='boolean'?<label className="custom-field-choice"><CheckInput checked={draft} onChange={e=>setDraft(e.target.checked)}/>是</label>:f.type==='multi'?<div role="group" aria-label="属性值" className="custom-field-choices">{f.options.map(o=><label key={o} className="custom-field-choice"><CheckInput checked={draft.includes(o)} onChange={e=>setDraft(v=>e.target.checked?[...v,o]:v.filter(x=>x!==o))}/>{o}</label>)}</div>:<Field label="属性值">{f.type==='select'?<SmartSelect aria-label="属性值" value={draft} onValueChange={setDraft}><SelectOption value="">请选择</SelectOption>{f.options.map(o=><SelectOption key={o} value={o}>{o}</SelectOption>)}</SmartSelect>:f.type==='date'?<DateControl label="属性日期" value={draft} onChange={setDraft} draftMode/>:<input aria-label="属性值" type={f.type==='number'?'number':f.type==='url'?'url':'text'} step={f.type==='number'?'any':undefined} maxLength={f.type==='url'?2048:500} value={draft} onChange={e=>setDraft(e.target.value)}/>}</Field>}
 {!valid&&<p className="muted small">请输入有效值，或使用清除属性值。</p>}{stale&&<p role="alert">任务或配置已变化，请重新打开编辑。</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="button" className="secondary" disabled={stale||original===undefined} onClick={()=>{onChange(undefined);close()}}>清除属性值</button><button type="button" className="primary" disabled={stale||!valid} onClick={()=>{onChange(value);close()}}>保存属性值</button></div>
 </div>;
}
