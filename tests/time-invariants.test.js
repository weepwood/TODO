import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {initialState,newTask,migrateState,completeTask,markReminderEvents,dueReminderEvents} from '../src/core/domain.js';
import {startQueueRun} from '../src/core/focus-engine.js';
import {makeQueueRun} from '../src/core/focus-queue.ts';
const task=(date,fields={})=>({...newTask('边界任务','inbox',date,'a'),...fields});
test('重复实例提醒偏移到支持范围之外时不得产生无法加载的快照',()=>{
 const t=task('9998-12-30',{repeat:'daily',reminderAt:'9998-12-31T09:00',extraReminders:[{id:'r',at:'9998-12-31T10:00',sentAt:null},{id:'valid',at:'9998-12-30T12:00',sentAt:null}]});
 const tasks=completeTask([t],t.id,t.date),next=tasks[1];
 assert.equal(next.date,'9998-12-31');assert.equal(next.reminderAt,'');assert.deepEqual(next.extraReminders.map(r=>r.at),['9998-12-31T12:00']);
 const state={...initialState(),tasks};assert.deepEqual(migrateState(JSON.parse(JSON.stringify(state))),JSON.parse(JSON.stringify(state)));
});
test('队列启动拒绝Date无法表示的时间及终点溢出',()=>{
 const s={...initialState(),tasks:[task('2026-12-04',{duration:2})]},run=makeQueueRun({items:[{id:'a'}]},s,120,'run');
 assert.equal(startQueueRun(s,run,8640000000000001),s);
 assert.equal(startQueueRun(s,run,8640000000000000-1000),s);
});
test('提醒扫描的旧回执不能标记改期、删除或已经送达的提醒',()=>{
 const original=task('2026-12-04',{reminderAt:'2026-12-04T08:00',extraReminders:[{id:'r',at:'2026-12-04T08:30',sentAt:null}]});
 const events=dueReminderEvents([original],new Date('2026-12-04T09:00'));
 const changed=[{...original,reminderAt:'2026-12-05T08:00',extraReminders:[{id:'r',at:'2026-12-05T08:30',sentAt:null}]}];
 assert.equal(markReminderEvents(changed,events,'2026-12-04T09:00:00Z'),changed);
 const deleted=[{...original,deletedAt:'2026-12-04T09:00:00Z'}];assert.equal(markReminderEvents(deleted,events,'2026-12-04T09:00:00Z'),deleted);
 const marked=markReminderEvents([original],events,'2026-12-04T09:00:00Z');
 assert.equal(markReminderEvents(marked,events,'2026-12-04T10:00:00Z'),marked);
});
test('日历日期计算独立于本地时区历史跳日，墙钟仍拒绝不存在的时刻',()=>{
 const script=`
 import assert from 'node:assert/strict';
 import {shiftDay,validDate,nextDate,nextOccurrence,newTask,civilWeekday} from './src/core/domain.js';
 import {monthDays} from './src/core/calendar-projection.js';
 import {habitPlanned,habitWeek} from './src/core/habit-plan.ts';
 import {heatmapCells} from './src/core/workspace-visual.js';
 import {goalProgress} from './src/core/points-program.js';
 import {uniqueWallInstant} from './src/core/wall-time.ts';
 assert.equal(shiftDay('2011-12-29',1),'2011-12-30');
 assert.equal(shiftDay('2011-12-31',-1),'2011-12-30');
 assert.equal(validDate('2011-12-30'),true);
 assert.equal(nextDate('2011-11-30','monthly',30),'2011-12-30');
 assert.equal(nextOccurrence({...newTask('x','inbox','2011-12-29'),repeat:'weekdays',weekdays:[5]},'2011-12-29'),'2011-12-30');
 assert.equal(shiftDay('2028-02-28',1),'2028-02-29');
 assert.equal(shiftDay('2100-02-28',1),'2100-03-01');
 assert.equal(validDate('2100-02-29'),false);
 assert.equal(civilWeekday('2011-12-30'),5);
 const dates=monthDays(2011,12).filter(Boolean);assert.equal(dates.length,31);assert.equal(dates[29],'2011-12-30');
 const habit={days:['2011-12-30'],planWeekdays:[5]};assert.equal(habitPlanned(habit,'2011-12-30'),true);assert.equal(habitWeek(habit,'2011-12-30').completed,1);
 assert.equal(heatmapCells('2011-12-30',{},1)[0].row,6);
 assert.equal(goalProgress([],'2011-12-30',{daily:1,weekly:1,monthly:1})[1].since,'2011-12-26');
 if(process.env.TZ==='Pacific/Apia')assert.equal(uniqueWallInstant('2011-12-30','12:00'),null);
 if(process.env.TZ==='America/New_York'){assert.equal(uniqueWallInstant('2026-03-08','02:30'),null);assert.equal(uniqueWallInstant('2026-11-01','01:30'),null)}
 if(process.env.TZ==='Australia/Lord_Howe'){assert.equal(uniqueWallInstant('2026-10-04','02:15'),null);assert.equal(uniqueWallInstant('2026-04-05','01:45'),null)}
 // Independent Gregorian month-length formula, with deterministic sample.
 let seed=427;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n};
 for(let i=0;i<1000;i++){
  const y=1901+rand(8096),m=1+rand(12),len=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
  const label=(year,month,day)=>[year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');
  const last=label(y,m,len),next=label(m===12?y+1:y,m===12?1:m+1,1);
  assert.equal(shiftDay(last,1),next);assert.equal(shiftDay(next,-1),last);
  const delta=rand(731)-365;assert.equal(shiftDay(shiftDay(last,delta),-delta),last);
  assert.equal(civilWeekday(shiftDay(last,1)),(civilWeekday(last)+1)%7);
 }

 `;
 for(const tz of ['UTC','Asia/Tokyo','America/New_York','Australia/Lord_Howe','Pacific/Apia','Asia/Kathmandu']){
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:process.cwd(),env:{...process.env,TZ:tz},encoding:'utf8'});
  assert.equal(result.status,0,tz+'\n'+result.stderr);
 }
});
