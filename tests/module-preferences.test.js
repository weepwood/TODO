import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeModulePreferences,readModulePreferences,moduleVisible,setModuleVisible,applyModulePreset,currentModulePreset,OPTIONAL_MODULES,pinnedModules,setModulePin,recommendedPins,LEGACY_DESKTOP,LEGACY_MOBILE,DEFAULT_DESKTOP,DEFAULT_MOBILE} from '../src/core/module-preferences.js';
test('旧用户默认保留全部入口，损坏或未知设置安全降级',()=>{
 const p=readModulePreferences({getItem:()=>'{invalid'});
 assert.equal(p.autoCalendarRefresh,true);assert.ok(OPTIONAL_MODULES.every(k=>moduleVisible(p,k)));
 assert.deepEqual(normalizeModulePreferences({hidden:['tasks','board','board','unknown'],autoCalendarRefresh:false}),{version:3,hidden:['board','timeline'],desktopPins:LEGACY_DESKTOP,mobilePins:LEGACY_MOBILE,autoCalendarRefresh:false,taskProgress:true,customStatuses:true,taskPeriods:true,customFields:true,taskMerge:true});
 assert.equal(moduleVisible(setModuleVisible(p,'tasks',false),'tasks'),true);
});
test('功能预设仅修改导航，不变更后台选项',()=>{
 const p=normalizeModulePreferences({autoCalendarRefresh:false});
 const minimal=applyModulePreset(p,'minimal');
 assert.ok(OPTIONAL_MODULES.every(k=>!moduleVisible(minimal,k)));
 assert.equal(minimal.autoCalendarRefresh,false);
 assert.equal(moduleVisible(applyModulePreset(minimal,'study'),'focus'),true);
 assert.deepEqual(applyModulePreset(minimal,'professional'),p);
 assert.equal(applyModulePreset(p,'invalid'),p);
 assert.equal(moduleVisible(setModuleVisible(minimal,'board',true),'board'),true);
});

test('预设选择从实际导航推导，单独开关后显示自定义，后台选项不影响选择',()=>{
 const p=normalizeModulePreferences(null);assert.equal(currentModulePreset(p),'professional');
 const minimal=applyModulePreset(p,'minimal');assert.equal(currentModulePreset(minimal),'minimal');
 assert.equal(currentModulePreset({...minimal,autoCalendarRefresh:false}),'minimal');
 assert.equal(currentModulePreset(setModuleVisible(minimal,'board',true)),null);
});

test('旧精简组合不被新增时间线破坏，显式开启后保留',()=>{const p=normalizeModulePreferences({hidden:OPTIONAL_MODULES.filter(k=>k!=='timeline')});assert.equal(currentModulePreset(p),'minimal');const next=setModuleVisible(p,'timeline',true);assert.equal(moduleVisible(next,'timeline'),true);assert.equal(moduleVisible(normalizeModulePreferences(next),'timeline'),true)});

test('新配置推荐固定项、旧配置保留原入口，模块可用性与导航独立',()=>{
 const fresh=readModulePreferences({getItem:()=>null});
 assert.deepEqual(pinnedModules(fresh,'desktop'),['tasks',...DEFAULT_DESKTOP]);
 assert.deepEqual(pinnedModules(fresh,'mobile'),['tasks',...DEFAULT_MOBILE]);
 assert.ok(OPTIONAL_MODULES.every(k=>moduleVisible(fresh,k)));
 const legacy=normalizeModulePreferences({version:2,hidden:['board'],autoCalendarRefresh:false});
 assert.deepEqual(pinnedModules(legacy,'desktop'),['tasks',...LEGACY_DESKTOP.filter(k=>k!=='board')]);
 assert.deepEqual(pinnedModules(legacy,'mobile'),['tasks',...LEGACY_MOBILE]);
 assert.equal(moduleVisible(legacy,'timeline'),true);
 assert.deepEqual(normalizeModulePreferences(legacy),legacy);
 assert.equal(recommendedPins(legacy).autoCalendarRefresh,false);
 assert.deepEqual(recommendedPins(legacy).hidden,['board']);
});
test('固定容量、隐藏和重新显示、独立平台及无效配置',()=>{
 const p=normalizeModulePreferences(null);
 assert.equal(setModulePin(p,'mobile','timeline',true),p);
 const desktop=setModulePin(p,'desktop','timeline',true);
 assert.ok(pinnedModules(desktop,'desktop').includes('timeline'));
 assert.deepEqual(pinnedModules(desktop,'mobile'),pinnedModules(p,'mobile'));
 const hidden=setModuleVisible(desktop,'focus',false);
 assert.ok(!pinnedModules(hidden,'mobile').includes('focus'));assert.ok(hidden.mobilePins.includes('focus'));
 const unpinned=setModulePin(hidden,'mobile','focus',false);
 const mobile=setModulePin(unpinned,'mobile','timeline',true);
 assert.ok(pinnedModules(mobile,'mobile').includes('timeline'));
 assert.deepEqual(pinnedModules(mobile,'desktop'),pinnedModules(hidden,'desktop'));
 assert.equal(moduleVisible(setModuleVisible(mobile,'focus',true),'focus'),true);
 assert.deepEqual(normalizeModulePreferences({version:3,mobilePins:['tasks','timeline','timeline','foo','calendar','focus','stats'],desktopPins:[]}).mobilePins,['timeline','calendar','focus']);
 assert.deepEqual(pinnedModules(normalizeModulePreferences({version:3,desktopPins:[]}), 'desktop'),['tasks']);
 assert.deepEqual(applyModulePreset(mobile,'minimal').mobilePins,mobile.mobilePins);
});
