import {workspaceAssets,taskFieldKinds} from './asset-catalog.ts';
import {acyclicTaskLinks} from '../advanced.ts';
import {migrateState} from '../domain.js';

type JsonRecord=Record<string,unknown>;
const record=(x:unknown):x is JsonRecord=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const entries=(x:unknown):[number,JsonRecord][]=>Array.isArray(x)?x.flatMap((v,i)=>record(v)?[[i,v] as [number,JsonRecord]]:[]):[];
const isId=(x:unknown):x is string=>typeof x==='string'&&x.length>0;
export type PreflightCode='unsupported-version'|'invalid-collection'|'invalid-id'|'duplicate-id'|'unknown-field'|'missing-inbox'|'missing-reference'|'duplicate-reference'|'cycle'|'legacy-validation';
export interface PreflightIssue {code:PreflightCode;path:string;severity:'block'|'review'}
export interface PreflightReport {issues:PreflightIssue[];counts:Record<string,number>;passesPreflight:boolean}
/** Read-only migration diagnostic. Never changes, logs or uploads caller data.
 * Unknown fields require review before conversion; passing is not proof of lossless migration.
 */
export function inspectWorkspace(input:unknown):PreflightReport{
 const issues:PreflightIssue[]=[],counts:Record<string,number>={};
 const add=(code:PreflightCode,path:string,severity:PreflightIssue['severity']='block')=>issues.push({code,path,severity});
 const result=()=>({issues,counts,passesPreflight:issues.length===0});
 if(!record(input)||!(input.version===1||input.version===2)){add('unsupported-version','version');return result()}
 for(const [i,k] of Object.keys(input).entries())if(!Object.hasOwn(workspaceAssets,k))add('unknown-field','root.fields['+i+']','review');
 const collection=(value:unknown,path:string):Map<string,JsonRecord>=>{
  const map=new Map<string,JsonRecord>();
  if(!Array.isArray(value)){add('invalid-collection',path);return map}
  counts[path]=value.length;
  for(const [i,r] of value.entries()){
   const p=path+'['+i+']';
   if(!record(r)||!isId(r.id)){add('invalid-id',p+'.id');continue}
   if(map.has(r.id)){add('duplicate-id',p+'.id');continue}
   map.set(r.id,r);
  }
  return map;
 };
 const maps=new Map<string,Map<string,JsonRecord>>();
 for(const key of ['folders','lists','tags','tasks','templates','habits','sessions','calendarEvents'] as const)
  maps.set(key,collection(input[key],key));
 const folders=maps.get('folders')!,lists=maps.get('lists')!,tags=maps.get('tags')!,tasks=maps.get('tasks')!;
 if(!lists.has('inbox'))add('missing-inbox','lists');
 const sections=new Map<string,Map<string,JsonRecord>>();
 for(const [i,l] of entries(input.lists)){
  if(!isId(l.id))continue;
  sections.set(l.id,collection(l.sections??[],'lists['+i+'].sections'));
  if(l.folderId!=null&&(!isId(l.folderId)||!folders.has(l.folderId)))add('missing-reference','lists['+i+'].folderId');
 }
 const ref=(x:unknown,map:Map<string,JsonRecord>,path:string,optional=false)=>{
  if(optional&&x==null)return;
  if(!isId(x)||!map.has(x))add('missing-reference',path);
 };
 const refs=(x:unknown,map:Map<string,JsonRecord>,path:string)=>{
  if(!Array.isArray(x)){add('invalid-collection',path);return}
  const seen=new Set<unknown>();
  x.forEach((v,i)=>{ref(v,map,path+'['+i+']');if(seen.has(v))add('duplicate-reference',path+'['+i+']');seen.add(v)});
 };
 for(const [i,t] of entries(input.tasks)){
  const p='tasks['+i+']';
  for(const [j,k] of Object.keys(t).entries())if(!Object.hasOwn(taskFieldKinds,k))add('unknown-field',p+'.fields['+j+']','review');
  ref(t.listId,lists,p+'.listId');
  if(t.sectionId!=null)ref(t.sectionId,sections.get(String(t.listId))??new Map(),p+'.sectionId');
  ref(t.parentId,tasks,p+'.parentId',true);
  refs(t.dependsOn??[],tasks,p+'.dependsOn');refs(t.tags??[],tags,p+'.tags');
  collection(t.checklist??[],p+'.checklist');
  collection(t.extraReminders??[],p+'.extraReminders');
 }
 const graph=[...tasks.entries()].map(([id,t])=>({id,parentId:isId(t.parentId)?t.parentId:null,dependsOn:Array.isArray(t.dependsOn)?t.dependsOn.filter(isId):[]}));
 if(!acyclicTaskLinks(graph,'parentId'))add('cycle','tasks.parentId');
 if(!acyclicTaskLinks(graph,'dependsOn'))add('cycle','tasks.dependsOn');
 // Existing domain validation remains authoritative for the legacy payload.
 // Clone before validation so future normalizers cannot mutate the caller.
 if(!issues.some(i=>i.severity==='block')){
  try{migrateState(structuredClone(input))}catch{add('legacy-validation','workspace')}
 }
 return result();
}
