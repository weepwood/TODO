// Recheck the committed task before retrying an old system notification.
// This does not assert that an OS-accepted notification was displayed.
export function canRetryTaskNotice(tasks,notice){
 const task=tasks.find(t=>t.id===notice.taskId);
 if(!task||task.deletedAt||task.status!=='pending')return false;
 const at=notice.reminderAt||notice.at;
 return !!at&&(task.reminderAt===at||(task.extraReminders||[]).some(r=>r.at===at));
}
