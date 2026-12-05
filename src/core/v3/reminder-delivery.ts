import type {ReminderRow,TaskRow} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {canonical} from './contracts.ts';
export const REMINDER_WINDOW=24*60*60*1000;
// Date-only has no notification time. Floating time follows the current
// device wall clock; nonexistent DST minutes are not silently normalized.
export function reminderInstant(value:TemporalValue):number|null{
 if(value.kind==='date')return null;
 if(value.kind==='instant'||value.kind==='zoned')return Date.parse(value.timestamp);
 const [y,m,d,h,min]=value.dateTime.split(/[-T:]/).map(Number),at=new Date(y,m-1,d,h,min,0,0);
 return at.getFullYear()===y&&at.getMonth()===m-1&&at.getDate()===d&&at.getHours()===h&&at.getMinutes()===min?at.getTime():null;
}
export function dueReminder(row:ReminderRow,task:TaskRow,now:number){
 const at=reminderInstant(row.when);
 return row.enabled&&task.status==='pending'&&at!==null&&at<=now&&at>=now-REMINDER_WINDOW;
}
export const reminderIdentity=(row:ReminderRow)=>canonical([row.id,row.when]);
