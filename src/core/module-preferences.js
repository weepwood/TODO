// Local presentation preferences, deliberately separate from synchronized business data.
export const MODULE_PREFS_KEY='todo-module-preferences-v1';
export const OPTIONAL_MODULES=['calendar','board','matrix','timeline','planner','focus','habits','stats','workflow','goals','report'];
export const MODULE_PRESETS=[
 ['minimal','极简模式',[]],
 ['schedule','日程管理',['calendar','planner']],
 ['study','学习模式',['calendar','planner','focus','habits','stats']],
 ['professional','专业模式',OPTIONAL_MODULES]
];
export function normalizeModulePreferences(value){
 const hidden=OPTIONAL_MODULES.filter(k=>Array.isArray(value?.hidden)&&value.hidden.includes(k));
 // Older configurations that deliberately hid workbenches should not gain a new entry.
 if(value?.version!==2&&hidden.length&&!hidden.includes('timeline'))hidden.push('timeline');
 return {version:2,hidden:OPTIONAL_MODULES.filter(k=>hidden.includes(k)),autoCalendarRefresh:value?.autoCalendarRefresh!==false,taskProgress:value?.taskProgress!==false,customStatuses:value?.customStatuses!==false,taskPeriods:value?.taskPeriods!==false,customFields:value?.customFields!==false,taskMerge:value?.taskMerge!==false};
}
export function readModulePreferences(storage){
 try{return normalizeModulePreferences(JSON.parse(storage.getItem(MODULE_PREFS_KEY)||'{}'))}catch{return normalizeModulePreferences(null)}
}
export function moduleVisible(p,key){return key==='tasks'||OPTIONAL_MODULES.includes(key)&&!p.hidden.includes(key)}
export function setModuleVisible(p,key,visible){
 return normalizeModulePreferences({...p,hidden:visible?p.hidden.filter(k=>k!==key):[...p.hidden,key]});
}
export function applyModulePreset(p,key){
 const preset=MODULE_PRESETS.find(r=>r[0]===key);
 return preset?normalizeModulePreferences({...p,hidden:OPTIONAL_MODULES.filter(k=>!preset[2].includes(k))}):p;
}

// Derive selection from actual visible modules; no duplicate preset state.
export function currentModulePreset(p){return MODULE_PRESETS.find(([, ,keys])=>OPTIONAL_MODULES.every(k=>moduleVisible(p,k)===keys.includes(k)))?.[0]??null}
