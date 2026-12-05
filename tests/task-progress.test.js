import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState,completeTask,reopenTask,duplicateTask} from '../src/core/domain.js';
import {taskProgress,changeTaskProgress} from '../src/core/task-progress.ts';
import {sortTasks} from '../src/core/task-list-interaction.js';
import {templateTask} from '../src/core/task-workflow.ts';
import {assertCloudCapacity} from '../src/services/sync-durability.js';
const date='2027-01-15';
const fixture=()=>{const s=initialState();s.tasks=[{...newTask('阅读','inbox',date,'t'),checklist:[{id:'1',text:'一',done:true},{id:'2',text:'二',done:false},{id:'3',text:'三',done:false}]}];return s};
test('检查项自动推导、显式覆盖和100%不自动完成，陈旧写入拒绝',()=>{
 const a=fixture();assert.equal(taskProgress(a.tasks[0]),33);
 const b=changeTaskProgress(a,'t',{value:100,expected:undefined});
 assert.equal(taskProgress(b.tasks[0]),100);assert.equal(b.tasks[0].status,'pending');assert.deepEqual(b.tasks[0].checklist,a.tasks[0].checklist);
 assert.equal(changeTaskProgress(b,'t',{value:25,expected:undefined}),b);
 for(const value of [-1,101,1.5,'50',null])assert.equal(changeTaskProgress(b,'t',{value,expected:100}),b);
 const c=changeTaskProgress(b,'t',{value:undefined,expected:100});assert.deepEqual(c.tasks,a.tasks);
 const d={...b,tasks:completeTask(b.tasks,'t',date)};
 assert.equal(d.tasks[0].status,'completed');assert.equal(changeTaskProgress(d,'t',{value:1,expected:100}),d);
 assert.equal(taskProgress(reopenTask(d.tasks,'t')[0]),100);
});
test('重复、复制和模板实例不继承已完成进度',()=>{
 const a=fixture(),t={...a.tasks[0],manualProgress:75,repeat:'daily'};
 const done=completeTask([t],'t',date);
 assert.equal(taskProgress(done[0]),100);assert.equal(done[0].manualProgress,75);assert.equal(done[1].manualProgress,0);
 assert.equal(taskProgress(done[1]),0);
 assert.equal(duplicateTask(t,a.lists,a.tags).manualProgress,0);
 assert.equal(templateTask({task:t},a,{listId:'inbox',date,title:'模板任务'}).manualProgress,0);
});
test('进度排序无记录排末尾，未知或无效进度拒绝，实验上传围栏',()=>{
 const a=fixture(),t=a.tasks[0],rows=[{...t,id:'none',checklist:[]},{...t,id:'high',manualProgress:80},t,{...t,id:'done',status:'completed'}];
 assert.deepEqual(sortTasks(rows,'progress','asc').map(t=>t.id),['t','high','done','none']);
 assert.deepEqual(sortTasks(rows,'progress','desc').map(t=>t.id),['done','high','t','none']);
 const b=changeTaskProgress(a,'t',{value:70});
 assert.throws(()=>migrateState(b),/手动任务进度实验/);
 assert.throws(()=>assertCloudCapacity(b),/禁止上传/);
 assert.equal(migrateState(b,{allowTaskProgress:true}).tasks[0].manualProgress,70);
 assert.throws(()=>migrateState({...b,tasks:[{...b.tasks[0],manualProgress:101}]},{allowTaskProgress:true}),/任务进度无效/);
 assert.throws(()=>assertCloudCapacity({...a,templates:[{id:'p',name:'模板',task:b.tasks[0]}]}),/禁止上传/);
});
