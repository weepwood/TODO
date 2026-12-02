import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {deadlineEnd} from '../src/core/deadline.js';
import {remainingEffort,deadlineRisk,sortRiskTasks} from '../src/core/task-risk.js';
import {defaultMatrix,normalizeMatrix,effectiveMatrix,matrixEditable,matrixQuadrant,matrixGroups,readMatrix} from '../src/core/matrix-preferences.js';
import {effectiveAdvancedView,sortAdvancedTasks} from '../src/core/advanced-task-view.js';
const today='2028-02-27';
const make=(id,patch={})=>({...newTask(id,'work',today,id),...patch});
test('剩余工时与截止风险使用独立估计，日期型截止含当天，空值最后',()=>{
 const a=make('a',{duration:120,manualProgress:50,deadline:'2028-02-28'}),b=make('b',{duration:480,deadline:a.deadline}),c=make('c',{duration:0}),done=make('done',{status:'completed',deadline:a.deadline});
 assert.equal(remainingEffort(a),60);assert.equal(remainingEffort(b),480);assert.equal(remainingEffort(c),0);assert.equal(remainingEffort(done),undefined);
 assert.equal(deadlineRisk(a),deadlineEnd(a.deadline)-60*60000);
 assert.deepEqual(sortRiskTasks([c,a,done,b],'deadlineRisk').map(t=>t.id),['b','a','c','done']);
 assert.deepEqual(sortRiskTasks([c,a,done,b],'remainingEffort','desc').map(t=>t.id),['b','a','c','done']);
 assert.equal(remainingEffort(make('check',{duration:60,checklist:[{done:true},{done:false}]})),30);
 assert.equal(deadlineRisk(make('empty')),undefined);
 assert.equal(deadlineRisk(make('bad',{deadline:'2027-02-29'})),undefined);
 const list={id:'work'},p=effectiveAdvancedView({listId:'work',sort:{key:'deadlineRisk',order:'asc'}},list);
 assert.deepEqual(sortAdvancedTasks([a,b],p).map(t=>t.id),['b','a']);
 assert.equal(effectiveAdvancedView(p,list,{progress:false}).sort,null);
});
test('四象限默认保持原逻辑，自定义规则互斥、覆盖闰日和无日期',()=>{
 const a=make('a',{priority:2}),b=make('b',{priority:0,date:'',deadline:'2028-02-29T09:00',tags:['tag']}),c=make('c',{priority:3,date:'',deadline:''});
 const p=defaultMatrix();assert.equal(matrixEditable(p),true);
 assert.equal(matrixQuadrant(a,p,today),'urgent');assert.equal(matrixQuadrant(b,p,today),'later');assert.equal(matrixQuadrant(c,p,today),'important');
 const custom=normalizeMatrix({...p,importance:'tag',tagId:'tag',urgency:'deadline',days:2});
 assert.equal(matrixEditable(custom),false);assert.equal(matrixQuadrant(b,custom,today),'urgent');assert.equal(matrixQuadrant(a,custom,today),'later');
 for(const t of [a,b,c])assert.equal(matrixGroups(custom,today).filter(([, ,match])=>match(t)).length,1);
 assert.equal(matrixQuadrant(b,{...custom,days:1},today),'important');
 assert.equal(matrixQuadrant(a,{...custom,urgency:'either'},today),'urgent-low');
});
test('无效规则安全回退但不修改本机设置',()=>{
 const data=initialState(),p=normalizeMatrix({importance:'tag',tagId:'missing',urgency:'deadline',days:7});
 assert.equal(effectiveMatrix(p,data).importance,'priority');assert.equal(p.importance,'tag');
 assert.equal(matrixEditable(p),false);
 assert.deepEqual(readMatrix({getItem:()=>JSON.stringify(p)}),p);
 assert.deepEqual(readMatrix({getItem:()=>'{invalid'}),defaultMatrix());
});
