import type {TaskRecord} from './task-record.ts';
export const RULE_CONDITIONS=['capacity-tight','due-today','due-overdue','due-next7','overdue','unscheduled','today','any','high','unblocked','doing','todo'] as const;
export const RULE_ACTIONS=['today','tomorrow','high','low','clear-date','doing','todo','closeout'] as const;
export const RULE_TRIGGERS=['daily','created','completed','changed','time','manual'] as const;
export const RULE_FIELDS=['date','anchor','priority','stage'] as const;
export type RuleCondition=typeof RULE_CONDITIONS[number];
export type RuleAction=typeof RULE_ACTIONS[number];
export type RuleTrigger=typeof RULE_TRIGGERS[number];
export type RuleField=typeof RULE_FIELDS[number];
export type WorkflowRule={
 id:string;name:string;list:string;condition:RuleCondition;action:RuleAction;
 enabled:boolean;extra?:RuleCondition;match?:'all'|'any';tag?:string;
}&({trigger:'time';at:string}|{trigger?:Exclude<RuleTrigger,'time'>;at?:unknown});
export type RulePatch=Partial<Pick<TaskRecord,RuleField>>;
export interface RulePreview {id:string;title:string;date:string;priority:TaskRecord['priority'];listId:string;patch:RulePatch;rules:string[]}
export interface RuleDiagnostic {id:string;taskId:string;title:string;reason:string}
export interface RunMeta {id:string;at:string;trigger:'event'|'scheduled'|'manual'}
export interface WorkflowRun extends RunMeta {changes:{id:string;title:string;before:RulePatch;after:RulePatch}[];undone?:boolean}
export interface RuleState {rules:WorkflowRule[];auto:boolean;lastRun:string;receipts?:Record<string,string>;snapshot:'none'|'day'|'week'|'month';snapshotAt:string}
