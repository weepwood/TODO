import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,STORAGE_KEY,BACKUP_KEY} from '../../src/core/domain.js';
import {canonical} from '../../src/services/cloud-core.js';
import {snapshotFingerprint} from '../../src/core/operation-history.js';
import {captureCanonical} from './product-capture.mjs';
import {createProductStore} from './product-store.mjs';
import {replay} from './changes.mjs';
test('direct staging retains actual canonical bytes, backup, coalescing and identical lost-ACK retry',async()=>{
 globalThis.window={};let state={...initialState(),tasks:Array.from({length:100},(_,i)=>newTask('synthetic','inbox','','qa-'+i))};
 let rev=0,last,attempts=[],keys={};
 const initial={[STORAGE_KEY]:canonical(state)};
 const invoke=async(cmd,args)=>{
  if(cmd==='r5_handshake')return {protocol:1,scope:'guest',mode:'row',revision:0};
  const e=args.envelope;attempts.push(JSON.stringify(e));
  if(last?.id===e.id)return last;
  assert.equal(e.base,rev);state=replay(state,e.patch);for(const x of e.patch.keys)keys[x.key]=x.after;
  last={id:e.id,scope:'guest',revision:++rev,fingerprint:await snapshotFingerprint(canonical(state))};
  if(rev===1)throw Error('lost ACK');return last;
 };
 const s=await createProductStore(initial,'guest',()=>{},invoke);
 s.stageWorkspace(state);
 const first={...state,tasks:state.tasks.map((t,i)=>i===0?{...t,title:'first'}:t)};
 s.stageWorkspace(first);assert.equal(await s.flush(),false);
 const next={...first,tasks:first.tasks.map((t,i)=>i===1?{...t,priority:3}:t)};
 s.stageWorkspace(next);assert.equal(await s.flush(),true);
 assert.equal(attempts[0],attempts[1]);assert.equal(canonical(state),canonical(next));assert.equal(keys[BACKUP_KEY],initial[STORAGE_KEY]);assert.equal(rev,2);
 assert.equal(s.captureDiagnostics().referencePlans,2);assert.equal(s.captureDiagnostics().parsedPlans,0);
 assert.equal(s.getItem(STORAGE_KEY),canonical(next));delete globalThis.window;
});
test('strict canonical cache agrees with fresh canonical and rejects non-JSON graphs',()=>{
 let s={...initialState(),tasks:Array.from({length:100},(_,i)=>newTask('合成'+i,'inbox','','qa-'+i))};
 for(let i=0;i<120;i++){s={...s,tasks:s.tasks.map((t,j)=>j===i%100?{...t,priority:i%4,title:'编辑'+i}:t)};assert.equal(captureCanonical(s),canonical(s));}
 assert.throws(()=>captureCanonical({x:undefined}));assert.throws(()=>captureCanonical({x:NaN}));assert.throws(()=>captureCanonical({x:new Date()}));assert.throws(()=>captureCanonical({x:[,1]}));assert.throws(()=>captureCanonical({toJSON(){return {}}}));
});
