import type {WorkspaceBase} from '../workspace.types.ts';
import type {TaskRecord} from '../task-record.ts';

export type DataClass='metadata'|'business'|'history'|'configuration'|'runtime';
export type SyncScope='workspace'|'device'|'review';
export interface AssetPolicy {class:DataClass;scope:SyncScope;target:string}
const business=(target:string):AssetPolicy=>({class:'business',scope:'workspace',target});
const history=(target:string):AssetPolicy=>({class:'history',scope:'workspace',target});
const config=(target:string):AssetPolicy=>({class:'configuration',scope:'workspace',target});
const review=(target:string):AssetPolicy=>({class:'runtime',scope:'review',target});
type LegacyRootExtension='pointsProgram'|'preferenceProfile'|'smartLists';
/** Inventory of known V2 root fields; target is planning metadata, not a migration. */
export const workspaceAssets={
 version:{class:'metadata',scope:'workspace',target:'schema version'},
 theme:{class:'configuration',scope:'review',target:'account/platform preference'},
 folders:business('folders'),lists:business('lists / sections'),tags:business('tags'),
 tasks:business('tasks / relations / schedules'),templates:business('templates'),
 habits:business('habits / check-ins'),sessions:history('focus sessions'),
 timer:review('active timer ownership'),notifications:review('notification inbox / delivery state'),
 calendarEvents:business('calendar events'),focusConfig:config('focus preferences'),
 reminderFollowUps:review('reminder follow-ups (isolated QA)'),
 importRuns:history('import receipts'),workflowRuns:history('workflow runs'),
 queueHistory:history('focus queue history'),pointsProgram:business('points ledger / goals'),
 preferenceProfile:config('portable preferences'),smartLists:config('smart lists'),
} as const satisfies Record<keyof WorkspaceBase|LegacyRootExtension,AssetPolicy>;

type TaskFieldKind='identity'|'content'|'catalog'|'lifecycle'|'civil-date'|'wall-time'|'instant'|'civil-deadline'|'recurrence'|'relation'|'reminder'|'planning'|'extension'|'history';
/** Every typed TaskRecord property is accounted for; existing wire encodings are unchanged. */
export const taskFieldKinds={
 id:'identity',title:'content',notes:'content',listId:'catalog',sectionId:'catalog',tags:'relation',
 status:'lifecycle',stage:'lifecycle',priority:'content',deletedAt:'instant',completedAt:'instant',createdAt:'instant',
 date:'civil-date',time:'wall-time',duration:'planning',deadline:'civil-deadline',reminderAt:'wall-time',remindedAt:'instant',
 extraReminders:'reminder',relativeReminders:'reminder',anchor:'recurrence',repeat:'recurrence',monthlyRule:'recurrence',
 seriesId:'recurrence',previousId:'recurrence',seriesStart:'civil-date',occurrenceIndex:'recurrence',
 repeatUntil:'civil-date',repeatCount:'recurrence',interval:'recurrence',weekdays:'recurrence',miss:'recurrence',
 reset:'wall-time',seriesHold:'recurrence',planMinutes:'planning',planLocked:'planning',planSegments:'planning',
 dependsOn:'relation',parentId:'relation',checklist:'content',points:'extension',manualProgress:'extension',
 taskPeriod:'planning',customValues:'extension',customStage:'extension',links:'extension',activity:'history',
} as const satisfies Record<keyof TaskRecord,TaskFieldKind>;
