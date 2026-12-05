export const PLAN_STRATEGIES=['merge','strict','balanced'] as const;
export type PlanStrategy=typeof PLAN_STRATEGIES[number];
export interface PlanningConfig {smartPlan:boolean;deductFocus:boolean;planStrategy:PlanStrategy;planAutoContinue:boolean}
export interface FocusQueueItem {id:string;skipped?:boolean}
export interface FocusQueue {date:string;items:FocusQueueItem[]}
export interface QueueRunItem {id:string;baseline:number;target:number}
export interface QueueRun {id:string;goal:number;items:QueueRunItem[];startedAt?:string}
export type QueueEndReason='goal'|'exhausted'|'manual'|'discard'|'sleep';
export interface QueueHistory {id:string;startedAt:string;endedAt:string;goal:number;actual:number;tasks:number;reason:QueueEndReason}
export interface QueueRunProgress {actual:number;remaining:number;next:(QueueRunItem&{actual:number;remaining:number})|null}
export interface PomodoroPlan {enabled:boolean;budget:number;actual:number;remaining:number;segments:number[];standard:number;unplanned:number;next:number;achieved:boolean}
