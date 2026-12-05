import type {HabitRecord,HabitQuantity} from '../habit.types.ts';
import type {TaskList,FocusSessionBase,TimerBase,CalendarEventBase} from '../workspace.types.ts';
type Disposition='retain-record'|'candidate-child-records'|'device-policy-review';
/** Candidate decomposition only: fields remain in original row payloads in phase 04. */
export const nestedAssets={
 habit:{id:'retain-record',name:'retain-record',days:'candidate-child-records',weeklyGoal:'retain-record',planWeekdays:'retain-record',includeInPlan:'retain-record',planVersions:'candidate-child-records',lifecycle:'candidate-child-records',habitReminder:'device-policy-review',rhythm:'candidate-child-records',quantity:'candidate-child-records'} satisfies Record<keyof HabitRecord,Disposition>,
 habitQuantity:{target:'retain-record',step:'retain-record',unit:'retain-record',startedOn:'retain-record',records:'candidate-child-records',targetVersions:'candidate-child-records'} satisfies Record<keyof HabitQuantity,Disposition>,
 list:{id:'retain-record',name:'retain-record',color:'retain-record',folderId:'retain-record',sections:'candidate-child-records',icon:'retain-record',customFields:'candidate-child-records',statusConfig:'retain-record'} satisfies Record<keyof TaskList,Disposition>,
 session:{id:'retain-record',taskId:'retain-record',startedAt:'retain-record',seconds:'retain-record',mode:'retain-record',queueRunId:'retain-record'} satisfies Record<keyof FocusSessionBase,Disposition>,
 timer:{mode:'device-policy-review',target:'device-policy-review',elapsed:'device-policy-review',startedAt:'device-policy-review',createdAt:'device-policy-review',taskId:'device-policy-review',queueRun:'device-policy-review'} satisfies Record<keyof TimerBase,Disposition>,
 calendarEvent:{id:'retain-record',title:'retain-record',start:'retain-record',end:'retain-record',allDay:'retain-record'} satisfies Record<keyof CalendarEventBase,Disposition>,
} as const;
