import test from 'node:test';
import assert from 'node:assert/strict';
import {newTask,initialState,migrateState,completeTask,dueReminderEvents,markReminderEvents} from '../src/core/domain.js';
import {relativeReminderAt,validRelativeReminders} from '../src/core/relative-reminders.js';
import {assertCloudCapacity} from '../src/services/sync-durability.js';
import {scheduleSnapshot,scheduleChanges} from '../src/core/task-schedule.js';
const rule=(anchor,minutes=0,id='relative:test')=>({id,anchor,minutes,sentFor:null});
const task=()=>({...newTask('测试','inbox','2027-01-15'),time:'00:05',duration:60,planMinutes:90,deadline:'2027-01-17',reminderAt:'2027-01-14T08:00'});
test('开始、主时间块结束、全天截止、跨日提前及缺少基准',()=>{
 const t=task();
 assert.equal(relativeReminderAt(t,rule('start',15)),'2027-01-14T23:50');
 assert.equal(relativeReminderAt(t,rule('end')),'2027-01-15T01:35');
 assert.equal(relativeReminderAt({...t,planMinutes:null},rule('end')),'2027-01-15T01:05');
 assert.equal(relativeReminderAt(t,rule('deadline',10)),'2027-01-17T23:49');
 assert.equal(relativeReminderAt({...t,deadline:'2027-01-17T09:00'},rule('deadline',30)),'2027-01-17T08:30');
 assert.equal(relativeReminderAt({...t,time:''},rule('start')),'');
 assert.equal(relativeReminderAt({...t,deadline:''},rule('deadline')),'');
 assert.equal(relativeReminderAt(t,rule('start',-1)),'');
 assert.equal(relativeReminderAt({...t,date:'2027-02-30'},rule('start')),'');
});
test('计划改期、占位调整和截止修改均动态计算，独立提醒保持原值',()=>{
 const t={...task(),relativeReminders:[rule('start'),rule('end',0,'relative:end'),rule('deadline',0,'relative:deadline')]};
 const next={...t,date:'2027-02-15',time:'23:45',planMinutes:60,deadline:'2027-02-20T10:00'};
 assert.deepEqual(next.relativeReminders.map(r=>relativeReminderAt(next,r)),['2027-02-15T23:45','2027-02-16T00:45','2027-02-20T10:00']);
 assert.equal(next.reminderAt,t.reminderAt);
});
test('送达回执按规则与计算时间匹配，重复扫描不再提醒，改期可再次提醒',()=>{
 const t={...task(),relativeReminders:[rule('start')],reminderAt:'',extraReminders:[{id:'relative:test',at:'2027-01-14T08:00',sentAt:null}]};
 const now=new Date('2027-01-15T01:00'),events=dueReminderEvents([t],now);
 assert.equal(events.length,2);
 const marked=markReminderEvents([t],events.filter(e=>e.relative),now.toISOString())[0];
 assert.equal(marked.relativeReminders[0].sentFor,'2027-01-15T00:05');
 assert.equal(marked.extraReminders[0].sentAt,null);
 assert.equal(dueReminderEvents([marked],now).length,1);
 const shifted={...marked,date:'2027-01-16'};
 assert.equal(markReminderEvents([shifted],events.filter(e=>e.relative),now.toISOString())[0].relativeReminders[0].sentFor,'2027-01-15T00:05');
 assert.equal(dueReminderEvents([shifted],new Date('2027-01-16T01:00')).filter(e=>e.relative).length,1);
 assert.deepEqual(dueReminderEvents([{...t,status:'completed'}],now),[]);
});
test('重复生成重置相对回执，截止按既有规则偏移，独立提醒沿用原有继承',()=>{
 const t={...task(),repeat:'daily',relativeReminders:[{...rule('deadline'),sentFor:'2027-01-17T23:59'}]};
 const next=completeTask([t],t.id,t.date)[1];
 assert.equal(next.date,'2027-01-16');assert.equal(next.deadline,'2027-01-18');
 assert.equal(next.relativeReminders[0].sentFor,null);assert.equal(relativeReminderAt(next,next.relativeReminders[0]),'2027-01-18T23:59');
 assert.equal(next.reminderAt,'2027-01-15T08:00');
});
test('默认构建与云端禁止实验数据，草稿校验和旧值保护',()=>{
 const t={...task(),relativeReminders:[rule('start')]},state={...initialState(),tasks:[t]};
 assert.throws(()=>migrateState(state),/相对提醒实验/);assert.throws(()=>assertCloudCapacity(state),/相对提醒实验/);
 assert.deepEqual(migrateState(state,{allowRelativeReminders:true}).tasks[0].relativeReminders,t.relativeReminders);
 assert.throws(()=>migrateState({...state,tasks:[{...t,relativeReminders:[rule('invalid')]}]},{allowRelativeReminders:true}),/相对提醒规则无效/);
 assert.throws(()=>assertCloudCapacity({...initialState(),templates:[{id:'a',name:'测试',task:t}]}),/相对提醒实验/);
 assert.equal(validRelativeReminders([rule('start'),rule('end')]),false);
 assert.ok(scheduleChanges(t,{...t,deadline:'2027-02-01'},scheduleSnapshot(t)).error);
 assert.ok(scheduleChanges(t,t,{...scheduleSnapshot(t),relativeReminders:[rule('start',-1)]}).error);
 assert.equal(validRelativeReminders([{...rule('start'),sentFor:'2027-02-30T01:00'}]),false);
});
