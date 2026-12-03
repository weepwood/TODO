import test from 'node:test';
import assert from 'node:assert/strict';
import {disclosureMotion,disclosureDuration,disclosureFrames,motion,detailMotion} from '../src/design-system/motion.js';
test('展开时长独立，不影响既有动效令牌',()=>{
 assert.equal(disclosureDuration(true,false),220);assert.equal(disclosureDuration(false,false),180);assert.equal(disclosureDuration(true,true),330);assert.equal(disclosureDuration(false,true),260);
 assert.equal(disclosureMotion.fade,120);assert.equal(disclosureMotion.fadeMobile,160);assert.equal(motion.exit,140);assert.equal(detailMotion.open,280);
});
test('真实高度接管及content-box换算，极端几何降级',()=>{
 assert.deepEqual(disclosureFrames(151.25,290.5,20),[{height:'131.25px'},{height:'270.5px'}]);
 assert.deepEqual(disclosureFrames(230,72),[{height:'230px'},{height:'72px'}]);
 for(const args of [[NaN,20],[10,Infinity],[-1,40],[20,20.1],[30,2401],[15,90,-2]])assert.equal(disclosureFrames(...args),null);
});
