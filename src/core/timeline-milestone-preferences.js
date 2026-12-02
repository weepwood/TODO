import {validDate} from './domain.js';
export const MAX_MILESTONES=100;
export function normalizeMilestones(raw){
 const rows=[],seen=new Set();
 for(const m of Array.isArray(raw)?raw:[]){
  if(!m||typeof m.taskId!=='string'||!m.taskId||m.taskId.length>200||seen.has(m.taskId)||!validDate(m.date))continue;
  seen.add(m.taskId);rows.push({taskId:m.taskId,date:m.date});if(rows.length===MAX_MILESTONES)break;
 }
 return rows;
}
export function setMilestone(rows,taskId,date){
 if(typeof taskId!=='string'||!taskId||taskId.length>200||!validDate(date))return rows;
 const old=rows.find(m=>m.taskId===taskId);
 if(old?.date===date||!old&&rows.length>=MAX_MILESTONES)return rows;
 return normalizeMilestones(old?rows.map(m=>m.taskId===taskId?{taskId,date}:m):[...rows,{taskId,date}]);
}
export const removeMilestone=(rows,id)=>rows.filter(m=>m.taskId!==id);
