import test from 'node:test';
import assert from 'node:assert/strict';
import {newTask as legacyEntry,initialState,migrateState} from '../src/core/domain.js';
import {newTask} from '../src/core/task-record.ts';
import {scheduleSnapshot,scheduleChanges} from '../src/core/task-schedule.ts';
import {validRelativeReminders} from '../src/core/relative-reminders.ts';
import {validMonthlyRule} from '../src/core/monthly-recurrence.ts';

test('typed task factory retains compatibility entrypoint and base persistence shape',()=>{
 assert.equal(legacyEntry,newTask);
 const task=newTask('  合成任务  ','inbox','2026-12-05','synthetic');
 assert.equal(task.title,'合成任务');
 assert.deepEqual(migrateState({...initialState(),tasks:[task]}).tasks,[task]);
 const snapshot=scheduleSnapshot(task);
 assert.deepEqual(Object.keys(snapshot),['date','time','anchor','reminderAt','extraReminders','relativeReminders','repeat','monthlyRule','seriesStart','interval','weekdays','repeatUntil','repeatCount','miss','reset','deadline','duration','planMinutes']);
 assert.deepEqual(scheduleChanges(task,task,snapshot),{fields:{}});
 assert.equal(Object.hasOwn(snapshot,'monthlyRule'),true);
 assert.equal(snapshot.monthlyRule,undefined);
});
test('rule validators accept validated discriminants rather than coercible anchor objects',()=>{
 const row={id:'relative:r',anchor:'start',minutes:5,sentFor:null};
 assert.equal(validRelativeReminders([row]),true);
 for(const anchor of [['start'],{toString:()=> 'start'},null,1,'createdAt'])assert.equal(validRelativeReminders([{...row,anchor}]),false);
 assert.equal(validMonthlyRule({mode:'weekday',ordinal:2,weekday:1}),true);
 assert.equal(validMonthlyRule({mode:'weekday',ordinal:2}),false);
});
