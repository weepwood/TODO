import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../../src/core/domain.js';
import {pointsWallet,emptyProgram} from '../../src/core/points-program.js';
import {focusSessionId} from '../../src/core/focus-engine.js';
import {createDomainStore,applyDomainDelta} from './domain-store.mjs';
process.env.TZ='UTC';
const space='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const dev=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2026-12-05T12:00:00.000Z';
const request=(n,base,commands,device=1,w=space)=>({workspaceId:w,deviceId:dev(device),operationId:op(n),baseCursor:String(base),commands});
const create=(taskId,patch={})=>({type:'createTask',taskId,title:taskId,listId:'inbox',sectionId:null,tags:[],date:'',repeat:'none',interval:1,points:0,...patch});
const fixture=()=>{const s=initialState();s.tasks.push({...newTask('A','inbox','','a'),createdAt:at},{...newTask('B','inbox','','b'),createdAt:at});s.habits=[{id:'habit',name:'Walk',days:[],weeklyGoal:7}];return s};
const use=fn=>{const s=createDomainStore({now:()=>at});try{s.seed(space,[dev(1),dev(2)],fixture());return fn(s,s.connect(space,dev(1)),s.connect(space,dev(2)))}finally{s.destroy()}};
test('atomic creation and classification with cycle protection and cross-space isolation',()=>use((s,a,b)=>{
 const before=b.bootstrap(),q=request(1,0,[{type:'createList',id:'l',name:'List'},{type:'createTag',id:'tag',name:'Tag'},create('c',{listId:'l',tags:['tag']}),{type:'relate',taskId:'c',parentId:'a',dependsOn:['b']}]);
 const result=a.push(q);assert.equal(result.cursor,'1');
 const frames=b.pull('0',1).frames;assert.equal(frames.length,1);
 const after=applyDomainDelta(before,frames[0]);assert.deepEqual(after,a.bootstrap());
 assert.equal(after.state.tasks.find(t=>t.id==='c').listId,'l');
 const corrupt=structuredClone(frames[0]);corrupt.delta.put.pop();assert.throws(()=>applyDomainDelta(before,corrupt),/Incomplete/);
 assert.throws(()=>a.push(request(2,1,[create('d'),{type:'relate',taskId:'a',parentId:'c',dependsOn:[]}])),/relationship/);
 assert.equal(a.bootstrap().state.tasks.some(t=>t.id==='d'),false);
 assert.throws(()=>b.push(request(3,0,[create('c')],2)),/revision conflict/);
 assert.throws(()=>b.push(request(3,1,[create('c')],2)),/reserved/);
 assert.throws(()=>a.push(request(4,1,[{type:'classify',taskId:'a',listId:'missing',sectionId:null,tags:[]}])),/catalog/);
 s.seed(other,[dev(1)],fixture());const c=s.connect(other,dev(1));
 assert.throws(()=>c.push(q),/Invalid domain request/);assert.equal(c.bootstrap().cursor,'0');
}));
test('repeat completion, points and activity are atomic, duplicate devices cannot double credit',()=>use((s,a,b)=>{
 a.push(request(1,0,[create('repeat',{date:'2026-12-05',repeat:'daily',points:5})]));
 const q=request(2,1,[{type:'complete',taskId:'repeat'}]);const base=b.bootstrap();
 assert.throws(()=>a.push(q,{failBeforeCommit:true}),/Injected/);assert.deepEqual(b.bootstrap(),base);
 const receipt=a.push(q);assert.equal(receipt.cursor,'2');
 s.close();s.reopen();assert.deepEqual(a.push(q),receipt);
 assert.throws(()=>b.push(request(3,1,[{type:'complete',taskId:'repeat'}],2)),/revision conflict/);
 assert.equal(b.push(request(3,2,[{type:'complete',taskId:'repeat'}],2)).changed,false);
 const state=a.bootstrap().state,generated=state.tasks.filter(t=>t.previousId==='repeat');
 assert.equal(generated.length,1);assert.equal(generated[0].date,'2026-12-06');assert.match(generated[0].id,/^sync:/);
 assert.equal(pointsWallet(state,'2026-12-05').earned,5);
 assert.ok(state.tasks.find(t=>t.id==='repeat').activity.some(e=>e.kind==='completed'));
 assert.deepEqual(applyDomainDelta(base,a.pull('1').frames[0]),a.bootstrap());
}));
test('completion based recurrence uses predecessor and honors dependency blockers',()=>use((s,a)=>{
 a.push(request(1,0,[create('repeat',{date:'2026-12-01',repeat:'completion',interval:2}),{type:'relate',taskId:'repeat',parentId:null,dependsOn:['b']}]));
 assert.throws(()=>a.push(request(2,1,[{type:'complete',taskId:'repeat'}])),/Completion rejected/);
 a.push(request(3,1,[{type:'complete',taskId:'b'},{type:'complete',taskId:'repeat'}]));
 const state=a.bootstrap().state;
 assert.equal(state.tasks.find(t=>t.previousId==='repeat').date,'2026-12-07');
 assert.equal(state.tasks.find(t=>t.id==='repeat').status,'completed');
}));
test('deletion, restoration, purge tombstone and device retirement fence stale writes',()=>use((s,a,b)=>{
 a.push(request(1,0,[{type:'delete',taskId:'a'}]));a.push(request(2,1,[{type:'restore',taskId:'a'}]));
 a.push(request(3,2,[{type:'delete',taskId:'a'},{type:'purge',taskId:'a'}]));
 assert.throws(()=>a.push(request(4,3,[create('a')])),/reserved/);
 s.compact(space,0);assert.equal(b.pull('0').status,'reset-required');
 assert.throws(()=>b.push(request(5,0,[create('new')],2)),/Expired write baseline/);
 s.retireDevice(space,dev(1));s.close();s.reopen();
 assert.throws(()=>a.push(request(1,0,[{type:'delete',taskId:'a'}])),/Device expired/);
 assert.throws(()=>s.connect(space,dev(1)),/Device expired/);
 assert.throws(()=>b.push(request(1,3,[create('new')],2)),/identity retired/);
 assert.equal(b.push(request(6,3,[create('new')],2)).cursor,'4');
}));
test('habit check and stable focus session are idempotent across devices and atomic with activity',()=>use((s,a,b)=>{
 const startedAt='2026-12-05T11:00:00.000Z',sessionId=focusSessionId({createdAt:startedAt,mode:'focus',taskId:'a'});
 const commands=[{type:'habitCheck',habitId:'habit',date:'2026-12-05',checked:true},{type:'focusSession',sessionId,taskId:'a',startedAt,seconds:120,mode:'focus'}];
 a.push(request(1,0,commands));
 assert.equal(b.push(request(2,1,commands,2)).changed,false);
 const st=a.bootstrap().state;assert.deepEqual(st.habits[0].days,['2026-12-05']);assert.equal(st.sessions.length,1);
 assert.throws(()=>b.push(request(3,1,[{...commands[1],seconds:121}],2)),/Session identity conflict/);
 assert.throws(()=>b.push(request(4,1,[{...commands[1],sessionId:'different'}],2)),/Unstable focus identity/);
 assert.ok(st.tasks[0].activity.some(e=>e.category==='focus'));
}));
test('reminder occurrence receipt is deduped; stale or completed task reminders do not mutate',()=>{
 const s=createDomainStore({now:()=>at});try{
  const state=fixture();state.tasks[0].reminderAt='2026-12-05T00:00';
  s.seed(space,[dev(1),dev(2)],state);const a=s.connect(space,dev(1)),b=s.connect(space,dev(2));
  const c={type:'reminderReceipt',taskId:'a',reminderId:'primary',scheduledAt:'2026-12-05T00:00'};
  assert.equal(a.push(request(1,0,[c])).changed,true);
  assert.equal(b.push(request(2,1,[c],2)).changed,false);
  assert.equal(a.bootstrap().state.tasks[0].remindedAt,at);
  assert.equal(b.push(request(3,1,[{...c,scheduledAt:'2026-12-05T01:00'}],2)).changed,false);
 }finally{s.destroy()}
});
test('points redemption cannot overspend and concurrent retry has one debit',()=>{
 const s=createDomainStore({now:()=>at});try{
  const state=fixture();state.tasks[0].points=10;state.tasks[0].status='completed';state.tasks[0].stage='done';state.tasks[0].completedAt=at;
  state.pointsProgram={...emptyProgram(),rewards:[{id:'r',name:'Reward',cost:7,archived:false}]};
  s.seed(space,[dev(1),dev(2)],state);const a=s.connect(space,dev(1)),b=s.connect(space,dev(2));
  const cmd={type:'redeem',rewardId:'r',cost:7},q=request(1,0,[cmd]);const receipt=a.push(q);
  assert.deepEqual(a.push(q),receipt);assert.throws(()=>b.push(request(2,0,[cmd],2)),/revision conflict/);
  assert.throws(()=>b.push(request(2,1,[cmd],2)),/Redemption rejected/);assert.equal(pointsWallet(a.bootstrap().state,'2026-12-05').balance,3);
 }finally{s.destroy()}
});
test('create and purge in one transaction still advances the retirement fence',()=>use((s,a,b)=>{
 const before=b.bootstrap(),r=a.push(request(1,0,[create('temp'),{type:'delete',taskId:'temp'},{type:'purge',taskId:'temp'}]));
 assert.equal(r.cursor,'1');assert.equal(r.changed,true);
 assert.throws(()=>a.push(request(2,1,[create('temp')])),/reserved/);
 assert.deepEqual(applyDomainDelta(before,b.pull('0').frames[0]),a.bootstrap());
}));
