import {counter} from '../../core/v3/contracts.ts';
import type {createV3Repository} from './repository.ts';
import type {Transport} from './transport.ts';
type Repo=ReturnType<typeof createV3Repository>;
// Foreground or background hosts may call the same pump. Only one run per
// instance; durable receipts/outbox survive transient network failures.
export function createSyncEngine(repo:Repo,transport:Transport){
 let running:Promise<void>|null=null;
 const run=async()=>{
  for(let step=0;step<1000;step++){
   const state=await repo.status();
   const op=await repo.nextPush();
   if(op){await repo.receiveReceipt(await transport.push(op));continue}
   const page=await transport.pull(state.cursor,50);
   if(page.status==='reset-required'){const b=await transport.bootstrap();if(BigInt(counter(b.cursor,'cursor'))<BigInt(page.head))throw Error('stale recovery bootstrap');await repo.bootstrap(b);continue}
   if(page.commits.length===0){
    if(page.head!==state.cursor||state.pending[0]?.receipt?.status==='accepted')throw Error('missing committed changes');
    await transport.ack(state.cursor);return;
   }
   for(const frame of page.commits){
    if(BigInt(counter(frame.to,'cursor'))>BigInt(page.head))throw Error('commit beyond head');
    await repo.receiveCommit(frame);
   }
  }
  throw Error('sync work limit reached');
 };
 return {sync(){if(!running)running=run().finally(()=>{running=null});return running}};
}
