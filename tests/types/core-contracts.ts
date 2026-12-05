import {wallInstant,validInstant} from '../../src/core/wall-time.ts';
import {validPoints,summarizePoints} from '../../src/core/points.ts';
import {orderSidebarItems} from '../../src/core/sidebar-order.ts';
import {recentRetryNotices} from '../../src/core/reminder-delivery.ts';
import type {TaskPointsFacts,TaskReminderFacts,TaskStatus,TaskPriority} from '../../src/core/task-facts.types.ts';
const pointsTask:TaskPointsFacts={id:'t',title:'Synthetic',listId:'inbox',status:'completed',deletedAt:null,completedAt:'2026-12-05T00:00:00Z',points:2};
const report=summarizePoints([pointsTask],{since:'2026-12-01',today:'2026-12-05'});
const net:number=report.period.net;
const item=orderSidebarItems([{id:'a',label:'A'}])[0];
const label:string=item.label;
const task:TaskReminderFacts={id:'t',status:'pending',deletedAt:null,reminderAt:'2026-12-05T12:00'};
const notices=recentRetryNotices([task],[{taskId:'t',at:'2026-12-05T12:00',source:'local'}]);
const source:string=notices[0].source;
recentRetryNotices([task],[{habitId:'habit',at:'2026-12-05T12:00'}]);
const raw:unknown='not a number';
if(validInstant(raw)){const instant:number=raw;void instant}
if(validPoints(raw)){const points:number=raw;void points}
const local:number|null=wallInstant('2026-12-05','12:00');
// @ts-expect-error Invalid persisted lifecycle state.
const invalidStatus:TaskStatus='done';
// @ts-expect-error Priorities are limited to the persisted four-value contract.
const invalidPriority:TaskPriority=4;
// @ts-expect-error Points reports need task identity, completion and list data.
summarizePoints([{status:'completed'}],{since:'2026-12-01',today:'2026-12-05'});
// @ts-expect-error Ordering requires a string identity.
orderSidebarItems([{id:123}]);
// @ts-expect-error A wall-clock conversion can fail.
const unsafeInstant:number=wallInstant('bad','bad');
void [net,label,source,local,invalidStatus,invalidPriority,unsafeInstant];
