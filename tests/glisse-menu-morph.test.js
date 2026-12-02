import test from 'node:test';
import assert from 'node:assert/strict';
import {menuMorphGeometry} from '../src/design-system/glisse-menu-morph.js';
test('浮层以触发器中心为起点，并限制压缩比例',()=>{
 assert.deepEqual(menuMorphGeometry({x:100,y:20,width:40,height:32},{x:20,y:58,width:200,height:160}),{x:0,y:-102,sx:.2,sy:.2});
 assert.equal(menuMorphGeometry({x:0,y:0,width:1,height:1},{x:0,y:0,width:100,height:100}).sx,.16);
 assert.equal(menuMorphGeometry({x:0,y:0,width:0,height:1},{x:0,y:0,width:100,height:100}),null);
});
