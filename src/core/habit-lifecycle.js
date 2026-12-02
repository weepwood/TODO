import {validDate,dayKey,shiftDay} from './domain.js';
import {uniqueWallInstant} from './wall-time.js';
import {rhythmAt} from './habit-rhythm.js';

const statuses=['active','paused','archived'];
export const habitStatusAt=(h,date)=>h.lifecycle?.findLast(r=>r.from<=date)?.status||'active';
export const habitActive=(h,date)=>habitStatusAt(h,date)==='active';
export const validLifecycle=h=>h.lifecycle===undefined||Array.isArray(h.lifecycle)&&h.lifecycle.length>=1&&h.lifecycle.length<=366&&h.lifecycle.every((r,i)=>r&&Object.keys(r).length===2&&validDate(r.from)&&(!h.quantity||r.from>=h.quantity.startedOn)&&statuses.includes(r.status)&&(!i||r.from>h.lifecycle[i-1].from));
export const validHabitReminder=h=>h.habitReminder===undefined||h.habitReminder&&Object.keys(h.habitReminder).length===2&&typeof h.habitReminder.time==='string'&&(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(h.habitReminder.time)||h.habitReminder.time==='')&&(h.habitReminder.sentOn===null||validDate(h.habitReminder.sentOn));
export const hasHabitLifecycle=state=>Array.isArray(state?.habits)&&state.habits.some(h=>h?.lifecycle!==undefined||h?.habitReminder!==undefined)||Array.isArray(state?.notifications)&&state.notifications.some(n=>n?.habitId!==undefined);

export function changeHabitStatus(data,id,{status,today,expected}){
 const h=data.habits.find(h=>h.id===id);
 if(!h||!validDate(today)||!statuses.includes(status)||status===habitStatusAt(h,today)||h.lifecycle?.at(-1)?.from>today||JSON.stringify(h.lifecycle??null)!==JSON.stringify(expected??null))return data;
 const lifecycle=[...(h.lifecycle||[]).filter(r=>r.from!==today),{from:today,status}],next={...h,lifecycle};
 if(!validLifecycle(next))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
export function changeHabitReminder(data,id,{time,today,expected}){
 const h=data.habits.find(h=>h.id===id);
 if(!h||!validDate(today)||!habitActive(h,today)||JSON.stringify(h.habitReminder??null)!==JSON.stringify(expected??null))return data;
 const next={...h,habitReminder:{time,sentOn:h.habitReminder?.sentOn??null}};
 if(!validHabitReminder(next)||time===(h.habitReminder?.time??''))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
// Today's reminders only. A late open may notify once today, never replay past
// days. Preserve the receipt on edit/disable/restore; no duplicate on same day.
export function sweepHabitReminders(data,now){
 if(!data.habits.some(h=>h.habitReminder?.time))return data;
 const today=dayKey(now),notices=[],known=new Set(data.notifications.map(n=>n.id));
 const habits=data.habits.map(h=>{
  const r=h.habitReminder,plan=rhythmAt(h,today);
  if(!r?.time||r.sentOn>=today||!habitActive(h,today)||h.days.includes(today)||h.quantity&&today<h.quantity.startedOn||plan&&!plan.days.includes(now.getDay()))return h;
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
export function lifecycleStreak(h,today){
 const checked=new Set(h.days.filter(d=>d<=today));if(!checked.size)return 0;
 const first=[...checked].reduce((a,b)=>a<b?a:b);
 let count=0;
 for(let d=today;d>=first;d=shiftDay(d,-1)){
  if(!habitActive(h,d))continue;
  if(checked.has(d))count++;else if(d!==today)break;
 }
 return count;
}
