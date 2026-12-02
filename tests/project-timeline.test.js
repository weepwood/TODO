import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {timelineWindow,timelineProjection,timelineTaskWindow,timelinePage} from '../src/core/project-timeline.js';
const t=(id,p={})=>({...newTask(id,'work','',id),...p});
test('28天自然日刻度跨闰月，周期端点包含，窗口边界裁剪',()=>{
 const w=timelineWindow('2028-02-25',7);assert.equal(w.end,'2028-03-02');assert.equal(w.dates[4],'2028-02-29');
 assert.equal(timelineWindow('2027-02-29'),null);assert.equal(timelineWindow('2028-01-01',367),null);
 const a=t('a',{date:'2028-03-08',taskPeriod:{start:'2028-02-22',end:'2028-03-05'},manualProgress:60});
 const p=timelineProjection([a],w,{periods:true});assert.equal(p.rows.length,1);
 assert.deepEqual([p.rows[0].offset,p.rows[0].length,p.rows[0].clippedStart,p.rows[0].clippedEnd,p.rows[0].progress],[0,7,true,true,60]);
 assert.equal(timelineProjection([a],w,{periods:false}).outside,1);
});
test('计划日期与截止独立，过滤不丢未安排及范围外任务，完成和回收站区分',()=>{
 const w=timelineWindow('2028-02-25',7);
 const a=t('a',{date:'2028-02-26',deadline:'2028-02-28'}),b=t('b',{deadline:'2028-02-27'}),c=t('c',{date:'2028-03-10'}),d=t('d',{status:'completed',date:'2028-02-27'}),e=t('e',{date:'2028-02-25',deletedAt:'2028-02-25T12:00:00Z'}),f=t('f',{date:'2028-02-25',listId:'personal'});
 const p=timelineProjection([a,b,c,d,e,f],w,{listId:'work',periods:true});
 assert.equal(p.total,3);assert.equal(p.outside,1);assert.deepEqual(p.unscheduled.map(t=>t.id),['b']);
 assert.deepEqual([p.rows[0].kind,p.rows[0].offset,p.rows[0].length],['plan',1,1]);
 assert.equal(timelineTaskWindow(b,true),null);
 const q=timelineProjection([a,b,c,d,e,f],w,{listId:'work',completed:true,progress:false});assert.equal(q.total,4);assert.deepEqual(q.rows.map(r=>r.progress),[null,null]);
});
test('分页有界，数据变化后页码安全回退',()=>{
 const rows=Array.from({length:121},(_,i)=>i);assert.deepEqual(timelinePage(rows,9),{index:2,pages:3,rows:rows.slice(100)});
 assert.deepEqual(timelinePage([],3),{index:0,pages:1,rows:[]});
});
