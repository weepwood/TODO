import {initialState,newTask} from '../../src/core/domain.js';
import {changeHabitPlan,habitWeek} from '../../src/core/habit-plan.ts';
import {changeHabitStatus,changeHabitReminder} from '../../src/core/habit-lifecycle.ts';
import {changeHabitRhythm} from '../../src/core/habit-rhythm.ts';
import {makeQueueRun,queueRunProgress,validQueueRun} from '../../src/core/focus-queue.ts';
import {pomodoroPlan,splitPomodoro} from '../../src/core/pomodoro-planner.ts';
import type {HabitRecord} from '../../src/core/habit.types.ts';
import type {QueueRun,QueueHistory} from '../../src/core/focus.types.ts';
const d=initialState(),today='2026-12-05';
const habit:HabitRecord={id:'h',name:'Read',days:[],weeklyGoal:5};
d.habits.push(habit);d.tasks.push(newTask('Synthetic'));
const planned=changeHabitPlan(habit,{planWeekdays:[1,3,5],includeInPlan:true},today);
const goal:number=habitWeek(planned,today).completed;
changeHabitStatus(d,'h',{status:'paused',today,expected:null});
changeHabitReminder(d,'h',{time:'09:00',today,expected:null});
changeHabitRhythm(d,'h',{days:[1,3,5],goal:3,today,expected:null});
const run=makeQueueRun({items:[{id:d.tasks[0].id}]},d,120,'run');
if(run){const progress=queueRunProgress(run,d);const remaining:number=progress.remaining;void remaining}
const raw:unknown={};if(validQueueRun(raw)){const parsed:QueueRun=raw;void parsed}
const plan=pomodoroPlan(d.tasks[0],d.sessions,d.focusConfig);
const seconds:number[]=plan.segments;
splitPomodoro(1200,900,'balanced');
// @ts-expect-error Habit lifecycle states are not task states.
changeHabitStatus(d,'h',{status:'completed',today});
// @ts-expect-error Habit schedule must contain numeric weekdays.
changeHabitPlan(habit,{planWeekdays:['Monday']},today);
// @ts-expect-error Queue run budgets are numeric seconds.
makeQueueRun({items:[]},d,'120','run');
// @ts-expect-error There is no alternate automatic queue stop reason.
const invalidReason:QueueHistory['reason']='crash';
// @ts-expect-error Only supported split strategies can be used.
splitPomodoro(1200,900,'random');
void [goal,seconds,invalidReason];
