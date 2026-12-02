import {test} from 'node:test';
import assert from 'node:assert/strict';
import {popupOrigin,popupTransform,popupStagger,popoverMotion} from '../src/design-system/motion.js';
test('四向定位保持真实锚点和目标尺寸，长触发器裁剪至目标范围',()=>{
 const source={x:100,y:100,w:80,h:32};
 for(const [side,target] of Object.entries({bottom:{x:80,y:138,w:180,h:200},top:{x:80,y:0,w:180,h:94},left:{x:0,y:80,w:94,h:180},right:{x:186,y:80,w:140,h:180}})){
  const start=popupOrigin(source,target,side);assert.equal(start.w,80);assert.equal(start.h,32);assert.ok(start.x>=target.x&&start.x+start.w<=target.x+target.w);assert.ok(start.y>=target.y&&start.y+start.h<=target.y+target.h);assert.equal(side==='bottom'?start.y:side==='top'?start.y+start.h:side==='right'?start.x:start.x+start.w,side==='bottom'?target.y:side==='top'?target.y+target.h:side==='right'?target.x:target.x+target.w);assert.equal(popupTransform(target,target),'translate(0px, 0px) scale(1, 1)');assert.doesNotMatch(popupTransform(start,target),/NaN|Infinity/);
 }
 assert.deepEqual(popupOrigin({x:0,y:0,w:400,h:20},{x:0,y:20,w:100,h:90}),{x:0,y:20,w:100,h:20,side:'bottom'});
 assert.equal(popupOrigin(source,{x:0,y:0,w:0,h:5}),null);
 assert.equal(popupOrigin(null,source),null);
});
test('条目延迟25ms，限定首屏数量，最后一项在主体结束前完成',()=>{
 for(const d of [260,390]){
  const t=popupStagger(100,d);assert.ok(t.length<=8);assert.equal(t[0].delay,Math.round(d*.5));
  for(let i=1;i<t.length;i++)assert.equal(t[i].delay-t[i-1].delay,25);
  assert.ok(t.at(-1).delay+t.at(-1).duration<=d);
 }
 assert.deepEqual(popupStagger(0,260),[]);assert.deepEqual(popupStagger(10,160,true),[]);
 assert.equal(popoverMotion.reduced,150);
});
