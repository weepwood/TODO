import {hasCustomFields} from '../core/task-custom-fields.js';
import {hasTaskPeriods} from '../core/task-period.js';
import {hasCustomStatuses} from '../core/task-status.js';
import {hasManualProgress} from '../core/task-progress.js';
import {hasHabitFocus} from '../core/habit-focus.js';
import {hasHabitLifecycle} from '../core/habit-lifecycle.js';
import {hasHabitRhythm} from '../core/habit-rhythm.js';
import {hasQuantityHabits} from '../core/habit-quantity.js';
import {hasRelativeReminders} from '../core/relative-reminders.js';
import {hasComplexRecurrence} from '../core/monthly-recurrence.js';
import {STORAGE_KEY} from '../core/domain.js';
export const CLOUD_WORKSPACE_MAX_BYTES=3500000;
export function assertCloudCapacity(state){
 if(hasCustomFields(state))throw Error('自定义属性实验数据禁止上传云端');
 if(hasTaskPeriods(state))throw Error('任务周期实验数据禁止上传云端');
 if(hasCustomStatuses(state))throw Error("自定义状态实验数据禁止上传云端");
 if(hasManualProgress(state))throw Error('手动任务进度实验数据禁止上传云端');
 if(hasQuantityHabits(state)||hasHabitRhythm(state)||hasHabitLifecycle(state)||hasHabitFocus(state))throw Error("定量习惯实验数据禁止上传云端");
 if(state.reminderFollowUps!==undefined)throw Error('稍后与持续提醒实验数据禁止上传云端');
 if(hasRelativeReminders(state))throw Error('相对提醒实验数据禁止上传云端，请保留隔离备份');
 if(hasComplexRecurrence(state))throw Error('复杂月度实验数据禁止上传云端，请保留隔离备份');
 const bytes=new TextEncoder().encode(JSON.stringify(state)).length;
 if(bytes>CLOUD_WORKSPACE_MAX_BYTES)throw Error('工作空间超过 3.5 MB，请导出备份并整理历史记录');
 return bytes;
}
// Await only actual asynchronous stores. A sync request must not publish an
// unstaged or superseded UI snapshot, or acknowledge uncommitted metadata.
export async function requireCommittedStorage(storage){
 if(storage.flush&&!await storage.flush())throw Error('本机事务尚未提交，请重试保存或导出数据');
}
export async function prepareSyncSnapshot(storage,snapshot,isCurrent){
 if(!isCurrent())return false;
 if(storage.flush){
  const raw=JSON.stringify(snapshot);
  if(storage.getItem(STORAGE_KEY)!==raw)return false;
  await requireCommittedStorage(storage);
  if(storage.getItem(STORAGE_KEY)!==raw)return false;
 }
 return isCurrent();
}

// Gate account changes while a cloud request is in flight or local data is
// not durable. Release on failure; caller holds the lease across auth.
export async function prepareAccountChange(pause,storage){
 const release=await pause();
 try{await requireCommittedStorage(storage);return release}catch(e){release();throw e}
}
