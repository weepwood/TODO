import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../../src/core/domain.js';
import {DatabaseSync} from 'node:sqlite';
import {openRecordPrototype,recordSchema} from './record-store.mjs';
const fixture=()=>{const s=initialState();s.tasks.push(newTask('A','inbox','','a'),{...newTask('B','work','','b'),parentId:'a'});return s};
test('SQLite persists individual records, order and full V2 semantic round trip',()=>{
 const store=openRecordPrototype();try{
  const state=fixture();assert.deepEqual(JSON.parse(store.load(JSON.stringify(state))),state);
  store.editTasks([{id:'a',expectedRevision:1,patch:{title:'edited'}}]);
  assert.equal(store.revision('a'),2);assert.equal(store.revision('b'),1);
  state.tasks[0].title='edited';assert.deepEqual(JSON.parse(store.read()),state);
  assert.throws(()=>store.load(JSON.stringify(state)));
 }finally{store.close()}
});
test('failed multi-record edit rolls back prior updates and stale CAS is rejected',()=>{
 const store=openRecordPrototype();try{
  store.load(JSON.stringify(fixture()));const before=store.read();
  assert.throws(()=>store.editTasks([{id:'a',expectedRevision:1,patch:{title:'lost'}},{id:'b',expectedRevision:999,patch:{notes:'stale'}}]));
  assert.equal(store.read(),before);assert.equal(store.revision('a'),1);
  assert.throws(()=>store.editTasks([{id:'a',expectedRevision:1,patch:{parentId:'b'}}]));
  assert.throws(()=>store.editTasks([{id:'a',expectedRevision:1,patch:{priority:4}}]));
  assert.equal(store.read(),before);
 }finally{store.close()}
});
test('seeded edit sequences match a snapshot reference model',()=>{
 let seed=999;const rand=n=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)%n};
 const store=openRecordPrototype();try{
  const s=initialState();for(let i=0;i<50;i++)s.tasks.push(newTask('task '+i,'inbox','','id:'+i));
  store.load(JSON.stringify(s));const rev=Array(50).fill(1);
  for(let i=0;i<500;i++){
   const n=rand(50),patch={notes:'change '+i,priority:rand(4)};
   store.editTasks([{id:'id:'+n,expectedRevision:rev[n],patch}]);rev[n]++;
   Object.assign(s.tasks[n],patch);
   if(i%25===0)assert.deepEqual(JSON.parse(store.read()),s);
  }
  assert.deepEqual(JSON.parse(store.read()),s);
  for(let i=0;i<50;i++)assert.equal(store.revision('id:'+i),rev[i]);
 }finally{store.close()}
});

test('SQL constraints reject duplicate identity, ordering, invalid payload and orphan relations',()=>{
 const db=new DatabaseSync(':memory:');try{
  db.exec(recordSchema);
  const insert=db.prepare('INSERT INTO entity_rows(kind,id,ordinal,payload) VALUES(?,?,?,?)');
  insert.run('lists','inbox',0,JSON.stringify({id:'inbox',folderId:null}));
  insert.run('tasks','a',0,JSON.stringify(newTask('A','inbox','','a')));
  assert.throws(()=>insert.run('tasks','a',1,JSON.stringify(newTask('A','inbox','','a'))));
  assert.throws(()=>insert.run('tasks','b',0,JSON.stringify(newTask('B','inbox','','b'))));
  assert.throws(()=>insert.run('tasks','b',1,JSON.stringify(newTask('B','inbox','','other'))));
  assert.throws(()=>insert.run('tasks','b',1,'not-json'));
  assert.throws(()=>insert.run('tasks','b',1,JSON.stringify(newTask('B','missing','','b'))));
  assert.throws(()=>insert.run('tasks','b',1,JSON.stringify({...newTask('B','inbox','','b'),parentId:'missing'})));
  assert.throws(()=>insert.run('tasks','b',1,JSON.stringify({...newTask('B','inbox','','b'),parentId:'b'})));
  db.exec('BEGIN');
  insert.run('tasks','b',1,JSON.stringify({...newTask('B','inbox','','b'),parentId:'missing'}));
  assert.throws(()=>db.exec('COMMIT'));db.exec('ROLLBACK');
  assert.equal(db.prepare("SELECT count(*) n FROM entity_rows WHERE kind='tasks'").get().n,1);
 }finally{db.close()}
});
