import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeActivationCoordinator} from '../src/services/native-activation.js';
import {createNativeStore} from '../src/services/native-store.js';
test('原生激活中的旧账户与延迟清理不能覆盖新账户',async()=>{
 let unblock,entered;const calls=[],started=new Promise(r=>entered=r);
 const coordinator=createNativeActivationCoordinator(async(_cmd,{scope})=>{calls.push(scope);if(scope==='old'){entered();await new Promise(resolve=>unblock=resolve)}});
 const a=coordinator.claim('old');assert.equal(await a.ready,true);const first=a.activate();await started;
 const cleanup=a.release(),b=coordinator.claim('new'),second=b.activate();unblock();
 assert.equal(await first,false);assert.equal(await cleanup,false);assert.equal(await second,true);assert.deepEqual(calls,[null,'old',null,'new']);
 assert.equal(await a.release(),false);assert.equal(await b.release(),true);assert.deepEqual(calls,[null,'old',null,'new',null]);
});
test('原生旧作用域尚未激活时直接放弃且失败不阻塞新租约',async()=>{
 const calls=[],coordinator=createNativeActivationCoordinator(async(_cmd,{scope})=>{calls.push(scope);if(scope==='bad')throw Error('activation')});
 const a=coordinator.claim('old'),first=a.activate(),b=coordinator.claim('bad');
 assert.equal(await first,false);await assert.rejects(b.activate(),/activation/);
 const c=coordinator.claim('new');assert.equal(await c.activate(),true);assert.deepEqual(calls,[null,'bad',null,'new']);
});
test('新账号读取失败之前已清除旧原生活动范围',async()=>{
 const calls=[],coordinator=createNativeActivationCoordinator(async(_cmd,{scope})=>calls.push(scope));
 const a=coordinator.claim('old');await a.activate();const b=coordinator.claim('new');
 assert.equal(await b.ready,true);assert.deepEqual(calls,[null,'old',null]);assert.equal(a.current(),false);
});
test('原生失败状态回调内重试的等待者不被前一事务错误结算',async()=>{
 let attempt=0,retry,store;
 store=createNativeStore({'todo-workbench-v1':'old'},async()=>{if(++attempt===1)throw Error('disk')},status=>{if(status.error&&!retry)retry=store.flush()});
 store.setItem('todo-workbench-v1','new');assert.equal(await store.flush(),false);assert.equal(await retry,true);assert.equal(attempt,2);
});

test('同作用域快速重入必须复用在途写入与失败草稿，拒绝过期租约修改',async()=>{
 const {createNativeWorkspaceRegistry}=await import('../src/services/native-store.js');
 const key='todo-workbench-v1';let disk='old',loads=0,release,started;
 const entered=new Promise(r=>started=r);
 const registry=createNativeWorkspaceRegistry(async()=>{loads++;return createNativeStore({[key]:disk},async v=>{if(v[key]==='draft'){started();await new Promise(r=>release=r);throw Error('disk full')}disk=v[key]})});
 const a=registry.claim('a'),s=await a.ready;s.setItem(key,'draft');await entered;a.release();
 const b=registry.claim('a'),t=await b.ready;assert.equal(loads,1);assert.equal(t.getItem(key),'draft');assert.throws(()=>s.setItem(key,'stale'),/作用域/);
 const flushed=t.flush();release();assert.equal(await flushed,false);assert.equal(disk,'old');assert.equal(t.getStatus().pending,true);
 b.release();const c=registry.claim('a'),u=await c.ready;assert.equal(u.getItem(key),'draft');assert.equal(loads,1);
 u.setItem(key,'recovered');assert.equal(await u.flush(),true);c.release();
 const d=registry.claim('a'),v=await d.ready;assert.equal(loads,2);assert.equal(v.getItem(key),'recovered');d.release();
});
test('初始化迁移在途时同作用域只加载一次，另一账号隔离',async()=>{
 const {createNativeWorkspaceRegistry}=await import('../src/services/native-store.js');
 let finish;const seen=[];const registry=createNativeWorkspaceRegistry(async scope=>{seen.push(scope);if(scope==='a')await new Promise(r=>finish=r);return createNativeStore({'todo-workbench-v1':scope},async()=>{})});
 const a=registry.claim('a');await Promise.resolve();a.release();const b=registry.claim('a'),c=registry.claim('b');assert.equal((await c.ready).getItem('todo-workbench-v1'),'b');finish();assert.equal(await a.ready,null);assert.equal((await b.ready).getItem('todo-workbench-v1'),'a');assert.deepEqual(seen,['a','b']);b.release();c.release();
});
test('退出前所有作用域未提交草稿必须成功落盘，否则拒绝退出',async()=>{
 const {createNativeWorkspaceRegistry}=await import('../src/services/native-store.js');let fail=true;const writes=[];
 const registry=createNativeWorkspaceRegistry(async scope=>createNativeStore({'todo-workbench-v1':scope},async v=>{if(scope==='a'&&fail)throw Error('disk');writes.push([scope,v['todo-workbench-v1']])}));
 const a=registry.claim('a'),s=await a.ready;s.setItem('todo-workbench-v1','a-draft');assert.equal(await s.flush(),false);a.release();
 const b=registry.claim('b');await b.ready;assert.equal(await registry.flushAll(),false);fail=false;assert.equal(await registry.flushAll(),true);assert.deepEqual(writes,[['a','a-draft']]);b.release();
});

