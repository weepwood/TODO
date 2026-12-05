import type {PlanStrategy,QueueRun,QueueHistory} from './focus.types.ts';
import type {HabitRecord} from './habit.types.ts';
import type {WorkflowRun} from './workflow.types.ts';
import type {TaskRecord} from './task-record.ts';
import type {FieldDefinition,StatusConfig} from './task-extensions.types.ts';

export interface NamedEntity {id:string;name:string}
export interface TaskList extends NamedEntity {
 color?:string;
 folderId:string|null;
 sections:NamedEntity[];
 icon?:string;
 customFields?:FieldDefinition[];
 statusConfig?:StatusConfig;
}
export interface TaskTag extends NamedEntity {color?:string}
export interface TaskFolder extends NamedEntity {color?:string}
export interface TaskCollection {tasks:TaskRecord[]}
export interface WorkspaceCatalog {
 lists:TaskList[];
 folders:TaskFolder[];
 tags:TaskTag[];
}
// Imported legacy templates only guarantee content fields; they are not tasks.
export interface TemplateContent {
 title:string;
 notes:string;
 checklist:{text:string}[];
 duration?:number;
 time?:string;
 priority?:number;
 points?:number;
 tags?:string[];
 manualProgress?:number;
}
export interface TaskTemplate extends NamedEntity {task:TemplateContent}
export interface TemplateWorkspace extends TaskCollection,WorkspaceCatalog {templates:TaskTemplate[]}

// Only the base collections are typed here. Optional persisted extensions and
// the untrusted import boundary still need their own runtime validators.
export interface ReminderFollowup {id:string;taskId:string;nextAt:string;interval:number;remaining:number}
export interface ImportReceipt {id:string;at:string;undone?:true;entries:{id:string;signature:string}[]}
export interface WorkspaceBase extends TemplateWorkspace {
 version:2;
 theme:'system'|'light'|'dark';
 habits:HabitBase[];
 sessions:FocusSessionBase[];
 timer:TimerBase|null;
 notifications:NoticeBase[];
 calendarEvents:CalendarEventBase[];
 focusConfig:FocusConfigBase;
 reminderFollowUps?:ReminderFollowup[];
 importRuns?:ImportReceipt[];
 workflowRuns?:WorkflowRun[];
 queueHistory?:QueueHistory[];
}
export type HabitBase=HabitRecord;
export interface FocusSessionBase {
 id:string;
 taskId?:string|null;
 startedAt:string;
 seconds:number;
 mode?:'focus'|'stopwatch'|'break';
 queueRunId?:string;
}
export interface TimerBase {
 mode:'focus'|'stopwatch'|'break';
 target:number;
 elapsed:number;
 startedAt:number|null;
 createdAt:string;
 taskId?:string|null;
 queueRun?:QueueRun;
}
export interface NoticeBase {id:string;title:string;at?:string;taskId?:string;habitId?:string;reminderAt?:string}
export interface CalendarEventBase {id:string;title:string;start:string;end?:string;allDay?:boolean}
export interface FocusConfigBase {
 focus:number;break:number;longBreak:number;cycles:number;
 autoContinue:boolean;ignoreShortSessions:boolean;smartPlan:boolean;
 deductFocus:boolean;planStrategy:PlanStrategy;planAutoContinue:boolean;
}
