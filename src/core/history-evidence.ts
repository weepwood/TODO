import {HISTORY_FIELDS,LIFECYCLE_FIELDS} from './operation-history.types.ts';
import type {HistoryField,FieldEvidence,FieldChange,HistoryRow,HistoryBody,HistoryEntry,HistoryJournal} from './operation-history.types.ts';
import {validDate,validTime} from './civil-date.ts';
import {validDeadline} from './deadline.ts';
import {validPlanSegments} from './plan-block.ts';

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(x=>typeof x==='string');
const optionalStrings=(v:unknown)=>v===undefined||strings(v);
const optionalBoolean=(v:unknown)=>v===undefined||typeof v==='boolean';
const optionalString=(v:unknown)=>v===undefined||v===null||typeof v==='string';
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const known=(k:string):k is HistoryField=>HISTORY_FIELDS.some(v=>v===k);
const optionalFields=new Set<HistoryField>(['deadline','planMinutes','planSegments']);

// Native evidence stores raw JSON presence. A required field may not be
// removed by compensation; optional fields can be absent in older snapshots.
function validValue(k:HistoryField,v:unknown):boolean{
 switch(k){
 case 'title':case 'listId':return typeof v==='string';
 case 'sectionId':case 'deletedAt':case 'completedAt':return v===null||typeof v==='string';
 case 'tags':return strings(v);
 case 'date':return v===''||validDate(v);
 case 'time':return v===''||validTime(v);
 case 'anchor':return v===null||typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=31;
 case 'duration':return typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<=1440;
 case 'priority':return v===0||v===1||v===2||v===3;
 case 'deadline':return typeof v==='string'&&validDeadline(v);
 case 'planMinutes':return v===null||typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=1440;
 case 'planSegments':return Array.isArray(v)&&validPlanSegments(v);
 case 'stage':return v==='todo'||v==='doing'||v==='done';
 case 'status':return v==='pending'||v==='completed'||v==='skipped';
 }
}
export function validFieldEvidence(k:HistoryField,v:unknown):v is FieldEvidence{
 if(!record(v))return false;
 if(v.present===false)return !Object.hasOwn(v,'value')&&optionalFields.has(k);
 return v.present===true&&Object.hasOwn(v,'value')&&validValue(k,v.value);
}
function change(k:HistoryField,v:unknown):v is FieldChange{
 return record(v)&&validFieldEvidence(k,v.before)&&validFieldEvidence(k,v.after);
}
function row(v:unknown):v is HistoryRow{
 if(!record(v)||typeof v.id!=='string'||!v.id||!optionalBoolean(v.created)||!optionalBoolean(v.removed)||!optionalBoolean(v.unattributed)||!optionalBoolean(v.activityUncertain)||!optionalStrings(v.protected)||!optionalStrings(v.activityEvidence))return false;
 if(v.created===true&&(v.removed===true||typeof v.afterHash!=='string'))return false;
 if(v.afterHash!==undefined&&typeof v.afterHash!=='string')return false;
 if(v.fields!==undefined&&(!record(v.fields)||!Object.entries(v.fields).every(([k,c])=>known(k)&&!LIFECYCLE_FIELDS.some(f=>f===k)&&change(k,c))))return false;
 if(v.lifecycle!==undefined){
  const proof=v.lifecycle;
  if(!record(proof)||typeof proof.afterHash!=='string'||!record(proof.fields))return false;
  const fields=proof.fields;
  if(Object.keys(fields).length!==LIFECYCLE_FIELDS.length||!LIFECYCLE_FIELDS.every(k=>change(k,fields[k])))return false;
 }
 return v.created===true||v.removed===true||v.fields!==undefined||v.lifecycle!==undefined;
}
export function validHistoryBody(v:unknown):v is HistoryBody{
 return record(v)&&optionalBoolean(v.gap)&&optionalStrings(v.protectedWorkspace)&&Array.isArray(v.rows)&&v.rows.every(row)&&new Set(v.rows.map(r=>r.id)).size===v.rows.length;
}
function entry(v:unknown):v is HistoryEntry{
 return record(v)&&version(v.version)&&v.version>0&&(v.source==='cli'||v.source==='local')&&optionalString(v.requestId)&&optionalString(v.groupId)&&optionalBoolean(v.gap)&&
 (v.body===undefined||v.body===null||validHistoryBody(v.body));
}
export function validHistoryJournal(v:unknown):v is HistoryJournal{
 if(!record(v)||typeof v.intact!=='boolean'||!version(v.head)||!optionalString(v.workspaceFingerprint)||!Array.isArray(v.entries)||v.entries.length>300||!v.entries.every(entry))return false;
 const head=v.head;
 return v.entries.every(e=>e.version<=head)&&new Set(v.entries.map(e=>e.version)).size===v.entries.length;
}
