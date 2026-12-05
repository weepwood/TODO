// V3 local record transaction substrate. No access to V2 tables.
use rusqlite::{Connection,OptionalExtension,params,TransactionBehavior};
use serde::{Deserialize,Serialize};
use std::collections::HashSet;
type Result<T>=std::result::Result<T,String>;
fn err(e:impl std::fmt::Display)->String{e.to_string()}
#[derive(Serialize,Deserialize,Debug)]
pub struct Snapshot{pub version:String,pub rows:Vec<(String,String)>}
#[derive(Deserialize,Serialize,Debug)]
pub struct Write{pub key:String,pub body:Option<String>}
fn validate_scope(scope:&str)->Result<()>{
 let v:Vec<String>=serde_json::from_str(scope).map_err(err)?;
 if v.len()!=3||v[..2].iter().any(|x|uuid::Uuid::parse_str(x).map(|u|u.to_string()!=*x).unwrap_or(true))||v[2].parse::<i64>().ok().filter(|x|*x>0).map(|x|x.to_string())!=Some(v[2].clone()){return Err("invalid V3 scope".into())} Ok(())
}
fn key(k:&str)->bool{!k.is_empty()&&k.len()<=200&&k.bytes().all(|b|b.is_ascii_alphanumeric()||b==b':'||b==b'-')}
pub fn schema(c:&Connection)->Result<()>{
 c.execute_batch("CREATE TABLE IF NOT EXISTS v3_local_heads(owner TEXT NOT NULL,scope TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=0),PRIMARY KEY(owner,scope)) STRICT;
 CREATE TABLE IF NOT EXISTS v3_local_records(owner TEXT NOT NULL,scope TEXT NOT NULL,key TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(owner,scope,key),FOREIGN KEY(owner,scope) REFERENCES v3_local_heads(owner,scope)) STRICT;").map_err(err)
}
fn version(c:&Connection,owner:&str,scope:&str)->Result<i64>{
 c.query_row("SELECT version FROM v3_local_heads WHERE owner=?1 AND scope=?2",params![owner,scope],|r|r.get(0)).optional().map(|v|v.unwrap_or(0)).map_err(err)
}
pub fn read(c:&mut Connection,owner:&str,scope:&str,expected:Option<&str>,exact:Option<&str>,prefix:Option<&str>,after:Option<&str>,limit:Option<u32>)->Result<Snapshot>{
 validate_scope(scope)?;
 if exact.is_some()&&prefix.is_some()||exact.is_some_and(|k|!key(k))||prefix.is_some_and(|k|!key(k))||after.is_some_and(|a|!key(a)||!prefix.is_some_and(|p|a.starts_with(p)))||limit.is_some_and(|l|l==0||l>400_000){return Err("invalid V3 query".into())}
 let tx=c.transaction().map_err(err)?;let v=version(&tx,owner,scope)?.to_string();
 if expected.is_some_and(|e|e!=v){return Err("concurrent V3 modification".into())}
 let rows=if let Some(k)=exact{
  tx.query_row("SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,k],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?.into_iter().collect()
 }else if let Some(p)=prefix{
  let upper=format!("{p}~"); // protocol keys use only ASCII alphanumerics, colon, hyphen
  let query=if after.is_some(){"SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key>?3 AND key<?4 ORDER BY key LIMIT ?5"}else{"SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key>=?3 AND key<?4 ORDER BY key LIMIT ?5"};
  let mut st=tx.prepare(query).map_err(err)?;
  let mapped=st.query_map(params![owner,scope,after.unwrap_or(p),upper,limit.map(i64::from).unwrap_or(-1)],|r|Ok((r.get(0)?,r.get(1)?))).map_err(err)?;
  mapped.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?
 }else{Vec::new()};
 tx.commit().map_err(err)?;Ok(Snapshot{version:v,rows})
}
pub fn commit(c:&mut Connection,owner:&str,scope:&str,expected:&str,writes:&[Write])->Result<String>{
 validate_scope(scope)?;
 let mut seen=HashSet::new();let mut bytes=0usize;
 for w in writes{
  if !key(&w.key)||!seen.insert(&w.key){return Err("invalid V3 write key".into())}
  if let Some(body)=&w.body{
   bytes=bytes.checked_add(body.len()).ok_or("V3 write size overflow")?;
   if body.len()>2_000_000||bytes>128_000_000||serde_json::from_str::<serde_json::Value>(body).is_err(){return Err("invalid V3 record".into())}
  }
 }
 if writes.len()>400_000{return Err("V3 transaction too large".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 let v=version(&tx,owner,scope)?;
 if expected!=v.to_string(){return Err("concurrent V3 modification".into())}
 if writes.is_empty(){tx.commit().map_err(err)?;return Ok(v.to_string())}
 let next=v.checked_add(1).ok_or("V3 version exhausted")?;
 tx.execute("INSERT INTO v3_local_heads VALUES(?1,?2,?3) ON CONFLICT(owner,scope) DO UPDATE SET version=excluded.version",params![owner,scope,next]).map_err(err)?;
 for w in writes{
  match &w.body{
   Some(body)=>{tx.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4) ON CONFLICT(owner,scope,key) DO UPDATE SET body=excluded.body",params![owner,scope,w.key,body]).map_err(err)?;},
   None=>{tx.execute("DELETE FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,w.key]).map_err(err)?;}
  }
 }
 tx.commit().map_err(err)?;Ok(next.to_string())
}
#[cfg(test)]
mod tests{
 use super::*;
 const S:&str=r#"["10000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000001","1"]"#;
 fn put(key:&str,body:&str)->Write{Write{key:key.into(),body:Some(body.into())}}
 #[test] fn atomic_cas_and_scope(){
  let mut c=Connection::open_in_memory().unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();schema(&c).unwrap();
  assert_eq!(commit(&mut c,"guest",S,"0",&[put("confirmed:a","{}"),put("outbox:1","{}")]).unwrap(),"1");
  assert!(commit(&mut c,"guest",S,"0",&[put("confirmed:a","null")]).is_err());
  assert_eq!(read(&mut c,"guest",S,Some("1"),None,Some("confirmed:"),None,None).unwrap().rows,vec![("confirmed:a".into(),"{}".into())]);
  assert!(read(&mut c,"other",S,None,None,Some("confirmed:"),None,None).unwrap().rows.is_empty());
  c.execute_batch("CREATE TRIGGER fail_v3 BEFORE INSERT ON v3_local_records WHEN NEW.key='outbox:2' BEGIN SELECT RAISE(ABORT,'injected'); END;").unwrap();
  assert!(commit(&mut c,"guest",S,"1",&[put("confirmed:a","null"),put("outbox:2","{}")]).is_err());
  assert_eq!(read(&mut c,"guest",S,Some("1"),Some("confirmed:a"),None,None,None).unwrap().rows[0].1,"{}");
 }
 #[test] fn durable_reopen_and_bounded_paging(){
  let path=std::env::temp_dir().join(format!("todo-v3-{}.sqlite",uuid::Uuid::new_v4()));
  struct Cleanup(std::path::PathBuf);impl Drop for Cleanup{fn drop(&mut self){let _=std::fs::remove_file(&self.0);}}
  let _cleanup=Cleanup(path.clone());
  {
   let mut c=Connection::open(&path).unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();schema(&c).unwrap();
   commit(&mut c,"guest",S,"0",&[put("view:a","1"),put("view:b","2"),put("view:c","3"),put("outbox:1","{}")]).unwrap();
  }
  let mut c=Connection::open(&path).unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
  let page=read(&mut c,"guest",S,Some("1"),None,Some("view:"),Some("view:a"),Some(1)).unwrap();
  assert_eq!(page.rows,vec![("view:b".into(),"2".into())]);
  assert_eq!(read(&mut c,"guest",S,Some("1"),Some("outbox:1"),None,None,None).unwrap().rows.len(),1);
 }

}
