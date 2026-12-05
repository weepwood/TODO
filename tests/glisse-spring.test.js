import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceSpring} from '../src/design-system/glisse-spring.js';
test('Glisse 弹簧持续收敛，固定目标下与时间分片一致',()=>{
 const a=advanceSpring(0,0,100,.02),b=advanceSpring(...a,100,.03),c=advanceSpring(0,0,100,.05);
 assert.ok(Math.abs(b[0]-c[0])<1e-9&&Math.abs(b[1]-c[1])<1e-9);
 let p=[0,0];for(let i=0;i<120;i++)p=advanceSpring(...p,100,1/60);
 assert.deepEqual(p,[100,0]);
});
test('目标快速反转时继承运动速度并最终停止',()=>{
 const [x,v]=advanceSpring(0,0,100,.035);assert.ok(v>0);
 const next=advanceSpring(x,v,0,.001);assert.ok(next[0]>x&&next[1]>0);
 let p=next;for(let i=0;i<120;i++)p=advanceSpring(...p,0,1/60);
 assert.deepEqual(p,[0,0]);
});
