// A calendar-day execution window, not a deadline or a reservation of time.
import {validDate,shiftDay} from './domain.js';
export const taskPeriodQA=import.meta.env?.VITE_TODO_TASK_PERIOD_QA==='1'&&import.meta.env?.VITE_SUPABASE_URL==='https://example.invalid'&&import.meta.env?.VITE_TODO_EXTERNAL_API==='0'&&typeof location!=='undefined'&&['127.0.0.1','localhost'].includes(location.hostname)&&['4178','4340','4341','4342','4343','4344'].includes(location.port)&&!globalThis.__TAURI_INTERNALS__;
export const calendarDaysBetween=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
export const periodDays=p=>calendarDaysBetween(p.start,p.end)+1;
export const MAX_PERIOD_DAYS=3660;
export const validTaskPeriod=p=>p===undefined||!!p&&Object.keys(p).length===2&&validDate(p.start)&&validDate(p.end)&&p.start<=p.end&&periodDays(p)<=MAX_PERIOD_DAYS;
export const hasTaskPeriods=s=>!!(Array.isArray(s?.tasks)&&s.tasks.some(t=>t?.taskPeriod!==undefined)||Array.isArray(s?.templates)&&s.templates.some(t=>t?.task?.taskPeriod!==undefined));
export const periodLabel=p=>p?p.start+' → '+p.end+' · '+periodDays(p)+' 天':'未设置';
export function changeTaskPeriod(s,id,{period,expected}){
 const t=s.tasks.find(t=>t.id===id);
 if(!t||t.status!=='pending'||t.deletedAt||!validTaskPeriod(period)||JSON.stringify(t.taskPeriod??null)!==JSON.stringify(expected??null)||JSON.stringify(t.taskPeriod??null)===JSON.stringify(period??null))return s;
 const next={...t};
 if(period===undefined)delete next.taskPeriod;else next.taskPeriod={start:period.start,end:period.end};
 return {...s,tasks:s.tasks.map(t=>t.id===id?next:t)};
}
// New recurring instances shift the whole window by the difference between
// their plan dates. Moving the current plan does not silently move its window.
export function repeatTaskPeriod(t,nextDate){
 const p=t.taskPeriod;if(!p||!validTaskPeriod(p)||!validDate(t.date)||!validDate(nextDate))return {};
 const delta=calendarDaysBetween(t.date,nextDate);
 const next={start:shiftDay(p.start,delta),end:shiftDay(p.end,delta)};
 return validTaskPeriod(next)?{taskPeriod:next}:{};
}
export function periodEvents(tasks){
 return tasks.filter(t=>t.status==='pending'&&!t.deletedAt&&t.taskPeriod&&validTaskPeriod(t.taskPeriod)).map(t=>({
  id:'period:'+t.id,title:'周期 · '+t.title,start:t.taskPeriod.start,end:shiftDay(t.taskPeriod.end,1),allDay:true,editable:false,startEditable:false,durationEditable:false,
  extendedProps:{periodFor:t.id,ownerId:t.id}
 }));
}
