export type CustomFieldType='text'|'number'|'select'|'multi'|'date'|'boolean'|'url';
export type FieldValueMap={text:string;number:number;select:string;multi:string[];date:string;boolean:boolean;url:string};
export type CustomFieldValue=FieldValueMap[CustomFieldType];
export interface FieldDefinition {
 id:string;
 name:string;
 type:CustomFieldType;
 options:string[];
 archived:boolean;
}
export type CustomValueRecord={
 [K in CustomFieldType]:{listId:string;fieldId:string;name:string;type:K;value:FieldValueMap[K]}
}[CustomFieldType];
export type PendingStage='todo'|'doing';
export interface CustomStatusRow {id:string;name:string;stage:PendingStage;color:string}
export interface StatusConfig {rows:CustomStatusRow[];defaultId:string|null}
export interface CustomStageBinding {listId:string;id:string}
export interface TaskLink {name:string;url:string}
