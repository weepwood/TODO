import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {blockers,canLink} from '../src/core/advanced.js';
import {timelineWindow,timelineProjection} from '../src/core/project-timeline.js';
import {dependencyTiming,timelineDependencies,timelineEdgeSelection,dependencyPath,MAX_TIMELINE_EDGES} from '../src/core/timeline-dependencies.js';
const t=(id,date,patch={})=>({...newTask(id,'work',date,id),...patch});
test('当前页关联、页外前置、已完成/跳过/删除及缺失保持领域语义',()=>{
 const a=t('a','2028-02-26'),b=t('b','2028-02-25',{dependsOn:['a','c','d','e','f','g','missing','a']}),c=t('c','2028-03-15'),d=t('d','2028-02-25',{status:'completed'}),e=t('e','',{status:'skipped'}),f=t('f','2028-02-25',{deletedAt:'2028-02-25T00:00:00Z'}),g=t('g','2028-02-27');
 const tasks=[a,b,c,d,e,f,g],p=timelineProjection(tasks,timelineWindow('2028-02-25',7)),page=p.rows.filter(r=>r.task.id!=='g');
 const graph=timelineDependencies(tasks,p.rows,page),incident=graph.incidents.get('b');
 assert.equal(incident.incoming.length,7);assert.equal(incident.blocked,new Set(blockers(tasks,b).map(t=>t.id)).size);
 assert.deepEqual(incident.incoming.map(e=>e.source),['visible','outside','outside','unscheduled','deleted','page','missing']);
 assert.equal(incident.conflicts,3);assert.equal(timelineEdgeSelection(graph,'b').hidden,6);
 assert.equal(timelineEdgeSelection(graph).lines.length,1);assert.equal(graph.incidents.get('a').outgoing[0].toId,'b');
 assert.equal(canLink(tasks,'a','b'),false);
});
test('两端明确周期同日重叠，普通单日计划同日不推断时序，已完成或无日期不报冲突',()=>{
 const a=t('a','2028-02-26',{taskPeriod:{start:'2028-02-25',end:'2028-02-29'}}),b=t('b','2028-02-26',{taskPeriod:{start:'2028-02-29',end:'2028-03-03'}});
 assert.equal(dependencyTiming(a,b,true),'overlap');
 assert.equal(dependencyTiming(a,b,false),'same-day');
 assert.equal(dependencyTiming(a,{...b,taskPeriod:{start:'2028-03-01',end:'2028-03-03'}},true),'ordered');
 assert.equal(dependencyTiming({...a,status:'completed'},b,true),'unknown');
 assert.equal(dependencyTiming(a,t('c',''),true),'unknown');
 assert.equal(dependencyTiming(t('d','2028-03-02'),b,false),'overlap');
});
test('线条有界且聚焦直接关联，冲突优先，不改任务',()=>{
 const tasks=Array.from({length:20},(_,i)=>t(String(i),'2028-02-25',{dependsOn:Array.from({length:i},(_,j)=>String(j))}));
 const rows=timelineProjection(tasks,timelineWindow('2028-02-25',7)).rows,graph=timelineDependencies(tasks,rows,rows);
 const all=timelineEdgeSelection(graph);assert.equal(all.total,190);assert.equal(all.lines.length,MAX_TIMELINE_EDGES);assert.equal(all.omitted,70);
 assert.equal(timelineEdgeSelection(graph,'19').lines.length,19);
 assert.deepEqual(tasks[19].dependsOn,Array.from({length:19},(_,j)=>String(j)));
 assert.match(dependencyPath({right:200,y:55},{left:300,y:110},190,600),/^M 200 55 .* H 300$/);
 assert.match(dependencyPath({right:400,y:110},{left:210,y:55},190,600),/^M 400 110 .* H 210$/);
});
