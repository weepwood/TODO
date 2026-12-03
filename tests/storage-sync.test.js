import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask,STORAGE_KEY,BACKUP_KEY} from '../src/domain.js';
import {createNativeStore,migrationStore} from '../src/native-store.js';
import {mergeTasks,saveBaseline,loadBaseline} from '../src/sync-merge.js';
import {digest} from '../src/cloud-core.js';
const state=()=>({...initialState(),tasks:[newTask('ordinary')]});
test('native migration retains both copies and does not overwrite primary',()=>{const a=state(),b={...a,tasks:[{...a.tasks[0],title:'legacy'}]};const result=migrationStore(null,JSON.stringify(a),{[STORAGE_KEY]:JSON.stringify(b)});assert.equal(JSON.parse(result[STORAGE_KEY]).tasks[0].title,'legacy');assert.equal(JSON.parse(result['todo-native-migration-backup']).tasks[0].title,'ordinary');assert.deepEqual(migrationStore(result,JSON.stringify(a),{}),result)});
test('native store batches state and metadata in one write',async()=>{const writes=[],s=createNativeStore({[STORAGE_KEY]:JSON.stringify(state())},async v=>writes.push(v));s.setItem(STORAGE_KEY,JSON.stringify(initialState()));s.setItem('todo-cloud-meta','meta');assert.equal(await s.flush(),true);assert.equal(writes.length,1);assert.equal(writes[0]['todo-cloud-meta'],'meta');assert.equal(s.getStatus().pending,false)});
test('native failed persistence stays pending and retries without losing data',async()=>{let fail=true,last;const s=createNativeStore({[STORAGE_KEY]:'old'},async v=>{if(fail)throw Error('disk');last=v});s.setItem(STORAGE_KEY,'new');assert.equal(await s.flush(),false);assert.equal(s.getItem(STORAGE_KEY),'new');assert.equal(s.getStatus().pending,true);fail=false;assert.equal(await s.flush(),true);assert.equal(last[STORAGE_KEY],'new')});
test('native queue preserves edits made during in-flight transaction',async()=>{let release;const writes=[],s=createNativeStore({[STORAGE_KEY]:'old'},async v=>{writes.push(v);if(writes.length===1)await new Promise(r=>release=r)});s.setItem(STORAGE_KEY,'first');await Promise.resolve();s.setItem(STORAGE_KEY,'second');release();assert.equal(await s.flush(),true);assert.deepEqual(writes.map(v=>v[STORAGE_KEY]),['first','second'])});
test('three-way merge adds independent tasks and merges independent fields',()=>{const b=state(),l={...b,tasks:[{...b.tasks[0],title:'left'},newTask('added left')]},r={...b,tasks:[{...b.tasks[0],notes:'right'},newTask('added right')]};const m=mergeTasks(b,l,r);assert.equal(m.tasks.length,3);assert.equal(m.tasks[0].title,'left');assert.equal(m.tasks[0].notes,'right')});
test('three-way merge refuses same-field, deletion, recurrence, and top-level conflicts',()=>{const b=state(),l={...b,tasks:[{...b.tasks[0],title:'left'}]},r={...b,tasks:[{...b.tasks[0],title:'right'}]};assert.equal(mergeTasks(b,l,r),null);assert.equal(mergeTasks(b,l,{...b,tasks:[]}),null);assert.equal(mergeTasks(b,l,{...b,tasks:[{...b.tasks[0],repeat:'daily'}]}),null);assert.equal(mergeTasks(b,l,{...r,theme:'dark'}),null)});
test('baseline hash and revision checked before merge',async()=>{const b=state(),hash=await digest(b),s=createNativeStore({},async()=>{});saveBaseline('a',s,2,hash,b);assert.deepEqual(await loadBaseline('a',s,{revision:2,hash}),b);assert.equal(await loadBaseline('a',s,{revision:3,hash}),null)});

test('仅旧WebView主数据存在时，损坏或缺失主记录不能初始化SQLite',()=>{
 const valid=JSON.stringify(state());
 assert.deepEqual(migrationStore(null,null,{[STORAGE_KEY]:valid}),{[STORAGE_KEY]:valid});
 for(const raw of ['','{','null','{"version":99}'])assert.throws(()=>migrationStore(null,null,{[STORAGE_KEY]:raw}));
 assert.throws(()=>migrationStore(null,null,{[BACKUP_KEY]:valid}),/主数据缺失/);
 assert.throws(()=>migrationStore(null,'',{}));
 assert.deepEqual(migrationStore(null,null,{}),{});
});

test('Web启动不将空主记录或仅剩恢复备份视为全新空间',async()=>{
 const {readState}=await import('../src/domain.js'),backup=JSON.stringify(state());
 const store=values=>({getItem:key=>values[key]??null});
 assert.deepEqual(readState(store({})),initialState());
 assert.throws(()=>readState(store({[STORAGE_KEY]:''})));
 assert.throws(()=>readState(store({[BACKUP_KEY]:backup})),/主数据缺失/);
 assert.throws(()=>readState(store({[BACKUP_KEY+'-corrupt']:'damaged'})),/主数据缺失/);
 assert.deepEqual(readState(store({[STORAGE_KEY]:backup,[BACKUP_KEY]:'damaged'})),JSON.parse(backup));
});
