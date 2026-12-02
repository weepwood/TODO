import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeListModes,setListMode,effectiveListMode,readListModes,listViewStorage,scopedBoardPreferences,scopedViewRows,LIST_VIEW_MODE_KEY} from '../src/core/list-view-mode.js';
test('清单视图记忆独立、列表默认、搜索及模块关闭临时回退',()=>{
 const initial=readListModes({getItem:()=>'{bad'});assert.deepEqual(initial,{});
 const p=setListMode(setListMode(initial,'work','board'),'personal','matrix');
 assert.equal(effectiveListMode(p,'work',{hasList:true}),'board');
 assert.equal(effectiveListMode(p,'personal',{hasList:true}),'matrix');
 assert.equal(effectiveListMode(p,'work',{hasList:true,board:false}),'list');
 assert.equal(effectiveListMode(p,'work',{hasList:true,search:true}),'list');
 assert.equal(effectiveListMode(p,'work'),'list');
 assert.equal(effectiveListMode(p,'inbox',{hasList:true}),'list');
 assert.deepEqual(setListMode(p,'work','list'),{personal:'matrix'});
 assert.equal(setListMode(p,'work','invalid'),p);
 assert.deepEqual(normalizeListModes({work:'board',personal:'list',other:'bad'}),{work:'board'});
 assert.deepEqual(readListModes({getItem:k=>{assert.equal(k,LIST_VIEW_MODE_KEY);return JSON.stringify(p)}}),p);
 assert.equal(Object.keys(normalizeListModes(Object.fromEntries(Array.from({length:350},(_,i)=>['l'+i,'board'])))).length,300);
});
test('本机配置命名空间与全局隔离，预设不能切换清单范围',()=>{
 const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 store.setItem('board','global');const a=listViewStorage(store,'a'),b=listViewStorage(store,'b');a.setItem('board','a');b.setItem('board','b');assert.equal(store.getItem('board'),'global');assert.equal(a.getItem('board'),'a');assert.equal(b.getItem('board'),'b');a.removeItem('board');assert.equal(b.getItem('board'),'b');
 assert.equal(scopedBoardPreferences({group:'list',statusList:'other'},'a').group,'status');
 const scoped=scopedBoardPreferences({group:'field',fieldList:'other',fieldId:'field:test'},'a');assert.equal(scoped.fieldList,'a');assert.equal(scoped.statusList,'a');
});
test('视图只投影当前清单已传入的待办和完成记录',()=>{
 const rows=[{id:'a',listId:'work',status:'pending'},{id:'b',listId:'personal',status:'pending'},{id:'c',listId:'work',status:'completed'},{id:'d',listId:'work',status:'skipped'},{id:'e',listId:'work',status:'pending',deletedAt:'x'}];
 assert.deepEqual(scopedViewRows(rows,'work').map(t=>t.id),['a','c']);assert.equal(rows.length,5);
});
