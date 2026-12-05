export type HabitStatus='active'|'paused'|'archived';
export interface HabitLifecycleRow {from:string;status:HabitStatus}
export interface HabitReminder {time:string;sentOn:string|null}
export interface HabitRhythm {from:string;days:number[];goal:number}
export interface HabitPlanVersion {from:string;days:number[];enabled:boolean}
export interface HabitQuantityLog {id:string;date:string;amount:number;sourceSessionId?:string}
export interface HabitQuantity {target:number;step:number;unit:string;startedOn:string;records:HabitQuantityLog[];targetVersions?:{from:string;target:number}[]}
export interface HabitRecord {
 id:string;name:string;days:string[];weeklyGoal?:number;
 planWeekdays?:number[];includeInPlan?:boolean;planVersions?:HabitPlanVersion[];
 lifecycle?:HabitLifecycleRow[];habitReminder?:HabitReminder;rhythm?:HabitRhythm[];
 quantity?:HabitQuantity;
}
