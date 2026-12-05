import {uuid} from '../../core/v3/contracts.ts';
import type {Command,OperationId,Cursor} from '../../core/v3/contracts.ts';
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
 const notify=()=>{for(const listener of listeners){try{listener()}catch{/* observer failures cannot reverse a committed write */}}};
 return {
  find:repository.find,listTasks:repository.listTasks,listCatalog:repository.listCatalog,listChildren:repository.listChildren,listCheckins:repository.listCheckins,listActiveTasks:repository.listActiveTasks,listTrash:repository.listTrash,taskPage:repository.taskPage,history:repository.history,pointsBalance:repository.pointsBalance,status:repository.status,conflicts:repository.conflicts,
  async execute(command:Command,operationId:OperationId=uuid(crypto.randomUUID(),'operation')){
   const result=await repository.execute(operationId,command,clock());notify();return result;
  },
  async undoEdit(sequence:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation')){
   const command=await repository.prepareUndoEdit(sequence);
   const result=await repository.execute(operationId,command,clock());notify();return result;
  },
  async capture(command:Command,operationId:OperationId){
   const result=await repository.execute(operationId,command,clock(),'capture');notify();return result;
  },
  captureStatus:repository.captureStatus,
  async sync(){try{await engine.sync()}finally{notify()}},
  async discardRejected(){await repository.discardRejected();notify()},
  subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
  dispose(){listeners.clear()}
 };
}
