import {RISK_SORTS,riskSortKey,sortRiskTasks} from './task-risk.js';
// Local, list-scoped presentation state. Never part of a cloud preference profile.
import {validFieldValue,fieldValueLabel} from './task-custom-fields.ts';
export const MAX_VIEW_FILTERS=6,MAX_VIEW_COLUMNS=3;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=200;
const fieldId=v=>id(v)&&v.startsWith('field:');
const operators={
 text:[['contains','包含'],['eq','等于']],
 url:[['contains','包含'],['eq','等于']],
 number:[['eq','等于'],['ge','大于等于'],['le','小于等于']],
 date:[['eq','等于'],['ge','不早于'],['le','不晚于']],
 select:[['eq','等于']],multi:[['has','包含选项']],boolean:[['eq','等于']]
};
export const filterOperators=f=>[...(operators[f?.type]||[]),['set','已填写'],['unset','未填写']];
export const builtinAdvancedSorts=[['duration','预计工时'],['deadline','截止期限'],['periodStart','周期开始'],['periodEnd','周期结束'],...RISK_SORTS];
export const defaultAdvancedView=listId=>({listId,filters:[],columns:[],sort:null});
export function normalizeAdvancedView(raw){
 if(!raw||!id(raw.listId))return null;
 const filters=(Array.isArray(raw.filters)?raw.filters:[]).filter(r=>r&&fieldId(r.fieldId)&&['contains','eq','ge','le','has','set','unset'].includes(r.op)&&(r.op==='set'||r.op==='unset'||typeof r.value==='boolean'||typeof r.value==='number'&&Number.isFinite(r.value)&&Math.abs(r.value)<=1e12||typeof r.value==='string'&&r.value.length>0&&r.value.length<=2048)).slice(0,MAX_VIEW_FILTERS).map(r=>({fieldId:r.fieldId,op:r.op,...(['set','unset'].includes(r.op)?{}:{value:r.value})}));
 const columns=[...new Set((Array.isArray(raw.columns)?raw.columns:[]).filter(fieldId))].slice(0,MAX_VIEW_COLUMNS);
 const sort=raw.sort&&['asc','desc'].includes(raw.sort.order)&&(fieldId(raw.sort.key)||builtinAdvancedSorts.some(([k])=>k===raw.sort.key))?{key:raw.sort.key,order:raw.sort.order}:null;
 return {listId:raw.listId,filters,columns,sort};
}
export function validViewFilter(r,f){
 if(!f||f.archived||!filterOperators(f).some(([op])=>op===r.op))return false;
 if(['set','unset'].includes(r.op))return true;
 if(f.type==='text'||f.type==='url')return typeof r.value==='string'&&r.value.trim()===r.value&&r.value.length>0&&r.value.length<=500;
 if(f.type==='multi')return f.options.includes(r.value);
 return validFieldValue(f.type,r.value,f.options);
}
export function effectiveAdvancedView(raw,list,{periods=true,progress=true}={}){
 if(!list)return null;
 const p=normalizeAdvancedView(raw),base=defaultAdvancedView(list.id);
 if(!p||p.listId!==list.id)return {...base,ignored:0};
 const fields=(list.customFields||[]).filter(f=>!f.archived),byId=new Map(fields.map(f=>[f.id,f]));
 const filters=p.filters.filter(r=>validViewFilter(r,byId.get(r.fieldId))),columns=p.columns.filter(k=>byId.has(k));
 const sort=p.sort&&(byId.has(p.sort.key)||builtinAdvancedSorts.some(([k])=>k===p.sort.key&&(periods||!k.startsWith('period'))&&(progress||!riskSortKey(k))))?p.sort:null;
 return {...p,filters,columns,sort,ignored:p.filters.length-filters.length+p.columns.length-columns.length+Number(!!p.sort&&!sort)};
}
export const advancedActive=p=>!!p&&(p.filters.length>0||p.columns.length>0||!!p.sort);
export const customValueFor=(t,listId,fieldId)=>t.listId===listId?t.customValues?.find(r=>r.listId===listId&&r.fieldId===fieldId)?.value:undefined;
const fold=v=>String(v).normalize('NFKC').toLocaleLowerCase('zh-CN');
function matches(value,r){
 if(r.op==='set')return value!==undefined;
 if(r.op==='unset')return value===undefined;
 if(value===undefined)return false;
 if(r.op==='contains')return fold(value).includes(fold(r.value));
 if(r.op==='has')return Array.isArray(value)&&value.includes(r.value);
 if(r.op==='eq')return value===r.value;
 if(r.op==='ge')return value>=r.value;
 if(r.op==='le')return value<=r.value;
 return false;
}
export function filterAdvancedTasks(tasks,p){
 return !p?.filters.length?tasks:tasks.filter(t=>t.listId===p.listId&&p.filters.every(r=>matches(customValueFor(t,p.listId,r.fieldId),r)));
}
function sortValue(t,p){
 const k=p.sort.key;
 if(k==='duration')return t.duration;
 if(k==='deadline')return t.deadline||undefined;
 if(k==='periodStart')return t.taskPeriod?.start;
 if(k==='periodEnd')return t.taskPeriod?.end;
 const v=customValueFor(t,p.listId,k);
 return Array.isArray(v)?[...v].sort().join('、'):v;
}
export function sortAdvancedTasks(tasks,p){
 if(!p?.sort)return tasks;
 if(riskSortKey(p.sort.key))return sortRiskTasks(tasks,p.sort.key,p.sort.order);
 const dir=p.sort.order==='desc'?-1:1;
 return tasks.map((t,index)=>({t,index,value:sortValue(t,p)})).sort((a,b)=>{
 const x=a.value,y=b.value;if(x===undefined||y===undefined)return x===undefined?y===undefined?a.index-b.index:1:-1;
 const cmp=typeof x==='number'&&typeof y==='number'?x-y:typeof x==='boolean'&&typeof y==='boolean'?Number(x)-Number(y):String(x).localeCompare(String(y),'zh-CN',{numeric:true});
 return dir*cmp||a.index-b.index;
 }).map(x=>x.t);
}
export function advancedColumnValues(t,list,p){
 if(!p||t.listId!==list?.id)return [];
 return p.columns.flatMap(k=>{const f=list.customFields?.find(f=>f.id===k&&!f.archived);if(!f)return [];const v=customValueFor(t,list.id,k);return v===undefined?[]:[{id:k,name:f.name,value:fieldValueLabel(f.type,v)}]});
}
