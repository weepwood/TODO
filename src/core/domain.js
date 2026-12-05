import {validInstant} from './wall-time.ts';
import {taskFieldsQA,hasCustomFields,validFieldDefinitions,validCustomValues} from './task-custom-fields.js';
import {taskPeriodQA,hasTaskPeriods,validTaskPeriod,repeatTaskPeriod} from './task-period.js';
import {taskStatusQA,hasCustomStatuses,validStatusConfig,validCustomStage} from './task-status.js';
import {taskProgressQA,hasManualProgress,validManualProgress,resetProgress} from './task-progress.js';
import {validHabitBinding,hasHabitFocus,validFocusCredits} from './habit-focus.js';
import {validLifecycle,validHabitReminder,hasHabitLifecycle} from './habit-lifecycle.js';
import {validRhythm,hasHabitRhythm} from './habit-rhythm.js';
import {habitQuantityQA,hasQuantityHabits,validQuantityHabit} from './habit-quantity.js';
import {followupQA,validFollowups} from './reminder-followups.js';
import {relativeRemindersQA,validRelativeReminders,hasRelativeReminders,relativeReminderEvents,markRelativeReminders} from './relative-reminders.js';
import {COMPLEX_MONTHLY,complexRecurrenceQA,validMonthlyRule,nextComplexMonth,hasComplexRecurrence} from './monthly-recurrence.js';
import {validImportRuns} from './import-receipt-validation.js';
import {validHabitSchedule,validHabitVersions} from './habit-plan.js';
import {validQueueRun,validQueueHistory} from './focus-queue.js';
import {validBlock} from './plan-block.js';
import {validDeadline,repeatDeadline} from './deadline.js';
import {planningConfig,PLAN_STRATEGIES} from './pomodoro-planner.js';
import {validActivity} from './task-activity.js';
import {validPreferenceProfile} from './preference-sync.js';
import {validRun} from './workflow-rules.js';
import {validHold,seriesSafetyKeys} from './series-control.js';
import {validPoints} from './points.ts';
import {validPointsProgram} from './points-program.js';
import {validSmartLists} from './smart-lists.js';
import {nextWeekday,offsetDate,blockers,acyclicTaskLinks} from './advanced.js';
export const STORAGE_KEY='todo-workbench-v1';
export const BACKUP_KEY='todo-workbench-backup';
export const id=()=>globalThis.crypto.randomUUID();
export const dayKey=(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
// Calendar labels use Gregorian arithmetic, independent of time-zone gaps.
const civilDate=key=>{const [y,m,d]=key.split('-').map(Number);const date=new Date(0);date.setUTCFullYear(y,m-1,d);return date};
const civilKey=d=>[d.getUTCFullYear(),String(d.getUTCMonth()+1).padStart(2,'0'),String(d.getUTCDate()).padStart(2,'0')].join('-');
export const civilWeekday=key=>civilDate(key).getUTCDay();
export function shiftDay(key,days){const date=civilDate(key);date.setUTCDate(date.getUTCDate()+days);return civilKey(date)}
export function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.slice(0,4)>='1900'&&s.slice(0,4)<='9998'&&civilKey(civilDate(s))===s}
export const validTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const intervalOf=n=>Math.max(1,Math.min(365,Math.trunc(Number(n)||1)));
export function effectiveDay(now=new Date(),reset='00:00'){const [h,m]=reset.split(':').map(Number);return shiftDay(dayKey(now),now.getHours()*60+now.getMinutes()<h*60+m?-1:0)}
export function nextDate(key,repeat,anchor=Number(key.slice(-2)),interval=1){
 const n=intervalOf(interval);
 if(repeat==='daily'||repeat==='completion')return shiftDay(key,n);
 if(repeat==='weekly')return shiftDay(key,n*7);
 if(repeat==='monthly'){const [y,m]=key.split('-').map(Number);const next=new Date(Date.UTC(y,m-1+n,1));next.setUTCDate(Math.min(anchor,new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate()));return civilKey(next)}
 return null
}
export function initialState(){return {version:2,theme:'system',folders:[],lists:[{id:'inbox',name:'收集箱',color:'#778396',folderId:null,sections:[]},{id:'work',name:'工作',color:'#6784da',folderId:null,sections:[]},{id:'personal',name:'个人',color:'#47a58d',folderId:null,sections:[]}],tags:[],tasks:[],templates:[],habits:[],sessions:[],timer:null,notifications:[],calendarEvents:[],focusConfig:{focus:25,break:5,longBreak:15,cycles:4,autoContinue:false,ignoreShortSessions:true,smartPlan:true,deductFocus:true,planStrategy:"merge",planAutoContinue:false}}}
export function newTask(title,listId='inbox',date='',taskId=id()){return {id:taskId,title:title.trim(),notes:'',listId,sectionId:null,tags:[],date,time:'',duration:30,reminderAt:'',remindedAt:null,priority:0,stage:'todo',repeat:'none',interval:1,miss:'keep',reset:'00:00',anchor:date?Number(date.slice(-2)):null,seriesId:null,previousId:null,checklist:[],status:'pending',deletedAt:null,createdAt:new Date().toISOString(),completedAt:null,weekdays:[],seriesStart:date||'',occurrenceIndex:1,repeatUntil:'',repeatCount:0,extraReminders:[],parentId:null,dependsOn:[]}}
const series=t=>t.seriesId||t.id;
export function nextOccurrence(task,key){
 if(task.repeat===COMPLEX_MONTHLY)return nextComplexMonth(key,task.monthlyRule,task.interval);
 if(task.repeat==='workdays')return nextWeekday(key,[1,2,3,4,5],1,task.seriesStart||task.date);
 if(task.repeat==='weekdays')return nextWeekday(key,task.weekdays?.length?task.weekdays:[civilWeekday(key)],task.interval||1,task.seriesStart||task.date);
 return nextDate(key,task.repeat,task.anchor||Number(task.date.slice(-2)),task.interval)
}
export function addOccurrence(tasks,task,date,index=(task.occurrenceIndex||1)+1){
 if(task.seriesHold||!validDate(date)||(task.repeatUntil&&date>task.repeatUntil)||(task.repeatCount>0&&index>task.repeatCount)||tasks.some(t=>series(t)===series(task)&&t.date===date&&(task.repeat!=='completion'||t.status==='pending'||t.previousId===task.id)))return tasks;
 const {activity,customStage,taskPeriod,customValues,...content}=task;
 return [...tasks,{...content,...repeatTaskPeriod(task,date),...resetProgress(task),...(task.relativeReminders?{relativeReminders:task.relativeReminders.map(r=>({...r,sentFor:null}))}:{}),id:id(),seriesId:series(task),seriesStart:task.seriesStart||task.date,occurrenceIndex:index,previousId:task.id,date,...(task.planLocked!==undefined?{planLocked:false}:{}),...(task.planMinutes!==undefined?{planMinutes:null}:{}),...(task.planSegments!==undefined?{planSegments:[]}:{}),...(task.deadline!==undefined?{deadline:repeatDeadline(task,date)}:{}),status:'pending',stage:'todo',deletedAt:null,createdAt:new Date().toISOString(),completedAt:null,remindedAt:null,reminderAt:offsetDate(task.reminderAt,task.date,date),extraReminders:(task.extraReminders||[]).map(r=>offsetDate(r.at,task.date,date)).filter(Boolean).map(at=>({id:id(),at,sentAt:null})),checklist:task.checklist.map(c=>({...c,id:id(),done:false}))}]
}
// Fast-forward fixed daily/weekly series without iterating over years of missed dates.
export function advanceOccurrence(task,next,index,boundary){
 if(!validDate(next)||next>=boundary)return {next,index};
 if(['daily','weekly'].includes(task.repeat)){
  const step=intervalOf(task.interval)*(task.repeat==='weekly'?7:1);
  const days=Math.round((Date.parse(boundary+'T00:00:00Z')-Date.parse(next+'T00:00:00Z'))/86400000);
  const jumps=Math.ceil(days/step);return {next:shiftDay(next,jumps*step),index:index+jumps};
 }
 while(validDate(next)&&next<boundary){
  if((task.repeatUntil&&next>task.repeatUntil)||(task.repeatCount>0&&index>task.repeatCount))return {next,index};
  next=nextOccurrence(task,next);index++;
 }
 return {next,index};
}
export function completeTask(tasks,taskId,today=dayKey()){
 const task=tasks.find(t=>t.id===taskId);
 if(!task||task.status!=='pending'||task.deletedAt||seriesSafetyKeys(tasks).has(series(task))||blockers(tasks,task).length)return tasks;
 let result=tasks.map(t=>t.id===taskId?{...t,status:'completed',completedAt:new Date().toISOString(),stage:'done'}:t);
 if(task.repeat==='none'||!task.date)return result;
 let next=nextOccurrence(task,task.repeat==='completion'?today:task.date),index=(task.occurrenceIndex||1)+1;
 if(task.miss==='skip')({next,index}=advanceOccurrence(task,next,index,today));
 return addOccurrence(result,task,next,index)
}
export function reconcile(tasks,today=dayKey(),now=null){
 let result=tasks;const held=seriesSafetyKeys(tasks);
 for(const task of tasks){
  if(task.deletedAt||task.status!=='pending'||held.has(series(task))||!['daily','weekly','monthly','workdays','weekdays',COMPLEX_MONTHLY].includes(task.repeat)||task.miss!=='skip'||!validDate(task.date))continue;
  const boundary=now?effectiveDay(now,task.reset||'00:00'):today;if(task.date>=boundary)continue;
  const {next,index}=advanceOccurrence(task,task.date,task.occurrenceIndex||1,boundary);
  result=result.map(t=>t.id===task.id?{...t,status:'skipped'}:t);
  result=addOccurrence(result,task,next,index)
 }
 return result
}
export function seriesPatch(tasks,taskId,fields){const task=tasks.find(t=>t.id===taskId);if(!task||seriesSafetyKeys(tasks).has(series(task)))return tasks;const allowed=['repeat','monthlyRule','seriesStart','interval','weekdays','repeatUntil','repeatCount','miss','reset'];const rules=Object.fromEntries(Object.entries(fields).filter(([k])=>allowed.includes(k)));return tasks.map(t=>series(t)===series(task)&&t.status==='pending'&&!t.deletedAt&&!t.seriesHold?{...t,...rules}:t)}
export function dueReminderEvents(tasks,now=new Date()){
 const events=[];for(const t of tasks){if(t.deletedAt||t.status!=='pending')continue;
  if(t.reminderAt&&!t.remindedAt&&new Date(t.reminderAt)<=now)events.push({taskId:t.id,id:'primary',at:t.reminderAt,title:t.title});
  for(const r of t.extraReminders||[])if(!r.sentAt&&new Date(r.at)<=now)events.push({taskId:t.id,id:r.id,at:r.at,title:t.title});
  if(t.relativeReminders)for(const r of relativeReminderEvents(t))if(new Date(r.at)<=now)events.push({taskId:t.id,id:r.id,at:r.at,title:t.title,relative:true});
 }return events
}
export function markReminderEvents(tasks,events,at){
 const grouped=new Map();for(const e of events){if(!grouped.has(e.taskId))grouped.set(e.taskId,[]);grouped.get(e.taskId).push(e)}
 let changed=false;
 const result=tasks.map(t=>{
  const rows=grouped.get(t.id);if(!rows||t.deletedAt||t.status!=='pending')return t;
  const matches=(id,stamp)=>rows.some(e=>!e.relative&&e.id===id&&e.at===stamp);
  const next=markRelativeReminders(t,rows.filter(e=>e.relative));
  const primary=!t.remindedAt&&t.reminderAt&&matches('primary',t.reminderAt);
  const extras=(t.extraReminders||[]).map(r=>!r.sentAt&&matches(r.id,r.at)?{...r,sentAt:at}:r);
  if(next===t&&!primary&&!extras.some((r,i)=>r!==t.extraReminders[i]))return t;
  changed=true;return {...next,remindedAt:primary?at:t.remindedAt,extraReminders:extras}
 });
 return changed?result:tasks
}
// Do not rewrite historical recurring chains; reopening is allowed only when there is no live later instance.
export function reopenTask(tasks,taskId){
 const t=tasks.find(x=>x.id===taskId);
 if(!t||t.deletedAt||t.status==='pending')return tasks;
 if(tasks.some(x=>series(x)===series(t)&&x.id!==t.id&&!x.deletedAt&&(x.status==='pending'||x.date>t.date||x.previousId===t.id||(x.occurrenceIndex||1)>(t.occurrenceIndex||1))))return tasks;
 return tasks.map(x=>x.id===taskId?{...x,status:'pending',stage:'todo',customStage:undefined,completedAt:null,repeat:'none',...(x.monthlyRule?{monthlyRule:null}:{}),...(x.seriesHold?{seriesHold:null}:{})}:x)
}
// Trash preserves historical instances; restoring a pending instance must
// not create a second live task in the same series.
export function restoreTask(tasks,taskId){
 const t=tasks.find(x=>x.id===taskId);
 if(!t?.deletedAt)return tasks;
 if(t.status==='pending'&&tasks.some(x=>x.id!==t.id&&!x.deletedAt&&x.status==='pending'&&series(x)===series(t)))return tasks;
 return tasks.map(x=>x===t?{...x,deletedAt:null}:x);
}
export function purgeTask(state,taskId){
 if(!state.tasks.some(t=>t.id===taskId&&t.deletedAt))return state;
 return {...state,tasks:state.tasks.filter(t=>t.id!==taskId)};
}
export function matches(t,view,today=dayKey()){
 if(view==='trash')return !!t.deletedAt;
 if(t.deletedAt)return false;
 if(view==='completed')return t.status==='completed';
 if(view==='skipped')return t.status==='skipped';
 if(view.startsWith('tag:'))return t.status==='pending'&&t.tags?.includes(view.slice(4));
 if(t.status!=='pending')return false;
 if(view==='today')return !!t.date&&t.date<=today;
 if(view==='upcoming')return t.date>today&&t.date<=shiftDay(today,7);
 if(view==='all')return true;
 if(view==='overdue')return !!t.date&&t.date<today;
 if(view==='recurring')return t.repeat!=='none';
 if(view==='someday')return !t.date;
 return t.listId===view
}
const str=x=>typeof x==='string';
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const unique=items=>new Set(items.map(x=>x.id)).size===items.length;
function check(condition,message){if(!condition)throw new Error(message)}
function records(a,name){check(Array.isArray(a)&&a.length<=100000&&a.every(x=>obj(x)&&str(x.id)&&x.id.length>0)&&unique(a),name+' 数据无效');return a}
export function migrateState(input,{allowComplexRecurrence=complexRecurrenceQA,allowRelativeReminders=relativeRemindersQA,allowFollowups=followupQA,allowQuantityHabits=habitQuantityQA,allowTaskProgress=taskProgressQA,allowTaskStatus=taskStatusQA,allowTaskPeriod=taskPeriodQA,allowTaskFields=taskFieldsQA}={}){
 check(obj(input)&&[1,2].includes(input.version),'不支持的数据版本');
 const base=initialState(),v={...base,...input,version:2};
 check(allowTaskFields||!hasCustomFields(v),'自定义属性实验数据仅可在隔离 QA 构建读取');
 check(allowTaskPeriod||!hasTaskPeriods(v),'任务周期实验数据仅可在隔离 QA 构建读取');
 check(allowTaskStatus||!hasCustomStatuses(v),'自定义状态实验数据仅可在隔离 QA 构建读取');
 check(allowTaskProgress||!hasManualProgress(v),'手动任务进度实验数据仅可在隔离 QA 构建读取');
 check(allowQuantityHabits||(!hasQuantityHabits(v)&&!hasHabitRhythm(v)&&!hasHabitLifecycle(v)&&!hasHabitFocus(v)),'定量习惯实验数据仅可在隔离 QA 构建读取');
 check((allowFollowups||v.reminderFollowUps===undefined)&&validFollowups(v.reminderFollowUps),'稍后与持续提醒实验数据仅可在隔离 QA 构建读取，且必须有效');
 check(allowRelativeReminders||!hasRelativeReminders(v),'相对提醒实验数据仅可在隔离 QA 构建读取');
 check(allowComplexRecurrence||!hasComplexRecurrence(v),'复杂月度实验数据仅可在隔离 QA 构建读取，请勿覆盖原备份');
 if(v.queueHistory!==undefined)check(validQueueHistory(v.queueHistory),'连续会话历史无效');
 if(v.importRuns!==undefined)check(validImportRuns(v.importRuns),'导入事务记录无效');
 if(v.pointsProgram!==undefined)check(validPointsProgram(v.pointsProgram),'积分目标或兑换数据无效');
 if(v.preferenceProfile!==undefined)check(validPreferenceProfile(v.preferenceProfile),'同步偏好数据无效');
 if(v.workflowRuns!==undefined)check(Array.isArray(v.workflowRuns)&&v.workflowRuns.length<=30&&v.workflowRuns.every(validRun)&&unique(v.workflowRuns),'自动化执行记录无效');
 if(v.smartLists!==undefined)check(validSmartLists(v.smartLists),'智能清单数据无效');
 v.folders=records(v.folders,'文件夹');v.tags=records(v.tags,'标签');v.lists=records(v.lists,'清单');
 for(const item of [...v.folders,...v.tags,...v.lists])check(str(item.name)&&item.name.trim(),'分类名称无效');
 check(v.lists.some(l=>l.id==='inbox'),'缺少收集箱');
 v.lists=v.lists.map(l=>({...l,folderId:v.folders.some(f=>f.id===l.folderId)?l.folderId:null,sections:records(l.sections??[],'分组')}));
 for(const l of v.lists)check(validFieldDefinitions(l.customFields),'清单自定义属性无效');
 for(const l of v.lists)check(validStatusConfig(l.statusConfig),'清单状态配置无效');
 for(const l of v.lists)for(const s of l.sections)check(str(s.name)&&s.name.trim(),'分组名称无效');
 v.tasks=records(v.tasks,'任务').map(t=>{
  check(str(t.title)&&str(t.notes)&&str(t.createdAt)&&['pending','completed','skipped'].includes(t.status)&&(!t.date||validDate(t.date))&&['none','daily','weekly','monthly','completion','workdays','weekdays',COMPLEX_MONTHLY].includes(t.repeat)&&['keep','skip'].includes(t.miss)&&Number.isInteger(t.priority)&&t.priority>=0&&t.priority<=3,'任务字段无效');
  check(Array.isArray(t.checklist)&&t.checklist.every(c=>obj(c)&&str(c.id)&&str(c.text)&&typeof c.done==='boolean')&&unique(t.checklist),'检查项无效');
  const list=v.lists.find(l=>l.id===t.listId)||v.lists.find(l=>l.id==='inbox');
  const n={...newTask(t.title,list.id,t.date||'',t.id),...t,listId:list.id,sectionId:list.sections.some(s=>s.id===t.sectionId)?t.sectionId:null};
  check(Array.isArray(n.tags)&&n.tags.every(str)&&validTime(n.reset)&&(!n.time||validTime(n.time))&&Number.isFinite(n.duration)&&n.duration>=1&&n.duration<=1440&&['todo','doing','done'].includes(n.stage)&&(!n.reminderAt||/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(n.reminderAt)&&validDate(n.reminderAt.slice(0,10))&&validTime(n.reminderAt.slice(11))),'任务时间或扩展字段无效');
  check(n.repeat===COMPLEX_MONTHLY?allowComplexRecurrence&&validMonthlyRule(n.monthlyRule)&&validDate(n.date):n.monthlyRule==null,'复杂月度规则无效');
  check(validRelativeReminders(n.relativeReminders),'相对提醒规则无效');
  check(validBlock(n),'规划占位无效');
  if(n.planLocked&&n.planMinutes==null)n.planMinutes=Math.round(n.duration);
  check(validCustomValues(n.customValues,v.lists),'任务自定义属性值无效');
  check(validTaskPeriod(n.taskPeriod),'任务周期无效');
  check(validCustomStage(n,list),'任务自定义状态无效');
  check(validManualProgress(n.manualProgress),'任务进度无效');
  check(validDeadline(n.deadline),'任务截止时间无效');
  check(n.points===undefined||validPoints(n.points),'任务积分无效');check(n.anchor===null||Number.isInteger(n.anchor)&&n.anchor>=1&&n.anchor<=31,'重复日期锚点无效');check(n.deletedAt===null||str(n.deletedAt),'回收站状态无效');check(n.seriesId===null||str(n.seriesId),'系列标识无效');check(Array.isArray(n.weekdays)&&n.weekdays.every(x=>Number.isInteger(x)&&x>=0&&x<=6)&&(!n.repeatUntil||validDate(n.repeatUntil))&&(!n.seriesStart||validDate(n.seriesStart))&&Number.isInteger(n.repeatCount)&&n.repeatCount>=0&&n.repeatCount<=100000&&Number.isInteger(n.occurrenceIndex)&&n.occurrenceIndex>=1,'扩展周期无效');
  check((n.parentId===null||str(n.parentId))&&Array.isArray(n.dependsOn)&&n.dependsOn.every(str)&&Array.isArray(n.extraReminders)&&n.extraReminders.length<=20&&unique(n.extraReminders)&&n.extraReminders.every(r=>obj(r)&&str(r.id)&&str(r.at)&&validDate(r.at.slice(0,10))&&validTime(r.at.slice(11))&&(r.sentAt===null||str(r.sentAt))),'扩展任务字段无效');
  if(n.activity!==undefined){check(validActivity(n.activity),'任务活动记录无效');if(n.activity.some(e=>e.taskId!==undefined&&e.taskId!==n.id))n.activity=n.activity.filter(e=>e.taskId===undefined||e.taskId===n.id)}
  if(n.seriesHold!=null)check(validHold(n.seriesHold),'重复暂停记录无效');
  if(n.links!==undefined)check(Array.isArray(n.links)&&n.links.length<=30&&n.links.every(l=>obj(l)&&str(l.name)&&l.name.length<=100&&str(l.url)&&l.url.length<=2048&&(()=>{try{const u=new URL(l.url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}})()),'关联链接无效');
  n.tags=n.tags.filter(x=>v.tags.some(tag=>tag.id===x));n.interval=intervalOf(n.interval);return n
 });
 const taskIds=new Set(v.tasks.map(t=>t.id));for(const t of v.tasks){if(t.parentId&&!taskIds.has(t.parentId))t.parentId=null;t.dependsOn=t.dependsOn.filter(x=>taskIds.has(x));}
 check(acyclicTaskLinks(v.tasks,'parentId'),'子任务循环');check(acyclicTaskLinks(v.tasks),'任务依赖循环');
 v.calendarEvents=records(v.calendarEvents,'日历事件');for(const e of v.calendarEvents)check(str(e.title)&&str(e.start)&&Number.isFinite(Date.parse(e.start))&&(!e.end||Number.isFinite(Date.parse(e.end))),'日历事件无效');
 check(obj(v.focusConfig)&&['focus','break','longBreak','cycles'].every(k=>Number.isFinite(v.focusConfig[k])&&v.focusConfig[k]>=1&&v.focusConfig[k]<=180),'专注设置无效');
 check(v.focusConfig.ignoreShortSessions===undefined||typeof v.focusConfig.ignoreShortSessions==='boolean','短时专注设置无效');
 for(const k of ['smartPlan','deductFocus','planAutoContinue'])check(v.focusConfig[k]===undefined||typeof v.focusConfig[k]==='boolean','番茄规划设置无效');
 check(v.focusConfig.planStrategy===undefined||PLAN_STRATEGIES.includes(v.focusConfig.planStrategy),'番茄拆分策略无效');
 v.focusConfig={...v.focusConfig,ignoreShortSessions:v.focusConfig.ignoreShortSessions!==false,...planningConfig(v.focusConfig)};
 v.templates=records(v.templates,'模板');for(const t of v.templates)check(str(t.name)&&obj(t.task)&&str(t.task.title)&&str(t.task.notes)&&(t.task.points===undefined||validPoints(t.task.points))&&Array.isArray(t.task.checklist)&&t.task.checklist.every(c=>obj(c)&&str(c.text)),'模板无效');
 for(const t of v.templates)check(t.task.customValues===undefined,'模板不得携带清单自定义值');
 for(const t of v.templates)check(t.task.taskPeriod===undefined,'模板不得携带固定任务周期');
 for(const t of v.templates)check(t.task.customStage===undefined,'模板不得绑定清单状态');
 for(const t of v.templates)check(validManualProgress(t.task.manualProgress),'模板任务进度无效');
 for(const t of v.templates)check(validRelativeReminders(t.task.relativeReminders),'模板相对提醒规则无效');
 for(const t of v.templates)check(t.task.repeat===COMPLEX_MONTHLY?allowComplexRecurrence&&validMonthlyRule(t.task.monthlyRule):t.task.monthlyRule==null,'模板复杂月度规则无效');
 v.habits=records(v.habits,'习惯');for(const h of v.habits)check(str(h.name)&&Array.isArray(h.days)&&h.days.every(validDate)&&validHabitSchedule(h.planWeekdays)&&validHabitVersions(h.planVersions)&&(h.includeInPlan===undefined||typeof h.includeInPlan==='boolean')&&validQuantityHabit(h)&&validRhythm(h)&&validLifecycle(h)&&validHabitReminder(h),'习惯无效');
 v.sessions=records(v.sessions,'专注记录');for(const s of v.sessions)check(str(s.startedAt)&&Number.isFinite(Date.parse(s.startedAt))&&Number.isFinite(s.seconds)&&s.seconds>=0&&(s.queueRunId===undefined||str(s.queueRunId)&&s.queueRunId.length<=100),'专注记录无效');
 if(v.timer!==null)check(obj(v.timer)&&['focus','stopwatch','break'].includes(v.timer.mode)&&Number.isFinite(v.timer.elapsed)&&v.timer.elapsed>=0&&Number.isFinite(v.timer.target)&&v.timer.target>=0&&(v.timer.startedAt===null||validInstant(v.timer.startedAt))&&str(v.timer.createdAt)&&Number.isFinite(Date.parse(v.timer.createdAt))&&(v.timer.startedAt===null||v.timer.mode==='stopwatch'||validInstant(v.timer.startedAt+Math.max(0,v.timer.target-v.timer.elapsed)*1000)),'计时器无效');
 check(validFocusCredits(v),'专注习惯关联无效');
 if(v.timer!==null){check(validHabitBinding(v.timer.habitBinding)&&(!v.timer.habitBinding||v.timer.mode!=='break'&&!v.timer.queueRun),'专注习惯绑定无效');check(v.timer.queueRun===undefined||validQueueRun(v.timer.queueRun),'连续专注会话无效');check(v.timer.phaseAt===undefined||str(v.timer.phaseAt)&&Number.isFinite(Date.parse(v.timer.phaseAt)),'计时阶段标识无效');check(v.timer.planned===undefined||typeof v.timer.planned==='boolean','番茄规划计时无效');check(v.timer.planBaseline===undefined||Number.isFinite(v.timer.planBaseline)&&v.timer.planBaseline>=0,'番茄规划基线无效');}
 check(Array.isArray(v.notifications)&&v.notifications.every(x=>obj(x)&&str(x.id)&&str(x.title)&&(x.habitId===undefined||str(x.habitId)&&x.taskId===undefined&&typeof x.at==='string'&&Number.isFinite(Date.parse(x.at))&&typeof x.reminderAt==='string'&&validDate(x.reminderAt.slice(0,10))&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(x.reminderAt))),'通知无效');
 check(['system','light','dark'].includes(v.theme),'主题无效');return v
}
export function readState(storage){
 const raw=storage.getItem(STORAGE_KEY);
 if(raw!==null)return migrateState(JSON.parse(raw));
 if([BACKUP_KEY,BACKUP_KEY+'-corrupt','todo-native-migration-backup','todo-conflict-backup','todo-field-merge-backup'].some(key=>storage.getItem(key)!=null))throw Error('工作空间主数据缺失，请保留备份并恢复');
 return initialState();
}
export function saveState(storage,state){const old=storage.getItem(STORAGE_KEY);const next=JSON.stringify(state);if(old===next)return;if(old&&(!storage.getItem(BACKUP_KEY)||Date.now()-Number(storage.getItem(BACKUP_KEY+'-at')||0)>=3600000)){storage.setItem(BACKUP_KEY,old);storage.setItem(BACKUP_KEY+'-at',String(Date.now()))}storage.setItem(STORAGE_KEY,next)}
export function timerSeconds(timer,now=Date.now()){return Math.max(0,timer.elapsed)+(timer.startedAt===null?0:Math.max(0,Math.floor((now-timer.startedAt)/1000)))}
export function dueReminders(tasks,now=new Date()){return tasks.filter(t=>!t.deletedAt&&t.status==='pending'&&t.reminderAt&&!t.remindedAt&&new Date(t.reminderAt)<=now)}
export function reorderTasks(tasks,active,over){const i=tasks.findIndex(t=>t.id===active),j=tasks.findIndex(t=>t.id===over);if(i<0||j<0||i===j)return tasks;const a=[...tasks];a.splice(j,0,a.splice(i,1)[0]);return a}

// Copy task content only. A new independent pending task never inherits recurrence,
// reminder delivery, dependencies, child relations or device-local attachments.
export function duplicateTask(task,lists,tags){
 if(!task||task.status!=='pending'||task.deletedAt)return null;
 const list=lists.find(l=>l.id===task.listId)||lists.find(l=>l.id==='inbox');if(!list)return null;
 return {...newTask(task.title+'（副本）',list.id,task.date),...resetProgress(task),notes:task.notes,time:task.time,duration:task.duration,priority:task.priority,...(task.points!==undefined?{points:task.points}:{}),sectionId:list.sections.some(s=>s.id===task.sectionId)?task.sectionId:null,tags:task.tags.filter(id=>tags.some(t=>t.id===id)),checklist:task.checklist.map(c=>({id:id(),text:c.text,done:false})),...(task.links?{links:task.links.map(l=>({...l}))}:{})};
}
export function moveTaskToList(state,tid,listId,sectionId=null){
 const list=state.lists.find(l=>l.id===listId),task=state.tasks.find(t=>t.id===tid);
 if(!list||!task||task.deletedAt||task.status!=='pending'||(sectionId!==null&&!list.sections.some(s=>s.id===sectionId)))return state;
 if(task.listId===listId&&task.sectionId===sectionId)return state;
 const next={...task,listId,sectionId};
 // A custom stage belongs to its source list, not to the task globally.
 if(task.listId!==listId)delete next.customStage;
 return {...state,tasks:state.tasks.map(t=>t.id===tid?next:t)};
}
