import {habitActive} from './habit-lifecycle.js';
// Quantitative habits retain the legacy days projection for reports and planner.
// New records are authoritative; never convert old boolean records to amounts.
import {validDate,shiftDay} from './domain.js';
export const habitQuantityQA=import.meta.env?.VITE_TODO_HABIT_QUANTITY_QA==='1'&&import.meta.env?.VITE_SUPABASE_URL==='https://example.invalid'&&import.meta.env?.VITE_TODO_EXTERNAL_API==='0'&&typeof location!=='undefined'&&['localhost','127.0.0.1'].includes(location.hostname)&&['4178','4333','4334','4335','4336','4337','4338','4339','4340','4341','4342','4343','4344'].includes(location.port)&&!globalThis.__TAURI_INTERNALS__;
export const MAX_HABIT_LOGS=10000,MAX_HABIT_AMOUNT=1000000;
const amountValid=n=>Number.isInteger(n)&&n>=1&&n<=MAX_HABIT_AMOUNT;
const keyValid=s=>typeof s==='string'&&s.length>0&&s.length<=100;
export function hasQuantityHabits(data){return Array.isArray(data?.habits)&&data.habits.some(h=>h?.quantity!==undefined)}
export function habitTotals(h){
 const totals=new Map();for(const r of h.quantity?.records||[])totals.set(r.date,(totals.get(r.date)||0)+r.amount);
 return totals;
}
export const habitTargetAt=(h,date)=>h.quantity?.targetVersions?.findLast(r=>r.from<=date)?.target??h.quantity?.target;
export const completedHabitDays=(h)=>[...habitTotals(h)].filter(([d,v])=>v>=habitTargetAt(h,d)).map(([d])=>d).sort();
export function validQuantityHabit(h){
 if(h.quantity===undefined)return true;
 const q=h.quantity;
 if(!q||!Array.isArray(h.days)||Object.keys(q).some(k=>!['target','step','unit','startedOn','records','targetVersions'].includes(k))||!amountValid(q.target)||!amountValid(q.step)||typeof q.unit!=='string'||!q.unit.trim()||q.unit.length>20||!validDate(q.startedOn)||!Array.isArray(q.records)||q.records.length>MAX_HABIT_LOGS)return false;
 if(q.targetVersions!==undefined&&(!Array.isArray(q.targetVersions)||q.targetVersions.length>366||!q.targetVersions.every((r,i)=>r&&Object.keys(r).length===2&&validDate(r.from)&&r.from>q.startedOn&&amountValid(r.target)&&(!i||r.from>q.targetVersions[i-1].from))))return false;
 if(new Set(q.records.map(r=>r?.id)).size!==q.records.length||!q.records.every(r=>r&&(r.sourceSessionId===undefined?Object.keys(r).length===3&&keyValid(r.id)&&!r.id.startsWith('focus:'):Object.keys(r).length===4&&typeof r.sourceSessionId==='string'&&r.sourceSessionId.length>0&&typeof r.id==='string'&&r.id.length<=2048&&r.id==='focus:'+r.sourceSessionId)&&validDate(r.date)&&r.date>=q.startedOn&&amountValid(r.amount)))return false;
 return JSON.stringify([...h.days].sort())===JSON.stringify(completedHabitDays(h));
}
export function appendHabit(data,{id,name,weeklyGoal,quantity,today}){
 if(!keyValid(id)||typeof name!=='string'||!name.trim()||name.trim().length>200||!Number.isInteger(weeklyGoal)||weeklyGoal<1||weeklyGoal>7||data.habits.some(h=>h.id===id))return data;
 if(quantity&&typeof quantity.unit!=='string')return data;
 const h={id,name:name.trim(),days:[],weeklyGoal,...(quantity?{quantity:{target:quantity.target,step:quantity.step,unit:quantity.unit.trim(),startedOn:today,records:[]}}:{})};
 if(!validQuantityHabit(h))return data;
 return {...data,habits:[...data.habits,h]};
}
export function setHabitChecked(data,id,date,checked,today){
 if(!validDate(date)||!validDate(today)||date>today||typeof checked!=='boolean')return data;
 const h=data.habits.find(h=>h.id===id);
 if(!h||h.quantity||!habitActive(h,today)||checked&&!habitActive(h,date)||h.days.includes(date)===checked)return data;
 return {...data,habits:data.habits.map(x=>x===h?{...h,days:checked?[...h.days,date]:h.days.filter(d=>d!==date)}:x)};
}
export function changeHabitLog(data,habitId,{action,id,date,amount,expected,today}){
 const h=data.habits.find(h=>h.id===habitId),q=h?.quantity;
 if(!q||!validDate(today)||!habitActive(h,today)||!keyValid(id))return data;
 const existing=q.records.find(r=>r.id===id);
 let records;
 if(action==='add'){
  if(id.startsWith('focus:')||existing||!habitActive(h,date)||q.records.length>=MAX_HABIT_LOGS||!validDate(date)||date<q.startedOn||date>today||!amountValid(amount))return data;
  records=[...q.records,{id,date,amount}];
 }else{
  if(!existing||existing.sourceSessionId!==undefined||!expected||existing.date!==expected.date||existing.amount!==expected.amount||existing.date>today)return data;
  if(action==='remove')records=q.records.filter(r=>r!==existing);
  else if(action==='edit'&&amountValid(amount)&&existing.amount!==amount)records=q.records.map(r=>r===existing?{...r,amount}:r);
  else return data;
 }
 const next={...h,quantity:{...q,records}};next.days=completedHabitDays(next);
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}

// Tomorrow is the earliest effective date: even today's achieved status is
// never changed by editing the goal. Units and raw records remain unchanged.
export function changeHabitTarget(data,id,{target,today,expected}){
 const h=data.habits.find(h=>h.id===id),q=h?.quantity;
 if(!q||!validDate(today)||!habitActive(h,today)||today<q.startedOn||!amountValid(target)||JSON.stringify(q.targetVersions??null)!==JSON.stringify(expected??null))return data;
 const from=shiftDay(today,1);
 if(!validDate(from)||q.targetVersions?.at(-1)?.from>from||q.records.some(r=>r.date>=from))return data;
 const targetVersions=[...(q.targetVersions||[]).filter(r=>r.from!==from),{from,target}],next={...h,quantity:{...q,targetVersions}};
 if(!validQuantityHabit(next))return data;
 return {...data,habits:data.habits.map(x=>x===h?next:x)};
}
