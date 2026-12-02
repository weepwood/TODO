import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {normalizeBoardPreferences,readBoardPreferences,boardGroups,boardGroupPatch} from '../src/core/board-preferences.js';
test('看板设置兼容默认值并清除无效字段',()=>{
 assert.deepEqual(readBoardPreferences({getItem:()=>'{bad'}),{group:'status',fields:['date','list','points','progress']});
 assert.deepEqual(normalizeBoardPreferences({group:'unknown',fields:['date','date','bad']}),{group:'status',fields:['date']});
 assert.deepEqual(normalizeBoardPreferences({group:'priority',fields:[]}),{group:'priority',fields:[]});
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
