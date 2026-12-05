import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {validHistoryJournal,validFieldEvidence} from '../src/core/history-evidence.ts';
import {buildHistoryPreview,prepareHistory} from '../src/core/operation-history.ts';
const now=new Date('2026-12-05T10:00:00Z');
const evidence=value=>({present:true,value});
const change=(before,after)=>({before:evidence(before),after:evidence(after)});
const journal=rows=>({head:1,intact:true,entries:[{version:1,source:'cli',requestId:null,groupId:null,body:{rows,protectedWorkspace:[]}}]});
const request={op:'history-preview',version:1};
test('native list and detail shapes, absent optional field versus explicit null',async()=>{
 const task={...newTask('Synthetic','inbox','','a'),priority:3,planMinutes:null};
 const d={...initialState(),tasks:[task]};
 const j=journal([{id:'a',fields:{planMinutes:{before:{present:false},after:evidence(null)}}}]);
 assert(validHistoryJournal(j));assert(validHistoryJournal({...j,entries:[{...j.entries[0],body:null}]}));
 assert(validFieldEvidence('planMinutes',{present:false}));assert(validFieldEvidence('planMinutes',evidence(null)));
 assert(!validFieldEvidence('priority',{present:false}));assert(!validFieldEvidence('planMinutes',{present:false,value:null}));
 const p=await buildHistoryPreview(d,request,j,now);assert.equal(Object.hasOwn(p.next.tasks[0],'planMinutes'),false);
 assert.equal(Object.hasOwn(task,'planMinutes'),true);
});
test('malformed native evidence rejects before any compensation is applied',async()=>{
 const task={...newTask('Synthetic','inbox','','a'),priority:3};
 const d={...initialState(),tasks:[task]},original=structuredClone(d);
 for(const rows of [
  [{id:'a',fields:{priority:change('0',3)}}],
  [{id:'a',fields:{priority:{before:{present:true},after:evidence(3)}}}],
  [{id:'a',fields:{priority:{before:{present:false},after:evidence(3)}}}],
  [{id:'a',fields:{notes:change('old','new')}}],
  [{id:'a',fields:{tags:change({},[])}}],
  [{id:'a',fields:{priority:change(0,3)},activityUncertain:'false'}],
  [{id:'a',fields:{priority:change(0,3)}},{id:'a',fields:{priority:change(1,3)}}],
  [{id:'a',created:true}],
  [{id:'a',lifecycle:{afterHash:'proof',fields:{status:change('pending','completed')}}}]
 ]){
  const j=journal(rows);assert(!validHistoryJournal(j));
  await assert.rejects(buildHistoryPreview(d,request,j,now),e=>e.code==='HISTORY_GAP');
  assert.deepEqual(d,original);
 }
 const good=journal([{id:'a',fields:{priority:change(0,3)}}]);
 const duplicate={...good,entries:[...good.entries,...good.entries]};
 await assert.rejects(buildHistoryPreview(d,request,duplicate,now),e=>e.code==='HISTORY_GAP');
});
test('read-only list does not require detail; recovery requires a continuous detailed range',async()=>{
 const d=initialState(),j={head:1,intact:true,entries:[{version:1,source:'local',body:null,gap:false}]};
 const result=await prepareHistory(d,{op:'history-list'},'req',now,{journal:j});
 assert.equal(result.next,d);assert.deepEqual(result.result.entries,j.entries);
 await assert.rejects(buildHistoryPreview(d,request,j,now),e=>e.code==='HISTORY_GAP');
});
