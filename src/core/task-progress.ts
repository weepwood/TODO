import type {ProgressFacts,ProgressTask} from './task-scheduling.types.ts';
import {isolatedQaEnabled} from './isolated-qa.ts';
// Progress describes work, not the task lifecycle. Reaching 100% never
// bypasses completion, dependency checks, repeat generation or points.
export const taskProgressQA=isolatedQaEnabled(import.meta.env?.VITE_TODO_TASK_PROGRESS_QA,['4178','4338','4339','4340','4341','4342','4343','4344']);
export const validManualProgress=(n:unknown):n is number|undefined=>n===undefined||typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=100;
export const hasManualProgress=(state:{tasks?:readonly ({manualProgress?:unknown}|null)[];templates?:readonly ({task?:{manualProgress?:unknown}|null}|null)[]}|null|undefined):boolean=>state?.tasks?.some(t=>t?.manualProgress!==undefined)||state?.templates?.some(t=>t?.task?.manualProgress!==undefined)||false;
export function taskProgress(t:ProgressFacts|null|undefined):number|null{
 if(!t)return null;
 if(t.status==='completed')return 100;
 if(t.status==='skipped')return null;
 if(t.manualProgress!==undefined&&validManualProgress(t.manualProgress))return t.manualProgress;
 const rows=t.checklist||[];
 return rows.length?Math.floor(100*rows.filter(c=>c.done).length/rows.length):null;
}
export const tracksProgress=(t:Pick<ProgressFacts,'manualProgress'|'checklist'>):boolean=>t.manualProgress!==undefined||!!t.checklist?.length;
export function changeTaskProgress<W extends {tasks:ProgressTask[]}>(data:W,id:string,{value,expected}:{value:unknown;expected?:unknown}):W{
 const task=data.tasks.find(t=>t.id===id);
 if(!task||task.status!=='pending'||task.deletedAt||task.manualProgress!==expected||!validManualProgress(value)||value===expected)return data;
 const next={...task};
 if(value===undefined)delete next.manualProgress;else next.manualProgress=value;
 return {...data,tasks:data.tasks.map(t=>t===task?next:t)};
}
export const resetProgress=(t:Pick<ProgressFacts,'manualProgress'>):{manualProgress?:number}=>t.manualProgress!==undefined?{manualProgress:0}:{};
