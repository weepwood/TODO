// Device-local view choices; no portable or synchronized task schema changes.
import {normalizeBoardPreferences} from './board-preferences.js';
export const LIST_VIEW_MODE_KEY='todo-list-view-mode-v1';
export const LIST_VIEW_MODES=[['list','列表'],['board','看板'],['matrix','四象限']];
export function normalizeListModes(value){
 return Object.fromEntries(Object.entries(value&&typeof value==='object'&&!Array.isArray(value)?value:{}).filter(([key,mode])=>key.length>0&&key.length<=256&&['board','matrix'].includes(mode)).slice(-300));
}
export function readListModes(storage){try{return normalizeListModes(JSON.parse(storage.getItem(LIST_VIEW_MODE_KEY)||'{}'))}catch{return {}}}
export function setListMode(state,key,mode){
 if(typeof key!=='string'||!key||key.length>256||!LIST_VIEW_MODES.some(([k])=>k===mode))return state;
 return normalizeListModes(Object.fromEntries([...Object.entries(state).filter(([k])=>k!==key),[key,mode]]));
}
export function effectiveListMode(state,key,{hasList=false,search=false,board=true,matrix=true}={}){
 if(!hasList||search)return 'list';
 const mode=Object.hasOwn(state,key)?state[key]:'list';
 return mode==='board'&&board||mode==='matrix'&&matrix?mode:'list';
}
export function listViewStorage(storage,listId){
 const prefix='todo-list-view:'+JSON.stringify(listId)+':';
 return {getItem:key=>storage.getItem(prefix+key),setItem:(key,value)=>storage.setItem(prefix+key,value),removeItem:key=>storage.removeItem(prefix+key)};
}
export function scopedBoardPreferences(value,listId){
 const p=normalizeBoardPreferences(value);
 return listId?{...p,group:p.group==='list'?'status':p.group,statusList:listId,fieldList:listId}:p;
}
export function scopedViewRows(rows,listId){return rows.filter(t=>t.listId===listId&&!t.deletedAt&&['pending','completed'].includes(t.status))}
