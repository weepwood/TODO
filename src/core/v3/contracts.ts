import {exact,isRecord,instant} from './primitives.ts';
export {exact,isRecord,instant} from './primitives.ts';
import {nullableTemporal,validateTemporal} from './temporal.ts';
import type {TemporalValue} from './temporal.ts';
// Stable V3 wire contract. No dependency on the legacy workspace or a platform.
declare const brand:unique symbol;
type Brand<K extends string>=string&{readonly [brand]:K};
export type WorkspaceId=Brand<'workspace'>;
export type DeviceId=Brand<'device'>;
export type EntityId=Brand<'entity'>;
export type OperationId=Brand<'operation'>;
export type Revision=Brand<'revision'>;
export type Cursor=Brand<'cursor'>;
export const PROTOCOL=1 as const;
export const MAX_COUNTER=9223372036854775807n;
export function uuid<K extends string>(value:unknown,kind:K):Brand<K>{
 if(typeof value!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/).test(value))throw Error('invalid '+kind);
 return value as Brand<K>;
}
export function counter<K extends 'revision'|'cursor'>(v:unknown,k:K):Brand<K>{
 if(typeof v!=='string'||!(/^(0|[1-9][0-9]{0,18})$/).test(v)||BigInt(v)>MAX_COUNTER||k==='revision'&&v==='0')throw Error('invalid '+k);
 return v as Brand<K>;
}
export function nextCounter<K extends 'revision'|'cursor'>(v:Brand<K>,k:K):Brand<K>{return counter((BigInt(v)+1n).toString(),k)}
export type Priority=0|1|2|3;
export type TaskStatus='pending'|'completed'|'deleted';
export type TaskFields={title:string;notes:string;priority:Priority};
export type TaskOrganization={listId:EntityId;sectionId:EntityId|null;parentId:EntityId|null;tagIds:EntityId[];dependsOn:EntityId[];sortKey:string};
export type TaskTiming={start:TemporalValue|null;deadline:TemporalValue|null;durationMinutes:number};
export const emptyTiming:TaskTiming={start:null,deadline:null,durationMinutes:30};
const timing=(v:Record<string,unknown>)=>{nullableTemporal(v.start);nullableTemporal(v.deadline);if(!Number.isInteger(v.durationMinutes)||Number(v.durationMinutes)<1||Number(v.durationMinutes)>10080)throw Error('invalid duration')};
export type TaskRow=TaskFields&TaskOrganization&TaskTiming&{kind:'task';id:EntityId;workspaceId:WorkspaceId;revision:Revision;status:TaskStatus;completedAt:string|null;deletedAt:string|null;createdAt:string;updatedAt:string};
type BaseRow={id:EntityId;workspaceId:WorkspaceId;revision:Revision};
export type ListRow=BaseRow&{kind:'list';name:string;folderId:EntityId|null};
export type CatalogRow=BaseRow&({kind:'folder'|'tag';name:string}|{kind:'section';listId:EntityId;name:string});
export type ChecklistRow=BaseRow&{kind:'checklist';taskId:EntityId;text:string;done:boolean;sortKey:string};
export type ReminderRow=BaseRow&{kind:'reminder';taskId:EntityId;when:TemporalValue;enabled:boolean};
export type EntityRow=TaskRow|ListRow|CatalogRow|ChecklistRow|ReminderRow;
export const DEFAULT_RANK='7fffffffffffffff';
export const emptyOrganization=(listId:EntityId):TaskOrganization=>({listId,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:DEFAULT_RANK});
export const validRank=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{16}$/.test(v)&&v!=='0000000000000000'&&v!=='ffffffffffffffff';
const nullableId=(v:unknown)=>v===null?null:uuid(v,'entity');
function ids(v:unknown):EntityId[]{
 if(!Array.isArray(v)||v.length>100)throw Error('invalid entity links');
 const result=v.map(x=>uuid(x,'entity'));if(new Set(result).size!==result.length)throw Error('duplicate entity links');
 return result;
}
function organization(v:Record<string,unknown>){
 uuid(v.listId,'entity');nullableId(v.sectionId);nullableId(v.parentId);ids(v.tagIds);ids(v.dependsOn);
 if(!validRank(v.sortKey))throw Error('invalid rank');
}
export type BatchMember={id:EntityId;baseRevision:Revision};
export type Command=
 |{type:'list.create';id:EntityId;name:string}
 |{type:'folder.create'|'tag.create';id:EntityId;name:string}
 |{type:'section.create';id:EntityId;listId:EntityId;name:string}
 |{type:'catalog.rename';id:EntityId;baseRevision:Revision;name:string}
 |{type:'list.organize';id:EntityId;baseRevision:Revision;folderId:EntityId|null}
 |({type:'task.organize';id:EntityId;baseRevision:Revision}&TaskOrganization)
 |{type:'checklist.create';id:EntityId;taskId:EntityId;text:string;sortKey:string}
 |{type:'checklist.edit';id:EntityId;baseRevision:Revision;text:string;done:boolean;sortKey:string}
 |({type:'task.schedule';id:EntityId;baseRevision:Revision}&TaskTiming)
 |{type:'reminder.create';id:EntityId;taskId:EntityId;when:TemporalValue}
 |{type:'reminder.edit';id:EntityId;baseRevision:Revision;when:TemporalValue;enabled:boolean}
 |{type:'task.completeBatch';id:EntityId;baseRevision:Revision;others:BatchMember[]}

 |{type:'task.create';id:EntityId;listId:EntityId;title:string;notes:string;priority:Priority}
 |{type:'task.edit';id:EntityId;baseRevision:Revision;patch:Partial<TaskFields>}
 |{type:'task.complete'|'task.delete'|'task.restore'|'task.reopen';id:EntityId;baseRevision:Revision};
