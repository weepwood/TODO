import {nativeTransitionActive} from '../services/native-transition.js';
import {sweepHabitReminders} from '../core/habit-lifecycle.js';
import {requireMobileNotificationPermission} from '../platform/android/notifications.js';
import {invoke} from '@tauri-apps/api/core';
import {canRetryTaskNotice,recentRetryNotices} from '../core/reminder-delivery.ts';
import {sweepFollowups} from '../core/reminder-followups.ts';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {dayKey,reconcile,dueReminderEvents,markReminderEvents} from '../core/domain.js';
import {protectLockedTasks} from '../core/plan-block.ts';
import {settleFocus,focusDue} from '../core/focus-engine.js';
import {native,nativeNotify} from '../native.js';
import {androidNative} from '../platform/runtime.js';
import {hasScheduledReminder} from '../platform/android/scheduled-reminders.js';
import {shortcutAction} from '../core/shortcuts.js';

// Long-lived listeners must not close over App's entire render environment.
export function useEditingFlag(){
 const ref=useRef(false);const track=useCallback(value=>{ref.current=value},[]);
 return [ref,track];
}
export function useCaptureHandlers(quickDraft,setQuickDraft,setDialog){
 const quickAdd=useCallback(()=>{setDialog('quick-add')},[]);
 const [incomingCapture,setIncomingCapture]=useState([]);const quickDraftRef=useRef(quickDraft);quickDraftRef.current=quickDraft;
 const receiveCapture=useCallback(text=>{if(text){if(quickDraftRef.current.trim()&&quickDraftRef.current!==text)setIncomingCapture(old=>old.includes(text)?old:[...old,text]);else{quickDraftRef.current=text;setQuickDraft(text)}}setDialog('quick-add')},[]);
 return {quickAdd,incomingCapture,setIncomingCapture,quickDraftRef,receiveCapture};
}
export function useWorkspaceClock(data,setSystemData,setToday,uid,setToast,storage){
 const committedData=useRef(data);useEffect(()=>{committedData.current=data},[data]);
 useWorkspaceTick(committedData,setSystemData,setToday);
 useWorkspaceNotices(data.notifications,uid,setToast,committedData,storage);
}
function useWorkspaceTick(committedData,setSystemData,setToday){
 useEffect(()=>{let lastTasks=null,lastHabits=null,lastFollowups=null,lastMinute=null;const tick=()=>{if(nativeTransitionActive())return;const date=new Date(),at=date.getTime(),minute=Math.floor(at/60000),sweep=committedData.current.tasks!==lastTasks||committedData.current.habits!==lastHabits||committedData.current.reminderFollowUps!==lastFollowups||minute!==lastMinute||committedData.current.reminderFollowUps?.some(r=>Date.parse(r.nextAt)<=at);lastTasks=committedData.current.tasks;lastHabits=committedData.current.habits;lastFollowups=committedData.current.reminderFollowUps;lastMinute=minute;if(sweep)setToday(dayKey(date));if(!sweep&&!focusDue(committedData.current.timer,at))return;setSystemData(d=>{
  if(!sweep)return settleFocus(d,date.getTime());
  let tasks=protectLockedTasks(d,{...d,tasks:reconcile(d.tasks,dayKey(date),date)}).tasks;const due=dueReminderEvents(tasks,date);let notifications=d.notifications;
  if(due.length){tasks=markReminderEvents(tasks,due,date.toISOString());const existing=new Set(notifications.map(n=>n.id));notifications=[...notifications,...due.map(t=>({id:'reminder:'+JSON.stringify(t.relative?[t.taskId,t.id,t.at,'relative']:[t.taskId,t.id,t.at]),title:t.title,taskId:t.taskId,reminderAt:t.at,at:date.toISOString()})).filter(n=>!existing.has(n.id))].slice(-100)}
  const next=tasks===d.tasks&&notifications===d.notifications?d:{...d,tasks,notifications};return sweepHabitReminders(settleFocus(sweepFollowups(next,date.getTime()),date.getTime()),date)},'system')};
 const handle=setInterval(tick,1000),wake=()=>{lastMinute=null;tick()};window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);tick();return()=>{clearInterval(handle);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake)}},[]);
}
function useWorkspaceNotices(notifications,uid,setToast,committedData,storage){
 const lastNotice=useRef(new Set(notifications.map(n=>n.id))),nativeQueue=useRef(new Map()),noticeAlive=useRef(true);
 const deliverNative=useCallback(async(n)=>{
  const queue=nativeQueue.current,entry=queue.get(n.id);if(!entry||entry.running)return;const remove=()=>{if(queue.get(n.id)===entry)queue.delete(n.id)};if(!canRetryTaskNotice(committedData.current.tasks,n)){remove();return}entry.running=true;entry.attempts++;
  try{
   if(storage?.flush&&!await storage.flush())throw Error('本机保存失败');
   if(!noticeAlive.current||queue.get(n.id)!==entry||!canRetryTaskNotice(committedData.current.tasks,n)){remove();return}
   if(androidNative&&hasScheduledReminder(uid||"guest",n.taskId||n.id,n.reminderAt||n.at)){
    await requireMobileNotificationPermission(invoke);remove();return
   }
   await nativeNotify(uid,{taskId:n.taskId||n.id,at:n.reminderAt||n.at,title:n.title});remove()
  }
  catch{if(queue.get(n.id)!==entry)return;entry.running=false;if(entry.attempts>=3){remove();if(noticeAlive.current)setToast('系统提醒未能发送，请检查通知权限。提醒仍保留在应用内。')}}
 },[uid,committedData,storage]);
 useEffect(()=>{noticeAlive.current=true;if(!native)return;
  const queue=nativeQueue.current;
  for(const notice of recentRetryNotices(committedData.current.tasks,committedData.current.notifications)){
   queue.set(notice.id,{notice,attempts:0,running:false});deliverNative(notice);
  }
  const handle=setInterval(()=>{for(const entry of nativeQueue.current.values())deliverNative(entry.notice)},30000);return()=>{noticeAlive.current=false;clearInterval(handle);nativeQueue.current.clear()}},[deliverNative]);
 useEffect(()=>{const recent=notifications.filter(n=>!lastNotice.current.has(n.id));lastNotice.current=new Set(notifications.map(n=>n.id));for(const n of recent){setToast('提醒：'+n.title);if(native){const queue=nativeQueue.current;if(queue.size>=100)queue.delete(queue.keys().next().value);queue.set(n.id,{notice:n,attempts:0,running:false});deliverNative(n)}else if(typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification('TODO',{body:n.title})}catch{setToast('系统提醒发送失败，请检查浏览器通知权限。')}}},[notifications,deliverNative]);
}
// Let Radix keep keyboard ownership until its active surface closes. Exit
// animation ghosts must not block a shortcut in the workspace afterwards.
const activeKeyboardOverlay=':is([role="dialog"],[data-anchored-popup][data-state=open]):not([data-state=closed]):not([aria-hidden=true]):not([inert]):not([data-overlay-parent-closed=true])';
export function useWorkspaceKeyboard({shortcuts,dialog,quickAdd,undo,redo,setQuery,setChecked,setSelectionMode,selectionAnchor,setDialog}){
 // Install before the committed workspace becomes visible.
 useLayoutEffect(()=>{const handler=e=>{
  if(e.defaultPrevented||e.isComposing||e.repeat||dialog)return;
  const escape=e.key==='Escape',action=escape?null:shortcutAction(e,shortcuts,'global');
  if(!escape&&!action)return;
  if(document.querySelector(activeKeyboardOverlay)||document.querySelector('[data-shortcut-recording=true]'))return;
  if(escape){setQuery('');setChecked([]);setSelectionMode(false);selectionAnchor.current=null;return}
  const editing=e.target?.closest?.('input,textarea,select,[contenteditable=true]');
  if(editing&&(action==='undo'||action==='redo'))return;
  e.preventDefault();
  if(action==='command')setDialog('command');
  else if(action==='capture')quickAdd();
  else if(action==='search')setDialog('command')
  else if(action==='undo')undo();else if(action==='redo')redo();
 };window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[shortcuts,dialog,quickAdd,undo,redo]);
}
