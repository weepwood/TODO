import {counter,nextCounter,validateCommand,validateRow,instant} from './contracts.ts';
import type {Command,EntityRow,EntityId,WorkspaceId} from './contracts.ts';
export type Decision={status:'accepted';rows:EntityRow[]}|{status:'conflict'|'rejected';reason:string};
export type Lookup=(id:EntityId)=>EntityRow|undefined;
// Pure command execution. Transaction and identity receipts belong to application layer.
export function decide(command:Command,space:WorkspaceId,lookup:Lookup,at:string):Decision{
 validateCommand(command);if(!instant(at))throw Error('invalid clock');
 const c=command,row=lookup(c.id),one=counter('1','revision');
 const accepted=(...rows:EntityRow[]):Decision=>{for(const r of rows)validateRow(r,space);return {status:'accepted',rows}};
 const rejected=(reason:string):Decision=>({status:'rejected',reason});
 const conflict=(reason:string):Decision=>({status:'conflict',reason});
 if(c.type==='list.create'||c.type==='task.create'){
  if(row)return conflict('identity-reserved');
  if(c.type==='list.create')return accepted({kind:'list',id:c.id,workspaceId:space,revision:one,name:c.name});
  const list=lookup(c.listId);if(!list||list.kind!=='list'||list.workspaceId!==space)return rejected('list-not-found');
  return accepted({kind:'task',id:c.id,workspaceId:space,revision:one,listId:c.listId,title:c.title,notes:c.notes,priority:c.priority,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
 }
 if(!row||row.kind!=='task'||row.workspaceId!==space)return rejected('task-not-found');
 if(row.revision!==c.baseRevision)return conflict('revision-conflict');
 if(c.type==='task.edit'&&row.status!=='pending'&&row.status!=='completed')return conflict('lifecycle-conflict');
 if(c.type==='task.complete'&&row.status==='completed')return accepted();
 if(c.type==='task.delete'&&row.status==='deleted')return accepted();
 if(c.type==='task.complete'&&row.status!=='pending'||c.type==='task.restore'&&row.status!=='deleted')return conflict('lifecycle-conflict');
 const next={...row,updatedAt:at<row.updatedAt?row.updatedAt:at};
 switch(c.type){
 case 'task.edit':
  if(Object.entries(c.patch).every(([k,v])=>row[k as keyof typeof row]===v))return accepted();
  Object.assign(next,c.patch);break;
 case 'task.complete':next.status='completed';next.completedAt=next.updatedAt;break;
 case 'task.delete':next.status='deleted';next.deletedAt=next.updatedAt;break;
 case 'task.restore':next.status=row.completedAt?'completed':'pending';next.deletedAt=null;break;
 }
 next.revision=nextCounter(row.revision,'revision');return accepted(next);
}
