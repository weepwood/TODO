import type {ImportReceipt} from './workspace.types.ts';
const EXCHANGE_LIMIT=1000;
function isRecord(value:unknown):value is Record<string,unknown>{
 return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function validEntry(value:unknown):value is ImportReceipt['entries'][number]{
 return isRecord(value)&&typeof value.id==='string'&&typeof value.signature==='string';
}
function validRun(value:unknown):value is ImportReceipt{
 if(!isRecord(value))return false;
 const r=value,entries:unknown=r.entries;
 return typeof r.id==='string'&&r.id.length<=100&&typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))&&
 (r.undone===undefined||r.undone===true)&&Array.isArray(entries)&&entries.length>0&&entries.length<=EXCHANGE_LIMIT&&
 entries.every(validEntry)&&new Set(entries.map(e=>e.id)).size===entries.length;
}
export function validImportRuns(runs:unknown):runs is ImportReceipt[]{
 return Array.isArray(runs)&&runs.length<=10&&new TextEncoder().encode(JSON.stringify(runs)).length<=2*1024*1024&&
 runs.every(validRun)&&new Set(runs.map(r=>r.id)).size===runs.length;
}
