import type {HabitRecord,HabitPlanVersion} from './habit.types.ts';
type HabitWorkspace={habits:HabitRecord[]};
import {habitActive} from './habit-lifecycle.ts';
import {shiftDay,validDate,civilWeekday} from './civil-date.ts';
export function validHabitSchedule(value:unknown):value is number[]|undefined{return value===undefined||Array.isArray(value)&&value.length>=1&&value.length<=7&&new Set(value).size===value.length&&value.every(d=>typeof d==='number'&&Number.isInteger(d)&&d>=0&&d<=6)}
export function habitPlanned(h:HabitRecord,date:string):boolean{if(!validDate(date)||!habitActive(h,date))return false;const plan=habitPlanAt(h,date);return !!plan&&plan.days.includes(civilWeekday(date))&&(!h.planVersions?.length||plan.enabled)}
export function habitWeek(h:HabitRecord,date:string){
 const offset=(civilWeekday(date)+6)%7,start=shiftDay(date,-offset);
 const planned=Array.from({length:7},(_,i)=>shiftDay(start,i)).filter(d=>habitPlanned(h,d));
 const completed=planned.filter(d=>d<=date&&h.days.includes(d)).length;
 return {start,planned,completed,elapsed:planned.filter(d=>d<=date).length};
}

export function validHabitVersions(value:unknown):value is HabitPlanVersion[]|undefined{
 if(value===undefined)return true;
 if(!Array.isArray(value)||value.length>366)return false;
 const valid=(r:unknown):r is HabitPlanVersion=>{
  if(!r||typeof r!=='object'||Array.isArray(r))return false;
  const row=r as Record<string,unknown>;
  return typeof row.from==='string'&&validDate(row.from)&&Array.isArray(row.days)&&validHabitSchedule(row.days)&&typeof row.enabled==='boolean';
 };
 return value.every(valid)&&value.every((r,i)=>!i||value[i-1].from<r.from);
}
export function habitPlanAt(h:HabitRecord,date:string):Pick<HabitPlanVersion,'days'|'enabled'>|null{
 if(h.planVersions?.length)return h.planVersions.findLast(r=>r.from<=date)||null;
 return {days:h.planWeekdays||[0,1,2,3,4,5,6],enabled:h.includeInPlan===true};
}
export function changeHabitPlan(h:HabitRecord,fields:Partial<Pick<HabitRecord,'planWeekdays'|'includeInPlan'>>,today:string):HabitRecord{
 if(!validDate(today)||(h.planVersions?.at(-1)?.from??'')>today)return h;
 const next={...h,...fields},rows=h.planVersions||[],version={from:today,days:next.planWeekdays||[0,1,2,3,4,5,6],enabled:next.includeInPlan===true};
 const versions=[...rows.filter(r=>r.from!==today),version];if(!validHabitVersions(versions))return h;
 return {...next,planVersions:versions};
}

export function appendHabit<W extends HabitWorkspace>(data:W,{id,name,weeklyGoal}:{id:string;name:string;weeklyGoal:number}):W{
 if(typeof name!=='string'||!name.trim()||!Number.isInteger(weeklyGoal)||weeklyGoal<1||weeklyGoal>7||data.habits.some(h=>h.id===id))return data;
 return {...data,habits:[...data.habits,{id,name:name.trim(),days:[],weeklyGoal}]};
}
export function setHabitChecked<W extends HabitWorkspace>(data:W,id:string,date:string,checked:boolean):W{
 if(!validDate(date)||typeof checked!=='boolean')return data;
 const habit=data.habits.find(h=>h.id===id);if(!habit||habit.days.includes(date)===checked)return data;
 return {...data,habits:data.habits.map(h=>h===habit?{...h,days:checked?[...h.days,date]:h.days.filter(x=>x!==date)}:h)};
}
