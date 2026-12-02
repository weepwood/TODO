// Recheck the committed task before retrying an old system notification.
// This does not assert that an OS-accepted notification was displayed.
export function canRetryTaskNotice(tasks,notice){
 const task=tasks.find(t=>t.id===notice.taskId);
 if(!task||task.deletedAt||task.status!=='pending')return false;
 const at=notice.reminderAt||notice.at;
 return !!at&&(task.reminderAt===at||(task.extraReminders||[]).some(r=>r.at===at));
}

// Restore recent application scan receipts after a native restart. The
// native SQLite delivered ledger and Android registration guard arbitrate
// duplicate delivery; never replay the whole notification history.
export function recentRetryNotices(tasks,notices,now=Date.now()){
 const owners=new Map(tasks.filter(t=>t.status==='pending'&&!t.deletedAt).map(t=>[t.id,t]));
 const seen=new Set(),result=[];
 for(const n of [...notices].reverse()){
  const age=now-Date.parse(n.at),t=owners.get(n.taskId);
  if(!t||!Number.isFinite(age)||age<0||age>86400000||!canRetryTaskNotice([t],n))continue;
  const key=JSON.stringify([n.taskId,n.reminderAt||n.at]);
  if(seen.has(key))continue;seen.add(key);result.push(n);
  if(result.length>=100)break;
 }
 return result.reverse();
}
