import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {timelinePeriodProposal,timelinePeriodEditable,timelinePeriodSnapshot,timelinePeriodDraft,applyTimelinePeriod} from '../src/core/timeline-edit.js';
import {historyReducer} from '../src/history.js';
const period={start:'2028-02-27',end:'2028-03-02'};
test('自然日移动保持长度，调整两端及非法日期边界',()=>{
 assert.deepEqual(timelinePeriodProposal(period,'move',2),{start:'2028-02-29',end:'2028-03-04'});
 assert.deepEqual(timelinePeriodProposal(period,'start',2),{start:'2028-02-29',end:'2028-03-02'});
 assert.deepEqual(timelinePeriodProposal(period,'end',-2),{start:'2028-02-27',end:'2028-02-29'});
 assert.equal(timelinePeriodProposal(period,'start',5),null);
 assert.equal(timelinePeriodProposal(period,'end',3660),null);
 assert.equal(timelinePeriodProposal(period,'move',.5),null);
 assert.equal(timelinePeriodProposal({start:'1900-01-01',end:'1900-01-03'},'move',-1),null);
});
test('只改周期、拒绝陈旧和锁定、撤销恢复',()=>{
 const s=initialState(),t={...newTask('任务','work','2028-02-25','a'),taskPeriod:period,deadline:'2028-03-01',duration:45,reminderAt:'2028-02-25T09:00'};
 s.tasks=[t];const expected=timelinePeriodSnapshot(t),next=timelinePeriodProposal(period,'move',2),result=applyTimelinePeriod(s,'a',next,expected);
 assert.deepEqual(result.tasks[0],{...t,taskPeriod:next});
 assert.equal(applyTimelinePeriod(result,'a',period,expected),result);
 for(const patch of [{status:'completed'},{deletedAt:'2028-03-01T00:00:00Z'},{planLocked:true},{date:'2028-02-26'}]){
  const changed={...s,tasks:[{...t,...patch}]};assert.equal(applyTimelinePeriod(changed,'a',next,expected),changed);
 }
 const h=historyReducer({data:s,past:[],future:[]},{type:'edit',value:d=>applyTimelinePeriod(d,'a',next,expected)});
 assert.deepEqual(historyReducer(h,{type:'undo',meta:{id:'undo',at:'2028-02-25T00:00:00Z',source:'undo',session:'test'}}).data.tasks[0].taskPeriod,period);
});
test('无周期任务的初始草稿不改变计划日期',()=>{
 const t=newTask('任务','work','2028-02-25','a'),s={...initialState(),tasks:[t]};
 assert.equal(timelinePeriodEditable(t),true);
 const p=timelinePeriodDraft(t,'2028-03-01');
 assert.deepEqual(p,{start:t.date,end:t.date});
 assert.deepEqual(applyTimelinePeriod(s,'a',p,timelinePeriodSnapshot(t)).tasks[0],{...t,taskPeriod:p});
});
