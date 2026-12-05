import {uuid,transactionCommand} from '../../core/v3/contracts.ts';
import type {Command,OperationId,Cursor,TransactionMember} from '../../core/v3/contracts.ts';
import type {RecordStore} from './record-store.ts';
import type {Scope,Transport} from './transport.ts';
import {createV3Repository} from './repository.ts';
import {createSyncEngine} from './sync-engine.ts';
// Application-facing composition boundary. The host chooses its storage and
// credentials; a returning device can open offline without a network probe.
export async function openV3Application(store:RecordStore,scope:Scope,transport:Transport,clock=()=>new Date().toISOString()){
 const repository=createV3Repository(store,scope);
 if(!await repository.isInitialized())await repository.bootstrap(await transport.bootstrap());
 const engine=createSyncEngine(repository,transport);
 const listeners=new Set<()=>void>();
 let closed=false;const active=new Set<Promise<unknown>>();
 const assertOpen=()=>{if(closed)throw Error('V3 application closed')};
 const run=<A extends unknown[],T>(fn:(...args:A)=>Promise<T>)=>(...args:A):Promise<T>=>{
  try{assertOpen()}catch(e){return Promise.reject(e)}
  const p=Promise.resolve().then(()=>fn(...args));active.add(p);void p.then(()=>active.delete(p),()=>active.delete(p));return p;
 };
 const notify=()=>{if(closed)return;for(const listener of listeners){try{listener()}catch{/* observer failures cannot reverse a committed write */}}};
 return {
  find:run(repository.find),listTasks:run(repository.listTasks),listCatalog:run(repository.listCatalog),listChildren:run(repository.listChildren),listCheckins:run(repository.listCheckins),listActiveTasks:run(repository.listActiveTasks),listTrash:run(repository.listTrash),taskPage:run(repository.taskPage),taskWorkspace:run(repository.taskWorkspace),planningPage:run(repository.planningPage),smartLists:run(repository.smartLists),taskDetail:run(repository.taskDetail),taskOrganization:run(repository.taskOrganization),taskExtensions:run(repository.taskExtensions),modulePage:run(repository.modulePage),reorderContext:run(repository.reorderContext),history:run(repository.history),pointsBalance:run(repository.pointsBalance),status:run(repository.status),syncState:run(repository.syncState),conflicts:run(repository.conflicts),
  execute:run(async(command:Command,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,command,clock());notify();return result;
  }),
  executeFromView:run(async(command:Command,viewVersion:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,command,clock(),'application',viewVersion);notify();return result;
  }),
  executeTransaction:run(async(commands:TransactionMember[],viewVersion:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,transactionCommand(commands),clock(),'application',viewVersion);notify();return result;
  }),
  undoEdit:run(async(sequence:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const command=await repository.prepareUndoEdit(sequence);
   const result=await repository.execute(operationId,command,clock());notify();return result;
  }),
  capture:run(async(command:Command,operationId:OperationId)=>{
   const result=await repository.execute(operationId,command,clock(),'capture');notify();return result;
  }),
  captureStatus:run(repository.captureStatus),
  sync:run(async()=>{try{await engine.sync()}finally{notify()}}),
  pruneConfirmedHistory:run(async(through:Cursor,limit:number=100,after?:Cursor)=>{const result=await repository.pruneConfirmedHistory(through,limit,after);notify();return result}),
  discardRejected:run(async()=>{await repository.discardRejected();notify()}),
  subscribe(listener:()=>void){assertOpen();listeners.add(listener);return()=>{listeners.delete(listener)}},
  dispose(){closed=true;listeners.clear();return Promise.allSettled([...active]).then(()=>undefined)}

 };
}
