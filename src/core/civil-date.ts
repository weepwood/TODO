import type {RepeatKind} from './task-scheduling.types.ts';
export const dayKey=(date:Date=new Date()):string=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
// Calendar labels use Gregorian arithmetic, independent of time-zone gaps.
const civilDate=(key:string):Date=>{const [y,m,d]=key.split('-').map(Number);const date=new Date(0);date.setUTCFullYear(y,m-1,d);return date};
const civilKey=(d:Date):string=>[d.getUTCFullYear(),String(d.getUTCMonth()+1).padStart(2,'0'),String(d.getUTCDate()).padStart(2,'0')].join('-');
export const civilWeekday=(key:string):number=>civilDate(key).getUTCDay();
export function shiftDay(key:string,days:number):string{const date=civilDate(key);date.setUTCDate(date.getUTCDate()+days);return civilKey(date)}
export function validDate(s:unknown):boolean{return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.slice(0,4)>='1900'&&s.slice(0,4)<='9998'&&civilKey(civilDate(s))===s}
export const validTime=(s:unknown):boolean=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const intervalOf=(n:unknown):number=>Math.max(1,Math.min(365,Math.trunc(Number(n)||1)));
export function effectiveDay(now:Date=new Date(),reset='00:00'):string{const [h,m]=reset.split(':').map(Number);return shiftDay(dayKey(now),now.getHours()*60+now.getMinutes()<h*60+m?-1:0)}
export function nextDate(key:string,repeat:RepeatKind,anchor=Number(key.slice(-2)),interval=1):string|null{
 const n=intervalOf(interval);
 if(repeat==='daily'||repeat==='completion')return shiftDay(key,n);
 if(repeat==='weekly')return shiftDay(key,n*7);
 if(repeat==='monthly'){const [y,m]=key.split('-').map(Number);const next=new Date(Date.UTC(y,m-1+n,1));next.setUTCDate(Math.min(anchor,new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate()));return civilKey(next)}
 return null
}