test('访客导入等待已有事务且拒绝失败草稿，不读取陈旧磁盘',async()=>{
 const {createNativeWorkspaceRegistry}=await import('../src/services/native-store.js');const key='todo-workbench-v1';let disk='old',fail=true,unblock,entered;
 const started=new Promise(r=>entered=r);
 const registry=createNativeWorkspaceRegistry(async()=>createNativeStore({[key]:disk},async v=>{if(fail){entered();await new Promise(r=>unblock=r);throw Error('disk')}disk=v[key]}));
 const a=registry.claim('guest'),s=await a.ready;s.setItem(key,'draft');await started;a.release();
 const read=registry.readCommitted('guest',key,()=>disk);unblock();
 await assert.rejects(read,/访客|保存/);assert.equal(disk,'old');fail=false;
 assert.equal(await registry.readCommitted('guest',key,()=>disk),'draft');assert.equal(disk,'draft');
 assert.equal(await registry.readCommitted('guest',key,()=>disk),'draft');
});
test('退出安装独占边界拒绝新写入与重入，失败释放、成功期间持有',async()=>{
 const {createNativeWorkspaceRegistry}=await import('../src/services/native-store.js');const key='todo-workbench-v1';
 const registry=createNativeWorkspaceRegistry(async()=>createNativeStore({[key]:'old'},async()=>{}));
 const a=registry.claim('a'),s=await a.ready;s.setItem(key,'draft');
 const release=await registry.prepareTransition();
 assert.equal(s.getStatus().pending,false);assert.throws(()=>s.setItem(key,'late'),/退出|安装/);assert.throws(()=>registry.claim('b'),/退出|安装/);
 await assert.rejects(registry.prepareTransition(),/退出|安装/);
 release();s.setItem(key,'after');assert.equal(await s.flush(),true);a.release();
});

test('进程交接守卫不接受未应用或未暂存修改，失败释放并拒绝重复获取',async()=>{
 const {acquireNativeTransition,nativeTransitionActive,registerNativeTransitionGuard}=await import('../src/services/native-transition.js');
 let ready=false;const unregister=registerNativeTransitionGuard(()=>ready);
 try{assert.throws(acquireNativeTransition,/尚未保存/);assert.equal(nativeTransitionActive(),false);ready=true;const release=acquireNativeTransition();assert.equal(nativeTransitionActive(),true);assert.throws(acquireNativeTransition,/正在安全退出/);release();assert.equal(nativeTransitionActive(),false)}finally{unregister()}
});
