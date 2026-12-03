import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState,completeTask,reopenTask,reconcile} from '../src/core/domain.js';
import {historyReducer} from '../src/history.js';
import {recordTaskChanges,validActivity} from '../src/core/task-activity.js';
import {acyclicTaskLinks} from '../src/core/advanced.js';
const today='2026-12-04',at=today+'T12:00:00Z';
const task=(id,fields={})=>({...newTask(id,'inbox',today,id),...fields});
const fixture=tasks=>({...initialState(),tasks});
const meta={id:'op',at,source:'manual',session:'test'};
test('提交任务关系时再次校验完整图，拒绝陈旧的双向关系及不存在的目标',()=>{
 const a=task('a'),b=task('b',{parentId:'a',dependsOn:['a']}),s=fixture([a,b]),h={data:s,past:[],future:[]};
 for(const fields of [{parentId:'b'},{dependsOn:['b']},{parentId:'missing'},{dependsOn:['missing']}])assert.equal(historyReducer(h,{type:'edit',value:d=>({...d,tasks:d.tasks.map(t=>t.id==='a'?{...t,...fields}:t)}),meta}),h);
});
test('删除任务提交后父子和依赖引用立即清理，而历史系列标识保留',()=>{
 const a=task('a',{deletedAt:at}),b=task('b',{parentId:'a',dependsOn:['a'],seriesId:'a',previousId:'a'}),s=fixture([a,b]);
 const h=historyReducer({data:s,past:[],future:[]},{type:'edit',value:d=>({...d,tasks:d.tasks.filter(t=>t.id!=='a')}),meta});
 assert.equal(h.data.tasks[0].parentId,null);assert.deepEqual(h.data.tasks[0].dependsOn,[]);assert.equal(h.data.tasks[0].seriesId,'a');assert.equal(h.data.tasks[0].previousId,'a');
 assert.deepEqual(migrateState(JSON.parse(JSON.stringify(h.data))),JSON.parse(JSON.stringify(h.data)));
});
test('单次多字段变更产生的活动记录必须符合自身导入契约',()=>{
 const old=task('a',{planMinutes:60,planSegments:[],planLocked:false,points:3,manualProgress:20,links:[],deadline:'2026-12-05',extraReminders:[]});
 const next={...old,title:'changed',priority:3,stage:'doing',listId:'work',sectionId:'s',date:'2026-12-05',time:'09:00',duration:45,planMinutes:90,planSegments:[{id:'s',date:'2026-12-06',time:'09:00',minutes:20}],planLocked:true,points:4,reminderAt:'2026-12-05T08:00',extraReminders:[{id:'r',at:'2026-12-05T07:00',sentAt:null}],repeat:'weekly',interval:2,weekdays:[1],repeatUntil:'2027-01-01',repeatCount:4,miss:'skip',reset:'03:00',tags:['tag'],notes:'notes',checklist:[{id:'c',text:'check',done:false}],links:[{name:'example',url:'https://example.invalid/'}],parentId:'b',dependsOn:['b'],deadline:'2026-12-06',manualProgress:30,customStage:{listId:'work',id:'custom:x'},customValues:[{}],taskPeriod:{start:'2026-12-04',end:'2026-12-06'},relativeReminders:[{id:'rr',anchor:'start',minutes:5}],monthlyRule:{kind:'day',day:5},seriesHold:{count:0,miss:'skip'}};
 const result=recordTaskChanges(fixture([old]),fixture([next]),meta);
 assert.ok(validActivity(result.tasks[0].activity));assert.ok(result.tasks[0].activity.flatMap(e=>e.changes).length>32);
});

test('历史实例不能重开为第二个活动待办，回收站恢复遵守相同约束',async()=>{
 const older=task('older',{repeat:'daily',date:'2026-12-03'}),current=task('current',{status:'completed',stage:'done',completedAt:at,seriesId:'older',previousId:'older',occurrenceIndex:2});
 const rows=[older,current];assert.equal(reopenTask(rows,'current'),rows);
 const {restoreTask}=await import('../src/core/domain.js');
 const deleted=[older,{...current,status:'pending',stage:'todo',completedAt:null,deletedAt:at}];
 assert.equal(restoreTask(deleted,'current'),deleted);
 const historical=[older,{...current,deletedAt:at}];assert.equal(restoreTask(historical,'current')[1].deletedAt,null);
 const ordinary=[task('ordinary',{deletedAt:at})];assert.equal(restoreTask(ordinary,'ordinary')[0].deletedAt,null);
});

