import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
// Low-level WAL crash experiment, not a test of the production Tauri store.
test('SQLite WAL recovers atomic entity/outbox pairs after abrupt child-process termination',()=>{
 const dir=mkdtempSync(join(tmpdir(),'todo-crash-probe-')),path=join(dir,'probe.sqlite');
 try{
  const db=new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE entity(id INTEGER PRIMARY KEY, revision INTEGER); INSERT INTO entity VALUES(1,1); CREATE TABLE outbox(id INTEGER PRIMARY KEY, revision INTEGER);");db.close();
  const worker=`
   import {DatabaseSync} from 'node:sqlite';
   const db=new DatabaseSync(process.argv[1]);
   db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN IMMEDIATE; UPDATE entity SET revision=2 WHERE id=1;");
   if(process.argv[2]!=='before-outbox')db.exec("INSERT INTO outbox VALUES(1,2);");
   if(process.argv[2]==='after-commit')db.exec("COMMIT;");
   process.kill(process.pid,'SIGKILL');
  `;
  for(const phase of ['before-outbox','before-commit','after-commit']){
   const r=spawnSync(process.execPath,['--input-type=module','-e',worker,path,phase],{encoding:'utf8',timeout:10000});
   assert.equal(r.signal,'SIGKILL',r.stderr);
   const reopened=new DatabaseSync(path);
   try{
    const expected=phase==='after-commit'?2:1;
    assert.equal(reopened.prepare('SELECT revision FROM entity').get().revision,expected);
    assert.equal(reopened.prepare('SELECT count(*) n FROM outbox').get().n,expected-1);
    assert.equal(reopened.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   }finally{reopened.close()}
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});
