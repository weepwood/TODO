// Progress describes work, not the task lifecycle. Reaching 100% never
// bypasses completion, dependency checks, repeat generation or points.
export const taskProgressQA=import.meta.env?.VITE_TODO_TASK_PROGRESS_QA==='1'&&import.meta.env?.VITE_SUPABASE_URL==='https://example.invalid'&&import.meta.env?.VITE_TODO_EXTERNAL_API==='0'&&typeof location!=='undefined'&&['127.0.0.1','localhost'].includes(location.hostname)&&['4178','4338','4339','4340','4341','4342','4343','4344'].includes(location.port)&&!globalThis.__TAURI_INTERNALS__;
export const validManualProgress=n=>n===undefined||Number.isInteger(n)&&n>=0&&n<=100;
export const hasManualProgress=state=>state?.tasks?.some(t=>t?.manualProgress!==undefined)||state?.templates?.some(t=>t?.task?.manualProgress!==undefined)||false;
export function taskProgress(t){
 if(!t)return null;
 if(t.status==='completed')return 100;
 if(t.status==='skipped')return null;
 if(t.manualProgress!==undefined&&validManualProgress(t.manualProgress))return t.manualProgress;
 const rows=t.checklist||[];
 return rows.length?Math.floor(100*rows.filter(c=>c.done).length/rows.length):null;
}
export const tracksProgress=t=>t.manualProgress!==undefined||!!t.checklist?.length;
export function changeTaskProgress(data,id,{value,expected}){
 const task=data.tasks.find(t=>t.id===id);
 if(!task||task.status!=='pending'||task.deletedAt||task.manualProgress!==expected||!validManualProgress(value)||value===expected)return data;
 const next={...task};
 if(value===undefined)delete next.manualProgress;else next.manualProgress=value;
 return {...data,tasks:data.tasks.map(t=>t===task?next:t)};
}
export const resetProgress=t=>t.manualProgress!==undefined?{manualProgress:0}:{};
