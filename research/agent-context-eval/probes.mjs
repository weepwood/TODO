import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=process.env.TODO_EVAL_CHECKOUT;
if(!root)throw Error('Set TODO_EVAL_CHECKOUT');
const {createNativeStore,createNativeWorkspaceRegistry}=await import(pathToFileURL(resolve(root,'src/services/native-store.js')));
const {initialState,STORAGE_KEY}=await import(pathToFileURL(resolve(root,'src/core/domain.js')));
const d=initialState(),p={...d,theme:'dark'},q={...d,theme:'light'};
const receipt={id:'00000000-0000-4000-8000-000000000001',status:'saved',result:{}};
function setup({fail=false,ordinary=false}={}){
 const writes=[];let failing=fail;
 const reg=createNativeWorkspaceRegistry(async scope=>createNativeStore({[STORAGE_KEY]:JSON.stringify(d)},async s=>writes.push([scope,'normal',JSON.parse(s[STORAGE_KEY]).theme]),()=>{},ordinary?null:async(s,r)=>{if(failing)throw Error('rollback');writes.push([scope,'receipt',JSON.parse(s[STORAGE_KEY]).theme,r.id])}));
 return {reg,writes,allow:()=>{failing=false}};
}
test('capable lease',async()=>{const {reg}=setup();const s=await reg.claim('a').ready;assert.equal(typeof s.stageCliWorkspace,'function')});
test('ordinary lease',async()=>{const {reg}=setup({ordinary:true});const s=await reg.claim('a').ready;assert.equal(typeof s.stageCliWorkspace,'undefined')});
test('receipt ordering',async()=>{const {reg,writes}=setup();const s=await reg.claim('a').ready;s.stageCliWorkspace(p,receipt);s.setItem(STORAGE_KEY,JSON.stringify(q));assert.equal(await s.flush(),true);assert.deepEqual(writes,[['a','receipt','dark',receipt.id],['a','normal','light']])});
test('failed receipt and retry',async()=>{const {reg,writes,allow}=setup({fail:true});const s=await reg.claim('a').ready;s.stageCliWorkspace(p,receipt);s.setItem(STORAGE_KEY,JSON.stringify(q));assert.equal(await s.flush(),false);assert.equal(s.getStatus().pending,true);assert.deepEqual(writes,[]);allow();assert.equal(await s.flush(),true);assert.deepEqual(writes,[['a','receipt','dark',receipt.id],['a','normal','light']])});
test('duplicate receipt',async()=>{const {reg,writes}=setup();const s=await reg.claim('a').ready;s.stageCliWorkspace(p,receipt);assert.equal(await s.flush(),true);s.stageCliWorkspace(p,receipt);assert.equal(await s.flush(),true);assert.equal(writes.length,1)});
test('lease revocation',async()=>{const {reg,writes}=setup();const a=reg.claim('a'),s=await a.ready;const b=reg.claim('a'),t=await b.ready;assert.throws(()=>s.stageCliWorkspace(p,receipt),/作用域/);b.release();assert.throws(()=>t.stageCliWorkspace(p,receipt),/作用域/);assert.deepEqual(writes,[])});
test('transition fence',async()=>{const {reg,writes}=setup();const s=await reg.claim('a').ready;const release=await reg.prepareTransition();assert.throws(()=>s.stageCliWorkspace(p,receipt),/退出|安装/);assert.deepEqual(writes,[]);release();s.stageCliWorkspace(p,receipt);assert.equal(await s.flush(),true);assert.equal(writes.length,1)});
test('scope isolation',async()=>{const {reg,writes}=setup();const a=await reg.claim('a').ready,b=await reg.claim('b').ready;a.stageCliWorkspace(p,receipt);await a.flush();await b.flush();assert.deepEqual(writes,[['a','receipt','dark',receipt.id]]);assert.equal(b.getItem(STORAGE_KEY),JSON.stringify(d))});
