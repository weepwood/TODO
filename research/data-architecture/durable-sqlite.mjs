// Factory-owned synthetic database; no arbitrary path accepted.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export function createDurableSQLite(){
 const dir=mkdtempSync(join(tmpdir(),'todo-durable-client-')),path=join(dir,'client.sqlite');let db;
 const reopen=()=>{if(db)throw Error('Already open');db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS client_records(space TEXT NOT NULL,device TEXT NOT NULL,key TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,device,key)) STRICT;`)};
 const close=()=>{if(db){db.close();db=null}};
 const destroy=()=>{close();rmSync(dir,{recursive:true,force:true})};
 let fail=false;
 function transact(space,device,fn){
  db.exec('BEGIN IMMEDIATE');
  try{
   const before=new Map(db.prepare('SELECT key,body FROM client_records WHERE space=? AND device=?').all(space,device).map(r=>[r.key,r.body]));
   const {records,result}=fn(before);
   const remove=db.prepare('DELETE FROM client_records WHERE space=? AND device=? AND key=?');
   const put=db.prepare('INSERT INTO client_records VALUES(?,?,?,?) ON CONFLICT(space,device,key) DO UPDATE SET body=excluded.body');
   for(const key of before.keys())if(!records.has(key))remove.run(space,device,key);
   for(const [key,body] of records)if(before.get(key)!==body)put.run(space,device,key,body);
   if(fail){fail=false;throw Error('Injected client commit failure')}
   db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 try{reopen()}catch(e){destroy();throw e}
 return {transact,close,reopen,destroy,failNextCommit:()=>{fail=true}};
}
