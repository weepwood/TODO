import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,migrateState,completeTask,reopenTask,moveTaskToList} from '../src/core/domain.js';
import {validStatusConfig,effectiveStatus,statusOptions,statusSnapshot,changeTaskStatus,saveStatusConfig,reconcileCustomStatuses} from '../src/core/task-status.js';
import {assertCloudCapacity} from '../src/services/sync-durability.js';
import {previewRules} from '../src/core/workflow-rules.js';
const config={rows:[{id:'custom:analysis',name:'需求分析',stage:'todo',color:'#778396'},{id:'custom:review',name:'待审查',stage:'doing',color:'#6784da'}],defaultId:'custom:analysis'};
const base=()=>{const s=initialState();s.tasks=[newTask('任务','work','2027-01-01','t')];return s};
const list=s=>s.lists.find(l=>l.id==='work');
const change=(s,value)=>changeTaskStatus(s,'t',value,statusSnapshot(s.tasks[0],list(s)));
test('默认待处理、显式状态、完成契约及重复实例独立',()=>{
 const a=saveStatusConfig(base(),'work',config,null);
 assert.equal(effectiveStatus(a.tasks[0],list(a)).id,'custom:analysis');
 assert.equal(statusOptions(list(a))[0].id,'custom:analysis');
 const b=change(a,'custom:review');assert.equal(b.tasks[0].stage,'doing');assert.equal(b.tasks[0].status,'pending');
 assert.equal(changeTaskStatus(b,'t','custom:analysis',statusSnapshot(a.tasks[0],list(a))),b);
 assert.equal(change(b,'done'),b);
 const done=completeTask([{...b.tasks[0],repeat:'daily'}],'t','2027-01-01');
 assert.equal(done[0].status,'completed');assert.equal(done[1].customStage,undefined);
 assert.equal(effectiveStatus(done[1],list(b)).id,'custom:analysis');
 assert.equal(reopenTask(completeTask(b.tasks,'t'),'t')[0].customStage,undefined);
});
test('跨清单、删除和修改类别回退基础阶段，陈旧配置拒绝',()=>{
 const a=change(saveStatusConfig(base(),'work',config,null),'custom:review');
 const moved=moveTaskToList(a,'t','personal');assert.equal(moved.tasks[0].customStage,undefined);assert.equal(Object.hasOwn(moved.tasks[0],'customStage'),false);assert.equal(moved.tasks[0].stage,'doing');
 const direct=reconcileCustomStatuses({...a,tasks:[{...a.tasks[0],listId:'personal'}]});assert.equal(direct.tasks[0].customStage,undefined);
 const removed=saveStatusConfig(a,'work',{rows:[config.rows[0]],defaultId:config.defaultId},config);
 assert.equal(removed.tasks[0].customStage,undefined);assert.equal(removed.tasks[0].stage,'doing');
 assert.equal(saveStatusConfig(removed,'work',config,config),removed);
 const revised=saveStatusConfig(a,'work',{...config,rows:[config.rows[0],{...config.rows[1],stage:'todo'}]},config);
 assert.equal(revised.tasks[0].customStage,undefined);assert.equal(revised.tasks[0].stage,'doing');
 assert.equal(reconcileCustomStatuses({...a,tasks:[{...a.tasks[0],stage:'todo'}]}).tasks[0].customStage,undefined);
 const rule={id:'r',name:'重置',list:'all',condition:'any',action:'todo',enabled:true};
 assert.deepEqual(previewRules(a,[rule],'2027-01-01'),[]);
});
test('配置结构与隔离保护',()=>{
 const a=change(saveStatusConfig(base(),'work',config,null),'custom:review');
 assert.equal(validStatusConfig({...config,defaultId:'custom:review'}),false);
 assert.equal(validStatusConfig({...config,rows:[config.rows[0],{...config.rows[1],name:config.rows[0].name}]}),false);
 assert.equal(validStatusConfig({...config,rows:[{...config.rows[0],name:1}]}),false);
 assert.throws(()=>migrateState(a),/自定义状态实验/);
 assert.throws(()=>assertCloudCapacity(a),/禁止上传/);
 assert.equal(migrateState(a,{allowTaskStatus:true}).tasks[0].customStage.id,'custom:review');
 assert.throws(()=>migrateState({...a,tasks:[{...a.tasks[0],customStage:{listId:'personal',id:'custom:review'}}]},{allowTaskStatus:true}),/任务自定义状态无效/);
});

test('同清单分组保留自定义状态，跨清单只清理绑定且不修改源任务',()=>{
 const a=change(saveStatusConfig(base(),'work',config,null),'custom:review');
 const work=list(a);a.lists=a.lists.map(l=>l===work?{...l,sections:[{id:'s',name:'开发'}]}:l);
 const other=newTask('其他任务','work','2027-01-01','other');
 const task={...a.tasks[0],notes:'原备注',reminderAt:'2027-01-01T08:30',manualProgress:30};
 a.tasks=[task,other];
 const grouped=moveTaskToList(a,'t','work','s');
 assert.deepEqual(grouped.tasks[0],{...task,sectionId:'s'});
 assert.equal(grouped.tasks[1],other);
 assert.equal(moveTaskToList(grouped,'t','work','s'),grouped);
 assert.equal(moveTaskToList(grouped,'t','personal','missing'),grouped);
 const moved=moveTaskToList(grouped,'t','personal');
 const {customStage,...content}=grouped.tasks[0];
 assert.deepEqual(moved.tasks[0],{...content,listId:'personal',sectionId:null});
 assert.equal(Object.hasOwn(moved.tasks[0],'customStage'),false);
 assert.equal(moved.tasks[1],other);
 assert.deepEqual(grouped.tasks[0].customStage,customStage);
 const returned=moveTaskToList(moved,'t','work');
 assert.equal(Object.hasOwn(returned.tasks[0],'customStage'),false);
 assert.equal(effectiveStatus(returned.tasks[0],list(returned)).id,'doing');
 for(const patch of [{status:'completed'},{deletedAt:'2027-01-01'}]){
  const invalid={...a,tasks:[{...task,...patch},other]};
  assert.equal(moveTaskToList(invalid,'t','personal'),invalid);
 }
});
