import {dayKey,validDate} from './domain.js';
export const CALENDAR_LAYERS_KEY='todo-calendar-layers-v1';
export const CALENDAR_LAYERS=[
 ['task','任务安排',true],['period','任务周期',true],['deadline','截止日期',true],['external','外部日程',true],['forecast','重复预测',false],['completed','完成记录',false],['habit','习惯达标',false],['focus','专注记录',false]
];
export const MAX_HISTORY_EVENTS=5000;
export function normalizeCalendarLayers(raw){
 return Object.fromEntries(CALENDAR_LAYERS.map(([k,,defaultValue])=>[k,typeof raw?.[k]==='boolean'?raw[k]:defaultValue]));
}
export function readCalendarLayers(storage){try{return normalizeCalendarLayers(JSON.parse(storage.getItem(CALENDAR_LAYERS_KEY)||'{}'))}catch{return normalizeCalendarLayers(null)}}
export function calendarLayerKind(event){
 const p=event.extendedProps||{};
 return ['completed','habit','focus'].includes(p.historyKind)?p.historyKind:p.forecast?'forecast':p.deadlineFor?'deadline':p.periodFor?'period':p.task?'task':'external';
}
const localDay=stamp=>typeof stamp==='string'&&Number.isFinite(Date.parse(stamp))?dayKey(new Date(stamp)):'';
const inBounds=(date,b)=>validDate(date)&&date>=b.start&&date<b.end;
export function calendarHistoryEvents(data,bounds,layers,{maxRows=MAX_HISTORY_EVENTS,filter={},owners=new Map(data.tasks.map(t=>[t.id,t]))}={}){
 const events=[],truncated=new Set(),counts={completed:0,habit:0,focus:0};
 if(!bounds||!validDate(bounds.start)||!validDate(bounds.end)||bounds.start>=bounds.end)return {events,truncated:[]};
 const matchesOwner=owner=>!filter.listId&&!filter.tagId||!!owner&&(!filter.listId||owner.listId===filter.listId)&&(!filter.tagId||owner.tags?.includes(filter.tagId));
 const enabled=k=>layers[k]&&(!filter.kind||filter.kind==='all'||filter.kind===k);
 function append(kind,key,date,title,props){
  if(!inBounds(date,bounds))return;
  if(counts[kind]>=maxRows){truncated.add(kind);return}
  counts[kind]++;
  events.push({id:'history:'+JSON.stringify([kind,key,date]),title,start:date,allDay:true,editable:false,startEditable:false,durationEditable:false,extendedProps:{historyKind:kind,...props}});
 }
 if(enabled('completed'))for(const t of data.tasks){
  if(t.deletedAt||t.status!=='completed'||!matchesOwner(t))continue;
  append('completed',t.id,localDay(t.completedAt),'完成 · '+t.title,{ownerId:t.id,recordedAt:t.completedAt});
 }
 // h.days is the existing authoritative completed-day projection, including
 // quantitative habits. Do not manufacture check-in times or duplicate logs.
 if(enabled('habit')&&matchesOwner(null))for(const h of data.habits||[]){
  for(const date of new Set(h.days||[]))append('habit',h.id,date,'习惯 · '+h.name,{habitId:h.id});
 }
 // startedAt + accumulated seconds does NOT establish an actual contiguous interval
 // (pauses are not stored). Use an all-day historical marker, not a timed block.
 if(enabled('focus'))for(const s of data.sessions||[]){
  if(!['focus','stopwatch'].includes(s.mode)||!Number.isFinite(s.seconds)||s.seconds<=0)continue;
  const owner=owners.get(s.taskId);if(!matchesOwner(owner))continue;
  const minutes=Math.floor(s.seconds/60),label=minutes?minutes+' 分钟':Math.floor(s.seconds)+' 秒';
  append('focus',s.id,localDay(s.startedAt),'专注 '+label+' · '+(owner?.title||'未绑定或已移除任务'),{ownerId:owner?.id,sessionId:s.id,recordedAt:s.startedAt,seconds:s.seconds});
 }
 return {events,truncated:[...truncated]};
}
