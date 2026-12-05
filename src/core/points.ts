import type {TaskPointsFacts} from './task-facts.types.ts';
// An absent points field is semantically zero. Keep legacy snapshots byte-compatible
// at the field level; no migration writes are needed just to add this feature.
export const MAX_POINTS=99999;
export const validPoints=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&Math.abs(value)<=MAX_POINTS;
export const taskPoints=(task:{points?:unknown}|null|undefined):number=>validPoints(task?.points)?task.points:0;
export const signedPoints=(value:number):string=>value>0?'+'+value:String(value);
export interface PointsSummary {positive:number;negative:number;net:number;count:number}
export interface PointsEntry {id:string;title:string;listId:string;day:string;completedAt:string;points:number}
export interface PointsReport {
 total:PointsSummary;
 period:PointsSummary;
 daily:Map<string,PointsSummary>;
 byList:Map<string,PointsSummary>;
 entries:PointsEntry[];
}
export function summarizePoints(tasks:readonly TaskPointsFacts[],{since,today,list='all'}:{since:string;today:string;list?:string}):PointsReport{
 const zero=():PointsSummary=>({positive:0,negative:0,net:0,count:0});
 const total=zero(),period=zero(),daily=new Map<string,PointsSummary>(),byList=new Map<string,PointsSummary>(),entries:PointsEntry[]=[];
 const add=(s:PointsSummary,p:number)=>{s.positive+=Math.max(0,p);s.negative+=Math.min(0,p);s.net+=p;s.count++};
 const group=(map:Map<string,PointsSummary>,key:string)=>{const existing=map.get(key);if(existing)return existing;const value=zero();map.set(key,value);return value};
 for(const task of tasks){
  if(task.deletedAt||task.status!=='completed'||!task.completedAt||list!=='all'&&task.listId!==list)continue;
  const date=new Date(task.completedAt);if(!Number.isFinite(date.getTime()))continue;
  const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const p=taskPoints(task);if(!p||day>today)continue;
  add(total,p);if(day<since)continue;add(period,p);
  add(group(daily,day),p);
  add(group(byList,task.listId),p);
  entries.push({id:task.id,title:task.title,listId:task.listId,day,completedAt:task.completedAt,points:p});
 }
 entries.sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt)||a.id.localeCompare(b.id));
 return {total,period,daily,byList,entries};
}
