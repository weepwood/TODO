import {isolatedQaEnabled} from './isolated-qa.ts';
// List-scoped definitions and self-contained task values. Detached or archived
// values stay readable; moving a task never guesses a mapping by field name.
import {validDate} from './civil-date.ts';
import type {CustomFieldType,FieldValueMap,FieldDefinition,CustomValueRecord} from './task-extensions.types.ts';
import type {TaskRecord} from './task-record.ts';
import type {TaskList} from './workspace.types.ts';
type FieldWorkspace={lists:TaskList[];tasks:TaskRecord[]};
export const taskFieldsQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_TASK_FIELDS_QA,['4178','4342','4343','4344']);
export const FIELD_TYPES=[['text','文本'],['number','数字'],['select','单选'],['multi','多选'],['date','日期'],['boolean','复选框'],['url','链接']];
export const MAX_FIELDS=24,MAX_VALUES=48;
const text=(s:unknown,n:number):s is string=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=n;
const choiceType=(t:unknown)=>t==='select'||t==='multi';
const fieldId=(s:unknown):s is string=>text(s,100)&&s.startsWith('field:');
const typeValid=(t:unknown):t is CustomFieldType=>FIELD_TYPES.some(([k])=>k===t);
const validURL=(s:string)=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}};
export function validFieldDefinition(value:unknown):value is FieldDefinition{
 if(!value||typeof value!=='object')return false;const f=value as Record<string,unknown>;
 return Object.keys(f).length===5&&fieldId(f.id)&&text(f.name,40)&&typeValid(f.type)&&typeof f.archived==='boolean'&&Array.isArray(f.options)&&f.options.length<=30&&new Set(f.options).size===f.options.length&&f.options.every(o=>text(o,60))&&(choiceType(f.type)?f.options.length>0:f.options.length===0);
}
export function validFieldDefinitions(rows:unknown):rows is FieldDefinition[]|undefined{
 return rows===undefined||Array.isArray(rows)&&rows.length<=MAX_FIELDS&&rows.every(validFieldDefinition)&&new Set(rows.map(f=>f.id)).size===rows.length&&new Set(rows.map(f=>f.name)).size===rows.length;
}
export function validFieldValue<K extends CustomFieldType>(type:K,value:unknown,options?:readonly string[]):value is FieldValueMap[K];
export function validFieldValue(type:unknown,value:unknown,options?:readonly string[]):boolean{
 if(type==='text')return text(value,500);
 if(type==='number')return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e12;
 if(type==='date')return validDate(value);
 if(type==='boolean')return typeof value==='boolean';
 if(type==='url')return text(value,2048)&&validURL(value);
 if(type==='select')return text(value,60)&&(!options||options.includes(value));
 if(type==='multi')return Array.isArray(value)&&value.length>0&&value.length<=30&&new Set(value).size===value.length&&value.every(v=>text(v,60)&&(!options||options.includes(v)));
 return false;
}
export const fieldKey=(listId:string,id:string):string=>JSON.stringify([listId,id]);
export const hasCustomFields=(s:{lists?:readonly ({customFields?:unknown}|null)[];tasks?:readonly ({customValues?:unknown}|null)[];templates?:readonly ({task?:{customValues?:unknown}|null}|null)[]}|null|undefined):boolean=>!!(Array.isArray(s?.lists)&&s.lists.some(l=>l?.customFields!==undefined)||Array.isArray(s?.tasks)&&s.tasks.some(t=>t?.customValues!==undefined)||Array.isArray(s?.templates)&&s.templates.some(t=>t?.task?.customValues!==undefined));
export function validCustomValues(values:unknown,lists:readonly TaskList[]):values is CustomValueRecord[]|undefined{
 if(values===undefined)return true;
 if(!Array.isArray(values)||values.length>MAX_VALUES)return false;
 const seen=new Set();
 for(const value of values as unknown[]){
  if(!value||typeof value!=='object')return false;const r=value as Record<string,unknown>;
  if(!r||Object.keys(r).length!==5||!text(r.listId,200)||!fieldId(r.fieldId)||!text(r.name,40)||!typeValid(r.type))return false;
  const key=fieldKey(r.listId,r.fieldId),f=lists.find(l=>l.id===r.listId)?.customFields?.find(f=>f.id===r.fieldId);
  if(seen.has(key)||f&&f.type!==r.type||!validFieldValue(r.type,r.value,f?.options))return false;
  seen.add(key);
 }
 return true;
}
export function saveFieldDefinition<W extends FieldWorkspace>(s:W,listId:string,field:unknown,expected:unknown):W{
 const list=s.lists.find(l=>l.id===listId),rows=list?.customFields||[];
 if(!list||!validFieldDefinition(field)||JSON.stringify(rows)!==JSON.stringify(expected))return s;
 const old=rows.find(f=>f.id===field.id);
 // Stable IDs/types and options: only append choices; archive instead of deleting.
 if(old&&(old.type!==field.type||old.options.some(o=>!field.options.includes(o))))return s;
 const next=old?rows.map(f=>f.id===field.id?field:f):[...rows,field];
 if(!validFieldDefinitions(next)||JSON.stringify(next)===JSON.stringify(rows))return s;
 return {...s,lists:s.lists.map(l=>l===list?{...l,customFields:next}:l)};
}
export function valueSnapshot(t:TaskRecord,list:TaskList|null|undefined,fieldId:string){
 return {listId:t.listId,field:list?.customFields?.find(f=>f.id===fieldId)??null,record:t.customValues?.find(r=>r.listId===t.listId&&r.fieldId===fieldId)??null};
}
export function changeCustomValue<W extends FieldWorkspace>(s:W,taskId:string,fieldId:string,value:unknown,expected:unknown):W{
 const t=s.tasks.find(t=>t.id===taskId),list=s.lists.find(l=>l.id===t?.listId);
 if(!t||t.status!=='pending'||t.deletedAt||!list)return s;
 const current=valueSnapshot(t,list,fieldId),f=current.field;
 if(!f||f.archived||JSON.stringify(current)!==JSON.stringify(expected)||value!==undefined&&!validFieldValue(f.type,value,f.options))return s;
 const previous=t.customValues||[],record={listId:list.id,fieldId:f.id,name:f.name,type:f.type,value};
 const values=value===undefined?previous.filter(r=>r!==current.record):current.record?previous.map(r=>r===current.record?record:r):[...previous,record];
 if(!validCustomValues(values,s.lists)||JSON.stringify(t.customValues||[])===JSON.stringify(values))return s;
 const next={...t};if(values.length)next.customValues=values;else delete next.customValues;
 return {...s,tasks:s.tasks.map(t=>t.id===taskId?next:t)};
}
export function taskFieldRows(t:TaskRecord,lists:readonly TaskList[]){
 const list=lists.find(l=>l.id===t.listId),records=t.customValues||[],rows=(list?.customFields||[]).filter(f=>!f.archived).map(f=>({field:f,record:records.find(r=>r.listId===t.listId&&r.fieldId===f.id),editable:true}));
 const historical=records.filter(r=>!rows.some(x=>x.record===r)).map(r=>({record:r,field:lists.find(l=>l.id===r.listId)?.customFields?.find(f=>f.id===r.fieldId)||{name:r.name,type:r.type},editable:false}));
 return {rows,historical};
}
export const fieldValueLabel=(type:CustomFieldType,v:unknown):string=>v===undefined?'未设置':type==='boolean'?(v?'是':'否'):Array.isArray(v)?v.join('、'):String(v);