export type Operation={protocolVersion:1;workspaceId:WorkspaceId;deviceId:DeviceId;generation:string;operationId:OperationId;predecessor:{operationId:OperationId;entityRevision:Revision}|null;command:Command};
export type Receipt={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string;operationId:OperationId;status:'accepted'|'conflict'|'rejected';cursor:Cursor;reason:string|null;entityRevision:Revision|null};
export type Commit={workspaceId:WorkspaceId;from:Cursor;to:Cursor;changes:EntityRow[]};
export type Bootstrap={workspaceId:WorkspaceId;cursor:Cursor;rows:EntityRow[]};
export const canonical=(v:unknown):string=>{
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(isRecord(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 throw Error('non-JSON value');
};
export const validText=(v:unknown,max:number,nonblank=false):v is string=>typeof v==='string'&&[...v].length<=max&&!v.includes('\0')&&(!nonblank||v.trim().length>0)&&!(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u).test(v);
export const validPriority=(v:unknown):v is Priority=>v===0||v===1||v===2||v===3;

export function validateCommand(value:unknown):asserts value is Command{
 if(!isRecord(value))throw Error('invalid command');
 const c=value;
 uuid(c.id,'entity');
 switch(c.type){
 case 'folder.create':case 'tag.create':case 'list.create':
  if(!exact(c,['type','id','name'])||!validText(c.name,200,true))throw Error('invalid list');return;
 case 'section.create':
  if(!exact(c,['type','id','listId','name'])||!validText(c.name,200,true))throw Error('invalid section');uuid(c.listId,'entity');return;
 case 'catalog.rename':
  if(!exact(c,['type','id','baseRevision','name'])||!validText(c.name,200,true))throw Error('invalid catalog rename');counter(c.baseRevision,'revision');return;
 case 'list.organize':
  if(!exact(c,['type','id','baseRevision','folderId']))throw Error('invalid list organization');counter(c.baseRevision,'revision');nullableId(c.folderId);return;
 case 'task.organize':
  if(!exact(c,['type','id','baseRevision','listId','sectionId','parentId','tagIds','dependsOn','sortKey']))throw Error('invalid task organization');
  counter(c.baseRevision,'revision');organization(c);return;
 case 'checklist.create':
  if(!exact(c,['type','id','taskId','text','sortKey'])||!validText(c.text,1000,true)||!validRank(c.sortKey))throw Error('invalid checklist');
  uuid(c.taskId,'entity');return;
 case 'checklist.edit':
  if(!exact(c,['type','id','baseRevision','text','done','sortKey'])||!validText(c.text,1000,true)||typeof c.done!=='boolean'||!validRank(c.sortKey))throw Error('invalid checklist edit');counter(c.baseRevision,'revision');return;
 case 'task.schedule':
  if(!exact(c,['type','id','baseRevision','start','deadline','durationMinutes']))throw Error('invalid task schedule');counter(c.baseRevision,'revision');timing(c);return;
 case 'reminder.create':
  if(!exact(c,['type','id','taskId','when']))throw Error('invalid reminder');uuid(c.taskId,'entity');validateTemporal(c.when);if(c.when.kind==='date')throw Error('reminder requires time');return;
 case 'reminder.edit':
  if(!exact(c,['type','id','baseRevision','when','enabled'])||typeof c.enabled!=='boolean')throw Error('invalid reminder');counter(c.baseRevision,'revision');validateTemporal(c.when);if(c.when.kind==='date')throw Error('reminder requires time');return;
 case 'task.completeBatch':{
  if(!exact(c,['type','id','baseRevision','others'])||!Array.isArray(c.others)||c.others.length<1||c.others.length>99)throw Error('invalid batch');
  counter(c.baseRevision,'revision');const seen=new Set([c.id]);for(const m of c.others){if(!exact(m,['id','baseRevision']))throw Error('invalid member');uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(m.id))throw Error('duplicate batch member');seen.add(m.id)}return;
 }
 case 'task.create':
  if(!exact(c,['type','id','listId','title','notes','priority'])||!validText(c.title,1000,true)||!validText(c.notes,100000)||!validPriority(c.priority))throw Error('invalid task');uuid(c.listId,'entity');return;
 case 'task.edit':
  if(!exact(c,['type','id','baseRevision','patch'])||!isRecord(c.patch)||Object.keys(c.patch).length===0||Object.entries(c.patch).some(([k,v])=>k==='title'?!validText(v,1000,true):k==='notes'?!validText(v,100000):k==='priority'?!validPriority(v):true))throw Error('invalid edit');
  counter(c.baseRevision,'revision');return;
 case 'task.complete':case 'task.delete':case 'task.restore':case 'task.reopen':
  if(!exact(c,['type','id','baseRevision']))throw Error('invalid lifecycle command');counter(c.baseRevision,'revision');return;
 default:throw Error('unsupported command');
 }
}
export function validateOperation(v:unknown):asserts v is Operation{
 if(!exact(v,['protocolVersion','workspaceId','deviceId','generation','operationId','predecessor','command'])||v.protocolVersion!==PROTOCOL)throw Error('unsupported operation');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');uuid(v.operationId,'operation');counter(v.generation,'revision');validateCommand(v.command);
 if(v.predecessor!==null){if(v.command.type==='task.completeBatch')throw Error('batch requires confirmed inputs');if(!exact(v.predecessor,['operationId','entityRevision'])||v.predecessor.operationId===v.operationId)throw Error('invalid predecessor');uuid(v.predecessor.operationId,'operation');counter(v.predecessor.entityRevision,'revision');if(!('baseRevision' in v.command)||v.command.baseRevision!==v.predecessor.entityRevision)throw Error('predecessor revision mismatch')}
}
export function validateRow(v:unknown,space:WorkspaceId):asserts v is EntityRow{
 if(!isRecord(v)||v.workspaceId!==space)throw Error('row scope mismatch');
 uuid(v.id,'entity');counter(v.revision,'revision');
 if(v.kind==='folder'||v.kind==='tag'||v.kind==='list'||v.kind==='section'){
  const fields=['kind','id','workspaceId','revision','name',...(v.kind==='list'?['folderId']:v.kind==='section'?['listId']:[])];
  if(!exact(v,fields)||!validText(v.name,200,true))throw Error('invalid catalog row');
  if(v.kind==='list')nullableId(v.folderId);if(v.kind==='section')uuid(v.listId,'entity');return;
 }
 if(v.kind==='reminder'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','when','enabled'])||typeof v.enabled!=='boolean')throw Error('invalid reminder row');
  uuid(v.taskId,'entity');validateTemporal(v.when);if(v.when.kind==='date')throw Error('reminder requires time');return;
 }
 if(v.kind==='checklist'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','text','done','sortKey'])||!validText(v.text,1000,true)||typeof v.done!=='boolean'||!validRank(v.sortKey))throw Error('invalid checklist row');
  uuid(v.taskId,'entity');return;
 }
 if(v.kind!=='task'||!exact(v,['kind','id','workspaceId','revision','listId','sectionId','parentId','tagIds','dependsOn','sortKey','start','deadline','durationMinutes','title','notes','priority','status','completedAt','deletedAt','createdAt','updatedAt'])||!validText(v.title,1000,true)||!validText(v.notes,100000)||!validPriority(v.priority)||!instant(v.createdAt)||!instant(v.updatedAt)||v.updatedAt<v.createdAt)throw Error('invalid task row');
 organization(v);timing(v);
 if(v.status==='pending'?(v.completedAt!==null||v.deletedAt!==null):v.status==='completed'?(!instant(v.completedAt)||v.deletedAt!==null):v.status==='deleted'?(!instant(v.deletedAt)||v.completedAt!==null&&!instant(v.completedAt)):true)throw Error('invalid lifecycle');
 if(v.completedAt!==null&&((v.completedAt as string)<v.createdAt||(v.completedAt as string)>v.updatedAt)||v.deletedAt!==null&&((v.deletedAt as string)<v.createdAt||(v.deletedAt as string)>v.updatedAt))throw Error('invalid lifecycle timestamp');
}
export function validateCommit(v:unknown,space:WorkspaceId,from:Cursor):asserts v is Commit{
 if(!exact(v,['workspaceId','from','to','changes'])||v.workspaceId!==space||v.from!==from||counter(v.to,'cursor')!==nextCounter(from,'cursor')||!Array.isArray(v.changes)||v.changes.length===0||v.changes.length>1000)throw Error('invalid commit');
 const seen=new Set<string>();for(const row of v.changes){validateRow(row,space);if(seen.has(row.id))throw Error('duplicate change');seen.add(row.id)}
}
