import {newTask} from '../../src/core/task-record.ts';
import {newTask as compatibilityFactory} from '../../src/core/domain.js';
import {scheduleSnapshot,scheduleChanges} from '../../src/core/task-schedule.ts';
import {planBlockSnapshot,changePlanBlock} from '../../src/core/plan-block.ts';
import {seriesControl,previewSeriesBatch} from '../../src/core/series-control.ts';
import {elapsedWindow} from '../../src/core/time-intervals.ts';
import {validMonthlyRule} from '../../src/core/monthly-recurrence.ts';
import type {MonthlyRule,RelativeReminder} from '../../src/core/task-scheduling.types.ts';

const task=newTask('Synthetic','inbox','2026-12-05','test');
const compatibilityTask=compatibilityFactory('Synthetic','inbox','2026-12-05','test');
const draft={...scheduleSnapshot(task),repeat:'weekly' as const};
const changed=scheduleChanges(task,task,draft);
if(changed.fields){const nextRepeat=changed.fields.repeat;void nextRepeat}
const snap=planBlockSnapshot(task);
const workspace={tasks:[task],scope:'synthetic'};
const updated=changePlanBlock(workspace,snap,{planMinutes:45});
const scope:string=updated.scope;
const rule:MonthlyRule={mode:'weekday',ordinal:2,weekday:1};
const reminder:RelativeReminder={id:'relative:1',anchor:'deadline',minutes:5,sentFor:null};
const unknownRule:unknown=rule;
if(validMonthlyRule(unknownRule)&&unknownRule.mode==='weekday'){const day:number=unknownRule.weekday;void day}
seriesControl([task],task.id,'pause');
previewSeriesBatch([task],[task.id],'resume');
elapsedWindow([[0,1000]],'2026-12-05','08:00','09:00');
// @ts-expect-error Persisted task identities must be strings.
newTask('Synthetic','inbox','2026-12-05',123);
// @ts-expect-error The JS compatibility export must retain the factory signature.
compatibilityFactory('Synthetic','inbox','2026-12-05',123);
// @ts-expect-error Unknown recurrence rule.
scheduleChanges(task,task,{...draft,repeat:'hourly'});
// @ts-expect-error A weekday rule needs a weekday.
const incomplete:MonthlyRule={mode:'weekday',ordinal:1};
// @ts-expect-error Reminders are anchored to known business time fields.
const invalid:RelativeReminder={...reminder,anchor:'createdAt'};
// @ts-expect-error Batch ending is deliberately unavailable.
previewSeriesBatch([task],[task.id],'end');
// @ts-expect-error A plan length must be numeric.
changePlanBlock(workspace,snap,{planMinutes:'45'});
// @ts-expect-error Interval endpoints must come in pairs.
elapsedWindow([[0]],'2026-12-05','08:00','09:00');
void [scope,incomplete,invalid,compatibilityTask];
