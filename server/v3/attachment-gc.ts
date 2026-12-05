import {exact,uuid,validAttachmentHash} from '../../src/core/v3/contracts.ts';
import type {WorkspaceId,EntityId} from '../../src/core/v3/contracts.ts';
export type AttachmentGCJob={workspaceId:WorkspaceId;id:EntityId;sha256:string};
export interface AttachmentGCQueue{
 pending(workspace:WorkspaceId,limit:number):Promise<unknown>;
 complete(job:AttachmentGCJob):Promise<void>;
}
export interface AttachmentGCObjects{
 // Must return only once deletion is confirmed or the exact key is absent.
 removeIfPresent(key:string):Promise<void>;
 exists(key:string):Promise<boolean>;
}
// Owner-side maintenance, never part of the public attachment HTTP handler.
// Validate the entire page before touching any object. Failure leaves the
// durable job pending; retry is safe because retired IDs cannot be uploaded.
export async function collectRetiredAttachments(workspace:WorkspaceId,queue:AttachmentGCQueue,objects:AttachmentGCObjects,limit=20){
 uuid(workspace,'workspace');
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('invalid gc limit');
 const raw=await queue.pending(workspace,limit);
 if(!Array.isArray(raw)||raw.length>limit)throw Error('invalid gc page');
 const seen=new Set<EntityId>(),jobs:AttachmentGCJob[]=[];
 for(const j of raw){
  if(!exact(j,['workspaceId','id','sha256'])||j.workspaceId!==workspace||!validAttachmentHash(j.sha256))throw Error('invalid gc job');
  const id=uuid(j.id,'entity');if(seen.has(id))throw Error('duplicate gc identity');seen.add(id);
  jobs.push({workspaceId:workspace,id,sha256:j.sha256});
 }
 let completed=0,failed=0;
 for(const job of jobs){
  try{
   const key=workspace+'/'+job.id+'/'+job.sha256;
   await objects.removeIfPresent(key);
   if(await objects.exists(key)!==false)throw Error('object deletion unconfirmed');
   await queue.complete(job);completed++;
  }catch{failed++}
 }
 return {examined:jobs.length,completed,failed};
}
