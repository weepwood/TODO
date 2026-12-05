import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState,completeTask} from '../src/core/domain.js';
import {scheduleFollowup,cancelFollowup,sweepFollowups,pruneFollowups,validFollowups,MAX_DELIVERIES,MAX_FOLLOWUPS} from '../src/core/reminder-followups.js';
import {assertCloudCapacity} from '../src/services/sync-durability.js';
import {canRetryTaskNotice,recentRetryNotices} from '../src/core/reminder-delivery.ts';
const now=Date.parse('2027-01-15T10:00:00Z'),minute=60000;
const fixture=()=>{
 const t={...newTask('测试','inbox','2027-01-15'),reminderAt:'2027-01-15T09:00',remindedAt:new Date(now).toISOString()};
 return {...initialState(),tasks:[t],notifications:[{id:'notice',taskId:t.id,title:t.title,at:new Date(now).toISOString(),reminderAt:t.reminderAt}]};
};
const schedule=(d,continuous=false,id='schedule',minutes=5,at=now,notice='notice')=>scheduleFollowup(d,notice,{minutes,continuous,id,now:at});
test('稍后提醒一次触发，持久化恢复、原提醒及任务安排不变',()=>{
 const d=fixture(),before=JSON.stringify(d.tasks);
 const s=schedule(d),row=s.reminderFollowUps[0];
 assert.equal(row.nextAt,new Date(now+5*minute).toISOString());
 assert.equal(sweepFollowups(s,now+4*minute),s);
 const restored=migrateState(JSON.parse(JSON.stringify(s)),{allowFollowups:true});
 const fired=sweepFollowups(restored,now+5*minute);
 assert.equal(fired.notifications.length,2);assert.equal(fired.reminderFollowUps.length,0);
 assert.equal(sweepFollowups(fired,now+6*minute),fired);
 assert.equal(JSON.stringify(s.tasks),before);
 assert.equal(JSON.stringify(fired.tasks),before);
});
test('持续提醒有次数上限，长时间离线只补一次，不连发',()=>{
 let d=schedule(fixture(),true);
 d=sweepFollowups(d,now+24*60*minute);
 assert.equal(d.notifications.length,2);assert.equal(d.reminderFollowUps[0].remaining,MAX_DELIVERIES-1);
 assert.equal(d.reminderFollowUps[0].nextAt,new Date(now+24*60*minute+5*minute).toISOString());
 for(let i=1;i<MAX_DELIVERIES;i++)d=sweepFollowups(d,now+(24*60+i*5)*minute);
 assert.equal(d.notifications.length,MAX_DELIVERIES+1);assert.equal(d.reminderFollowUps.length,0);
 assert.equal(sweepFollowups(d,now+2*24*60*minute),d);
});
test('替换、过期取消请求、删除完成与重复实例隔离',()=>{
 const d=fixture(),t=d.tasks[0],a=schedule(d),b=schedule(a,true,'new');
 assert.equal(b.reminderFollowUps.length,1);
 assert.equal(cancelFollowup(b,t.id,'schedule'),b);
 assert.equal(cancelFollowup(b,t.id,'new').reminderFollowUps.length,0);
 const repeating={...b,tasks:[{...t,repeat:'daily'}]};
 const completed={...repeating,tasks:completeTask(repeating.tasks,t.id,t.date)};
 assert.equal(completed.tasks.length,2);assert.equal(pruneFollowups(completed).reminderFollowUps.length,0);
 assert.equal(sweepFollowups(completed,now+5*minute).notifications.length,1);
 assert.equal(pruneFollowups({...a,tasks:[{...t,deletedAt:'yes'}]}).reminderFollowUps.length,0);
 assert.equal(pruneFollowups({...a,tasks:[]}).reminderFollowUps.length,0);
});
test('陈旧记录、无效参数、容量以及实验同步围栏',()=>{
 const d=fixture(),s=schedule(d);
 assert.equal(schedule(d,false,'bad',0),d);
 assert.equal(schedule(d,false,'bad',1441),d);
 assert.equal(schedule(d,false,'bad',1,now,'missing'),d);
 const recent={...d,notifications:[...d.notifications,{...d.notifications[0],id:'new-notice'}]};
 assert.equal(schedule(recent),recent);
 assert.equal(validFollowups([{...s.reminderFollowUps[0],remaining:2}]),false);
 assert.equal(validFollowups([...s.reminderFollowUps,...s.reminderFollowUps]),false);
 const full={...d,reminderFollowUps:Array.from({length:MAX_FOLLOWUPS},(_,i)=>({...s.reminderFollowUps[0],id:'id'+i,taskId:'t'+i}))};
 assert.equal(schedule(full),full);
 assert.throws(()=>migrateState(s),/隔离 QA/);
 assert.throws(()=>assertCloudCapacity(s),/禁止上传/);
 assert.throws(()=>migrateState({...s,reminderFollowUps:[{...s.reminderFollowUps[0],nextAt:'bad'}]},{allowFollowups:true}),/必须有效/);
});
test('原生重试跳过已完成、删除、改期及已移除的提醒',()=>{
 const d=fixture(),t=d.tasks[0],n=d.notifications[0];
 assert.equal(canRetryTaskNotice(d.tasks,n),true);
 assert.equal(canRetryTaskNotice([{...t,status:'completed'}],n),false);
 assert.equal(canRetryTaskNotice([{...t,deletedAt:'yes'}],n),false);
 assert.equal(canRetryTaskNotice([{...t,reminderAt:'2027-01-16T09:00'}],n),false);
 assert.equal(canRetryTaskNotice([{...t,reminderAt:'',extraReminders:[{at:n.reminderAt}]}],n),true);
 assert.equal(canRetryTaskNotice([],n),false);
});

test('原生重启恢复只选近期有效的固定提醒，按任务及时间去重',()=>{
 const d=fixture(),n=d.notifications[0],t=d.tasks[0];
 const notices=[{...n,id:'old',at:new Date(now-86400001).toISOString()},{...n,id:'future',at:new Date(now+1).toISOString()},n,{...n,id:'latest'},{...n,id:'removed',reminderAt:'2027-01-12T09:00'}];
 assert.deepEqual(recentRetryNotices([t],notices,now).map(x=>x.id),['latest']);
 assert.deepEqual(recentRetryNotices([{...t,status:'completed'}],notices,now),[]);
});
