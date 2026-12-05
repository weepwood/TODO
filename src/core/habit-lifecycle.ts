import type {HabitRecord,HabitStatus,HabitLifecycleRow,HabitReminder} from './habit.types.ts';
import type {NoticeBase} from './workspace.types.ts';
type HabitWorkspace={habits:HabitRecord[]};
type ReminderWorkspace=HabitWorkspace&{notifications:NoticeBase[]};
import {validDate,dayKey,shiftDay} from './civil-date.ts';
import {uniqueWallInstant} from './wall-time.ts';
import {rhythmAt} from './habit-rhythm.ts';

const statuses=['active','paused','archived'] as const;
const statusValid=(v:unknown):v is HabitStatus=>statuses.some(s=>s===v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const habitStatusAt=(h:Pick<HabitRecord,'lifecycle'>,date:string):HabitStatus=>h.lifecycle?.findLast(r=>r.from<=date)?.status||'active';
export const habitActive=(h:Pick<HabitRecord,'lifecycle'>,date:string):boolean=>habitStatusAt(h,date)==='active';
export function validLifecycle(h:{lifecycle?:unknown;quantity?:{startedOn:string}|null}):boolean{
 const rows=h.lifecycle;
 if(rows===undefined)return true;
 if(!Array.isArray(rows)||rows.length<1||rows.length>366)return false;
 const valid=(v:unknown):v is HabitLifecycleRow=>record(v)&&Object.keys(v).length===2&&typeof v.from==='string'&&validDate(v.from)&&(!h.quantity||v.from>=h.quantity.startedOn)&&statusValid(v.status);
 return rows.every(valid)&&rows.every((r,i)=>!i||r.from>rows[i-1].from);
}
export function validHabitReminder(h:{habitReminder?:unknown}):boolean{
 const r=h.habitReminder;
 return r===undefined||record(r)&&Object.keys(r).length===2&&typeof r.time==='string'&&(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||r.time==='')&&(r.sentOn===null||validDate(r.sentOn));
}
export const hasHabitLifecycle=(state:{habits?:readonly ({lifecycle?:unknown;habitReminder?:unknown}|null)[];notifications?:readonly ({habitId?:unknown}|null)[]}|null|undefined)=>Array.isArray(state?.habits)&&state.habits.some(h=>h?.lifecycle!==undefined||h?.habitReminder!==undefined)||Array.isArray(state?.notifications)&&state.notifications.some(n=>n?.habitId!==undefined);

export function changeHabitStatus<W extends HabitWorkspace>(data:W,id:string,{status,today,expected}:{status:HabitStatus;today:string;expected?:unknown}):W{
 const h=data.habits.find(h=>h.id===id);
 if(!h||!validDate(today)||!statusValid(status)||status===habitStatusAt(h,today)||(h.lifecycle?.at(-1)?.from??'')>today||JSON.stringify(h.lifecycle??null)!==JSON.stringify(expected??null))return data;
 const lifecycle=[...(h.lifecycle||[]).filter(r=>r.from!==today),{from:today,status}],next={...h,lifecycle};
 if(!validLifecycle(next))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
export function changeHabitReminder<W extends HabitWorkspace>(data:W,id:string,{time,today,expected}:{time:string;today:string;expected?:unknown}):W{
 const h=data.habits.find(h=>h.id===id);
 if(!h||!validDate(today)||!habitActive(h,today)||JSON.stringify(h.habitReminder??null)!==JSON.stringify(expected??null))return data;
 const next={...h,habitReminder:{time,sentOn:h.habitReminder?.sentOn??null}};
 if(!validHabitReminder(next)||time===(h.habitReminder?.time??''))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
// Today's reminders only. A late open may notify once today, never replay past
// days. Preserve the receipt on edit/disable/restore; no duplicate on same day.
export function sweepHabitReminders<W extends ReminderWorkspace>(data:W,now:Date):W{
 if(!data.habits.some(h=>h.habitReminder?.time))return data;
 const today=dayKey(now),notices:NoticeBase[]=[],known=new Set(data.notifications.map(n=>n.id));
 const habits=data.habits.map(h=>{
  const r=h.habitReminder,plan=rhythmAt(h,today);
  if(!r?.time||(r.sentOn??'')>=today||!habitActive(h,today)||h.days.includes(today)||h.quantity&&today<h.quantity.startedOn||plan&&!plan.days.includes(now.getDay()))return h;
  const at=uniqueWallInstant(today,r.time);
  if(at===null||at>+now)return h;
  const id='habit-reminder:'+JSON.stringify([h.id,today]);
  if(!known.has(id)){notices.push({id,habitId:h.id,title:'习惯：'+h.name,at:now.toISOString(),reminderAt:today+'T'+r.time});known.add(id)}
  return {...h,habitReminder:{...r,sentOn:today}};
 });
 if(habits.every((h,i)=>h===data.habits[i]))return data;
 return {...data,habits,notifications:[...data.notifications,...notices].slice(-100)};
}

// For legacy habits without a rhythm, active calendar days remain the unit.
// Bound the walk by the earliest actual completion, not an invented start.
export function lifecycleStreak(h:HabitRecord,today:string):number{
 const checked=new Set(h.days.filter(d=>d<=today));if(!checked.size)return 0;
 const first=[...checked].reduce((a,b)=>a<b?a:b);
 let count=0;
 for(let d=today;d>=first;d=shiftDay(d,-1)){
  if(!habitActive(h,d))continue;
  if(checked.has(d))count++;else if(d!==today)break;
 }
 return count;
}
