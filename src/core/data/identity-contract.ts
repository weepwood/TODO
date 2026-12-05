// Candidate protocol types. They do not change V2 storage or authorize writes.
declare const brand:unique symbol;
type Branded<T,Kind extends string>=T&{readonly [brand]:Kind};
export type EntityId=Branded<string,'entity'>;
export type WorkspaceId=Branded<string,'workspace'>;
export type DeviceId=Branded<string,'device'>;
export type OperationId=Branded<string,'operation'>;
export type EntityRevision=Branded<string,'entity-revision'>;
export type SyncCursor=Branded<string,'sync-cursor'>;
type IdKind='entity'|'workspace'|'device'|'operation';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseId<K extends IdKind>(kind:K,value:unknown):Branded<string,K>|null{
 // Legacy entity IDs include fixed names and CLI-generated compound IDs.
 if(typeof value!=='string'||value.length===0)return null;
 if(kind!=='entity'&&!uuid.test(value))return null;
 return value as Branded<string,K>;
}
const maxPgBigint='9223372036854775807';
function decimal(value:unknown,allowZero:boolean):value is string{
 return typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value)&&(allowZero||value!=='0')&&(value.length<maxPgBigint.length||value.length===maxPgBigint.length&&value<=maxPgBigint);
}
// Decimal strings survive JSON and JS without losing PostgreSQL bigint precision.
export const parseRevision=(v:unknown):EntityRevision|null=>decimal(v,false)?v as EntityRevision:null;
export const parseCursor=(v:unknown):SyncCursor|null=>decimal(v,true)?v as SyncCursor:null;
