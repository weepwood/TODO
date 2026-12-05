// Stable facts shared by existing task projections, not a replacement persistence schema.
export type TaskStatus = 'pending'|'completed'|'skipped';
export type TaskStage = 'todo'|'doing'|'done';
export type TaskPriority = 0|1|2|3;
export interface TaskIdentity {
 id:string;
 title:string;
 listId:string;
}
export interface TaskLifecycleFacts {
 status:TaskStatus;
 deletedAt:string|null;
 completedAt:string|null;
}
export interface TaskPointsFacts extends TaskIdentity,TaskLifecycleFacts {
 points?:number;
}
export interface TaskReminderFacts extends Pick<TaskIdentity,'id'>,Pick<TaskLifecycleFacts,'status'|'deletedAt'> {
 reminderAt:string;
 extraReminders?:readonly {at:string}[];
}
export interface TaskNotice {
 taskId?:string;
 at:string;
 reminderAt?:string;
}
