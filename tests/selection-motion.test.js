import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectionMotion,selectionEase,selectionFrame,selectionKeyframes} from '../src/design-system/motion.js';
const a={x:10,y:20,w:60,h:32},b={x:155,y:20,w:90,h:32};
test('exact endpoints, monotonic easing and finite transform-only frames',()=>{
 assert.deepEqual(selectionFrame(a,b,0),a);assert.deepEqual(selectionFrame(a,b,1),b);
 assert.equal(selectionEase(0),0);assert.equal(selectionEase(1),1);
 for(let i=1;i<=100;i++)assert.ok(selectionEase(i/100)>=selectionEase((i-1)/100));
 const frames=selectionKeyframes(a,b);assert.equal(frames.length,33);assert.equal(frames.at(-1).transform,'translate(0px, 0px) scale(1, 1)');
 for(const f of frames){assert.deepEqual(Object.keys(f),['offset','transform']);assert.doesNotMatch(f.transform,/NaN|Infinity/)}
});
test('leading edge moves first in both directions, cross axis compression is bounded',()=>{
 const r=selectionFrame(a,b,.15);assert.equal(r.x,a.x);assert.ok(r.x+r.w>a.x+a.w);
 const back=selectionFrame(b,a,.15);assert.equal(back.x+back.w,b.x+b.w);assert.ok(back.x<b.x);
 assert.ok(Math.abs(selectionFrame(a,b,.5).h-32*.85)<1e-6);
 assert.ok(Math.abs(selectionFrame(a,b,.5,{compression:.10}).h-32*.90)<1e-6);
 const c={x:10,y:150,w:60,h:40},vertical=selectionFrame(a,c,.15,{axis:'y'});assert.equal(vertical.y,a.y);assert.ok(vertical.y+vertical.h>a.y+a.h);
 for(let i=0;i<=100;i++){const v=selectionFrame(b,a,i/100);assert.ok(v.w>0&&v.h>0)}
});
test('interrupting starts exactly from the current shape, duration contract',()=>{
 const current=selectionFrame(a,b,.38),frames=selectionKeyframes(current,a);
 assert.deepEqual(selectionFrame(current,a,0),current);
 assert.equal(frames[0].transform,'translate('+(current.x-a.x)+'px, '+(current.y-a.y)+'px) scale('+current.w/a.w+', '+current.h/a.h+')');
 assert.equal(selectionMotion.mobile,420);assert.equal(selectionMotion.desktop,280);assert.equal(selectionMotion.keyboard,180);assert.equal(selectionMotion.reduced,150);
});
