import type {TaskIdentity,TaskLifecycleFacts,TaskStatus} from './task-facts.types.ts';

export type RepeatKind='none'|'daily'|'weekly'|'monthly'|'completion'|'workdays'|'weekdays'|'monthly-rule';
export type MissPolicy='keep'|'skip';
export type MonthlyRule =
 | {mode:'last-day';ordinal:number}
 | {mode:'weekday';ordinal:number;weekday:number};
export interface SeriesHold {count:number;miss:MissPolicy}
export interface PlanSegment {id:string;date:string;time:string;minutes:number}
export type RelativeAnchor='start'|'end'|'deadline';
export interface RelativeReminder {id:string;anchor:RelativeAnchor;minutes:number;sentFor:string|null}
export interface ExtraReminder {id:string;at:string;sentAt:string|null}
export interface TaskPeriod {start:string;end:string}
export interface PlanTiming {
 date:string;
 time:string;
 duration:number;
 planMinutes?:number|null;
 planLocked?:boolean;
 planSegments?:PlanSegment[];
}
export interface PlanTask extends PlanTiming,Pick<TaskIdentity,'id'> {
 status:TaskStatus;
 deletedAt:string|null;
 anchor?:number|null;
 ownerId?:string;
 segmentId?:string;
}
export interface RecurrenceFacts {
 repeat:RepeatKind;
 monthlyRule?:MonthlyRule|null;
 seriesId:string|null;
 previousId:string|null;
 seriesStart:string;
 occurrenceIndex:number;
 repeatUntil:string;
 repeatCount:number;
 interval:number;
 weekdays:number[];
 miss:MissPolicy;
 reset:string;
 seriesHold?:SeriesHold|null;
}
export interface SchedulingFields extends PlanTiming,Pick<RecurrenceFacts,'repeat'|'monthlyRule'|'seriesStart'|'interval'|'weekdays'|'repeatUntil'|'repeatCount'|'miss'|'reset'> {
 anchor:number|null;
 reminderAt:string;
 extraReminders:ExtraReminder[];
 relativeReminders?:RelativeReminder[];
 deadline?:string;
}
export interface ScheduledTask extends SchedulingFields,TaskIdentity,TaskLifecycleFacts,RecurrenceFacts {
 createdAt:string;
 dependsOn:string[];
}
export interface ProgressFacts {
 status:TaskStatus;
 manualProgress?:number;
 checklist?:readonly {done:boolean}[];
}
export interface ProgressTask extends ProgressFacts,Pick<TaskIdentity,'id'> {
 deletedAt:string|null;
}
export interface PeriodTask extends Pick<TaskIdentity,'id'|'title'>,Pick<TaskLifecycleFacts,'status'|'deletedAt'> {
 date:string;
 taskPeriod?:TaskPeriod;
}
