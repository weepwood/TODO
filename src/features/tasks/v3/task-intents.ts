import {canonical,uuid,validateCommand} from '../../../core/v3/contracts.ts';
import type {Command,TaskRow,TaskFields,TaskTiming,EntityId,Priority} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
export function newEntityId(){return uuid(crypto.randomUUID(),'entity')}
export function editTask(base:TaskRow,draft:TaskFields):Command|null{
 const patch:Partial<TaskFields>={};
 if(base.title!==draft.title)patch.title=draft.title;
 if(base.notes!==draft.notes)patch.notes=draft.notes;
 if(base.priority!==draft.priority)patch.priority=draft.priority;
 if(!Object.keys(patch).length)return null;
 const command:Command={type:'task.edit',id:base.id,baseRevision:base.revision,patch};validateCommand(command);return command;
}
export function taskFields(row:TaskRow):TaskFields{return {title:row.title,notes:row.notes,priority:row.priority}}
export function taskTiming(row:TaskRow):TaskTiming{return {start:row.start,deadline:row.deadline,durationMinutes:row.durationMinutes}}
export function scheduleTask(base:TaskRow,timing:TaskTiming):Command|null{
 if(canonical(taskTiming(base))===canonical(timing))return null;
 const command:Command={type:'task.schedule',id:base.id,baseRevision:base.revision,...timing};validateCommand(command);return command;
}
export function moveTask(base:TaskRow,listId:EntityId):Command|null{
 if(listId===base.listId)return null;
 // The old section belongs to the old list. Retain every other relationship.
 const command:Command={type:'task.organize',id:base.id,baseRevision:base.revision,listId,sectionId:null,parentId:base.parentId,tagIds:[...base.tagIds],dependsOn:[...base.dependsOn],sortKey:base.sortKey};validateCommand(command);return command;
}
export function priorityFromInput(value:string):Priority{
 if(value==='0'||value==='1'||value==='2'||value==='3')return Number(value) as Priority;
 throw Error('invalid priority');
}
export function temporalLabel(v:TemporalValue|null):string{
 if(v===null)return '未设置';
 switch(v.kind){
 case 'date':return v.date;
 case 'floating':return v.dateTime.replace('T',' ');
 case 'instant':return v.timestamp+' (UTC)';
 case 'zoned':return v.dateTime.replace('T',' ')+' '+v.timeZone+' · '+v.timestamp;
 }
}

// Predicted and confirmed revisions can have the same number but different
// contents after a conflict. Ignore server-owned clock fields, not domain facts.
export function taskEditFingerprint(row:TaskRow):string{
 const {createdAt,updatedAt,completedAt,deletedAt,...domain}=row;
 return canonical(domain);
}
