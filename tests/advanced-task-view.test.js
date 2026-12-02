import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {defaultAdvancedView,effectiveAdvancedView,normalizeAdvancedView,validViewFilter,filterAdvancedTasks,sortAdvancedTasks,advancedColumnValues} from '../src/core/advanced-task-view.js';
import {readViewPreferences,updateViewPreference,saveLayoutPreset} from '../src/core/view-preferences.js';
import {portablePreferences,makePreferenceProfile,mergePortablePreferences} from '../src/core/preference-sync.js';
const f=(id,type,options=[])=>({id:'field:'+id,name:id,type,options,archived:false});
const fields=[f('budget','number'),f('review','boolean'),f('type','select',['功能','修复']),f('tag','multi',['A','B']),f('code','text'),f('date','date')];
const list={id:'work',customFields:fields};
const task=(id,values,listId='work')=>({...newTask(id,listId,'2027-01-01',id),customValues:Object.entries(values).map(([k,value])=>({listId:'work',fieldId:'field:'+k,value}))});
const a=task('a',{budget:0,review:false,type:'功能',tag:['B','A'],code:'DEV-001',date:'2028-02-29'}),b=task('b',{budget:25,review:true,type:'修复',tag:['B']}),c=task('c',{}),other=task('other',{budget:0,review:false},'personal');
test('按类型过滤、AND组合、零和false与未填独立，排除异清单历史值',()=>{
 const p=effectiveAdvancedView({...defaultAdvancedView('work'),filters:[{fieldId:'field:budget',op:'le',value:0},{fieldId:'field:review',op:'eq',value:false}]},list);
 assert.deepEqual(filterAdvancedTasks([a,b,c,other],p).map(t=>t.id),['a']);
 for(const [fieldId,op,value] of [['field:tag','has','A'],['field:code','contains','dev-00'],['field:date','ge','2028-02-29'],['field:type','eq','功能']]){
  const q={...p,filters:[{fieldId,op,value}]};assert.deepEqual(filterAdvancedTasks([a,b,c,other],q).map(t=>t.id),['a']);
 }
 assert.deepEqual(filterAdvancedTasks([a,b,c,other],{...p,filters:[{fieldId:'field:review',op:'unset'}]}).map(t=>t.id),['c']);
 assert.equal(validViewFilter({op:'eq',value:'0'},fields[0]),false);
 assert.equal(validViewFilter({op:'eq',value:'2027-02-29'},fields[5]),false);
});
test('高级排序空值始终末尾，稳定相等顺序与实际字段展示',()=>{
 const p={...defaultAdvancedView('work'),sort:{key:'field:budget',order:'desc'},columns:['field:budget','field:review']};
 assert.deepEqual(sortAdvancedTasks([c,a,b],p).map(t=>t.id),['b','a','c']);
 assert.deepEqual(sortAdvancedTasks([c,b,a],{...p,sort:{...p.sort,order:'asc'}}).map(t=>t.id),['a','b','c']);
 assert.deepEqual(advancedColumnValues(a,list,p).map(r=>r.value),['0','否']);
 assert.deepEqual(advancedColumnValues(other,list,p),[]);
 assert.deepEqual(sortAdvancedTasks([{...a,deadline:'2027-03-01'},c,{...b,deadline:'2027-02-01'}],{...p,sort:{key:'deadline',order:'asc'}}).map(t=>t.id),['b','a','c']);
});
test('归档、非法操作及其他清单预设安全忽略，保留本机且不进入云偏好',()=>{
 const raw={listId:'work',filters:[{fieldId:'field:budget',op:'ge',value:0}],columns:['field:budget'],sort:{key:'field:budget',order:'asc'}};
 const archived={...list,customFields:fields.map(f=>f.id==='field:budget'?{...f,archived:true}:f)};
 assert.equal(effectiveAdvancedView(raw,archived).ignored,3);
 assert.deepEqual(effectiveAdvancedView(raw,{id:'personal'}).filters,[]);
 assert.equal(effectiveAdvancedView({...raw,sort:{key:'periodStart',order:'asc'}},list,{periods:false}).sort,null);
 assert.deepEqual(normalizeAdvancedView({...raw,filters:Array(10).fill(raw.filters[0])}).filters.length,6);
 const state=updateViewPreference(readViewPreferences({getItem:()=>null}),'work',{advanced:raw});
 const restored=readViewPreferences({getItem:()=>JSON.stringify(state)});
 assert.deepEqual(restored.views.work.advanced,raw);
 assert.deepEqual(saveLayoutPreset(restored,'预算视图',restored.views.work).layoutPresets[0].view.advanced,raw);
 assert.equal(portablePreferences(restored).views.work.advanced,undefined);
 const remote=makePreferenceProfile(readViewPreferences({getItem:()=>null}));
 assert.deepEqual(mergePortablePreferences(restored,remote).views.work.advanced,raw);
});
