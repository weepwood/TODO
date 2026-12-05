// Candidate V2 domain gateway: reuse existing business rules, no production wiring.
import {createHash} from 'node:crypto';
import {newTask,completeTask,restoreTask,purgeTask,markReminderEvents,dueReminderEvents,validDate} from '../../src/core/domain.js';
import {validRelationPatch,reconcileTaskLinks} from '../../src/core/advanced.ts';
import {recordTaskChanges} from '../../src/core/task-activity.ts';
import {validPoints} from '../../src/core/points.ts';
import {setHabitChecked} from '../../src/core/habit-quantity.js';
import {redeemReward,refundReward} from '../../src/core/points-program.js';
import {shouldSaveFocus,focusSessionId} from '../../src/core/focus-engine.js';
import {occurrence,validateDomainState} from './domain-image.mjs';
import {keys,id,uuid,canonical,validText} from './sync-command.mjs';
const fail=message=>{throw Error(message)};
const text=(v,max)=>validText(v)&&v.length<=max;
const nonblank=(v,max)=>text(v,max)&&!!v.trim();
const timestamp=v=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const arrayIds=v=>Array.isArray(v)&&v.length<=100&&v.every(x=>{try{id(x);return true}catch{return false}})&&new Set(v).size===v.length;
const identity=(...tuple)=>'sync:'+createHash('sha256').update(JSON.stringify(tuple)).digest('hex');
const active=t=>t&&!t.deletedAt&&t.status==='pending';
function assertShape(c,fields){if(!keys(c,['type',...fields]))fail('Invalid domain command')}
export function applyDomainCommand(before,c,{at,operationId,deviceId,retired}){
 if(!timestamp(at)||!Array.isArray(retired))fail('Invalid transaction metadata');
 uuid('operation',operationId);uuid('device',deviceId);
 const today=at.slice(0,10); // Explicit UTC synthetic policy; production timezone policy not chosen.
 let next=before,nextRetired=retired;
 const task=taskId=>{id(taskId);const t=before.tasks.find(t=>t.id===taskId);if(!t)fail('Unknown task');return t};
 const update=(t,patch)=>({...before,tasks:before.tasks.map(x=>x===t?{...x,...patch}:x)});
 const catalog=(listId,sectionId,tags)=>{
  id(listId);const list=before.lists.find(l=>l.id===listId);
  if(!list||sectionId!==null&&!list.sections.some(s=>s.id===sectionId)||!arrayIds(tags)||tags.some(x=>!before.tags.some(t=>t.id===x)))fail('Invalid catalog reference');
 };
 if(!c||typeof c.type!=='string')fail('Invalid domain command');
 switch(c.type){
  case 'createTask':{
   assertShape(c,['taskId','title','listId','sectionId','tags','date','repeat','interval','points']);
   id(c.taskId);if(c.taskId.startsWith('sync:')||retired.includes(c.taskId)||before.tasks.some(t=>t.id===c.taskId))fail('Task identity reserved');
   if(!nonblank(c.title,1000)||c.date!==''&&!validDate(c.date)||!['none','daily','weekly','monthly','completion','workdays','weekdays'].includes(c.repeat)||c.repeat!=='none'&&!c.date||!Number.isInteger(c.interval)||c.interval<1||c.interval>365||!validPoints(c.points))fail('Invalid task fields');
   catalog(c.listId,c.sectionId,c.tags);
   next={...before,tasks:[...before.tasks,{...newTask(c.title,c.listId,c.date,c.taskId),sectionId:c.sectionId,tags:[...c.tags],repeat:c.repeat,interval:c.interval,points:c.points,createdAt:at}]};break;
  }
  case 'createList':
  case 'createTag':{
   assertShape(c,['id','name']);id(c.id);if(!nonblank(c.name,200))fail('Invalid name');
   const key=c.type==='createList'?'lists':'tags';if(before[key].some(x=>x.id===c.id))fail('Catalog identity reserved');
   next={...before,[key]:[...before[key],{id:c.id,name:c.name.trim(),...(key==='lists'?{folderId:null,sections:[]}:{})}]};break;
  }
  case 'classify':{
   assertShape(c,['taskId','listId','sectionId','tags']);const t=task(c.taskId);if(!active(t))fail('Not active');
   catalog(c.listId,c.sectionId,c.tags);
   // Extensions with list-local definitions require the existing move command.
   if(t.listId!==c.listId&&(t.customValues?.length||t.customStage))fail('List-local extension migration required');
   next=update(t,{listId:c.listId,sectionId:c.sectionId,tags:[...c.tags]});break;
  }
  case 'relate':{
   assertShape(c,['taskId','parentId','dependsOn']);const t=task(c.taskId);
   if(!active(t)||!arrayIds(c.dependsOn)||c.parentId!==null&&typeof c.parentId!=='string'||!validRelationPatch(before.tasks,t,t,{parentId:c.parentId,dependsOn:c.dependsOn}))fail('Invalid relationship');
   next=update(t,{parentId:c.parentId,dependsOn:[...c.dependsOn]});
   if(reconcileTaskLinks(before,next)===before)fail('Invalid relationship graph');break;
  }
  case 'complete':{
   assertShape(c,['taskId']);const t=task(c.taskId);
   if(t.status==='completed'&&!t.deletedAt)return {state:before,retired}; // business idempotence across distinct operation IDs
   const result=completeTask(before.tasks,t.id,today);
   if(result===before.tasks)fail('Completion rejected');
   const ids=new Set(before.tasks.map(x=>x.id));
   const tasks=result.map(x=>{
    if(x.id===t.id)return {...x,completedAt:at};
    if(ids.has(x.id))return x;
    const key=occurrence(x),stable=identity('occurrence',key);
    if(!key||retired.includes(stable)||ids.has(stable))fail('Occurrence identity reserved');
    return {...x,id:stable,createdAt:at,checklist:x.checklist.map((r,i)=>({...r,id:identity(stable,'check',i)})),extraReminders:x.extraReminders.map((r,i)=>({...r,id:identity(stable,'reminder',i)}))};
   });
   next={...before,tasks};break;
  }
  case 'delete':{
   assertShape(c,['taskId']);const t=task(c.taskId);if(t.deletedAt)fail('Already deleted');
   next=update(t,{deletedAt:at});break;
  }
  case 'restore':{
   assertShape(c,['taskId']);const t=task(c.taskId),tasks=restoreTask(before.tasks,t.id);if(tasks===before.tasks)fail('Restore rejected');next={...before,tasks};break;
  }
  case 'purge':{
   assertShape(c,['taskId']);const t=task(c.taskId);
   // Do not discard historical references or recurring identity evidence.
   if(t.repeat!=='none'||t.seriesId||t.previousId||before.tasks.some(x=>x.previousId===t.id||x.parentId===t.id||x.dependsOn.includes(t.id))||before.sessions.some(x=>x.taskId===t.id)||before.timer?.taskId===t.id||before.notifications.some(x=>x.taskId===t.id)||before.reminderFollowUps?.some(x=>x.taskId===t.id))fail('Referenced task cannot be purged');
   next=purgeTask(before,t.id);if(next===before)fail('Purge rejected');nextRetired=[...retired,t.id];break;
  }
  case 'move':{
   assertShape(c,['taskId','beforeId','afterId']);const t=task(c.taskId);if(!active(t))fail('Not active');
   const peers=before.tasks.filter(x=>x.id!==t.id&&active(x)&&x.listId===t.listId&&x.sectionId===t.sectionId);
   const l=c.afterId===null?-1:peers.findIndex(x=>x.id===c.afterId),r=c.beforeId===null?peers.length:peers.findIndex(x=>x.id===c.beforeId);
   if(c.afterId!==null&&l<0||c.beforeId!==null&&r<0||r!==l+1)fail('Stale move anchors');
   const tasks=before.tasks.filter(x=>x.id!==t.id);const index=r<peers.length?tasks.findIndex(x=>x.id===peers[r].id):l>=0?tasks.findIndex(x=>x.id===peers[l].id)+1:tasks.length;
   tasks.splice(index,0,t);next={...before,tasks};break;
  }
  case 'reminderReceipt':{
   assertShape(c,['taskId','reminderId','scheduledAt']);const t=task(c.taskId);id(c.reminderId);
   // Only record a currently due matching occurrence. No OS-delivery claim.
   const event=dueReminderEvents([t],new Date(at)).find(r=>r.id===c.reminderId&&r.at===c.scheduledAt);
   if(!event)return {state:before,retired};
   next={...before,tasks:markReminderEvents(before.tasks,[event],at)};break;
  }
  case 'habitCheck':{
   assertShape(c,['habitId','date','checked']);id(c.habitId);
   const h=before.habits.find(x=>x.id===c.habitId);
   if(!h||!validDate(c.date)||c.date>today||typeof c.checked!=='boolean'||h.quantity)fail('Invalid habit check');
   if(h.days.includes(c.date)===c.checked)return {state:before,retired};
   next=setHabitChecked(before,c.habitId,c.date,c.checked,today);if(next===before)fail('Habit check rejected');break;
  }
  case 'focusSession':{
   assertShape(c,['sessionId','taskId','startedAt','seconds','mode']);id(c.sessionId);
   if(c.taskId!==null){task(c.taskId)}
   if(!timestamp(c.startedAt)||Date.parse(c.startedAt)>Date.parse(at)||!Number.isSafeInteger(c.seconds)||c.seconds>86400||Date.parse(c.startedAt)+c.seconds*1000>Date.parse(at)||!shouldSaveFocus(before.focusConfig,c.mode,c.seconds))fail('Invalid focus session');
   if(c.sessionId!==focusSessionId({createdAt:c.startedAt,mode:c.mode,taskId:c.taskId}))fail('Unstable focus identity');
   const row={id:c.sessionId,taskId:c.taskId,startedAt:c.startedAt,seconds:c.seconds,mode:c.mode},old=before.sessions.find(s=>s.id===c.sessionId);
   if(old){if(canonical(old)!==canonical(row))fail('Session identity conflict');return {state:before,retired}}
   next={...before,sessions:[...before.sessions,row]};break;
  }
  case 'redeem':{
   assertShape(c,['rewardId','cost']);id(c.rewardId);next=redeemReward(before,c.rewardId,operationId,at,today,c.cost);if(next===before)fail('Redemption rejected');break;
  }
  case 'refund':{
   assertShape(c,['redemptionId']);id(c.redemptionId);next=refundReward(before,c.redemptionId,at);if(next===before)fail('Refund rejected');break;
  }
  default:fail('Unsupported domain command');
 }
 next=recordTaskChanges(before,next,{id:operationId,at,source:'device'});
 // Match the wire JSON boundary, including undefined optional extensions.
 next=JSON.parse(JSON.stringify(next));
 validateDomainState(next);
 return {state:next,retired:nextRetired};
}
