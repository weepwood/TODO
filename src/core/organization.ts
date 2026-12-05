import type {WorkspaceCatalog,TaskCollection,TaskList,NamedEntity} from './workspace.types.ts';
import {validListIcon} from './list-appearance.ts';
// Shared with the existing organization dialog. Callers validate names and
// permissions; edits preserve unrelated list fields and task assignments.
type OrganizationWorkspace=WorkspaceCatalog&TaskCollection;
export type OrganizationArgs={kind:'list'|'folder'|'tag'|'section';existing?:NamedEntity|TaskList|null;entity:NamedEntity&{color?:string};parent?:string|null;color?:string;icon?:unknown;assignTaskId?:string|null};
export function saveOrganizationEntity<W extends OrganizationWorkspace>(d:W,{kind,existing,entity,parent,icon,assignTaskId}:OrganizationArgs):W{
 if(kind==='section'){
  if(!d.lists.some(l=>l.id===parent))return d;
  return {...d,lists:d.lists.map(l=>l.id===parent?{...l,sections:existing?l.sections.map(s=>s.id===entity.id?entity:s):[...l.sections,entity]}:l),tasks:!existing&&assignTaskId?d.tasks.map(t=>t.id===assignTaskId&&t.listId===parent&&t.status==='pending'&&!t.deletedAt?{...t,sectionId:entity.id}:t):d.tasks};
 }
 const key=({list:'lists',folder:'folders',tag:'tags'} as const)[kind];
 if(!key)return d;
 const oldList=existing&&'sections' in existing?existing:undefined;
 const item=kind==='list'?{...existing,...entity,folderId:parent||null,sections:oldList?.sections||[],icon:validListIcon(icon)?icon:oldList?.icon||''}:entity;
 return {...d,[key]:existing?d[key].map(x=>x.id===item.id?item:x):[...d[key],item]};
}
