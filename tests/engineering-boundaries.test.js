import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState} from '../src/core/domain.js';
import {canLink,acyclicTaskLinks} from '../src/core/advanced.ts';
import {settleFocus,startFocusTimer,changeFocusTimer,focusTimerKey} from '../src/core/focus-engine.js';
const now=Date.parse('2026-12-04T00:00:00Z');
const timer={mode:'focus',elapsed:0,target:60,startedAt:now,createdAt:new Date(now).toISOString(),taskId:null};
test('导入拒绝不可表示计时时间、结束时刻溢出及无效历史日期，保留合法旧格式',()=>{
 for(const change of [{startedAt:-1e20},{createdAt:'bad'},{startedAt:8640000000000000,target:60}])assert.throws(()=>migrateState({...initialState(),timer:{...timer,...change}}),/计时器无效/);
 assert.throws(()=>migrateState({...initialState(),sessions:[{id:'bad',mode:'focus',taskId:null,seconds:60,startedAt:'not-a-date'}]}),/专注记录无效/);
 const old={...initialState(),timer:{...timer,createdAt:'2026-12-04T00:00:00'},sessions:[{id:'old',mode:'stopwatch',taskId:null,startedAt:'2026-12-03T00:00:00',seconds:86400}]};assert.deepEqual(migrateState(old).timer,old.timer);assert.deepEqual(migrateState(old).sessions,old.sessions);
});
test('运行时异常时钟不能触发RangeError或生成虚假专注记录',()=>{
 const invalid={...initialState(),timer:{...timer,startedAt:-1e20}};assert.equal(settleFocus(invalid,now),invalid);
 const base=initialState();assert.equal(startFocusTimer(base,{mode:'focus',minutes:1,now:1e20}),base);assert.equal(startFocusTimer(base,{mode:'focus',minutes:1,now:8640000000000000}),base);
 const paused={...base,timer:{...timer,startedAt:null}};assert.equal(changeFocusTimer(paused,{action:'resume',key:focusTimerKey(paused.timer),now:-1e20}),paused);assert.equal(changeFocusTimer(paused,{action:'resume',key:focusTimerKey(paused.timer),now:8640000000000000}),paused);
 const s={...base,timer};assert.equal(settleFocus(s,1e20),s);assert.equal(settleFocus(s,now+60000).sessions.length,1);
});
test('图校验与既有逐节点算法对照：随机有向图、重复边、孤立节点、两类关系独立',()=>{
 let seed=71234;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let run=0;run<200;run++){const tasks=Array.from({length:20},(_,i)=>({id:'t'+i,parentId:rand()<.5?'t'+Math.floor(rand()*20):null,dependsOn:Array.from({length:Math.floor(rand()*4)},()=>rand()<.1?'missing':'t'+Math.floor(rand()*20))}));
 for(const field of ['parentId','dependsOn']){const expected=tasks.every(t=>(field==='parentId'?(t.parentId?[t.parentId]:[]):t.dependsOn).every(target=>canLink(tasks,t.id,target,field)));assert.equal(acyclicTaskLinks(tasks,field),expected,'run '+run+' '+field)}}
});
test('万级长链校验，无递归栈溢出；末尾闭环拒绝；缺失引用仍按原契约清理',()=>{
 const base=initialState(),n=10000;const tasks=Array.from({length:n},(_,i)=>({...newTask('chain-'+i,'inbox','','t'+i),dependsOn:i?['t'+(i-1)]:['missing'],parentId:i?'t'+(i-1):null}));
 const out=migrateState({...base,tasks});assert.equal(out.tasks.length,n);assert.deepEqual(out.tasks[0].dependsOn,[]);assert.equal(out.tasks.at(-1).parentId,'t'+(n-2));
 const cycle=[{...tasks[0],dependsOn:['t'+(n-1)]},...tasks.slice(1)];assert.throws(()=>migrateState({...base,tasks:cycle}),/任务依赖循环/);
 const parentCycle=[{...tasks[0],parentId:'t'+(n-1)},...tasks.slice(1)];assert.throws(()=>migrateState({...base,tasks:parentCycle}),/子任务循环/);
});
