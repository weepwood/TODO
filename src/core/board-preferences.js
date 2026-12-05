// Local presentation only; no change to task or sync schema.
import {fieldValueLabel} from './task-custom-fields.ts';
import {customValueFor} from './advanced-task-view.js';
export const BOARD_PREFS_KEY='todo-board-preferences-v1';
export const BOARD_GROUPS=[['status','任务状态'],['priority','优先级'],['list','所属清单'],['tag','标签'],['field','自定义属性']];
export const BOARD_FIELDS=[['date','计划日期'],['list','所属清单'],['points','积分'],['deadline','截止期限'],['duration','预计工时'],['period','任务周期'],['progress','任务进度']];
export function normalizeBoardPreferences(raw){
 return {sort:['deadlineRisk','remainingEffort'].includes(raw?.sort)?raw.sort:'manual',statusList:typeof raw?.statusList==='string'?raw.statusList.slice(0,200):'',customColumns:normalizeBoardColumns(raw?.customColumns),wipLimit:Number.isInteger(raw?.wipLimit)&&raw.wipLimit>=0&&raw.wipLimit<=100?raw.wipLimit:0,fieldList:typeof raw?.fieldList==='string'?raw.fieldList.slice(0,200):'',fieldId:typeof raw?.fieldId==='string'?raw.fieldId.slice(0,100):'',group:BOARD_GROUPS.some(([k])=>k===raw?.group)?raw.group:'status',fields:Array.isArray(raw?.fields)?BOARD_FIELDS.map(([k])=>k).filter(k=>raw.fields.includes(k)):['date','list','points','progress']};
}
export function readBoardPreferences(storage){return readBoardState(storage).prefs}
export function boardGroups(data,group){
 if(group==='priority')return [[3,'高优先级'],[2,'中优先级'],[1,'低优先级'],[0,'无优先级']].map(([n,label])=>['priority:'+n,label,t=>t.priority===n]);
 if(group==='list')return data.lists.map(l=>['list:'+l.id,l.name,t=>t.listId===l.id,l.color]);
 return null;
}
// Only unambiguous existing operations are offered on these lanes.
export function boardGroupPatch(task,group,key,lists){
 if(group==='priority'&&/^priority:[0-3]$/.test(key))return {priority:Number(key.slice(9))};
 if(group==='list'&&key.startsWith('list:')&&lists.some(l=>l.id===key.slice(5))&&task.listId!==key.slice(5))return {listId:key.slice(5),sectionId:null,customStage:undefined};
 return null;
}

export const groupableFields=list=>(list?.customFields||[]).filter(f=>!f.archived&&['select','multi','boolean'].includes(f.type));
export function fieldGroupContext(data,prefs){
 const list=data.lists.find(l=>l.id===prefs.fieldList);
 const field=groupableFields(list).find(f=>f.id===prefs.fieldId);
 return {list,field};
}
export function readOnlyBoardGroups(data,group,list,field){
 if(group==='tag'){
  // Limit lanes, not task coverage. The overflow lane includes every
  // task with any remaining configured tag, and untagged is distinct.
  const used=new Set(data.tasks.filter(t=>!t.deletedAt&&t.status==='pending').flatMap(t=>t.tags||[]));
  const tags=data.tags.filter(t=>used.has(t.id)),visible=tags.slice(0,24),overflow=new Set(tags.slice(24).map(t=>t.id)),known=new Set(tags.map(t=>t.id));
  return [...visible.map(t=>['tag:id:'+t.id,t.name,x=>x.tags?.includes(t.id),t.color]),...(overflow.size?[['tag:overflow','其他标签',x=>x.tags?.some(k=>overflow.has(k))]]:[]),['tag:empty','无标签',x=>!x.tags?.some(k=>known.has(k))]];
 }
 if(group!=='field'||!list||!field)return [];
 const value=t=>customValueFor(t,list.id,field.id);
 const values=field.type==='boolean'?[true,false]:field.options;
 return [...values.map((v,i)=>['field:'+i,field.type==='boolean'?(v?'是':'否'):v,t=>{const x=value(t);return Array.isArray(x)?x.includes(v):x===v}]),['field:empty','未填写',t=>value(t)===undefined]];
}
export function boardWip(limit,stage,count){
 return stage==='doing'&&limit>0?{limit,count,over:count>limit,full:count===limit}:null;
}

