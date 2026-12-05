import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedQaEnabled} from '../src/core/isolated-qa.ts';
const context={url:'https://example.invalid',externalApi:'0',location:{hostname:'127.0.0.1',port:'4178'},native:false};
test('every QA gate requires synthetic backend, external API off, loopback, allowed port and non-native runtime',()=>{
 assert.equal(isolatedQaEnabled('1',['4178'],context),true);
 assert.equal(isolatedQaEnabled('1',['4178'],{...context,location:{hostname:'localhost',port:'4178'}}),true);
 for(const c of [{url:'https://production.invalid'},{externalApi:'1'},{externalApi:undefined},{location:undefined},{location:{hostname:'example.invalid',port:'4178'}},{location:{hostname:'127.0.0.1',port:'4185'}},{native:{}}]){
  assert.equal(isolatedQaEnabled('1',['4178'],{...context,...c}),false);
 }
 for(const f of [undefined,0,1,'0','true'])assert.equal(isolatedQaEnabled(f,['4178'],context),false);
 assert.equal(isolatedQaEnabled('1',[],context),false);
});
