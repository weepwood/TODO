import {taskProgress} from './task-progress.js';
import {deadlineEnd} from './deadline.js';
// Estimate, not measured focus time or a capacity forecast.
export function remainingEffort(t){
 if(t.status!=='pending'||t.deletedAt||!Number.isFinite(t.duration)||t.duration<0)return undefined;
 return Math.ceil(t.duration*(100-(taskProgress(t)??0))/100);
}
export function deadlineRisk(t){
 const remaining=remainingEffort(t),end=deadlineEnd(t.deadline);
 return remaining===undefined||!Number.isFinite(end)?undefined:end-remaining*60000;
}
export const RISK_SORTS=[['deadlineRisk','截止风险'],['remainingEffort','预计剩余工时']];
export const riskSortKey=k=>RISK_SORTS.some(([key])=>key===k);
export function sortRiskTasks(tasks,key,order='asc'){
 if(!riskSortKey(key))return tasks;
 const score=key==='deadlineRisk'?deadlineRisk:remainingEffort,dir=order==='desc'?-1:1;
 return tasks.map((t,index)=>({t,index,value:score(t)})).sort((a,b)=>{
  if(a.value===undefined||b.value===undefined)return a.value===undefined?b.value===undefined?a.index-b.index:1:-1;
  return dir*(a.value-b.value)||a.index-b.index;
 }).map(r=>r.t);
}
