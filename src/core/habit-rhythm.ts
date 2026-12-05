import type {HabitRecord,HabitRhythm} from './habit.types.ts';
type HabitWorkspace={habits:HabitRecord[]};
import {habitActive} from './habit-lifecycle.ts';
import {validDate,shiftDay,civilWeekday} from './civil-date.ts';

const weekdays=[0,1,2,3,4,5,6];
const weekday=(d:string)=>civilWeekday(d);
export const monday=(d:string)=>shiftDay(d,-((weekday(d)+6)%7));
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validRhythm(h:{rhythm?:unknown;quantity?:{startedOn:string}|null}):boolean{
 const rows=h.rhythm;
 if(rows===undefined)return true;
 if(!Array.isArray(rows)||rows.length<1||rows.length>366)return false;
 const valid=(r:unknown):r is HabitRhythm=>record(r)&&Object.keys(r).length===3&&typeof r.from==='string'&&validDate(r.from)&&(!h.quantity||r.from>=h.quantity.startedOn)&&Array.isArray(r.days)&&r.days.length>=1&&r.days.length<=7&&new Set(r.days).size===r.days.length&&r.days.every(d=>typeof d==='number'&&weekdays.includes(d))&&typeof r.goal==='number'&&Number.isInteger(r.goal)&&r.goal>=1&&r.goal<=r.days.length;
 return rows.every(valid)&&rows.every((r,i)=>!i||r.from>rows[i-1].from&&weekday(r.from)===1);
}
export function rhythmAt(h:Pick<HabitRecord,'rhythm'>,date:string):HabitRhythm|null{return h.rhythm?.findLast(r=>r.from<=date)||null}
export function isHabitRest(h:Pick<HabitRecord,'rhythm'>,date:string):boolean{const r=rhythmAt(h,date);return !!r&&!r.days.includes(weekday(date))}
export function hasHabitRhythm(state:{habits?:readonly ({rhythm?:unknown}|null)[]}|null|undefined):boolean{return Array.isArray(state?.habits)&&state.habits.some(h=>h?.rhythm!==undefined)}
// First activation starts today (no invented historical schedule). Subsequent
// changes start next Monday, so completed weeks retain their original rules.
export function changeHabitRhythm<W extends HabitWorkspace>(data:W,id:string,{days,goal,today,expected}:{days:number[];goal:number;today:string;expected?:unknown}):W{
 const h=data.habits.find(h=>h.id===id);
 if(!h||!validDate(today)||!habitActive(h,today)||(h.quantity&&today<h.quantity.startedOn)||JSON.stringify(h.rhythm??null)!==JSON.stringify(expected??null))return data;
 const from=h.rhythm?shiftDay(monday(today),7):today;
 if(!validDate(from)||(h.rhythm?.at(-1)?.from??'')>from)return data;
 const rows=[...(h.rhythm||[]).filter(r=>r.from!==from),{from,days:Array.isArray(days)?[...days]:days,goal}],next={...h,rhythm:rows};
 if(!validRhythm(next))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
export function habitRhythmStats(h:HabitRecord,today:string){
 if(!validDate(today)||!h.rhythm?.length)return null;
 const first=h.rhythm[0].from,checked=new Set(h.days),current=rhythmAt(h,today);
 if(!current)return null;
 let streak=0;
 // Today can still be completed. Non-scheduled days never break the streak.
 for(let d=today;d>=first;d=shiftDay(d,-1)){
  const r=rhythmAt(h,d);if(!r||!habitActive(h,d)||!r.days.includes(weekday(d)))continue;
  if(checked.has(d))streak++;else if(d!==today)break;
 }
 const start=monday(today),weekDates=Array.from({length:7},(_,i)=>shiftDay(start,i));
 const count=(dates:readonly string[])=>dates.filter(d=>d<=today&&habitActive(h,d)&&rhythmAt(h,d)?.days.includes(weekday(d))&&checked.has(d)).length;
 const weekCompleted=count(weekDates),fullWeek=start>=first&&weekDates.every(d=>habitActive(h,d));
 let weeks=0;
 // A current incomplete week is still open; only count it once achieved.
 if(fullWeek&&weekCompleted>=current.goal)weeks++;
 for(let w=shiftDay(start,-7);w>=first;w=shiftDay(w,-7)){
  const r=rhythmAt(h,w),dates=Array.from({length:7},(_,i)=>shiftDay(w,i));if(dates.some(d=>!habitActive(h,d)))continue;if(!r||count(dates)<r.goal)break;
  weeks++;
 }
 return {streak,weeks,weekCompleted,goal:current.goal,fullWeek};
}
