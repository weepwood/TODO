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
export const isRecord=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
export function exact(v:unknown,fields:readonly string[]):v is Record<string,unknown>{
 return isRecord(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
}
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
export type TaskRow=TaskFields&{kind:'task';id:EntityId;workspaceId:WorkspaceId;listId:EntityId;revision:Revision;status:TaskStatus;completedAt:string|null;deletedAt:string|null;createdAt:string;updatedAt:string};
export type ListRow={kind:'list';id:EntityId;workspaceId:WorkspaceId;revision:Revision;name:string};
export type EntityRow=TaskRow|ListRow;
export type Command=
 |{type:'list.create';id:EntityId;name:string}
 |{type:'task.create';id:EntityId;listId:EntityId;title:string;notes:string;priority:Priority}
 |{type:'task.edit';id:EntityId;baseRevision:Revision;patch:Partial<TaskFields>}
 |{type:'task.complete'|'task.delete'|'task.restore';id:EntityId;baseRevision:Revision};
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
export const instant=(v:unknown):v is string=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function validateCommand(value:unknown):asserts value is Command{
 if(!isRecord(value))throw Error('invalid command');
 const c=value;
 uuid(c.id,'entity');
 switch(c.type){
 case 'list.create':
  if(!exact(c,['type','id','name'])||!validText(c.name,200,true))throw Error('invalid list');return;
 case 'task.create':
  if(!exact(c,['type','id','listId','title','notes','priority'])||!validText(c.title,1000,true)||!validText(c.notes,100000)||!validPriority(c.priority))throw Error('invalid task');uuid(c.listId,'entity');return;
 case 'task.edit':
  if(!exact(c,['type','id','baseRevision','patch'])||!isRecord(c.patch)||Object.keys(c.patch).length===0||Object.entries(c.patch).some(([k,v])=>k==='title'?!validText(v,1000,true):k==='notes'?!validText(v,100000):k==='priority'?!validPriority(v):true))throw Error('invalid edit');
  counter(c.baseRevision,'revision');return;
 case 'task.complete':case 'task.delete':case 'task.restore':
  if(!exact(c,['type','id','baseRevision']))throw Error('invalid lifecycle command');counter(c.baseRevision,'revision');return;
 default:throw Error('unsupported command');
 }
}
export function validateOperation(v:unknown):asserts v is Operation{
 if(!exact(v,['protocolVersion','workspaceId','deviceId','generation','operationId','predecessor','command'])||v.protocolVersion!==PROTOCOL)throw Error('unsupported operation');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');uuid(v.operationId,'operation');counter(v.generation,'revision');validateCommand(v.command);
 if(v.predecessor!==null){if(!exact(v.predecessor,['operationId','entityRevision'])||v.predecessor.operationId===v.operationId)throw Error('invalid predecessor');uuid(v.predecessor.operationId,'operation');counter(v.predecessor.entityRevision,'revision');if(!('baseRevision' in v.command)||v.command.baseRevision!==v.predecessor.entityRevision)throw Error('predecessor revision mismatch')}
}
export function validateRow(v:unknown,space:WorkspaceId):asserts v is EntityRow{
 if(!isRecord(v)||v.workspaceId!==space)throw Error('row scope mismatch');
 uuid(v.id,'entity');counter(v.revision,'revision');
 if(v.kind==='list'){
  if(!exact(v,['kind','id','workspaceId','revision','name'])||!validText(v.name,200,true))throw Error('invalid list row');return;
 }
 if(v.kind!=='task'||!exact(v,['kind','id','workspaceId','revision','listId','title','notes','priority','status','completedAt','deletedAt','createdAt','updatedAt'])||!validText(v.title,1000,true)||!validText(v.notes,100000)||!validPriority(v.priority)||!instant(v.createdAt)||!instant(v.updatedAt)||v.updatedAt<v.createdAt)throw Error('invalid task row');
 uuid(v.listId,'entity');
 if(v.status==='pending'?(v.completedAt!==null||v.deletedAt!==null):v.status==='completed'?(!instant(v.completedAt)||v.deletedAt!==null):v.status==='deleted'?(!instant(v.deletedAt)||v.completedAt!==null&&!instant(v.completedAt)):true)throw Error('invalid lifecycle');
 if(v.completedAt!==null&&((v.completedAt as string)<v.createdAt||(v.completedAt as string)>v.updatedAt)||v.deletedAt!==null&&((v.deletedAt as string)<v.createdAt||(v.deletedAt as string)>v.updatedAt))throw Error('invalid lifecycle timestamp');
}
export function validateCommit(v:unknown,space:WorkspaceId,from:Cursor):asserts v is Commit{
 if(!exact(v,['workspaceId','from','to','changes'])||v.workspaceId!==space||v.from!==from||counter(v.to,'cursor')!==nextCounter(from,'cursor')||!Array.isArray(v.changes)||v.changes.length===0||v.changes.length>1000)throw Error('invalid commit');
 const seen=new Set<string>();for(const row of v.changes){validateRow(row,space);if(seen.has(row.id))throw Error('duplicate change');seen.add(row.id)}
}
