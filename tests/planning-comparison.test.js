import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planningComparison} from '../src/core/planning-comparison.js';
test('计划占位与实际累计按任务和开始日期归集，不制造暂停区间',()=>{
 const date='2028-02-29',tasks=[{id:'a',title:'甲'},{id:'b',title:'乙',deletedAt:'x'}];
 const segments=[{id:'a',segmentMinutes:30},{id:'segment',ownerId:'a',segmentMinutes:15},{id:'external',external:true,segmentMinutes:90}];
 const sessions=[{taskId:'a',mode:'focus',startedAt:date+'T09:00:00',seconds:1200},{taskId:'a',mode:'stopwatch',startedAt:date+'T11:00:00',seconds:35},{taskId:null,mode:'focus',startedAt:date+'T12:00:00',seconds:60},{taskId:'b',mode:'focus',startedAt:date+'T13:00:00',seconds:60},{taskId:'missing',mode:'focus',startedAt:date+'T13:00:00',seconds:60},{taskId:'a',mode:'break',startedAt:date+'T10:00:00',seconds:300},{taskId:'a',mode:'focus',startedAt:'2028-02-28T23:58:00',seconds:600},{taskId:'a',mode:'focus',startedAt:'bad',seconds:600}];
 const r=planningComparison(segments,sessions,tasks,date);
 assert.equal(r.plannedMinutes,45);assert.equal(r.actualSeconds,1415);assert.equal(r.sessions,5);
 assert.deepEqual(r.rows[0],{taskId:'a',title:'甲',available:true,plannedMinutes:45,actualSeconds:1235,sessions:2});
 assert.equal(r.rows.find(r=>r.taskId==='b').available,false);assert.equal(r.rows.find(r=>r.taskId==='missing').title,'已移除任务');assert.equal(r.rows.find(r=>r.taskId===null).title,'未绑定任务');
 assert.equal(planningComparison(segments,sessions,tasks,'bad').rows.length,0);
});
