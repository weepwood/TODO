import type {TaskCollection,ReminderFollowup,NoticeBase} from './workspace.types.ts';
import type {TaskRecord} from './task-record.ts';
type FollowupWorkspace=TaskCollection&{reminderFollowUps?:ReminderFollowup[];notifications:NoticeBase[]};
import {isolatedQaEnabled} from './isolated-qa.ts';
// Follow-ups belong to the current task instance, never the recurrence rule.
// UTC instants preserve elapsed time across DST and restart.
export const MAX_FOLLOWUPS=200,MAX_DELIVERIES=10;
export const followupQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_REMINDER_FOLLOWUP_QA,['4178','4332','4333','4334','4335','4336','4337','4338','4339','4340','4341','4342','4343','4344']);
const iso=(s:unknown):s is string=>typeof s==='string'&&s.length===24&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const bounded=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=2000;
const delayValid=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=1440;
const pending=(t:TaskRecord|null|undefined):boolean=>t?.status==='pending'&&!t.deletedAt;
export function validFollowups(rows:unknown):rows is ReminderFollowup[]|undefined{
 return rows===undefined||Array.isArray(rows)&&rows.length<=MAX_FOLLOWUPS&&new Set(rows.map(r=>r?.taskId)).size===rows.length&&new Set(rows.map(r=>r?.id)).size===rows.length&&rows.every(r=>r&&Object.keys(r).length===5&&bounded(r.id)&&bounded(r.taskId)&&iso(r.nextAt)&&(r.interval===0||delayValid(r.interval))&&Number.isInteger(r.remaining)&&r.remaining>=1&&r.remaining<=MAX_DELIVERIES&&(r.interval!==0||r.remaining===1));
}
export function pruneFollowups<W extends FollowupWorkspace>(data:W):W{
 if(!data.reminderFollowUps?.length)return data;
 const active=new Set(data.tasks.filter(pending).map(t=>t.id));
 const rows=data.reminderFollowUps.filter(r=>active.has(r.taskId));
 return rows.length===data.reminderFollowUps.length?data:{...data,reminderFollowUps:rows};
}
// Confirm the notice and task still exist at commit; never recreate a task.
export function scheduleFollowup<W extends FollowupWorkspace>(data:W,noticeId:string,{minutes,continuous=false,id,now}:{minutes:number;continuous?:boolean;id:string;now:number}):W{
 if(!delayValid(minutes)||typeof continuous!=='boolean'||!bounded(id)||!Number.isFinite(now))return data;
 const notice=data.notifications.find(n=>n.id===noticeId);
 if(!notice||notice.habitId!==undefined||notice.taskId===undefined||data.notifications.findLast(n=>n.taskId===notice.taskId)?.id!==noticeId||!data.tasks.some(t=>t.id===notice.taskId&&pending(t)))return data;
 const rows=data.reminderFollowUps||[];
 if(rows.some(r=>r.id===id)||(!rows.some(r=>r.taskId===notice.taskId)&&rows.length>=MAX_FOLLOWUPS))return data;
 const target=new Date(now+minutes*60000);if(!Number.isFinite(+target))return data;
 const nextAt=target.toISOString();if(!iso(nextAt))return data;
 return {...data,reminderFollowUps:[...rows.filter(r=>r.taskId!==notice.taskId),{id,taskId:notice.taskId,nextAt,interval:continuous?minutes:0,remaining:continuous?MAX_DELIVERIES:1}]};
}
export function cancelFollowup<W extends FollowupWorkspace>(data:W,taskId:string,expectedId:string):W{
 const rows=data.reminderFollowUps||[],next=rows.filter(r=>r.taskId!==taskId||r.id!==expectedId);
 return next.length===rows.length?data:{...data,reminderFollowUps:next};
}
// After a long offline interval deliver at most once per task and move the
// next reminder relative to now. Never replay all missed intervals.
export function sweepFollowups<W extends FollowupWorkspace>(data:W,now:number):W{
 const current=pruneFollowups(data),rows=current.reminderFollowUps;
 if(!rows?.length||!Number.isFinite(now))return current;
 const due=rows.filter(r=>Date.parse(r.nextAt)<=now);
 if(!due.length)return current;
 const owners=new Map(current.tasks.map(t=>[t.id,t])),known=new Set(current.notifications.map(n=>n.id));
 const next=rows.flatMap(r=>Date.parse(r.nextAt)>now?[r]:r.interval&&r.remaining>1?[{...r,nextAt:new Date(now+r.interval*60000).toISOString(),remaining:r.remaining-1}]:[]);
 const notices=due.flatMap(r=>{const owner=owners.get(r.taskId);return owner?[{id:'followup:'+JSON.stringify([r.id,r.nextAt]),taskId:r.taskId,title:owner.title,reminderAt:r.nextAt,at:new Date(now).toISOString()}]:[]}).filter(n=>!known.has(n.id));
 return {...current,reminderFollowUps:next,notifications:[...current.notifications,...notices].slice(-100)};
}
