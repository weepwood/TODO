import {nextOccurrence,validDate,shiftDay,dayKey} from './domain.js';
import {seriesSafetyKeys} from './series-control.js';

// Forecast, not a task generator. Completion-based series have no known future
// date; held, conflicted and already occupied occurrences must not be projected.
export function calendarProjection(tasks,start,end,{today=start,maxRows=4000,maxSteps=40000}={}){
 const rows=[];let steps=0,truncated=false;
 if(!validDate(start)||!validDate(end)||!validDate(today)||end<=start)return {rows,truncated};
 const held=seriesSafetyKeys(tasks),occupied=new Map();
 for(const t of tasks){
  const key=t.seriesId||t.id;
  if(!occupied.has(key))occupied.set(key,new Set());
  occupied.get(key).add(t.date);
 }
 for(const t of tasks){
  const key=t.seriesId||t.id;
  if(t.deletedAt||t.status!=='pending'||held.has(key)||!validDate(t.date)||!['daily','weekly','monthly','workdays','weekdays','monthly-rule'].includes(t.repeat))continue;
  let date=t.date,index=t.occurrenceIndex||1;
  while(date<end){
   if(++steps>maxSteps)return {rows,truncated:true};
   const next=nextOccurrence(t,date);index++;
   if(!validDate(next)||next<=date||next>=end||(t.repeatUntil&&next>t.repeatUntil)||(t.repeatCount>0&&index>t.repeatCount)||occupied.get(key).has(next))break;
   date=next;
   if(date<start||date<today)continue;
   if(rows.length>=maxRows)return {rows,truncated:true};
   rows.push({id:'forecast:'+JSON.stringify([t.id,date]),ownerId:t.id,title:t.title,date,time:t.time,listId:t.listId,tags:t.tags||[],occurrenceIndex:index});
  }
 }
 return {rows,truncated};
}

export function calendarEventMatches(event,filter,owners){
 const p=event.extendedProps||{},kind=p.forecast?'forecast':p.deadlineFor?'deadline':p.periodFor?'period':p.task?'task':'external';
 if(filter.kind!=='all'&&kind!==filter.kind)return false;
 if(!filter.listId&&!filter.tagId)return true;
 const owner=owners.get(p.ownerId||p.periodFor||p.deadlineFor||(p.task?event.id:null));
 return !!owner&&(!filter.listId||owner.listId===filter.listId)&&(!filter.tagId||owner.tags?.includes(filter.tagId));
}

// Counts event start dates, not completion or duration; multiple blocks on the
// same day count as separate entries. FullCalendar and the year view share input.
export function calendarDensity(events,year){
 const counts=new Map(),prefix=String(year)+'-';
 for(const event of events){
  const start=event.start;
  const date=typeof start==='string'?(event.allDay||!/(?:Z|[+-]\d{2}:?\d{2})$/.test(start)?start.slice(0,10):Number.isFinite(Date.parse(start))?dayKey(new Date(start)):''):'';
  if(date.startsWith(prefix)&&validDate(date))counts.set(date,(counts.get(date)||0)+1);
 }
 return counts;
}
export function monthDays(year,month){
 const first=String(year)+'-'+String(month).padStart(2,'0')+'-01';
 if(!validDate(first))return [];
 const next=month===12?String(year+1)+'-01-01':String(year)+'-'+String(month+1).padStart(2,'0')+'-01';
 const days=Array((new Date(first+'T12:00:00').getDay()+6)%7).fill(null);
 for(let date=first;date<next;date=shiftDay(date,1))days.push(date);
 return days;
}
