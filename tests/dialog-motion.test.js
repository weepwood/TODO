import test from 'node:test';import assert from 'node:assert/strict';
import {dialogMotion,dialogAnchorOffset,motion,detailMotion} from '../src/design-system/motion.js';
import {resumeGestureOffset,gestureAction} from '../src/core/touch-gesture.js';
test('弹窗独立参数与有界锚点几何',()=>{
 assert.equal(dialogMotion.open,300);assert.equal(dialogMotion.sheetOpen,380);assert.equal(dialogMotion.close,220);assert.equal(dialogMotion.sheetClose,280);assert.equal(motion.exit,140);assert.equal(detailMotion.open,280);
 const target={x:300,y:200,w:400,h:300};assert.deepEqual(dialogAnchorOffset({x:0,y:0,w:30,h:30},target),{x:-96,y:-96,scale:.94});assert.deepEqual(dialogAnchorOffset({x:700,y:650,w:40,h:40},target),{x:96,y:96,scale:.94});assert.equal(dialogAnchorOffset(null,target),null);assert.equal(dialogAnchorOffset({x:0,y:0,w:0,h:30},target),null);
});
test('入场途中抓取大位移不跳变、不改变关闭动作阈值',()=>{
 assert.equal(resumeGestureOffset(280,0,0,'y','sheet'),280);assert.equal(resumeGestureOffset(280,0,-40,'y','sheet'),240);assert.equal(resumeGestureOffset(280,0,30,'y','sheet'),310);assert.equal(gestureAction(0,30,'y','sheet'),null);assert.equal(gestureAction(0,80,'y','sheet'),'dismiss');
});
