import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState} from '../src/core/domain.js';
import {defaultMergeFields,mergePreview,applyTaskMerge} from '../src/core/task-merge.ts';
import {historyReducer} from '../src/history.js';
const at='2026-12-02T12:00:00.000Z';
const fixture=()=>{const s=initialState();s.tags=[{id:'tag',name:'测试',color:'#6784da'}];s.tasks=[{...newTask('主任务','work','2026-12-02','a'),notes:'主备注',checklist:[{id:'c',text:'主项',done:false}]},{...newTask('来源','work','2026-12-03','b'),notes:'来源备注',tags:['tag'],checklist:[{id:'c',text:'已完成项',done:true}],links:[{name:'参考',url:'https://example.org'}]}];return s};
const preview=s=>mergePreview(s,['a','b'],'a',defaultMergeFields());
test('合并内容保留主任务计划、来源完整入回收站，检查项ID冲突安全处理，原子撤销',()=>{
 const s=fixture(),p=preview(s);assert.deepEqual(p.issues,[]);
 const next=applyTaskMerge(s,p,at),a=next.tasks[0],b=next.tasks[1];
 assert.equal(a.id,'a');assert.equal(a.date,s.tasks[0].date);assert.equal(a.duration,30);
 assert.equal(a.checklist.length,2);assert.equal(a.checklist[1].done,true);assert.notEqual(a.checklist[0].id,a.checklist[1].id);
 assert.match(a.notes,/来源：来源/);assert.deepEqual(a.tags,['tag']);assert.equal(a.links[0].url,'https://example.org');
 assert.deepEqual(b,{...s.tasks[1],deletedAt:at});assert.equal(a.status,'pending');assert.doesNotThrow(()=>migrateState(next));
 const state=historyReducer({data:s,past:[],future:[]},{type:'edit',value:d=>applyTaskMerge(d,p,at)});
 const restored=historyReducer(state,{type:'undo',meta:{id:'undo',at,source:'undo',session:''}});
 assert.deepEqual(restored.data.tasks.map(t=>[t.id,t.notes,t.deletedAt,t.checklist]),s.tasks.map(t=>[t.id,t.notes,t.deletedAt,t.checklist]));
 assert.equal(applyTaskMerge(next,p,at),next);
});
test('陈旧预览、重复、依赖、锁定、提醒、专注与异清单均拒绝',()=>{
 const s=fixture(),p=preview(s);
 for(const patch of [{repeat:'daily'},{dependsOn:['a']},{parentId:'a'},{planLocked:true},{reminderAt:'2026-12-03T09:00'},{deadline:'2026-12-04'},{listId:'personal'},{points:5},{notes:'变化'}]){
  const changed={...s,tasks:[s.tasks[0],{...s.tasks[1],...patch}]};assert.equal(applyTaskMerge(changed,p,at),changed);
 }
 const linked={...s,tasks:[...s.tasks,{...newTask('依赖来源','work','','c'),dependsOn:['b']}]};assert.ok(preview(linked).issues.length);
 const running={...s,timer:{taskId:'x',queueRun:{items:[{id:'b'}]}}};assert.equal(applyTaskMerge(running,p,at),running);
 const focused={...s,sessions:[{taskId:'b'}]};assert.ok(preview(focused).issues.length);
 const followup={...s,reminderFollowUps:[{taskId:'b'}]};assert.ok(preview(followup).issues.length);
});
test('选择性合并与属性冲突保留主值',()=>{
 const s=fixture();s.lists.find(l=>l.id==='work').customFields=[{id:'field:n',name:'预算',type:'number',options:[],archived:false}];
 for(const [i,t] of s.tasks.entries())t.customValues=[{listId:'work',fieldId:'field:n',name:'预算',type:'number',value:i}];
 const p=mergePreview(s,['a','b'],'a',['customValues']);assert.deepEqual(p.issues,[]);assert.equal(p.conflicts.length,1);
 const n=applyTaskMerge(s,p,at);assert.equal(n.tasks[0].customValues[0].value,0);assert.equal(n.tasks[1].customValues[0].value,1);assert.equal(n.tasks[0].notes,'主备注');
});