export const MAX_BOARD_PRESETS=20,MAX_BOARD_COLUMNS=3;
const cleanName=name=>typeof name==='string'?name.trim():'';
const validName=name=>!!name&&name.length<=40;
const columnKey=c=>JSON.stringify([c.listId,c.fieldId]);
export function normalizeBoardColumns(raw){
 const rows=[],seen=new Set();
 for(const c of Array.isArray(raw)?raw:[]){
  if(!c||typeof c.listId!=='string'||!c.listId||c.listId.length>200||typeof c.fieldId!=='string'||!c.fieldId.startsWith('field:')||c.fieldId.length>100||seen.has(columnKey(c)))continue;
  seen.add(columnKey(c));rows.push({listId:c.listId,fieldId:c.fieldId});if(rows.length>=MAX_BOARD_COLUMNS)break;
 }
 return rows;
}
export function normalizeBoardPresets(raw){
 const rows=[],ids=new Set(),names=new Set();
 for(const p of Array.isArray(raw)?raw:[]){
  const name=cleanName(p?.name);
  if(!p||typeof p.id!=='string'||!p.id||p.id.length>100||!validName(name)||ids.has(p.id)||names.has(name)||!p.prefs||typeof p.prefs!=='object')continue;
  ids.add(p.id);names.add(name);rows.push({id:p.id,name,prefs:normalizeBoardPreferences(p.prefs)});if(rows.length>=MAX_BOARD_PRESETS)break;
 }
 return rows;
}
export function readBoardState(storage){
 try{const raw=JSON.parse(storage.getItem(BOARD_PREFS_KEY)||'{}');return {prefs:normalizeBoardPreferences(raw),presets:normalizeBoardPresets(raw?.presets)}}catch{return {prefs:normalizeBoardPreferences(null),presets:[]}}
}
export function writeBoardState(storage,state){
 storage.setItem(BOARD_PREFS_KEY,JSON.stringify({...normalizeBoardPreferences(state.prefs),presets:normalizeBoardPresets(state.presets)}));
}
export function saveBoardPreset(rows,preset){
 if(!preset||typeof preset.id!=='string'||!preset.id||preset.id.length>100||!preset.prefs||typeof preset.prefs!=='object')return rows;
 const name=cleanName(preset.name),old=rows.find(p=>p.id===preset.id);
 if(!validName(name)||rows.some(p=>p.name===name&&p.id!==preset.id)||!old&&rows.length>=MAX_BOARD_PRESETS)return rows;
 const next=normalizeBoardPresets([...(old?rows.filter(p=>p.id!==old.id):rows),{...preset,name}]);
 if(next.length!==(old?rows.length:rows.length+1))return rows;
 return old?rows.map(p=>p.id===old.id?next.at(-1):p):next;
}
export const matchingBoardPresets=(prefs,rows)=>rows.filter(p=>JSON.stringify(p.prefs)===JSON.stringify(normalizeBoardPreferences(prefs)));
export function boardColumnValues(task,lists,columns){
 const list=lists.find(l=>l.id===task.listId);
 return columns.flatMap(c=>{
  if(c.listId!==task.listId)return [];
  const f=list?.customFields?.find(f=>f.id===c.fieldId&&!f.archived);
  if(!f)return [];
  const value=customValueFor(task,c.listId,c.fieldId);
  return value===undefined?[]:[{id:columnKey(c),name:f.name,value:fieldValueLabel(f.type,value)}];
 });
}
