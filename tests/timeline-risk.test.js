import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {projectRisks} from '../src/core/timeline-risk.js';
const now=new Date(2028,1,29,12),t=(id,p={})=>({...newTask(id,'work','',id),...p});
const run=(tasks,opts={})=>projectRisks(tasks,{now,scope:'work',periods:true,...opts});
test('截止自然日与分钟、剩余工时、周期与里程碑的独立判断',()=>{
 const tasks=[t('a',{deadline:'2028-02-29'}),t('b',{deadline:'2028-02-29T11:59'}),t('c',{deadline:'2028-02-29T12:30',duration:60}),t('d',{taskPeriod:{start:'2028-02-25',end:'2028-02-28'}}),t('e'),t('f',{date:'2028-03-10'}),t('g'),t('h',{date:'2028-02-28'}),t('done',{status:'completed',deadline:'2028-02-28'}),t('deleted',{deletedAt:'2028-02-28T00:00:00Z'}),t('other',{listId:'personal',deadline:'2028-02-28'})];
 const before=JSON.stringify(tasks),r=run(tasks,{marks:[{taskId:'e',date:'2028-02-28'}]});
 assert.deepEqual(r.counts,{high:4,watch:2,clear:1,unknown:1});
 const by=new Map(r.rows.map(x=>[x.task.id,x]));
 assert.equal(by.get('a').level,'watch');assert.equal(by.get('b').reasons[0].code,'deadline-overdue');
 assert.equal(by.get('c').reasons.some(x=>x.code==='effort'),true);
 assert.equal(by.get('d').reasons[0].code,'period-overdue');assert.equal(by.get('e').reasons[0].code,'milestone-overdue');
 assert.equal(by.get('h').level,'watch');assert.equal(by.get('g').level,'unknown');assert.equal(JSON.stringify(tasks),before);
});
test('进度偏差使用已过自然日、缺进度不假定落后、功能开关有效',()=>{
 const a=t('a',{taskPeriod:{start:'2028-02-25',end:'2028-03-05'},manualProgress:10}),b=t('b',{taskPeriod:a.taskPeriod}),c=t('c',{deadline:'2028-02-29T12:30',duration:60,manualProgress:75});
 const tasks=[a,b,c],r=run(tasks),by=new Map(r.rows.map(x=>[x.task.id,x]));
 assert.equal(by.get('a').reasons.some(x=>x.code==='progress-gap'),true);assert.equal(by.get('b').level,'clear');assert.equal(by.get('c').level,'watch');
 const hidden=run(tasks,{progress:false});assert.equal(hidden.rows.find(x=>x.task.id==='a').level,'clear');assert.equal(hidden.rows.find(x=>x.task.id==='c').level,'high');
 assert.equal(run([a],{periods:false}).rows[0].level,'unknown');
});
test('依赖冲突、跨清单阻塞、缺失/删除/完成忽略，CPM仅同级排序',()=>{
 const a=t('a',{date:'2028-03-02',listId:'personal'}),b=t('b',{date:'2028-02-29',dependsOn:['a','a','missing','done','deleted']}),c=t('c',{date:'2028-03-02',dependsOn:['skip']}),d=t('d',{deadline:'2028-02-28'}),done=t('done',{status:'completed'}),deleted=t('deleted',{deletedAt:'2028-02-28T00:00:00Z'}),skip=t('skip',{status:'skipped'});
 const r=run([a,b,c,d,done,deleted,skip],{criticalIds:new Set(['d','c'])});
 assert.deepEqual(r.rows.map(x=>x.task.id),['d','b','c']);assert.equal(r.rows[1].reasons.length,2);assert.match(r.rows[1].reasons.find(x=>x.code==='blocked').label,/1 项/);assert.equal(r.rows[2].level,'watch');
});

test('尚未到期的任务也能识别周期与交付日期冲突',()=>{
 const a=t('a',{taskPeriod:{start:'2028-03-03',end:'2028-03-08'},deadline:'2028-03-06'}),b=t('b',{taskPeriod:a.taskPeriod});
 const r=run([a,b],{marks:[{taskId:'b',date:'2028-03-07'}]});
 assert.equal(r.rows.find(r=>r.task.id==='a').reasons[0].code,'period-after-deadline');
 assert.equal(r.rows.find(r=>r.task.id==='b').reasons[0].code,'period-after-milestone');
 assert.equal(run([a,b],{periods:false}).rows.find(r=>r.task.id==='a').level,'clear');
});
