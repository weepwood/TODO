import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,nextOccurrence,completeTask,migrateState} from '../src/core/domain.js';
import {calendarProjection,calendarEventMatches,calendarDensity,monthDays} from '../src/core/calendar-projection.js';
const task=(date,fields={})=>({...newTask('测试','work',date),repeat:'monthly',...fields});
test('年度规则复用旧月周期字段，闰日回退后保留原锚点',()=>{
 const t=task('2024-02-29',{interval:12});
 const state=initialState();state.tasks=[t];
 assert.equal(migrateState(state).tasks[0].repeat,'monthly');
 assert.equal(nextOccurrence(t,t.date),'2025-02-28');
 let rows=[t],current=t;
 for(const year of [2025,2026,2027,2028]){
  rows=completeTask(rows,current.id,current.date);
  current=rows.find(r=>r.status==='pending');
  assert.equal(current.date,year+'-02-'+(year===2028?'29':'28'));
 }
});
test('预测尊重次数、截止、暂停、冲突与完成后规则且不修改数据',()=>{
 const t=task('2028-01-31',{repeatCount:4,repeatUntil:'2028-03-31'});
 const held=task('2028-01-01',{seriesHold:{count:0,miss:'keep'},repeatCount:1});
 const completion=task('2028-01-01',{repeat:'completion'});
 const rows=[t,held,completion],snapshot=JSON.stringify(rows);
 assert.deepEqual(calendarProjection(rows,'2028-01-01','2029-01-01').rows.map(r=>r.date),['2028-02-29','2028-03-31']);
 assert.equal(JSON.stringify(rows),snapshot);
 const duplicate={...t,id:'duplicate',seriesId:t.id,date:'2028-02-29'};
 assert.equal(calendarProjection([t,duplicate],'2028-01-01','2029-01-01').rows.length,0);
});
test('预测只产生未来可见日期，安全上限显式报告',()=>{
 const t=task('2028-01-01',{repeat:'daily'});
 const result=calendarProjection([t],'2028-01-01','2028-02-01',{today:'2028-01-10',maxRows:2});
 assert.deepEqual(result.rows.map(r=>r.date),['2028-01-10','2028-01-11']);assert.equal(result.truncated,true);
 assert.equal(calendarProjection([t],'2028-02-01','2028-01-01').rows.length,0);
});
test('统一内容、清单和标签筛选，年度密度与闰年日期',()=>{
 const t=task('2028-02-29',{tags:['a']});const owners=new Map([[t.id,t]]);
 const e={id:t.id,start:'2028-02-29T09:00',extendedProps:{task:true}};
 const external={id:'x',start:'2028-02-29',allDay:true};
 const forecast={id:'forecast',start:'2028-02-29',extendedProps:{forecast:true,ownerId:t.id}};
 assert.equal(calendarEventMatches(e,{kind:'task',listId:'work',tagId:'a'},owners),true);
 assert.equal(calendarEventMatches(forecast,{kind:'forecast',listId:'work',tagId:'a'},owners),true);
 assert.equal(calendarEventMatches(external,{kind:'all',listId:'work',tagId:''},owners),false);
 assert.equal(calendarDensity([e,external,forecast],2028).get('2028-02-29'),3);
 assert.equal(monthDays(2028,2).filter(Boolean).length,29);
 assert.equal(monthDays(2027,2).filter(Boolean).length,28);
});
test('月末沿用旧锚点，固定日期在短月夹取后恢复',()=>{
 const t=task('2027-01-15',{anchor:31,repeatCount:4});
 assert.deepEqual(calendarProjection([t],'2027-01-01','2028-01-01').rows.map(r=>r.date),['2027-02-28','2027-03-31','2027-04-30']);
 const fixed=task('2028-01-30',{anchor:30,repeatCount:3});
 assert.deepEqual(calendarProjection([fixed],'2028-01-01','2029-01-01').rows.map(r=>r.date),['2028-02-29','2028-03-30']);
});
