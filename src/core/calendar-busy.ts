import type {CalendarEventBase} from './workspace.types.ts';
import type {PlanTask} from './task-scheduling.types.ts';
export interface CalendarBusyBlock extends PlanTask {title:string;external:true;startInstant:number;endInstant:number;status:'pending';deletedAt:null}
export function calendarBusy(events:readonly CalendarEventBase[]=[]):CalendarBusyBlock[]{
 return events.filter((e):e is CalendarEventBase&{end:string}=>!e.allDay&&!!e.end&&Number.isFinite(Date.parse(e.start))&&Number.isFinite(Date.parse(e.end))&&Date.parse(e.end)>Date.parse(e.start)).map(e=>{
  const start=new Date(e.start),end=new Date(e.end),date=localDay(start);
  return {id:'external:'+e.id,title:e.title,external:true,date,time:start.toTimeString().slice(0,5),duration:Math.ceil((+end-+start+start.getSeconds()*1000+start.getMilliseconds())/60000),startInstant:+start,endInstant:+end,status:'pending',deletedAt:null};
 })
}
function localDay(d:Date){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
