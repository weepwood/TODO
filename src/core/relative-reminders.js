import {uniqueWallInstant,localDate} from './wall-time.js';

export const relativeRemindersQA=import.meta.env?.VITE_TODO_RELATIVE_REMINDERS_QA==='1'&&import.meta.env?.VITE_SUPABASE_URL==='https://example.invalid'&&import.meta.env?.VITE_TODO_EXTERNAL_API==='0'&&typeof location!=='undefined'&&['127.0.0.1','localhost'].includes(location.hostname)&&['4178','4331','4332','4333','4334','4335','4336','4337','4338','4339','4340','4341','4342','4343','4344'].includes(location.port)&&!globalThis.__TAURI_INTERNALS__;
export const relativeAnchorLabels={start:'计划开始',end:'计划结束',deadline:'截止期限'};
export const MAX_RELATIVE_REMINDERS=20;
const prefix='relative:';
const validStamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s)&&s.slice(0,4)>='1900'&&s.slice(0,4)<='9998'&&Number.isFinite(Date.parse(s+'Z'))&&new Date(s+'Z').toISOString().slice(0,16)===s;
export function validRelativeReminders(rows){
 return rows===undefined||Array.isArray(rows)&&rows.length<=MAX_RELATIVE_REMINDERS&&new Set(rows.map(r=>r?.id)).size===rows.length&&rows.every(r=>r&&typeof r.id==='string'&&r.id.startsWith(prefix)&&r.id.length>prefix.length&&r.id.length<=100&&Object.keys(r).length===4&&Object.hasOwn(relativeAnchorLabels,r.anchor)&&Number.isInteger(r.minutes)&&r.minutes>=0&&r.minutes<=43200&&(r.sentFor===null||validStamp(r.sentFor)));
}
export function hasRelativeReminders(state){
 const tasks=Array.isArray(state?.tasks)?state.tasks:[],templates=Array.isArray(state?.templates)?state.templates:[];
 return tasks.some(t=>t?.relativeReminders!==undefined)||templates.some(t=>t?.task?.relativeReminders!==undefined);
}
// End = end of the main scheduled time block, not the estimated work
// completion or supplemental segments. Date-only deadline = 23:59 local.
export function relativeReminderAt(task,rule){
 let date=task.date,time=task.time,add=0;
 if(rule.anchor==='deadline'){
  if(!task.deadline)return '';
  date=task.deadline.slice(0,10);time=task.deadline.length===10?'23:59':task.deadline.slice(11);
 }else if(rule.anchor==='end'){
  add=task.planMinutes??task.duration;
  if(!Number.isInteger(add)||add<1||add>1440)return '';
 }else if(rule.anchor!=='start')return '';
 if(!Number.isInteger(rule.minutes)||rule.minutes<0||rule.minutes>43200)return '';
 const instant=uniqueWallInstant(date,time);
 if(instant===null)return '';
 const value=new Date(instant+(add-rule.minutes)*60000),stamp=localDate(value)+'T'+value.toTimeString().slice(0,5);
 return validStamp(stamp)&&uniqueWallInstant(stamp.slice(0,10),stamp.slice(11))!==null?stamp:'';
}
export function relativeReminderEvents(task){
 return (task.relativeReminders||[]).map(r=>({id:r.id,at:relativeReminderAt(task,r),sentAt:null,sentFor:r.sentFor})).filter(r=>r.at&&r.at!==r.sentFor);
}
export function markRelativeReminders(task,events){
 if(!task.relativeReminders)return task;
 const byId=new Map(events.map(e=>[e.id,e.at]));
 const rows=task.relativeReminders.map(r=>byId.has(r.id)&&byId.get(r.id)!==r.sentFor&&byId.get(r.id)===relativeReminderAt(task,r)?{...r,sentFor:byId.get(r.id)}:r);
 return rows.some((r,i)=>r!==task.relativeReminders[i])?{...task,relativeReminders:rows}:task;
}
