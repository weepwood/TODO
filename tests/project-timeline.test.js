import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {timelineWindow,timelineProjection,timelineTaskWindow,timelinePage,normalizeTimelinePreferences,readTimelinePreferences,timelineDayWidth,timelineStartFor,timelineAnchor,timelineScrollFor,timelineTicks,TIMELINE_SCALES} from '../src/core/project-timeline.js';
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

test('日周月尺度使用真实自然日边界，周一对齐，闰年月份及部分月份准确',()=>{
 const w=timelineWindow('2028-02-25',84),weeks=timelineTicks(w,'week','2028-02-29');
 assert.equal(weeks[0].length,3);assert.equal(weeks[1].start,'2028-02-28');assert.equal(weeks[1].length,7);assert.equal(weeks[1].today,true);
 assert.equal(weeks.reduce((n,t)=>n+t.length,0),84);
 const months=timelineTicks(w,'month','2028-02-29');assert.deepEqual(months.map(t=>[t.key,t.length]),[['2028-02',5],['2028-03',31],['2028-04',30],['2028-05',18]]);
 assert.equal(months[0].today,true);
 assert.equal(timelineTicks(w,'day','2028-02-29').length,84);
 assert.equal(timelineTicks(w,'day','2028-02-29')[1].weekend,true);
 assert.equal(timelineWindow(timelineStartFor('9998-12-31','month'),180).end,'9998-12-31');
});
test('缩放保留左侧可见日期及日内位置，尺度切换锚点及配置有界',()=>{
 const w=timelineWindow('2028-02-25',28),a=timelineAnchor(w,44*4.25,44);
 assert.deepEqual(a,{date:'2028-02-29',fraction:.25});
 assert.equal(timelineScrollFor(w,a,66),66*4.25);
 const month=timelineWindow(timelineStartFor(a.date,'month'),TIMELINE_SCALES.month.days);
 assert.equal(month.start,'2028-02-29');assert.equal(timelineScrollFor(month,a,8),2);
 assert.deepEqual(normalizeTimelinePreferences({scale:'bad',zoom:999}),{scale:'day',zoom:160,completed:false,cpmAssumeOneDay:false,dependencies:false,phases:false,showMilestones:false,cpm:false,risk:false,overview:false,milestones:[],presets:[]});
 assert.deepEqual(readTimelinePreferences({getItem:()=>'{bad'}),{scale:'day',zoom:100,completed:false,cpmAssumeOneDay:false,dependencies:false,phases:false,showMilestones:false,cpm:false,risk:false,overview:false,milestones:[],presets:[]});
 assert.deepEqual(normalizeTimelinePreferences({scale:'week',zoom:20}),{scale:'week',zoom:60,completed:false,cpmAssumeOneDay:false,dependencies:false,phases:false,showMilestones:false,cpm:false,risk:false,overview:false,milestones:[],presets:[]});
 assert.equal(timelineDayWidth({scale:'week',zoom:125}),20);
});
