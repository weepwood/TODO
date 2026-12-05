// Local presentation preferences, deliberately separate from synchronized business data.
export const MODULE_PREFS_KEY='todo-module-preferences-v1';
export const OPTIONAL_MODULES=['calendar','board','matrix','timeline','planner','focus','habits','stats','workflow','goals','report','activity'];
export const LEGACY_DESKTOP=['calendar','board','matrix','timeline','planner','focus','habits','stats'];
export const LEGACY_MOBILE=['calendar','planner','stats'];
export const DEFAULT_DESKTOP=['calendar','focus','habits','stats'];
export const DEFAULT_MOBILE=['calendar','focus','habits'];
export const MOBILE_PIN_LIMIT=3;
export const MODULE_PRESETS=[
 ['minimal','极简模式',[]],
 ['schedule','日程管理',['calendar','planner']],
 ['study','学习模式',['calendar','planner','focus','habits','stats']],
 ['professional','专业模式',OPTIONAL_MODULES]
];
const validRecord=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const normalizePins=(raw,fallback,limit=OPTIONAL_MODULES.length)=>[...new Set((Array.isArray(raw)?raw:fallback).filter(k=>OPTIONAL_MODULES.includes(k)))].slice(0,limit);
export function normalizeModulePreferences(value){
 const hidden=OPTIONAL_MODULES.filter(k=>Array.isArray(value?.hidden)&&value.hidden.includes(k));
 // Old configurations that deliberately hid workbenches should not gain a new entry.
 if(![2,3].includes(value?.version)&&hidden.length&&!hidden.includes('timeline'))hidden.push('timeline');
 const legacy=validRecord(value)&&value.version!==3;
 return {version:3,hidden:OPTIONAL_MODULES.filter(k=>hidden.includes(k)),desktopPins:normalizePins(value?.desktopPins,legacy?LEGACY_DESKTOP:DEFAULT_DESKTOP),mobilePins:normalizePins(value?.mobilePins,legacy?LEGACY_MOBILE:DEFAULT_MOBILE,MOBILE_PIN_LIMIT),autoCalendarRefresh:value?.autoCalendarRefresh!==false,taskProgress:value?.taskProgress!==false,customStatuses:value?.customStatuses!==false,taskPeriods:value?.taskPeriods!==false,customFields:value?.customFields!==false,taskMerge:value?.taskMerge!==false};
}
export function readModulePreferences(storage){
 try{return normalizeModulePreferences(JSON.parse(storage.getItem(MODULE_PREFS_KEY)||'null'))}catch{return normalizeModulePreferences(null)}
}
export function moduleVisible(p,key){return key==='tasks'||OPTIONAL_MODULES.includes(key)&&!p.hidden.includes(key)}
export function pinnedModules(p,platform){return ['tasks',...(platform==='mobile'?p.mobilePins:p.desktopPins).filter(k=>moduleVisible(p,k))]}
export function setModulePin(p,platform,key,pinned){
 if(!OPTIONAL_MODULES.includes(key)||!['desktop','mobile'].includes(platform))return p;
 const field=platform==='mobile'?'mobilePins':'desktopPins',old=p[field];
 if(pinned&&!moduleVisible(p,key)||old.includes(key)===pinned||pinned&&platform==='mobile'&&old.length>=MOBILE_PIN_LIMIT)return p;
 return normalizeModulePreferences({...p,[field]:pinned?[...old,key]:old.filter(k=>k!==key)});
}
export function recommendedPins(p){return normalizeModulePreferences({...p,desktopPins:DEFAULT_DESKTOP,mobilePins:DEFAULT_MOBILE})}
export function setModuleVisible(p,key,visible){
 return normalizeModulePreferences({...p,hidden:visible?p.hidden.filter(k=>k!==key):[...p.hidden,key]});
}
export function applyModulePreset(p,key){
 const preset=MODULE_PRESETS.find(r=>r[0]===key);
 return preset?normalizeModulePreferences({...p,hidden:OPTIONAL_MODULES.filter(k=>!preset[2].includes(k))}):p;
}
export function currentModulePreset(p){return MODULE_PRESETS.find(([, ,keys])=>OPTIONAL_MODULES.every(k=>moduleVisible(p,k)===keys.includes(k)))?.[0]??null}
