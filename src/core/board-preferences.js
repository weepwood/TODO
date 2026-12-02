// Local presentation only; no change to task or sync schema.
export const BOARD_PREFS_KEY='todo-board-preferences-v1';
export const BOARD_GROUPS=[['status','任务状态'],['priority','优先级'],['list','所属清单']];
export const BOARD_FIELDS=[['date','计划日期'],['list','所属清单'],['points','积分'],['deadline','截止期限'],['duration','预计工时'],['period','任务周期'],['progress','任务进度']];
export function normalizeBoardPreferences(raw){
 return {group:BOARD_GROUPS.some(([k])=>k===raw?.group)?raw.group:'status',fields:Array.isArray(raw?.fields)?BOARD_FIELDS.map(([k])=>k).filter(k=>raw.fields.includes(k)):['date','list','points','progress']};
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
