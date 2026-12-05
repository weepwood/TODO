import type {TaskActivity} from './task-activity.types.ts';
import type {ScheduledTask,TaskPeriod} from './task-scheduling.types.ts';
import type {CustomValueRecord,CustomStageBinding,TaskLink} from './task-extensions.types.ts';
import type {TaskStage,TaskPriority} from './task-facts.types.ts';

// The factory contract is the persisted base record. Feature-specific legacy
// extensions are migrated separately; imported JSON still needs migrateState.
export interface TaskRecord extends ScheduledTask {
 notes:string;
 sectionId:string|null;
 tags:string[];
 remindedAt:string|null;
 priority:TaskPriority;
 stage:TaskStage;
 checklist:{id:string;text:string;done:boolean}[];
 parentId:string|null;
 points?:number;
 manualProgress?:number;
 taskPeriod?:TaskPeriod;
 customValues?:CustomValueRecord[];
 customStage?:CustomStageBinding;
 links?:TaskLink[];
 activity?:TaskActivity[];
}
export const id=():string=>globalThis.crypto.randomUUID();
export function newTask(title:string,listId='inbox',date='',taskId:string=id()):TaskRecord{return {id:taskId,title:title.trim(),notes:'',listId,sectionId:null,tags:[],date,time:'',duration:30,reminderAt:'',remindedAt:null,priority:0,stage:'todo',repeat:'none',interval:1,miss:'keep',reset:'00:00',anchor:date?Number(date.slice(-2)):null,seriesId:null,previousId:null,checklist:[],status:'pending',deletedAt:null,createdAt:new Date().toISOString(),completedAt:null,weekdays:[],seriesStart:date||'',occurrenceIndex:1,repeatUntil:'',repeatCount:0,extraReminders:[],parentId:null,dependsOn:[]}}
