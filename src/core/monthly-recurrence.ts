import type {MonthlyRule} from './task-scheduling.types.ts';
import {isolatedQaEnabled} from './isolated-qa.ts';
// New rule type is deliberately incompatible with old generators. Never
// disguise it as a legacy monthly rule (which would create wrong dates).
export const COMPLEX_MONTHLY='monthly-rule';
export const complexRecurrenceQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_COMPLEX_RECURRENCE_QA,['4178','4330','4331','4332','4333','4334','4335','4336','4337','4338','4339','4340','4341','4342','4343','4344']);
export function validMonthlyRule(value:unknown):value is MonthlyRule{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const rule=value as Record<string,unknown>;
 return (
  rule.mode==='last-day'&&Object.keys(rule).length===2&&typeof rule.ordinal==='number'&&Number.isInteger(rule.ordinal)&&rule.ordinal>=1&&rule.ordinal<=31||
  rule.mode==='weekday'&&Object.keys(rule).length===3&&typeof rule.ordinal==='number'&&Number.isInteger(rule.ordinal)&&rule.ordinal>=1&&rule.ordinal<=5&&typeof rule.weekday==='number'&&Number.isInteger(rule.weekday)&&rule.weekday>=0&&rule.weekday<=6);
}
export function hasComplexRecurrence(state:{tasks?:readonly ({repeat?:unknown;monthlyRule?:unknown}|null)[];templates?:readonly ({task?:{repeat?:unknown;monthlyRule?:unknown}|null}|null)[]}|null|undefined):boolean{
 const tasks=Array.isArray(state?.tasks)?state.tasks:[],templates=Array.isArray(state?.templates)?state.templates:[];
 return tasks.some(t=>t?.repeat===COMPLEX_MONTHLY||t?.monthlyRule!=null)||templates.some(t=>t?.task?.repeat===COMPLEX_MONTHLY||t?.task?.monthlyRule!=null);
}
export function monthlyRuleLabel(rule:unknown):string{
 if(!validMonthlyRule(rule))return '复杂月度';
 return rule.mode==='last-day'?'月末倒数第 '+rule.ordinal+' 天':'第 '+rule.ordinal+' 个星期'+'日一二三四五六'[rule.weekday];
}
// Gregorian calendar calculation independent of timezone, including DST.
// Missing ordinal days/weekdays skip the entire selected month. The next
// candidate stays on the original interval lattice; cap to one 400-year cycle.
export function nextComplexMonth(date:unknown,rule:unknown,interval:unknown=1):string|null{
 if(!validMonthlyRule(rule)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const [year,month,day]=date.split('-').map(Number);
 const base=new Date(Date.UTC(year,month-1,day));
 if(year<1900||year>9998||base.toISOString().slice(0,10)!==date)return null;
 const n=Math.max(1,Math.min(365,Math.trunc(Number(interval)||1)));
 for(let i=1;i<=4800;i++){
  const first=new Date(Date.UTC(year,month-1+n*i,1));
  const y=first.getUTCFullYear(),m=first.getUTCMonth();
  if(y>9998)return null;
  const days=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  const d=rule.mode==='last-day'?days-rule.ordinal+1:1+(rule.weekday-first.getUTCDay()+7)%7+(rule.ordinal-1)*7;
  if(d>=1&&d<=days)return new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
 }
 return null;
}
