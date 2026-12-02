import {riskSortKey} from '../core/task-risk.js';
import React,{useRef,useState} from 'react';
import {ListFilter,Plus,X} from 'lucide-react';
import {Modal,Field} from '../ui.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {CheckInput} from '../design-system/Controls.jsx';
import {DateControl} from './DatePicker.jsx';
import {MAX_VIEW_FILTERS,MAX_VIEW_COLUMNS,defaultAdvancedView,builtinAdvancedSorts,validViewFilter,filterOperators,advancedActive} from '../core/advanced-task-view.js';
const newFilter=f=>({fieldId:f.id,op:'set'});
export function AdvancedTaskView({list,value,onChange,compact,periods,progress=true,matchCount}){
 const [open,setOpen]=useState(false),trigger=useRef(null);
 const fields=(list.customFields||[]).filter(f=>!f.archived),active=advancedActive(value),count=value.filters.length;
 const sortName=fields.find(f=>f.id===value.sort?.key)?.name||builtinAdvancedSorts.find(([k])=>k===value.sort?.key)?.[1];
 return <div className="advanced-view-bar">
 <button type="button" ref={trigger} className="secondary compact advanced-view-trigger" aria-label="高级任务视图" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><ListFilter size={15}/>高级视图{count>0&&<span className="advanced-view-count">{count}</span>}</button>
 {(active||value.ignored>0)&&<><span className="muted small advanced-view-summary" role="status">{count?count+' 个筛选 · '+matchCount+' 项任务':''}{sortName?(count?' · ':'')+sortName+(value.sort.order==='asc'?' ↑':' ↓'):''}{value.columns.length?(count||sortName?' · ':'')+value.columns.length+' 个字段':''}</span><button type="button" className="text-link advanced-view-clear" onClick={()=>onChange(defaultAdvancedView(list.id))}>清除高级视图</button></>}
 {value.ignored>0&&<small className="muted">部分已归档或不可用属性未应用</small>}
 <Modal open={open} title="高级任务视图" className="advanced-view-dialog task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={()=>setOpen(false)} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>{open&&<ViewEditor key={list.id} list={list} fields={fields} value={value} periods={periods} progress={progress} onApply={next=>{onChange(next);setOpen(false)}} close={()=>setOpen(false)}/>}</Modal>
 </div>;
}
function ViewEditor({list,fields,value,periods,progress,onApply,close}){
 const [draft,setDraft]=useState(()=>({listId:list.id,filters:value.filters.map(r=>({...r})),columns:[...value.columns],sort:value.sort?{...value.sort}:null}));
 const valid=draft.filters.every(r=>validViewFilter(r,fields.find(f=>f.id===r.fieldId)))&&draft.columns.every(k=>fields.some(f=>f.id===k))&&(!draft.sort||fields.some(f=>f.id===draft.sort.key)||builtinAdvancedSorts.some(([k])=>k===draft.sort.key&&(periods||!k.startsWith('period'))&&(progress||!riskSortKey(k))));
 const patch=(i,r)=>setDraft(d=>({...d,filters:d.filters.map((x,j)=>i===j?r:x)}));
 return <div className="custom-field-form advanced-view-form">
 <p className="muted small">仅作用于「{list.name}」清单；所有筛选条件同时满足。不会修改任务。</p>
 <section className="advanced-view-section"><h3>筛选条件</h3>
 {draft.filters.map((r,i)=>{const f=fields.find(f=>f.id===r.fieldId);return <div className="advanced-filter-row" key={i}>
 <div className="advanced-filter-head"><small>条件 {i+1}</small><button type="button" className="icon-button" aria-label={'移除条件 '+(i+1)} onClick={()=>setDraft(d=>({...d,filters:d.filters.filter((_,j)=>i!==j)}))}><X size={15}/></button></div>
 <SmartSelect aria-label={'筛选属性 '+(i+1)} value={r.fieldId} onValueChange={k=>patch(i,newFilter(fields.find(f=>f.id===k)))}>{fields.map(f=><SelectOption key={f.id} value={f.id}>{f.name}</SelectOption>)}</SmartSelect>
 <SmartSelect aria-label={'筛选条件 '+(i+1)} value={r.op} onValueChange={op=>patch(i,{fieldId:r.fieldId,op,...(['set','unset'].includes(op)?{}:{value:f?.type==='boolean'?false:''})})}>{filterOperators(f).map(([op,label])=><SelectOption key={op} value={op}>{label}</SelectOption>)}</SmartSelect>
 {!['set','unset'].includes(r.op)&&f&&<FilterValue f={f} r={r} i={i} onChange={value=>patch(i,{...r,value})}/>}
 </div>})}
 {fields.length>0?<button type="button" className="secondary compact" disabled={draft.filters.length>=MAX_VIEW_FILTERS} onClick={()=>setDraft(d=>({...d,filters:[...d.filters,newFilter(fields[0])]}))}><Plus size={14}/> 添加筛选条件</button>:<small className="muted">此清单暂无可用自定义属性。</small>}
 </section>
 <section className="advanced-view-section"><h3>排序</h3><Field label="排序依据"><SmartSelect aria-label="高级排序依据" value={draft.sort?.key||''} onValueChange={key=>setDraft(d=>({...d,sort:key?{key,order:key==='remainingEffort'?'desc':'asc'}:null}))}><SelectOption value="">沿用普通排序</SelectOption>{builtinAdvancedSorts.filter(([k])=>(periods||!k.startsWith('period'))&&(progress||!riskSortKey(k))).map(([k,n])=><SelectOption key={k} value={k}>{n}</SelectOption>)}{fields.map(f=><SelectOption key={f.id} value={f.id}>{f.name}</SelectOption>)}</SmartSelect></Field>
 {draft.sort&&<><Field label="顺序"><SmartSelect aria-label="高级排序顺序" value={draft.sort.order} onValueChange={order=>setDraft(d=>({...d,sort:{...d.sort,order}}))}><SelectOption value="asc">升序</SelectOption><SelectOption value="desc">降序</SelectOption></SmartSelect></Field><small className="muted">未填写项排在最后；置顶及原有分组保持不变。</small>{riskSortKey(draft.sort.key)&&<small className="muted">截止风险按截止时刻减预计剩余工时排序；未记录进度时按全部预计工时计算，不代表实际完成概率。</small>}</>}</section>
 <section className="advanced-view-section"><h3>列表显示属性 <small className="muted">{draft.columns.length}/{MAX_VIEW_COLUMNS}</small></h3>
 {fields.map(f=><label key={f.id} className="custom-field-choice"><CheckInput checked={draft.columns.includes(f.id)} disabled={!draft.columns.includes(f.id)&&draft.columns.length>=MAX_VIEW_COLUMNS} onChange={e=>setDraft(d=>({...d,columns:e.target.checked?[...d.columns,f.id]:d.columns.filter(k=>k!==f.id)}))}/>{f.name}</label>)}
 {!fields.length&&<small className="muted">先在任务与清单设置添加属性。</small>}
 </section>
 {!valid&&<p role="alert" className="task-warning">请填写有效筛选值。</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="button" className="secondary" onClick={()=>setDraft(defaultAdvancedView(list.id))}>重置</button><button type="button" className="primary" disabled={!valid} onClick={()=>onApply(draft)}>应用视图</button></div>
 </div>;
}
function FilterValue({f,r,i,onChange}){
 const label='筛选值 '+(i+1);
 if(f.type==='select'||f.type==='multi'||f.type==='boolean')return <SmartSelect aria-label={label} value={f.type==='boolean'?String(r.value):r.value||''} onValueChange={v=>onChange(f.type==='boolean'?v==='true':v)}>{f.type==='boolean'?<><SelectOption value="true">是</SelectOption><SelectOption value="false">否</SelectOption></>:<><SelectOption value="">请选择</SelectOption>{f.options.map(o=><SelectOption key={o} value={o}>{o}</SelectOption>)}</>}</SmartSelect>;
 if(f.type==='date')return <DateControl label={label+'日期'} value={r.value||''} onChange={onChange} draftMode/>;
 return <input aria-label={label} type={f.type==='number'?'number':'text'} step={f.type==='number'?'any':undefined} maxLength={500} value={r.value??''} onChange={e=>onChange(f.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value)} placeholder="输入筛选值"/>;
}
