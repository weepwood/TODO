import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeModulePreferences,readModulePreferences,moduleVisible,setModuleVisible,applyModulePreset,currentModulePreset,OPTIONAL_MODULES} from '../src/core/module-preferences.js';
test('旧用户默认保留全部入口，损坏或未知设置安全降级',()=>{
 const p=readModulePreferences({getItem:()=>'{invalid'});
 assert.equal(p.autoCalendarRefresh,true);assert.ok(OPTIONAL_MODULES.every(k=>moduleVisible(p,k)));
 assert.deepEqual(normalizeModulePreferences({hidden:['tasks','board','board','unknown'],autoCalendarRefresh:false}),{version:2,hidden:['board','timeline'],autoCalendarRefresh:false,taskProgress:true,customStatuses:true,taskPeriods:true,customFields:true,taskMerge:true});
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
