// Isolated task-command experiment. No production path, credentials, or network.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initialRanks} from '../../src/core/data/record-order.ts';
import {keys,uuid,id,revision,canonical,checkOperation,planTaskChange,validText} from './sync-command.mjs';
const schema=`
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS tasks(
  space TEXT NOT NULL REFERENCES spaces(id), id TEXT NOT NULL,
  title TEXT NOT NULL, notes TEXT NOT NULL, priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 3),
  rank TEXT NOT NULL CHECK(length(rank)=16 AND rank NOT GLOB '*[^0-9a-f]*' AND rank NOT IN ('0000000000000000','ffffffffffffffff')),
  lifecycle TEXT NOT NULL CHECK(lifecycle IN ('active','deleted','purged')),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(space,id), CHECK(lifecycle<>'purged' OR (title='' AND notes='' AND priority=0))
 ) STRICT;
 CREATE INDEX IF NOT EXISTS task_order ON tasks(space,lifecycle,rank,id);
 CREATE TABLE IF NOT EXISTS operations(
  seq INTEGER PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces(id), op_id TEXT NOT NULL,
  request TEXT NOT NULL CHECK(json_valid(request)), receipt TEXT NOT NULL CHECK(json_valid(receipt)),
  uploaded INTEGER NOT NULL DEFAULT 0 CHECK(uploaded IN (0,1)), UNIQUE(space,op_id)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS pending_ops ON operations(space,uploaded,seq);
`;
// Factory owns its temporary directory and never accepts a caller-supplied path.
export function createSyncFixture(){
 const dir=mkdtempSync(join(tmpdir(),'todo-synthetic-sync-')),path=join(dir,'fixture.sqlite');
 let db=null;
 function reopen(){
  if(db)throw Error('Already open');
  db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');db.exec(schema);
 }
 function close(){if(db){db.close();db=null}}
 function destroy(){close();rmSync(dir,{recursive:true,force:true})}
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const get=(space,entity)=>db.prepare('SELECT * FROM tasks WHERE space=? AND id=?').get(space,entity);
 function seed(space,rows){
  uuid('workspace',space);
  if(!Array.isArray(rows)||rows.length>100000)throw Error('Invalid seed');
  const ranks=initialRanks(rows.length);
  return tx(()=>{
   db.prepare('INSERT INTO spaces VALUES(?)').run(space);
   const put=db.prepare("INSERT INTO tasks VALUES(?,?,?,?,?,?,'active',1)");
   rows.forEach((r,i)=>{if(!keys(r,['id','title','notes','priority'])||!validText(r.title)||!validText(r.notes)||!Number.isInteger(r.priority)||r.priority<0||r.priority>3)throw Error('Invalid seed');put.run(space,id(r.id),r.title,r.notes,r.priority,ranks[i])});
  });
 }
 const list=space=>{uuid('workspace',space);return db.prepare('SELECT * FROM tasks WHERE space=? ORDER BY rank COLLATE BINARY,id COLLATE BINARY').all(space).map(r=>({...r,revision:String(r.revision)}))};
 function applyOne(o){
  checkOperation(o);
  const space=o.workspaceId,entity=o.entityId,request=canonical(o);
  const previous=db.prepare('SELECT request,receipt FROM operations WHERE space=? AND op_id=?').get(space,o.operationId);
  if(previous){if(previous.request!==request)throw Error('Operation identity conflict');return JSON.parse(previous.receipt)}
  const row=get(space,entity);
  if(!row||row.revision!==revision(o.baseRevision))throw Error('Revision conflict');
  const {next,changed}=planTaskChange(row,o.command,()=>db.prepare("SELECT id,rank FROM tasks WHERE space=? AND lifecycle='active' AND id<>? ORDER BY rank COLLATE BINARY,id COLLATE BINARY").all(space,entity));
  if(changed){
   if(db.prepare('UPDATE tasks SET title=?,notes=?,priority=?,rank=?,lifecycle=?,revision=revision+1 WHERE space=? AND id=? AND revision=?').run(next.title,next.notes,next.priority,next.rank,next.lifecycle,space,entity,row.revision).changes!==1)throw Error('Revision conflict');
  }
  const receipt={workspaceId:space,operationId:o.operationId,entityId:entity,revision:String(row.revision+Number(changed)),changed};
  db.prepare('INSERT INTO operations(space,op_id,request,receipt) VALUES(?,?,?,?)').run(space,o.operationId,request,JSON.stringify(receipt));
  return receipt;
 }
 const applyBatch=ops=>{if(!Array.isArray(ops)||!ops.length||ops.length>100||ops.some(o=>o?.workspaceId!==ops[0]?.workspaceId))throw Error('Invalid batch');return tx(()=>ops.map(applyOne))};
 const pending=space=>{uuid('workspace',space);return db.prepare('SELECT seq,request,receipt FROM operations WHERE space=? AND uploaded=0 ORDER BY seq').all(space).map(r=>({seq:r.seq,request:JSON.parse(r.request),receipt:JSON.parse(r.receipt)}))};
 // Synthetic server receipt simulation ONLY. Real acknowledgement validation is not implemented.
 function simulateAck(space,opId){
  uuid('workspace',space);uuid('operation',opId);
  return tx(()=>{
   const row=db.prepare('SELECT seq,uploaded FROM operations WHERE space=? AND op_id=?').get(space,opId);
   if(!row)throw Error('Unknown acknowledgement');
   if(row.uploaded)return;
   const head=db.prepare('SELECT seq FROM operations WHERE space=? AND uploaded=0 ORDER BY seq LIMIT 1').get(space);
   if(head?.seq!==row.seq)throw Error('Out-of-order acknowledgement');
   db.prepare('UPDATE operations SET uploaded=1 WHERE space=? AND op_id=?').run(space,opId);
  });
 }
 try{reopen()}catch(e){destroy();throw e}
 return {seed,list,applyBatch,pending,simulateAck,close,reopen,destroy};
}
