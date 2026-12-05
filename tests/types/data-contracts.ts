import type {EntityId,OperationId,EntityRevision,SyncCursor,WorkspaceId,DeviceId} from '../../src/core/data/identity-contract.ts';
import {parseId,parseRevision,parseCursor} from '../../src/core/data/identity-contract.ts';
const e=parseId('entity','inbox');
const o=parseId('operation','12345678-1234-4234-8234-123456789abc');
const d=parseId('device','12345678-1234-4234-8234-123456789abc');
const r=parseRevision('1'),c=parseCursor('0');
if(e&&o&&d&&r&&c){
 const entity:EntityId=e;const operation:OperationId=o;const device:DeviceId=d;const revision:EntityRevision=r;const cursor:SyncCursor=c;
 // @ts-expect-error entity and operation IDs must not be interchangeable
 const wrongOperation:OperationId=entity;
 // @ts-expect-error device identity cannot stand for workspace identity
 const wrongWorkspace:WorkspaceId=device;
 // @ts-expect-error server cursor is not an entity revision
 const wrongRevision:EntityRevision=cursor;
 void [operation,revision,wrongOperation,wrongWorkspace,wrongRevision];
}