test('固定种子状态机：随机任务操作始终保持关系、导入、系列和积分不变量',async()=>{
 const {restoreTask,purgeTask,moveTaskToList,dayKey,shiftDay}=await import('../src/core/domain.js');
 const {summarizePoints}=await import('../src/core/points.js');
 const day=dayKey();
 for(let seed=1;seed<=24;seed++){
  let x=seed,h={data:fixture([task('root',{date:day,seriesStart:day,repeat:'daily',repeatCount:10,points:4})]),past:[],future:[]};
  const rand=n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n};
  for(let step=0;step<180;step++){
   const state=h.data,rows=state.tasks,t=rows[rand(rows.length||1)],other=rows[rand(rows.length||1)],operation=rand(12);
   const m={...meta,id:'random-'+seed+'-'+step,at:new Date(Date.parse(at)+step*1000).toISOString()};
   let candidate=state,kind='edit';
   if(operation===0||!rows.length)candidate={...state,tasks:[...rows,task('random-'+seed+'-'+step,{date:day,seriesStart:day,points:rand(21)-10,repeat:rand(3)===0?'daily':'none',repeatCount:5})]};
   else if(operation===1)candidate={...state,tasks:rows.map(r=>r===t?{...r,parentId:other.id}:r)};
   else if(operation===2)candidate={...state,tasks:rows.map(r=>r===t?{...r,dependsOn:[...r.dependsOn,other.id]}:r)};
   else if(operation===3){const next=completeTask(rows,t.id,day);if(next!==rows)candidate={...state,tasks:next}}
   else if(operation===4){const next=reopenTask(rows,t.id);if(next!==rows)candidate={...state,tasks:next}}
   else if(operation===5&&!t.deletedAt)candidate={...state,tasks:rows.map(r=>r===t?{...r,deletedAt:m.at}:r)};
   else if(operation===6){const next=restoreTask(rows,t.id);if(next!==rows)candidate={...state,tasks:next}}
   else if(operation===7){candidate=purgeTask(state,t.id);kind='system'}
   else if(operation===8)kind='undo';
   else if(operation===9)kind='redo';
   else if(operation===10)candidate=moveTaskToList(state,t.id,rand(2)?'work':'inbox');
   else if(operation===11){const next=reconcile(rows,shiftDay(day,rand(5)));if(next!==rows){candidate={...state,tasks:next};kind='system'}}
   h=historyReducer(h,{type:kind,value:candidate,meta:{...m,source:['undo','redo'].includes(kind)?kind:'manual'}});
   const s=h.data,ids=new Set(s.tasks.map(r=>r.id)),active=new Set(),context='seed '+seed+' step '+step+' op '+operation;
   assert.equal(ids.size,s.tasks.length,context);
   assert.ok(acyclicTaskLinks(s.tasks,'parentId')&&acyclicTaskLinks(s.tasks),context);
   for(const row of s.tasks){
    assert.ok(row.parentId===null||ids.has(row.parentId),context);
    assert.ok(row.dependsOn.every(id=>ids.has(id))&&new Set(row.dependsOn).size===row.dependsOn.length,context);
    if(!row.deletedAt&&row.status==='pending'){const key=row.seriesId||row.id;assert.ok(!active.has(key),context);active.add(key)}
    if(row.activity)assert.ok(validActivity(row.activity),context);
   }
   const snapshot=JSON.parse(JSON.stringify(s));assert.deepEqual(migrateState(snapshot),snapshot,context);
   const expected=s.tasks.filter(r=>!r.deletedAt&&r.status==='completed'&&r.completedAt&&dayKey(new Date(r.completedAt))<=day).reduce((n,r)=>n+(r.points||0),0);
   assert.equal(summarizePoints(s.tasks,{since:'1900-01-01',today:day}).total.net,expected,context);
   assert.ok(h.past.length<=30,context);
   if(operation===7&&candidate!==state){assert.equal(h.past.length,0,context);assert.equal(h.future.length,0,context)}
  }
 }
});

test('关系选择器拒绝陈旧依赖数组与已删除或完成的新增目标',async()=>{
 const {validRelationPatch}=await import('../src/core/advanced.js');
 const a=task('a'),b=task('b'),c=task('c'),current={...a,dependsOn:['b']};
 assert.equal(validRelationPatch([current,b,c],current,a,{dependsOn:['c']}),false);
 assert.equal(validRelationPatch([current,b,c],current,current,{dependsOn:['b','c']}),true);
 for(const target of [{...c,deletedAt:at},{...c,status:'completed'}]){
  assert.equal(validRelationPatch([current,b,target],current,current,{parentId:'c'}),false);
  assert.equal(validRelationPatch([current,b,target],current,current,{dependsOn:['b','c']}),false);
 }
 assert.equal(validRelationPatch([current,{...b,deletedAt:at}],current,current,{dependsOn:[]}),true);
});
