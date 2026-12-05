export const ACTIVITY_SOURCES=['manual','bulk','automation','system','undo','redo','device','legacy'] as const;
export const ACTIVITY_CATEGORIES=['lifecycle','property','schedule','content','relation','focus'] as const;
export type ActivitySource=typeof ACTIVITY_SOURCES[number];
export type ActivityCategory=typeof ACTIVITY_CATEGORIES[number];
export interface ActivityChange {field:string;label:string;before:string;after:string}
export interface ActivityMeta {id:string;at:string;source?:ActivitySource;session?:string}
export interface TaskActivity {
 id:string;taskId?:string;operation:string;session:string;at:string;
 source:ActivitySource;kind:string;label:string;category:ActivityCategory;
 changes:ActivityChange[];
}
