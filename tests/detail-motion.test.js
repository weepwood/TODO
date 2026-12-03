import test from 'node:test';
import assert from 'node:assert/strict';
import {detailMotion,detailMotionDuration,detailSharedFrames,motion} from '../src/design-system/motion.js';
test('详情独立时长，旧对话框与列表令牌不变',()=>{
 assert.equal(detailMotionDuration('open'),280);assert.equal(detailMotionDuration('open',true),380);
 assert.equal(detailMotionDuration('close'),220);assert.equal(detailMotionDuration('close',true),300);
 assert.equal(detailMotionDuration('switch'),200);assert.equal(detailMotionDuration('switch',true),240);
 assert.equal(motion.exit,140);assert.equal(motion.popup,180);assert.equal(detailMotion.properties,120);
});
test('共享视觉从实际矩形开始并准确到达目标，非法几何降级',()=>{
 const from={x:40,y:70,w:100,h:20},to={x:400,y:100,w:200,h:30};
 const frames=detailSharedFrames(from,to,.7);
 assert.deepEqual(frames[0],{offset:0,transform:'translate(0px, 0px) scale(1, 1)',opacity:.7});
 assert.deepEqual(frames.at(-1),{offset:1,transform:'translate(360px, 30px) scale(2, 1.5)',opacity:0});
 assert.equal(detailSharedFrames(null,to),null);assert.equal(detailSharedFrames({...from,w:0},to),null);assert.equal(detailSharedFrames(from,{...to,x:Infinity}),null);assert.equal(detailSharedFrames(from,{...to,w:2000}),null);
});
