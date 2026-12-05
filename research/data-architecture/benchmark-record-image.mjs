// Synthetic single-run probe, not a disk or production performance benchmark.
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../../src/core/domain.js';
import {openRecordPrototype} from './record-store.mjs';
const state=initialState();
for(let i=0;i<10000;i++)state.tasks.push(newTask('Synthetic task '+i,'inbox','','task:'+i));
const raw=JSON.stringify(state),store=openRecordPrototype();
try{
 let start=performance.now();const reconstructed=store.load(raw);const loadMs=performance.now()-start;
 assert.deepEqual(JSON.parse(reconstructed),state);
 start=performance.now();store.editTasks([{id:'task:5000',expectedRevision:1,patch:{notes:'synthetic edit'}}]);const editMs=performance.now()-start;
 state.tasks[5000].notes='synthetic edit';
 start=performance.now();const result=store.read();const readMs=performance.now()-start;
 assert.deepEqual(JSON.parse(result),state);
 console.log(JSON.stringify({tasks:state.tasks.length,snapshotBytes:Buffer.byteLength(raw),editedPayloadBytes:Buffer.byteLength(JSON.stringify(state.tasks[5000])),loadMs,editMs,readMs,sqlite:'in-memory; no physical write or network measured'},null,2));
}finally{store.close()}
