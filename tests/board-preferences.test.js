import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {normalizeBoardPreferences,readBoardPreferences,boardGroups,boardGroupPatch,readOnlyBoardGroups,fieldGroupContext,boardWip} from '../src/core/board-preferences.js';
test('看板设置兼容默认值并清除无效字段',()=>{
 assert.deepEqual(readBoardPreferences({getItem:()=>'{bad'}),{wipLimit:0,fieldList:'',fieldId:'',group:'status',fields:['date','list','points','progress']});
 assert.deepEqual(normalizeBoardPreferences({group:'unknown',fields:['date','date','bad']}),{wipLimit:0,fieldList:'',fieldId:'',group:'status',fields:['date']});
 assert.deepEqual(normalizeBoardPreferences({group:'priority',fields:[]}),{wipLimit:0,fieldList:'',fieldId:'',group:'priority',fields:[]});
});
test('优先级及清单互斥分组，跨列更新只改变相应属性',()=>{
 const s=initialState(),t={...newTask('任务','work','','t'),priority:2,customStage:{listId:'work',id:'custom:a'}};
 for(const group of ['priority','list'])assert.equal(boardGroups(s,group).filter(([, ,matches])=>matches(t)).length,1);
 assert.deepEqual(boardGroupPatch(t,'priority','priority:3',s.lists),{priority:3});
 assert.equal(boardGroupPatch(t,'priority','priority:4',s.lists),null);
 assert.deepEqual(boardGroupPatch(t,'list','list:personal',s.lists),{listId:'personal',sectionId:null,customStage:undefined});
 assert.equal(boardGroupPatch(t,'list','list:unknown',s.lists),null);
 assert.equal(boardGroupPatch(t,'list','list:work',s.lists),null);
});

test('多标签、溢出标签与未填写分组不丢任务',()=>{
 const data=initialState();data.tags=Array.from({length:25},(_,i)=>({id:'t'+i,name:'标签'+i}));
 data.tasks=[{...newTask('多标签','work','','a'),tags:['t0','t24']},...data.tags.map((t,i)=>({...newTask('任务'+i,'work','','x'+i),tags:[t.id]})),newTask('空','work','','b')];
 const groups=readOnlyBoardGroups(data,'tag');
 assert.equal(groups.length,26);assert.equal(groups.filter(([, ,f])=>f(data.tasks[0])).length,2);
 assert.ok(data.tasks.every(t=>groups.some(([, ,f])=>f(t))));
 assert.equal(groups.find(([k])=>k==='tag:empty')[2](data.tasks.at(-1)),true);
 assert.equal(boardGroupPatch(data.tasks[0],'tag','tag:id:t1',data.lists),null);
});
test('属性只读分组严格绑定清单，false与未填写分开，归档不可用',()=>{
 const data=initialState(),list=data.lists.find(l=>l.id==='work'),field={id:'field:review',type:'boolean',name:'审查',options:[],archived:false};list.customFields=[field];
 const prefs={fieldList:'work',fieldId:field.id};
 const ctx=fieldGroupContext(data,prefs),groups=readOnlyBoardGroups(data,'field',ctx.list,ctx.field);
 const t={...newTask('a','work','','a'),customValues:[{listId:'work',fieldId:field.id,value:false}]};
 assert.equal(groups.find(([,n])=>n==='否')[2](t),true);
 assert.equal(groups.find(([,n])=>n==='未填写')[2](t),false);
 assert.equal(groups.find(([,n])=>n==='未填写')[2](newTask('b','work','','b')),true);
 field.archived=true;assert.equal(fieldGroupContext(data,prefs).field,undefined);
 assert.deepEqual(readOnlyBoardGroups(data,'field',list,undefined),[]);
});
test('WIP 是进行中列的可关闭软提示',()=>{
 assert.equal(boardWip(0,'doing',10),null);assert.equal(boardWip(1,'todo',10),null);
 assert.deepEqual(boardWip(2,'doing',2),{limit:2,count:2,over:false,full:true});
 assert.equal(boardWip(2,'doing',3).over,true);
 assert.equal(normalizeBoardPreferences({wipLimit:101}).wipLimit,0);
});
