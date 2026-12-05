import type {TaskPeriod,PeriodTask} from './task-scheduling.types.ts';
import {isolatedQaEnabled} from './isolated-qa.ts';
// A calendar-day execution window, not a deadline or a reservation of time.
import {validDate,shiftDay} from './civil-date.ts';
export const taskPeriodQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_TASK_PERIOD_QA,['4178','4340','4341','4342','4343','4344']);
export const calendarDaysBetween=(a:string,b:string):number=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
export const periodDays=(p:TaskPeriod):number=>calendarDaysBetween(p.start,p.end)+1;
export const MAX_PERIOD_DAYS=3660;
export function validTaskPeriod(value:unknown):value is TaskPeriod|undefined{
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||Object.keys(value).length!==2)return false;
 const p=value as Record<string,unknown>;
 return typeof p.start==='string'&&typeof p.end==='string'&&validDate(p.start)&&validDate(p.end)&&p.start<=p.end&&periodDays({start:p.start,end:p.end})<=MAX_PERIOD_DAYS;
}
export const hasTaskPeriods=(s:{tasks?:readonly ({taskPeriod?:unknown}|null)[];templates?:readonly ({task?:{taskPeriod?:unknown}|null}|null)[]}|null|undefined):boolean=>!!(Array.isArray(s?.tasks)&&s.tasks.some(t=>t?.taskPeriod!==undefined)||Array.isArray(s?.templates)&&s.templates.some(t=>t?.task?.taskPeriod!==undefined));
export const periodLabel=(p:TaskPeriod|null|undefined):string=>p?p.start+' → '+p.end+' · '+periodDays(p)+' 天':'未设置';
export function changeTaskPeriod<W extends {tasks:PeriodTask[]}>(s:W,id:string,{period,expected}:{period:unknown;expected?:unknown}):W{
 const t=s.tasks.find(t=>t.id===id);
 if(!t||t.status!=='pending'||t.deletedAt||!validTaskPeriod(period)||JSON.stringify(t.taskPeriod??null)!==JSON.stringify(expected??null)||JSON.stringify(t.taskPeriod??null)===JSON.stringify(period??null))return s;
 const next={...t};
 if(period===undefined)delete next.taskPeriod;else next.taskPeriod={start:period.start,end:period.end};
 return {...s,tasks:s.tasks.map(t=>t.id===id?next:t)};
}
// New recurring instances shift the whole window by the difference between
// their plan dates. Moving the current plan does not silently move its window.
export function repeatTaskPeriod(t:Pick<PeriodTask,'taskPeriod'|'date'>,nextDate:string):{taskPeriod?:TaskPeriod}{
 const p=t.taskPeriod;if(!p||!validTaskPeriod(p)||!validDate(t.date)||!validDate(nextDate))return {};
 const delta=calendarDaysBetween(t.date,nextDate);
 const next={start:shiftDay(p.start,delta),end:shiftDay(p.end,delta)};
 return validTaskPeriod(next)?{taskPeriod:next}:{};
}
export function periodEvents(tasks:readonly PeriodTask[]){
 return tasks.filter((t):t is PeriodTask&{taskPeriod:TaskPeriod}=>t.status==='pending'&&!t.deletedAt&&!!t.taskPeriod&&validTaskPeriod(t.taskPeriod)).map(t=>({
  id:'period:'+t.id,title:'周期 · '+t.title,start:t.taskPeriod.start,end:shiftDay(t.taskPeriod.end,1),allDay:true,editable:false,startEditable:false,durationEditable:false,
  extendedProps:{periodFor:t.id,ownerId:t.id}
 }));
}
