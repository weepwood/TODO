import {validDate,shiftDay} from '../civil-date.ts';
export type FixedFrequency='daily'|'weekly'|'monthly'|'completion';
export type FixedRule={frequency:FixedFrequency;interval:number;startsOn:string;endsOn:string|null};
export const civilDay=(v:unknown):v is string=>validDate(v);
export function validRule(v:FixedRule):boolean{
 return ['daily','weekly','monthly','completion'].includes(v.frequency)&&Number.isInteger(v.interval)&&v.interval>=1&&v.interval<=365&&civilDay(v.startsOn)&&(v.endsOn===null||civilDay(v.endsOn)&&v.endsOn>=v.startsOn);
}
/** Fixed civil calendar recurrence: monthly series clamp to the final day
 * without drifting the original anchor. Dates do not depend on device zone. */
export function occursOn(rule:FixedRule,day:string):boolean{
 if(!validRule(rule)||!civilDay(day)||day<rule.startsOn||rule.endsOn!==null&&day>rule.endsOn)return false;
 const [y,m,d]=day.split('-').map(Number),[sy,sm,sd]=rule.startsOn.split('-').map(Number);
 if(rule.frequency==='completion')return day===rule.startsOn;
 if(rule.frequency==='monthly'){
  const months=(y-sy)*12+m-sm;
  return months%rule.interval===0&&d===Math.min(sd,new Date(Date.UTC(y,m,0)).getUTCDate());
 }
 const days=(Date.parse(day+'T00:00:00Z')-Date.parse(rule.startsOn+'T00:00:00Z'))/86400000;
 return days%(rule.interval*(rule.frequency==='weekly'?7:1))===0;
}

export function nextCompletionDay(rule:FixedRule,completedOn:string):string|null{
 if(rule.frequency!=='completion'||!validRule(rule)||!civilDay(completedOn))throw Error('invalid completion rule');
 const day=shiftDay(completedOn,rule.interval);
 return civilDay(day)&&(rule.endsOn===null||day<=rule.endsOn)?day:null;
}
