import {validDate,shiftDay} from './domain.js';
export const MATRIX_PREFS_KEY='todo-matrix-preferences-v1';
export const defaultMatrix=()=>({importance:'priority',priority:2,tagId:'',listId:'',urgency:'plan',days:0});
export function normalizeMatrix(raw){
 return {importance:['priority','tag','list'].includes(raw?.importance)?raw.importance:'priority',priority:[1,2,3].includes(raw?.priority)?raw.priority:2,tagId:typeof raw?.tagId==='string'?raw.tagId.slice(0,200):'',listId:typeof raw?.listId==='string'?raw.listId.slice(0,200):'',urgency:['plan','deadline','either'].includes(raw?.urgency)?raw.urgency:'plan',days:Number.isInteger(raw?.days)&&raw.days>=0&&raw.days<=30?raw.days:0};
}
export function readMatrix(storage){try{return normalizeMatrix(JSON.parse(storage.getItem(MATRIX_PREFS_KEY)||'{}'))}catch{return defaultMatrix()}}
export function matrixRuleAvailable(p,data){return p.importance==='priority'||p.importance==='tag'&&data.tags.some(t=>t.id===p.tagId)||p.importance==='list'&&data.lists.some(l=>l.id===p.listId)}
export function effectiveMatrix(p,data){return matrixRuleAvailable(p,data)?p:{...p,importance:'priority'}}
export const matrixEditable=p=>p.importance==='priority'&&p.priority===2&&p.urgency==='plan'&&p.days===0;
export function matrixQuadrant(t,p,today){
 const important=p.importance==='tag'?(t.tags||[]).includes(p.tagId):p.importance==='list'?t.listId===p.listId:t.priority>=p.priority;
 const until=shiftDay(today,p.days),plan=validDate(t.date)&&t.date<=until,deadline=t.deadline?.slice(0,10),due=validDate(deadline)&&deadline<=until;
 const urgent=p.urgency==='plan'?plan:p.urgency==='deadline'?due:plan||due;
 return important?(urgent?'urgent':'important'):(urgent?'urgent-low':'later');
}
export function matrixGroups(p,today){
 return [['urgent','重要且紧急'],['important','重要不紧急'],['urgent-low','紧急不重要'],['later','不紧急不重要']].map(([k,n])=>[k,n,t=>matrixQuadrant(t,p,today)===k]);
}
