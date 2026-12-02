// Read-only projection. Calendar-day windows are not reservations or deadlines.
import {validDate,shiftDay} from './domain.js';
import {validTaskPeriod,calendarDaysBetween} from './task-period.js';
import {taskProgress} from './task-progress.js';
export const TIMELINE_DAYS=28,TIMELINE_PAGE_SIZE=50;
export function timelineWindow(start,days=TIMELINE_DAYS){
 if(!validDate(start)||!Number.isInteger(days)||days<1||days>366)return null;
 const end=shiftDay(start,days-1);if(!validDate(end))return null;
 return {start,end,days,dates:Array.from({length:days},(_,i)=>shiftDay(start,i))};
}
export function timelineTaskWindow(t,periods){
 if(periods&&t.taskPeriod&&validTaskPeriod(t.taskPeriod))return {...t.taskPeriod,kind:'period'};
 if(validDate(t.date))return {start:t.date,end:t.date,kind:'plan'};
 return null;
}
export function timelineProjection(tasks,window,{listId='',completed=false,periods=false,progress=true}={}){
 const rows=[],unscheduled=[];let outside=0,total=0;
 for(const t of tasks){
  if(t.deletedAt||t.status!=='pending'&&!(completed&&t.status==='completed')||listId&&t.listId!==listId)continue;
  total++;
  const span=timelineTaskWindow(t,periods);
  if(!span){unscheduled.push(t);continue}
  if(span.start>window.end||span.end<window.start){outside++;continue}
  const start=span.start<window.start?window.start:span.start,end=span.end>window.end?window.end:span.end;
  rows.push({task:t,...span,offset:calendarDaysBetween(window.start,start),length:calendarDaysBetween(start,end)+1,clippedStart:span.start<window.start,clippedEnd:span.end>window.end,progress:progress?taskProgress(t):null});
 }
 rows.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end)||a.task.title.localeCompare(b.task.title,'zh-CN',{numeric:true})||a.task.id.localeCompare(b.task.id));
 return {rows,unscheduled,outside,total};
}
export const timelinePage=(rows,page)=>{const pages=Math.max(1,Math.ceil(rows.length/TIMELINE_PAGE_SIZE)),index=Math.max(0,Math.min(pages-1,page));return {index,pages,rows:rows.slice(index*TIMELINE_PAGE_SIZE,(index+1)*TIMELINE_PAGE_SIZE)}};
