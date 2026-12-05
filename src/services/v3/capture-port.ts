import {exact,uuid,validateCommand} from '../../core/v3/contracts.ts';
import type {Command,OperationId} from '../../core/v3/contracts.ts';
import type {openV3Application} from './application.ts';
type App=Awaited<ReturnType<typeof openV3Application>>;
// This port is NOT an authentication mechanism or an HTTP endpoint.
// The host must bind a verified caller to the correct account/workspace app,
// and pass a live permission check. No caller-provided scope or device.
export function createV3CapturePort(app:App,authorize:(action:'submit'|'status',requestId:OperationId,command?:Command)=>Promise<boolean>){
 const allowed=new Set<Command['type']>(['task.create','task.edit','task.schedule','template.instantiate','calendar.create']);
 return {
  async submit(input:unknown){
   if(!exact(input,['requestId','command']))throw Error('invalid capture request');
   const id=uuid(input.requestId,'operation'),command=input.command;validateCommand(command);
   if(!allowed.has(command.type)||!await authorize('submit',id,command))throw Error('capture denied');
   await app.capture(command,id);
   return {requestId:id,...await app.captureStatus(id)};
  },
  async status(requestId:OperationId){
   uuid(requestId,'operation');if(!await authorize('status',requestId))throw Error('capture denied');
   return await app.captureStatus(requestId);
  }
 };
}
