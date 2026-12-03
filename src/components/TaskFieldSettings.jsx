import React,{useRef,useState} from 'react';
import {Plus,Pencil,Archive,RotateCcw} from 'lucide-react';
import {SettingsGroup} from './SettingsLayout.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {Modal,Field} from '../ui.jsx';
import {id} from '../core/domain.js';
import {FIELD_TYPES,MAX_FIELDS,validFieldDefinition,validFieldDefinitions,saveFieldDefinition} from '../core/task-custom-fields.js';
export function TaskFieldSettings({data,update}){
 const [listId,setListId]=useState('inbox'),[edit,setEdit]=useState(null),[shown,setShown]=useState(false),[session,setSession]=useState(0),trigger=useRef(null);const close=()=>setShown(false);
 const list=data.lists.find(l=>l.id===listId)||data.lists[0],rows=list.customFields||[];
 const open=(e,field)=>{trigger.current=e.currentTarget;setSession(n=>n+1);setShown(true);setEdit({listId:list.id,expected:structuredClone(rows),field:field||{id:'field:'+id(),name:'',type:'text',options:[],archived:false},existing:!!field})};
 return <SettingsGroup title="清单自定义属性" description="只为需要的清单添加属性。归档保留历史值，类型创建后固定。">
 <div className="custom-field-toolbar"><SmartSelect aria-label="属性配置清单" value={list.id} onValueChange={setListId}>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect><button type="button" className="secondary" disabled={rows.length>=MAX_FIELDS} onClick={e=>open(e)}><Plus size={15}/> 添加属性</button></div>
 {rows.length===0&&<p className="muted small">尚未配置属性。</p>}
 {rows.map(f=><div className="custom-field-config-row" key={f.id}><div><strong>{f.name}</strong><small className="muted">{FIELD_TYPES.find(([t])=>t===f.type)?.[1]}{f.archived?' · 已归档':''}</small></div><button className="icon-button" type="button" aria-label={'编辑属性 '+f.name} title="编辑属性" onClick={e=>open(e,f)}><Pencil size={15}/></button><button className="icon-button" type="button" aria-label={(f.archived?'恢复属性 ':'归档属性 ')+f.name} title={f.archived?'恢复属性':'归档属性'} onClick={()=>update(s=>saveFieldDefinition(s,list.id,{...f,archived:!f.archived},rows))}>{f.archived?<RotateCcw size={15}/>:<Archive size={15}/>}</button></div>)}
 <Modal open={shown} onExited={()=>setEdit(null)} title={edit?.existing?'编辑自定义属性':'添加自定义属性'} className="custom-field-dialog task-period-dialog" sheet={matchMedia('(max-width:860px)').matches} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>{edit&&<DefinitionEditor key={session} edit={edit} data={data} update={update} close={close}/>}</Modal>
 </SettingsGroup>;
}
function DefinitionEditor({edit,data,update,close}){
 const [name,setName]=useState(edit.field.name),[type,setType]=useState(edit.field.type),[options,setOptions]=useState(edit.field.options.join('\n'));
 const list=data.lists.find(l=>l.id===edit.listId),stale=!list||JSON.stringify(list.customFields||[])!==JSON.stringify(edit.expected);
 const f={...edit.field,name:name.trim(),type,options:['select','multi'].includes(type)?options.split('\n').map(x=>x.trim()).filter(Boolean):[]};
 const old=edit.expected.find(x=>x.id===f.id),valid=validFieldDefinition(f)&&(!old||old.options.every(o=>f.options.includes(o)))&&validFieldDefinitions(old?edit.expected.map(x=>x.id===f.id?f:x):[...edit.expected,f]);
 return <div className="custom-field-form"><p className="muted small">清单：{list?.name||'已移除'}</p><Field label="属性名称"><input aria-label="属性名称" maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：需求编号"/></Field><Field label="属性类型"><SmartSelect aria-label="属性类型" disabled={edit.existing} value={type} onValueChange={setType}>{FIELD_TYPES.map(([t,label])=><SelectOption key={t} value={t}>{label}</SelectOption>)}</SmartSelect></Field>
 {['select','multi'].includes(type)&&<Field label="选项（每行一个）"><textarea aria-label="属性选项" rows={4} maxLength={1830} value={options} onChange={e=>setOptions(e.target.value)} placeholder="功能开发&#10;缺陷修复"/></Field>}
 {edit.existing&&<small className="muted">现有类型及选项保留，可添加新选项或修改属性名称。</small>}
 {!valid&&<p className="muted small">请输入唯一名称；选择类需要 1–30 个不重复的选项，不能移除原选项。</p>}{stale&&<p role="alert">配置已变化，请取消后重新编辑。</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="button" className="primary" disabled={!valid||stale} onClick={()=>{update(s=>saveFieldDefinition(s,edit.listId,f,edit.expected));close()}}>保存属性</button></div></div>;
}
