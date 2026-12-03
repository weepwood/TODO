import test from 'node:test';
import assert from 'node:assert/strict';
import {taskListMotion,taskListPath,sampleTaskListPath} from '../src/design-system/motion.js';
test('列表位移路径有限、首末位置正确、静止起步单调',()=>{
 for(const delta of [-480,-40,0,40,480]){
  const path=taskListPath(delta);assert.equal(path.positions[0],delta);assert.equal(path.positions.at(-1),0);
  assert(path.duration>=taskListMotion.min&&path.duration<=taskListMotion.max);
  for(let i=1;i<path.positions.length;i++)assert(Math.abs(path.positions[i])<=Math.abs(path.positions[i-1])+1e-9);
  assert.deepEqual(sampleTaskListPath(path,path.duration),{offset:0,velocity:0});
 }
 assert.equal(taskListPath(481),null);assert.equal(taskListPath(NaN),null);assert.equal(taskListPath(12,Infinity),null);
});
test('中断接管使用实际线性帧的位移和速度，反向起步方向连续',()=>{
 const path=taskListPath(120),state=sampleTaskListPath(path,80),next=taskListPath(-40+state.offset,state.velocity);
 assert(state.offset>0&&state.offset<120);assert(state.velocity<0);
 assert.equal(next.positions[0],-40+state.offset);assert(sampleTaskListPath(next,0).velocity<0);
 const reverse=taskListPath(-30,state.velocity);assert(reverse.positions[1]<reverse.positions[0]);
 assert.equal(reverse.positions.at(-1),0);
 assert(sampleTaskListPath(path,-1).offset===120);
});
