// Isolated protocol v1. JSON decimal strings at the boundary; safe integer counters in the fixture.
import {parseCursor} from '../../src/core/data/identity-contract.ts';
import {keys,uuid,id,revision,validText} from './sync-command.mjs';
export const VERSION=1;
export const cursor=v=>{if(parseCursor(v)===null||BigInt(v)>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Invalid cursor');return Number(v)};
export const envelope=(space,body)=>({protocol:VERSION,workspaceId:space,...body});
export function checkEnvelope(message,space,bodyKeys){
 if(!keys(message,['protocol','workspaceId',...bodyKeys])||message.protocol!==VERSION||message.workspaceId!==space)throw Error('Invalid protocol envelope');
}
export function checkRow(row,space){
 if(!keys(row,['space','id','title','notes','priority','rank','lifecycle','revision'])||row.space!==space)throw Error('Invalid row scope');
 id(row.id);revision(row.revision);
 if(!validText(row.title)||!validText(row.notes)||!Number.isInteger(row.priority)||row.priority<0||row.priority>3||(typeof row.rank!=='string'||!(/^[0-9a-f]{16}$/.test(row.rank)))||['0000000000000000','ffffffffffffffff'].includes(row.rank)||!['active','deleted','purged'].includes(row.lifecycle)||row.lifecycle==='purged'&&(row.title!==''||row.notes!==''||row.priority!==0))throw Error('Invalid row');
}
export const conflicts=['revision-conflict','field-conflict','lifecycle-conflict','move-conflict','rank-exhausted'];
export function checkReceipt(receipt,operation,space){
 checkEnvelope(receipt,space,['operationId','deviceId','entityId','status','cursor','revision','changed','reason']);
 if(receipt.operationId!==operation.operationId||receipt.deviceId!==operation.deviceId||receipt.entityId!==operation.entityId)throw Error('Receipt identity mismatch');
 cursor(receipt.cursor);revision(receipt.revision);
 if(receipt.status==='accepted'){
  if(receipt.reason!==null||typeof receipt.changed!=='boolean')throw Error('Invalid accepted receipt');
 }else if(receipt.status!=='conflict'||receipt.changed!==false||!conflicts.includes(receipt.reason))throw Error('Invalid conflict receipt');
}
