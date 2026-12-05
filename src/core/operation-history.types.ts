import type {TaskRecord} from './task-record.ts';
import type {WorkspaceBase} from './workspace.types.ts';

export const SCHEDULE_FIELDS=['date','time','anchor','duration','deadline','planMinutes','planSegments'] as const;
export const CLASSIFICATION_FIELDS=['listId','sectionId','tags'] as const;
export const LIFECYCLE_FIELDS=['status','stage','completedAt'] as const;
export const HISTORY_FIELDS=['title','priority',...SCHEDULE_FIELDS,...CLASSIFICATION_FIELDS,'deletedAt',...LIFECYCLE_FIELDS] as const satisfies readonly (keyof TaskRecord)[];
export type HistoryField=typeof HISTORY_FIELDS[number];
export type FieldEvidence={present:false}|{present:true;value:unknown};
export interface FieldChange {before:FieldEvidence;after:FieldEvidence}
export type FieldChanges=Partial<Record<HistoryField,FieldChange>>;
export interface HistoryRow {
 id:string;created?:boolean;removed?:boolean;afterHash?:string;fields?:FieldChanges;
 protected?:string[];unattributed?:boolean;activityUncertain?:boolean;activityEvidence?:string[];
 lifecycle?:{afterHash:string;fields:Record<typeof LIFECYCLE_FIELDS[number],FieldChange>};
}
export interface HistoryBody {rows:HistoryRow[];protectedWorkspace?:string[];gap?:boolean}
export interface HistoryEntry {version:number;source:string;requestId?:string|null;groupId?:string|null;gap?:boolean;body?:HistoryBody|null}
export interface HistoryJournal {intact:boolean;head:number;entries:HistoryEntry[];workspaceFingerprint?:string|null}
export interface HistorySelection {id:string;fields?:HistoryField[]}
export type HistorySelector=
 |{version:number;afterVersion?:never;groupId?:never}
 |{version?:never;afterVersion:number;groupId?:never}
 |{version?:never;afterVersion?:never;groupId:string};
export type HistoryPreviewRequest={op:'history-preview';selection?:HistorySelection[]}&HistorySelector;
export type HistoryRequest={op:'history-list';limit?:number}|{op:'history-show';version:number}|HistoryPreviewRequest|{op:'history-apply';previewId:string;confirm:true};
export interface HistoryComparison {field:string;before:FieldEvidence;after:FieldEvidence;current:FieldEvidence}
export interface HistoryConflict {id:string|null;version:number;reason:string;fields:readonly string[];comparison?:HistoryComparison[]}
export interface HistoryPreviewRow {id:string;title:string;fields:FieldChanges}
export interface HistoryPreview {next:WorkspaceBase;rows:HistoryPreviewRow[];conflicts:HistoryConflict[];versions:number[];head:number;pointsImpact:{before:number;after:number}|null}
export interface HistoryPreviewReceipt {
 preview_id:string;request:HistoryPreviewRequest;generatedAt:string;workspaceVersion:string;
 rows:HistoryPreviewRow[];conflicts:HistoryConflict[];versions:number[];head:number;
 pointsImpact:HistoryPreview['pointsImpact'];proposal:string;
}
export interface HistoryReference {id:string;kind:string;status:string;result?:HistoryPreviewReceipt}
