import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../src/core/domain.js';
import {prepareTaskCapture,appendCapturedTask,captureProperties} from '../src/core/task-defaults.ts';
import {quickParse} from '../src/core/advanced.ts';
const today='2028-02-29',now=new Date(today+'T08:00:00');
test('统一录入拒绝纯元数据，日期、清单默认值与预览一致',()=>{
 const data=initialState(),list=data.lists.find(l=>l.id==='work'),defaults={duration:45,priority:2,reminderTime:'10:00',date:'tomorrow'};
 for(const text of ['','  ','明天','!3','09:30','积分+10','明天 !3 09:30'])assert.equal(prepareTaskCapture({text,list,today,defaults,now}),null);
 const text='阅读 明天 09:30 !3',task=prepareTaskCapture({text,list,today,date:today,defaults,now});
 assert.equal(task.title,'阅读');assert.equal(task.date,'2028-03-01');assert.equal(task.time,'09:30');assert.equal(task.duration,45);assert.equal(task.priority,3);assert.equal(task.reminderAt,'2028-03-01T10:00');
 const p=captureProperties({parsed:quickParse(text,today),list,today,date:today,defaults,now});
 for(const k of Object.keys(p))assert.deepEqual(task[k],p[k]);
 const simple=prepareTaskCapture({text:'普通任务',list,today,date:today,defaults,now});assert.equal(simple.date,today);
 assert.equal(prepareTaskCapture({text:'任务',list:null,today}),null);
});
test('事务复核目标、分组、标签、重复请求并保持原数据',()=>{
 const data=initialState(),list=data.lists.find(l=>l.id==='work');list.sections=[{id:'sec',name:'分组'}];data.tags=[{id:'tag',name:'标签'}];
 const task=prepareTaskCapture({text:'任务',list,today,tags:['tag','tag'],defaults:{sectionId:'sec'}});
 const next=appendCapturedTask(data,task);assert.equal(next.tasks.at(-1),task);assert.equal(data.tasks.length,0);assert.deepEqual(task.tags,['tag']);
 assert.equal(appendCapturedTask(next,task),next);
 for(const stale of [{...data,lists:data.lists.filter(l=>l.id!=='work')},{...data,lists:data.lists.map(l=>l.id==='work'?{...l,sections:[]}:l)},{...data,tags:[]}])assert.equal(appendCapturedTask(stale,task),stale);
});
