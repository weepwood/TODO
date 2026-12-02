// Local presentation only; no change to task or sync schema.
import {customValueFor} from './advanced-task-view.js';
export const BOARD_PREFS_KEY='todo-board-preferences-v1';
export const BOARD_GROUPS=[['status','任务状态'],['priority','优先级'],['list','所属清单'],['tag','标签'],['field','自定义属性']];
export const BOARD_FIELDS=[['date','计划日期'],['list','所属清单'],['points','积分'],['deadline','截止期限'],['duration','预计工时'],['period','任务周期'],['progress','任务进度']];
export function normalizeBoardPreferences(raw){
 return {wipLimit:Number.isInteger(raw?.wipLimit)&&raw.wipLimit>=0&&raw.wipLimit<=100?raw.wipLimit:0,fieldList:typeof raw?.fieldList==='string'?raw.fieldList.slice(0,200):'',fieldId:typeof raw?.fieldId==='string'?raw.fieldId.slice(0,100):'',group:BOARD_GROUPS.some(([k])=>k===raw?.group)?raw.group:'status',fields:Array.isArray(raw?.fields)?BOARD_FIELDS.map(([k])=>k).filter(k=>raw.fields.includes(k)):['date','list','points','progress']};
}
export function readBoardPreferences(storage){try{return normalizeBoardPreferences(JSON.parse(storage.getItem(BOARD_PREFS_KEY)||'{}'))}catch{return normalizeBoardPreferences(null)}}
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
