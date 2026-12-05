import {inspectWorkspace} from './preflight.ts';
import {workspaceAssets} from './asset-catalog.ts';
import {sameRecord} from '../record-equality.ts';
export const recordCollections=['folders','lists','tags','tasks','templates','habits','sessions','calendarEvents'] as const;
export type RecordCollection=typeof recordCollections[number];
type JsonObject=Record<string,unknown>;
export interface EntityRow {kind:RecordCollection;id:string;ordinal:number;payload:JsonObject}
export interface RecordImage {format:1;root:JsonObject;counts:Record<RecordCollection,number>;rootKeys:string[];rows:EntityRow[]}
const object=(x:unknown):x is JsonObject=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const isCollection=(k:string):k is RecordCollection=>recordCollections.some(v=>v===k);
function checkedV2(value:unknown):asserts value is JsonObject{
 if(!object(value)||value.version!==2||!inspectWorkspace(value).passesPreflight)throw Error('V2 record-image preflight failed');
}
function decode(image:RecordImage):JsonObject{
 if(!image||image.format!==1||!object(image.root)||!Array.isArray(image.rows))throw Error('Invalid record image');
 if(!object(image.counts)||!Array.isArray(image.rootKeys)||!sameRecord([...image.rootKeys].sort(),Object.keys(image.root).sort())||Object.keys(image.counts).length!==recordCollections.length)throw Error('Invalid manifest');
 if(Object.keys(image.root).some(k=>isCollection(k)||!Object.hasOwn(workspaceAssets,k)))throw Error('Invalid root field');
 const groups=new Map<RecordCollection,EntityRow[]>(recordCollections.map(k=>[k,[]]));
 for(const r of image.rows){
  if(!r||!isCollection(r.kind)||typeof r.id!=='string'||!r.id||!Number.isSafeInteger(r.ordinal)||r.ordinal<0||!object(r.payload)||r.payload.id!==r.id)throw Error('Invalid entity row');
  groups.get(r.kind)!.push(r);
 }
 const arrays=recordCollections.map(kind=>{
  const rows=groups.get(kind)!.sort((a,b)=>a.ordinal-b.ordinal);
  if(image.counts[kind]!==rows.length||rows.some((r,i)=>r.ordinal!==i)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Invalid record order or identity');
  return [kind,rows.map(r=>r.payload)] as const;
 });
 const state={...image.root,...Object.fromEntries(arrays)};
 checkedV2(state);
 return state;
}
/** Converts parsed, preflight-approved V2 JSON without running a normalizer on the returned values.
 * Nested extensions remain intact in each payload. No V1 upgrade or unknown-field deletion.
 */
export function splitV2Snapshot(raw:string):RecordImage{
 const state:unknown=JSON.parse(raw);
 checkedV2(state);
 const root=Object.fromEntries(Object.entries(state).filter(([k])=>!isCollection(k)));
 const rows=recordCollections.flatMap(kind=>(state[kind] as JsonObject[]).map((payload,ordinal)=>({kind,id:payload.id as string,ordinal,payload})));
 const counts=Object.fromEntries(recordCollections.map(k=>[k,(state[k] as unknown[]).length])) as Record<RecordCollection,number>;
 const image:RecordImage={format:1,root,counts,rootKeys:Object.keys(root),rows};
 if(!sameRecord(state,JSON.parse(JSON.stringify(decode(image)))))throw Error('Record image round-trip mismatch');
 return image;
}
export function joinV2Snapshot(image:RecordImage):string{
 return JSON.stringify(decode(image));
}
