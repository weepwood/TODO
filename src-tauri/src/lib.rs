use std::sync::Mutex;
#[cfg(desktop)] use std::time::Duration;
use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension};
use tauri::{Emitter, Manager};
#[cfg(desktop)] mod desktop;
#[cfg(desktop)] use desktop::{reset_capture_window,request_quick_capture};
#[cfg(mobile)] mod mobile;
#[cfg(mobile)] use mobile::{reset_capture_window,request_quick_capture};
use tauri_plugin_notification::NotificationExt;

mod storage;
mod v3_storage;
mod v3_cli;
mod operation_history;
pub mod cli;
use storage::*;
// Cargo feature unification enables reqwest's rustls-no-provider through
// the desktop updater, even for an HTTP-only local ActivityWatch client.
#[cfg(desktop)]
fn activitywatch_crypto_ready()->Result<(),String>{
 if rustls::crypto::CryptoProvider::get_default().is_none(){
  let _=rustls::crypto::ring::default_provider().install_default();
 }
 rustls::crypto::CryptoProvider::get_default().map(|_|()).ok_or_else(||"无法初始化本地 HTTP 客户端".into())
}
#[cfg(all(test,desktop))]
#[test]
fn activitywatch_http_client_with_desktop_features(){
 // No request is issued. This reproduces the updater's unified TLS features.
 activitywatch_crypto_ready().expect("desktop crypto provider");
 todo_activitywatch::Provider::new().expect("desktop HTTP client");
 activitywatch_crypto_ready().expect("idempotent initialization");
 todo_activitywatch::Provider::new().expect("second HTTP client");
}
// Only the desktop main window can explicitly request local activity data.
#[tauri::command]
async fn native_activitywatch_status(window:tauri::WebviewWindow)->Result<serde_json::Value,String>{
 if window.label()!="main"{return Err("仅主窗口可连接".into())}
 #[cfg(desktop)] {activitywatch_crypto_ready()?;let status=todo_activitywatch::Provider::new()?.status().await?;serde_json::to_value(status).map_err(|_|"状态转换失败".into())}
 #[cfg(not(desktop))] {Err("仅桌面端支持".into())}
}
#[tauri::command]
async fn native_activitywatch_report(window:tauri::WebviewWindow,start:i64,end:i64,consent:bool,bounds:Option<Vec<i64>>,detail:Option<bool>,include_web:Option<bool>)->Result<serde_json::Value,String>{
 if window.label()!="main"||!consent||include_web.unwrap_or(false){return Err("请主动授权本次读取".into())}
 #[cfg(desktop)] {activitywatch_crypto_ready()?;let provider=todo_activitywatch::Provider::new()?;
 let report=if let Some(b)=bounds{if b.first()!=Some(&start)||b.last()!=Some(&end){return Err("日期授权范围不一致".into())}provider.period_scoped(&b,detail.unwrap_or(false),false).await?}else{provider.period_scoped(&[start,end],true,false).await?};serde_json::to_value(report).map_err(|_|"统计转换失败".into())}
 #[cfg(not(desktop))] {let _=(start,end,bounds,detail,include_web);Err("仅桌面端支持".into())}
}
struct Database(Mutex<Connection>);
struct ActiveScope(Mutex<Option<String>>);
// Separate from V2 ActiveScope: never enable V2 reminders, CLI or capture
// against a V3 account. A per-open nonce also fences same-account reopen.
#[derive(Default)]
struct V3Lease(Option<(String,String,String)>);
impl V3Lease{
 fn open(&mut self,owner:&str,scope:&str)->Result<String,String>{
  if self.0.is_some(){return Err("V3 session already open".into())}
  if uuid::Uuid::parse_str(owner).map(|u|u.to_string()!=owner).unwrap_or(true){return Err("invalid V3 account".into())}
  v3_storage::validate_scope(scope)?;
  let token=uuid::Uuid::new_v4().to_string();
  self.0=Some((owner.into(),scope.into(),token.clone()));Ok(token)
 }
 fn check(&self,owner:&str,scope:&str,token:&str)->Result<(),String>{
  if self.0.as_ref().is_some_and(|(o,s,t)|o==owner&&s==scope&&t==token){Ok(())}else{Err("V3 account lease expired".into())}
 }
 fn close(&mut self,token:&str)->Result<(),String>{
  if !self.0.as_ref().is_some_and(|(_,_,t)|t==token){return Err("V3 account lease expired".into())}
  self.0=None;Ok(())
 }
}
struct V3Active(Mutex<V3Lease>);
#[tauri::command]
fn native_v3_binding(window:tauri::WebviewWindow,owner:String,endpoint:String,body:Option<String>,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<Option<String>,String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.is_some(){return Err("V2 workspace is active".into())}
 let mut conn=db.0.lock().map_err(|e|e.to_string())?;
 v3_storage::schema(&conn)?;v3_storage::account_binding(&mut conn,&owner,&endpoint,body.as_deref())
}
#[tauri::command]
fn native_v3_rebind(window:tauri::WebviewWindow,owner:String,endpoint:String,expected:String,next:String,active:tauri::State<ActiveScope>,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<(),String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let a=active.0.lock().map_err(|e|e.to_string())?;let v=v3.0.lock().map_err(|e|e.to_string())?;
 if a.is_some()||v.0.is_some(){return Err("close workspace before rotating binding".into())}
 let mut c=db.0.lock().map_err(|e|e.to_string())?;v3_storage::schema(&c)?;v3_storage::rotate_binding(&mut c,&owner,&endpoint,&expected,&next)
}
#[tauri::command]
fn native_v3_session_open(window:tauri::WebviewWindow,owner:String,scope:String,active:tauri::State<ActiveScope>,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<String,String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.is_some(){return Err("V2 workspace is active".into())}
 let mut v=v3.0.lock().map_err(|e|e.to_string())?;
 if v.0.is_some(){return Err("V3 session already open".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;v3_storage::schema(&c)?;
 // Authorization is per live app session; a previous crashed session never
 // silently grants access to a newly opened account.
 c.execute("DELETE FROM v3_cli_binding",[]).map_err(|e|e.to_string())?;
 v.open(&owner,&scope)
}
#[tauri::command]
fn native_v3_session_close(window:tauri::WebviewWindow,lease:String,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<(),String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let mut v=v3.0.lock().map_err(|e|e.to_string())?;
 let (owner,scope,token)=v.0.as_ref().ok_or("V3 account lease expired")?;
 if token!=&lease{return Err("V3 account lease expired".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 c.execute("DELETE FROM v3_cli_binding WHERE owner=?1 AND scope=?2",params![owner,scope]).map_err(|e|e.to_string())?;
 v.close(&lease)
}
// The secondary window owns no workspace. It can hand a bounded draft to the
// main window only while the same active scope and capture generation remain valid.
#[derive(Clone,serde::Serialize)]
struct DirectCapture{scope:String,generation:u64,id:String,text:String,saved:bool,created_at:i64,batch_count:Option<usize>}
#[derive(Default,Clone)]
struct CaptureState{generation:u64,scope:Option<String>,pending:Option<(String,String)>,open_main:bool,direct:Option<DirectCapture>}
impl CaptureState{
 fn begin(&mut self,scope:&str)->u64{self.generation=self.generation.wrapping_add(1);self.scope=Some(scope.into());self.direct=None;self.generation}
 fn invalidate(&mut self){self.generation=self.generation.wrapping_add(1);self.scope=None;self.pending=None;self.open_main=false;self.direct=None}
 fn handoff(&mut self,scope:&str,generation:u64,text:&str)->Result<(),String>{
  let text=text.trim();
  if self.scope.as_deref()!=Some(scope)||self.generation!=generation{return Err("录入会话已失效，请重新打开".into())}
  if text.is_empty()||text.chars().count()>500{return Err("请输入 1–500 字的任务草稿".into())}
  if self.pending.is_some()||self.direct.is_some(){return Err("主窗口尚有待确认请求".into())}
  self.pending=Some((scope.into(),text.into()));self.scope=None;Ok(())
 }
 fn submit_direct(&mut self,scope:&str,generation:u64,id:&str,text:&str)->Result<(),String>{
  let text=text.trim();
  if self.scope.as_deref()!=Some(scope)||self.generation!=generation{return Err("录入会话已失效".into())}
  if id.len()!=36||!id.bytes().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){b==b'-'}else{b.is_ascii_hexdigit()})||text.is_empty()||text.chars().count()>500{return Err("无效录入请求".into())}
  if let Some(d)=&self.direct{if d.id==id&&d.text==text&&d.generation==generation{return Ok(())}return Err("已有录入请求，请等待保存结果".into())}
  if self.pending.is_some(){return Err("已有待确认草稿".into())}
  self.direct=Some(DirectCapture{scope:scope.into(),generation,id:id.into(),text:text.into(),saved:false,created_at:Local::now().timestamp(),batch_count:None});Ok(())
 }

 fn take(&mut self,scope:&str)->Option<String>{
  if self.pending.as_ref().is_some_and(|(owner,_)|owner==scope){self.open_main=false;return self.pending.take().map(|(_,text)|text)}
  if self.open_main{self.open_main=false;return Some(String::new())}None
 }
}
struct QuickCapture(Mutex<CaptureState>);
struct ShortcutStatus(Mutex<String>);
#[tauri::command]
fn native_take_quick_capture(scope:String,pending:tauri::State<QuickCapture>,active:tauri::State<ActiveScope>)->Result<Option<String>,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.as_deref()!=Some(&scope){return Ok(None)}
 Ok(pending.0.lock().map_err(|e|e.to_string())?.take(&scope))
}
#[tauri::command]
fn native_shortcut_status(status:tauri::State<ShortcutStatus>)->String{status.0.lock().map(|v|v.clone()).unwrap_or_else(|_|"unknown".into())}
#[tauri::command]
fn native_open_capture(app:tauri::AppHandle){request_quick_capture(&app)}
#[tauri::command]
fn native_capture_generation(pending:tauri::State<QuickCapture>)->Option<u64>{
 let state=pending.0.lock().ok()?;state.scope.as_ref().map(|_|state.generation)
}
#[tauri::command]
fn native_capture_handoff(generation:u64,text:String,pending:tauri::State<QuickCapture>,active:tauri::State<ActiveScope>,app:tauri::AppHandle)->Result<(),String>{
 {let current=active.0.lock().map_err(|e|e.to_string())?;let scope=current.as_deref().ok_or("工作空间尚未就绪")?;
 pending.0.lock().map_err(|e|e.to_string())?.handoff(scope,generation,&text)?;}
 reset_capture_window(&app);#[cfg(desktop)] desktop::show(&app);let _=app.emit_to("main","todo-quick-add",());Ok(())
}
#[tauri::command]
fn native_capture_cancel(pending:tauri::State<QuickCapture>,app:tauri::AppHandle)->Result<(),String>{
 {let mut state=pending.0.lock().map_err(|e|e.to_string())?;if state.direct.as_ref().is_some_and(|d|!d.saved){return Err("任务正在保存，请等待结果".into())}state.invalidate();}
 reset_capture_window(&app);Ok(())
}

// Only the capture request, not the task workspace, is written by capture IPC.
// The main window consumes the durable queue; the workspace transaction owns the receipt.
fn direct_status(c:&Connection,scope:&str,id:&str)->rusqlite::Result<Option<String>>{
 c.query_row("SELECT status FROM direct_capture_requests WHERE scope=?1 AND id=?2",params![scope,id],|r|r.get(0)).optional()
}
fn enqueue_direct(c:&Connection,d:&DirectCapture)->Result<(),String>{
 if direct_status(c,&format!("cli:{}",d.scope),&d.id).map_err(|e|e.to_string())?.is_some()||direct_status(c,&format!("cli-op:{}",d.scope),&d.id).map_err(|e|e.to_string())?.is_some(){return Err("录入请求标识冲突".into())}
 let existing:Option<(i64,String,String)>=c.query_row("SELECT generation,text,status FROM direct_capture_requests WHERE scope=?1 AND id=?2",params![d.scope,d.id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(|e|e.to_string())?;
 if let Some((g,text,status))=existing{return if g==d.generation as i64&&(status!="pending"||text==d.text){Ok(())}else{Err("录入请求标识冲突".into())}}
 if direct_task_exists(c,&d.scope,&d.id).map_err(|e|e.to_string())?{return Err("任务标识已存在".into())}
 c.execute("INSERT INTO direct_capture_requests(scope,id,generation,text,status,created_at) VALUES(?1,?2,?3,?4,'pending',?5)",params![d.scope,d.id,d.generation as i64,d.text,d.created_at]).map_err(|e|e.to_string())?;
 Ok(())
}
// Legacy requests use the original scope. Structured CLI rows use a reserved
// namespace, so older binaries cannot consume JSON as a plain-text draft.
fn pending_direct(c:&Connection,scope:&str)->rusqlite::Result<Option<DirectCapture>>{
 c.query_row("SELECT d.generation,d.id,d.text,d.created_at,m.task_count FROM direct_capture_requests d LEFT JOIN cli_capture_meta m ON d.scope=m.scope AND d.id=m.id WHERE (d.scope=?1 OR (d.scope='cli:'||?1 AND m.task_count IS NOT NULL)) AND d.status='pending' ORDER BY d.created_at,d.id LIMIT 1",[scope],|r|Ok(DirectCapture{scope:scope.into(),generation:r.get::<_,i64>(0)? as u64,id:r.get(1)?,text:r.get(2)?,saved:false,created_at:r.get(3)?,batch_count:r.get(4)?})).optional()
}
#[cfg(desktop)]
fn pending_legacy_direct(c:&Connection,scope:&str)->rusqlite::Result<Option<DirectCapture>>{
 c.query_row("SELECT generation,id,text,created_at FROM direct_capture_requests WHERE scope=?1 AND status='pending' ORDER BY created_at,id LIMIT 1",[scope],|r|Ok(DirectCapture{scope:scope.into(),generation:r.get::<_,i64>(0)? as u64,id:r.get(1)?,text:r.get(2)?,saved:false,created_at:r.get(3)?,batch_count:None})).optional()
}
fn cancel_direct(c:&Connection,scope:&str,id:&str)->rusqlite::Result<bool>{
 Ok(c.execute("UPDATE direct_capture_requests SET status='cancelled',text='' WHERE scope=?1 AND id=?2 AND status='pending'",params![scope,id])?==1)
}
#[tauri::command]
fn native_capture_submit_direct(generation:u64,id:String,text:String,pending:tauri::State<QuickCapture>,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<(),String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;let scope=current.as_deref().ok_or("工作空间尚未就绪")?;
 let mut state=pending.0.lock().map_err(|e|e.to_string())?;let mut proposed=state.clone();proposed.submit_direct(scope,generation,&id,&text)?;
 let c=db.0.lock().map_err(|e|e.to_string())?;enqueue_direct(&c,proposed.direct.as_ref().ok_or("录入请求不存在")?)?;*state=proposed;Ok(())
}
#[tauri::command]
fn native_capture_direct_status(generation:u64,pending:tauri::State<QuickCapture>,db:tauri::State<Database>)->String{
 let Ok(mut state)=pending.0.lock()else{return "unavailable".into()};if state.generation!=generation||state.scope.is_none(){return "expired".into()}
 let Some(d)=state.direct.as_mut()else{return "idle".into()};
 let Ok(c)=db.0.lock()else{return "unavailable".into()};
 match direct_status(&c,&d.scope,&d.id){Ok(Some(status))=>{d.saved=status!="pending";status},_=>"unavailable".into()}
}
#[tauri::command]
fn native_direct_pending(scope:String,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<Option<DirectCapture>,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;if current.as_deref()!=Some(&scope){return Ok(None)}
 let c=db.0.lock().map_err(|e|e.to_string())?;pending_direct(&c,&scope).map_err(|e|e.to_string())
}
#[tauri::command]
fn native_direct_ack(scope:String,generation:u64,id:String,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<bool,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;if current.as_deref()!=Some(&scope){return Ok(false)}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 c.query_row("SELECT EXISTS(SELECT 1 FROM direct_capture_requests WHERE scope=?1 AND id=?2 AND generation=?3 AND status='saved')",params![if generation==0{format!("cli:{scope}")}else{scope},id,generation as i64],|r|r.get(0)).map_err(|e|e.to_string())
}
#[tauri::command]
fn native_cli_binding(scope:String,action:String,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<bool,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.as_deref()!=Some(&scope){return Err("工作空间已切换".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 match action.as_str(){
  "bind"=>cli::bind(&c,&scope)?,
  "unbind"=>cli::unbind(&c,Some(&scope))?,
  "advanced-on"=>return cli::set_advanced(&c,&scope,true),
  "advanced-off"=>return cli::set_advanced(&c,&scope,false),
  "read-advanced"=>return cli::advanced_scope(&c,&scope),
  "read"=>{},
  _=>return Err("无效操作".into())
 }
 Ok(cli::bound_scope(&c)?.as_deref()==Some(&scope))
}
#[tauri::command]
fn native_cli_next(scope:String,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<Option<serde_json::Value>,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.as_deref()!=Some(&scope){return Ok(None)}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 // Existing text and simple batch requests take priority. Do not process
 // two independent queue entries at the same time.
 if pending_direct(&c,&scope).map_err(|e|e.to_string())?.is_some(){return Ok(None)}
 let mut req:Option<serde_json::Value>=c.query_row("SELECT d.id,d.text,d.created_at FROM direct_capture_requests d JOIN cli_operation_meta m ON d.scope=m.scope AND d.id=m.id WHERE d.scope='cli-op:'||?1 AND d.status='pending' ORDER BY d.created_at,d.id LIMIT 1",[&scope],|r|Ok(serde_json::json!({"id":r.get::<_,String>(0)?,"text":r.get::<_,String>(1)?,"created_at":r.get::<_,i64>(2)?}))).optional().map_err(|e|e.to_string())?;
 if let Some(ref mut req)=req{
  if let Ok(payload)=serde_json::from_str::<serde_json::Value>(req["text"].as_str().unwrap_or("")){
   let reference=match payload["op"].as_str(){Some("preview-apply"|"history-apply")=>payload["previewId"].as_str(),Some("changes-undo")=>payload["receiptId"].as_str(),_=>None};
   if let Some(id)=reference.filter(|id|uuid::Uuid::parse_str(id).is_ok()){
    if cli::advanced_scope(&c,&scope)?{
     let row:Option<(String,String,String)>=c.query_row("SELECT d.status,m.kind,m.result FROM direct_capture_requests d JOIN cli_operation_meta m ON d.scope=m.scope AND d.id=m.id WHERE d.scope='cli-op:'||?1 AND d.id=?2 AND d.status='saved' AND m.result IS NOT NULL AND d.created_at>=?3",params![&scope,id,Local::now().timestamp()-7*86400],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(|e|e.to_string())?;
     if let Some((status,kind,raw))=row{if let Ok(result)=serde_json::from_str::<serde_json::Value>(&raw){req["reference"]=serde_json::json!({"id":id,"kind":kind,"status":status,"result":result});}}
    }
   }
  }
 }
 Ok(req)
}
#[tauri::command]
fn native_operation_history(scope:String,detail:bool,version:Option<i64>,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<serde_json::Value,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.as_deref()!=Some(&scope){return Err("工作空间已切换".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 match version{Some(v) if detail=>operation_history::history_read_version(&c,&scope,v),Some(_)=>Err("version requires detail".into()),None=>operation_history::history_read(&c,&scope,detail,300)}
}
#[tauri::command]
fn native_cli_write_store(scope:String,store:String,receipt:serde_json::Value,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<(),String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;
 if current.as_deref()!=Some(&scope){return Err("工作空间已切换".into())}
 let mut c=db.0.lock().map_err(|e|e.to_string())?;
 persist_store_receipt(&mut c,&scope,&store,Some(&receipt))
}
#[tauri::command]
fn native_direct_cancel_pending(scope:String,id:String,active:tauri::State<ActiveScope>,db:tauri::State<Database>)->Result<bool,String>{
 let current=active.0.lock().map_err(|e|e.to_string())?;if current.as_deref()!=Some(&scope){return Ok(false)}
 let c=db.0.lock().map_err(|e|e.to_string())?;if cancel_direct(&c,&scope,&id).map_err(|e|e.to_string())?{return Ok(true)}
 cancel_direct(&c,&format!("cli:{scope}"),&id).map_err(|e|e.to_string())
}

fn direct_task_exists(c:&Connection,scope:&str,id:&str)->rusqlite::Result<bool>{
 c.query_row("SELECT EXISTS(SELECT 1 FROM snapshots,json_each(body,'$.tasks') WHERE scope=?1 AND json_extract(value,'$.id')=?2)",params![scope,id],|r|r.get(0))
}

#[derive(serde::Serialize)]
struct BackupInfo { saved_at:i64, bytes:i64 }
#[tauri::command]
fn native_list_backups(scope:String,db:tauri::State<Database>)->Result<Vec<BackupInfo>,String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 let mut stmt=c.prepare("SELECT saved_at,length(CAST(body AS BLOB)) FROM backups WHERE scope=?1 ORDER BY saved_at DESC LIMIT 24").map_err(|e|e.to_string())?;
 stmt.query_map([scope],|r|Ok(BackupInfo{saved_at:r.get(0)?,bytes:r.get(1)?})).map_err(|e|e.to_string())?.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}
#[tauri::command]
fn native_read_backup(scope:String,saved_at:i64,db:tauri::State<Database>)->Result<Option<String>,String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 db.0.lock().map_err(|e|e.to_string())?.query_row("SELECT body FROM backups WHERE scope=?1 AND saved_at=?2",params![scope,saved_at],|r|r.get(0)).optional().map_err(|e|e.to_string())
}
#[tauri::command]
fn native_create_backup(scope:String,db:tauri::State<Database>)->Result<(),String>{
 let mut c=db.0.lock().map_err(|e|e.to_string())?;create_backup(&mut c,&scope)
}
#[tauri::command]
fn native_load(scope:String,db:tauri::State<Database>)->Result<Option<String>,String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 db.0.lock().map_err(|e|e.to_string())?.query_row("SELECT body FROM snapshots WHERE scope=?1",[scope],|r|r.get(0)).optional().map_err(|e|e.to_string())
}
// The main window must hold the current account lease; stale window calls
// cannot cross the native account boundary.
#[tauri::command]
fn native_v3_cli_binding(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,list_id:Option<String>,change:bool,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<serde_json::Value,String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let v=v3.0.lock().map_err(|e|e.to_string())?;v.check(&owner,&scope,&lease)?;
 let mut c=db.0.lock().map_err(|e|e.to_string())?;v3_cli::binding(&mut c,&owner,&scope,list_id.as_deref(),change)
}
#[tauri::command]
fn native_v3_cli_pending(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<Option<serde_json::Value>,String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let v=v3.0.lock().map_err(|e|e.to_string())?;v.check(&owner,&scope,&lease)?;
 let c=db.0.lock().map_err(|e|e.to_string())?;v3_cli::pending(&c,&owner,&scope)
}
#[tauri::command]
fn native_v3_cli_ack(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,request_id:String,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<(),String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let v=v3.0.lock().map_err(|e|e.to_string())?;v.check(&owner,&scope,&lease)?;
 let mut c=db.0.lock().map_err(|e|e.to_string())?;v3_cli::acknowledge(&mut c,&owner,&scope,&request_id)
}
#[tauri::command]
fn native_v3_notify(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,reminder_id:String,identity:String,v3:tauri::State<V3Active>,db:tauri::State<Database>,app:tauri::AppHandle)->Result<(),String>{
 if window.label()!="main"{return Err("V3 main window required".into())}
 let v=v3.0.lock().map_err(|e|e.to_string())?;v.check(&owner,&scope,&lease)?;
 let c=db.0.lock().map_err(|e|e.to_string())?;let now=Local::now();
 let (key,title)=v3_storage::due_notification(&c,&owner,&scope,&reminder_id,&identity,now.clone())?.ok_or("reminder no longer valid")?;
 let scope=format!("v3:{}:{}",owner,scope);
 match deliver_reminder(&c,&scope,&key,now.timestamp(),||app.notification().builder().title("TODO").body(&title).show().map_err(|e|e.to_string()))?{true=>Ok(()),false=>Err("notification retry scheduled".into())}
}
#[tauri::command]
fn native_v3_read(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,expected:Option<String>,exact:Option<String>,prefix:Option<String>,after:Option<String>,limit:Option<u32>,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<v3_storage::Snapshot,String>{
 let current=v3.0.lock().map_err(|e|e.to_string())?;
 if window.label()!="main"{return Err("V3 main window required".into())}current.check(&owner,&scope,&lease)?;
 let mut conn=db.0.lock().map_err(|e|e.to_string())?;
 v3_storage::schema(&conn)?;
 v3_storage::read(&mut conn,&owner,&scope,expected.as_deref(),exact.as_deref(),prefix.as_deref(),after.as_deref(),limit)
}
#[tauri::command]
fn native_v3_commit(window:tauri::WebviewWindow,owner:String,scope:String,lease:String,expected:String,writes:Vec<v3_storage::Write>,batch:Option<v3_storage::Bulk>,v3:tauri::State<V3Active>,db:tauri::State<Database>)->Result<String,String>{
 let current=v3.0.lock().map_err(|e|e.to_string())?;
 if window.label()!="main"{return Err("V3 main window required".into())}current.check(&owner,&scope,&lease)?;
 let mut conn=db.0.lock().map_err(|e|e.to_string())?;
 v3_storage::schema(&conn)?;
 if let Some(action)=batch{v3_storage::bulk(&mut conn,&owner,&scope,&expected,&writes,action)}else{v3_storage::commit(&mut conn,&owner,&scope,&expected,&writes)}
}
#[tauri::command]
fn native_load_store(scope:String,db:tauri::State<Database>)->Result<Option<String>,String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 db.0.lock().map_err(|e|e.to_string())?.query_row("SELECT body FROM workspace_store WHERE scope=?1",[scope],|r|r.get(0)).optional().map_err(|e|e.to_string())
}
#[tauri::command]
fn native_write_store(scope:String,store:String,db:tauri::State<Database>)->Result<(),String>{
 let mut conn=db.0.lock().map_err(|e|e.to_string())?;
 persist_store(&mut conn,&scope,&store)
}
#[tauri::command]
fn native_activate(scope:Option<String>,active:tauri::State<ActiveScope>,v3:tauri::State<V3Active>,pending:tauri::State<QuickCapture>,app:tauri::AppHandle)->Result<(),String>{
 if scope.as_deref().is_some_and(|s|!valid_scope(s)){return Err("invalid scope".into())}
 let changed={let mut current=active.0.lock().map_err(|e|e.to_string())?;let lease=v3.0.lock().map_err(|e|e.to_string())?;if scope.is_some()&&lease.0.is_some(){return Err("V3 workspace is active".into())}let changed=*current!=scope;if changed{let mut capture=pending.0.lock().map_err(|e|e.to_string())?;let startup=current.is_none()&&capture.open_main;capture.invalidate();capture.open_main=startup;}*current=scope;changed};if changed{reset_capture_window(&app)}Ok(())
}
#[tauri::command]
fn native_search(scope:String,query:String,db:tauri::State<Database>)->Result<Vec<String>,String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 let db=db.0.lock().map_err(|e|e.to_string())?;let pattern=format!("%{}%",query.replace('\\',"\\\\").replace('%',"\\%").replace('_',"\\_"));
 let long=query.chars().count()>=3;
 let term=if long{format!("\"{}\"",query.replace('"', "\"\""))}else{pattern};
 let sql=if long{"SELECT task_id FROM task_search WHERE scope=?1 AND task_search MATCH ?2 LIMIT 10000"}else{"SELECT task_id FROM task_search WHERE scope=?1 AND (title LIKE ?2 ESCAPE '\\' OR notes LIKE ?2 ESCAPE '\\') LIMIT 10000"};
 let mut stmt=db.prepare(sql).map_err(|e|e.to_string())?;
 stmt.query_map(params![scope,term],|r|r.get(0)).map_err(|e|e.to_string())?.collect::<Result<Vec<String>,_>>().map_err(|e|e.to_string())
}
#[tauri::command]
fn native_notify(scope:String,task_id:String,at:String,title:String,db:tauri::State<Database>,active:tauri::State<ActiveScope>,app:tauri::AppHandle)->Result<(),String>{
 if !valid_scope(&scope){return Err("invalid scope".into())}
 let guard=active.0.lock().map_err(|e|e.to_string())?;
 if guard.as_deref()!=Some(scope.as_str()){return Err("workspace is no longer active".into())}
 let c=db.0.lock().map_err(|e|e.to_string())?;
 // The caller's title and time are not authoritative. Resolve against the
 // committed snapshot under the same scope and database locks as delivery.
 let _=title;
 let now=Local::now();
 let title=committed_reminder_title(&c,&scope,&task_id,&at,now.clone())?.ok_or("reminder no longer valid")?;
 let key=format!("{}:{}",task_id,at);
 match deliver_reminder(&c,&scope,&key,now.timestamp(),||app.notification().builder().title("TODO").body(&title).action_type_id("todo-reminder-navigation-v1").show().map_err(|e|e.to_string()))?{true=>Ok(()),false=>Err("notification retry scheduled".into())}

}
#[tauri::command]
fn native_exit(app:tauri::AppHandle){#[cfg(desktop)] if let Some(w)=app.get_webview_window("main"){desktop::save_window(&w);}app.exit(0)}
#[tauri::command]
fn native_test_notification(app:tauri::AppHandle)->Result<(),String>{
 app.notification().builder().title("TODO").body("这是一条测试提醒。请在系统通知中心确认。").show().map_err(|e|e.to_string())
}
// Persist a bounded retry schedule before invoking the OS. Delivery is marked only
// after show() returns success. A crash between show and the SQLite commit may
// duplicate a reminder; it must not silently suppress the only attempt.
fn deliver_reminder(c:&Connection,scope:&str,key:&str,now:i64,send:impl FnOnce()->Result<(),String>)->Result<bool,String>{
 let already:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM delivered WHERE scope=?1 AND reminder=?2)",params![scope,key],|r|r.get(0)).map_err(|e|e.to_string())?;
 if already{return Ok(true)}
 let retry:Option<(i64,i64)>=c.query_row("SELECT attempts,next_at FROM reminder_retry WHERE scope=?1 AND reminder=?2",params![scope,key],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(|e|e.to_string())?;
 let (attempts,next)=retry.unwrap_or((0,0));if next>now{return Ok(false)}
 let delay=30_i64.saturating_mul(1_i64 << attempts.clamp(0,7) as u32).min(3600);
 c.execute("INSERT INTO reminder_retry VALUES(?1,?2,?3,?4) ON CONFLICT(scope,reminder) DO UPDATE SET attempts=excluded.attempts,next_at=excluded.next_at",params![scope,key,(attempts+1).min(8),now+delay]).map_err(|e|e.to_string())?;
 send()?;
 // Keep the delivered marker even if retry-row deletion later fails.
 c.execute("INSERT OR IGNORE INTO delivered VALUES(?1,?2)",params![scope,key]).map_err(|e|e.to_string())?;
 c.execute("DELETE FROM reminder_retry WHERE scope=?1 AND reminder=?2",params![scope,key]).map_err(|e|e.to_string())?;
 Ok(true)
}
// Recover a recently recorded reminder whose system delivery failed before shutdown.
fn reminder_candidates(state:&serde_json::Value,now:chrono::DateTime<Local>)->Vec<(String,String,String)>{
 let mut out=Vec::new();let Some(tasks)=state["tasks"].as_array() else{return out};
 let now_key=now.naive_local();
 let mut seen=std::collections::HashSet::new();
 let recent=|id:&str,at:&str|state["notifications"].as_array().is_some_and(|ns|ns.iter().any(|n|{
  n["taskId"].as_str()==Some(id)&&n["reminderAt"].as_str()==Some(at)&&
  n["at"].as_str().and_then(|v|chrono::DateTime::parse_from_rfc3339(v).ok()).is_some_and(|v|{let age=now.signed_duration_since(v);age>=chrono::Duration::zero()&&age<=chrono::Duration::hours(24)})
 }));
 for t in tasks{if t["status"]!="pending"||!t["deletedAt"].is_null(){continue}
  let Some(id)=t["id"].as_str() else{continue};if id.is_empty(){continue}
  let title=t["title"].as_str().unwrap_or("任务提醒");
  let mut add=|at:&str,sent:bool|{if at.len()==16&&chrono::NaiveDateTime::parse_from_str(at,"%Y-%m-%dT%H:%M").is_ok_and(|d|d<=now_key)&&(!sent||recent(id,at))&&seen.insert((id.to_owned(),at.to_owned())){out.push((id.to_owned(),at.to_owned(),title.to_owned()))}};
  if let Some(at)=t["reminderAt"].as_str(){add(at,!t["remindedAt"].is_null())}
  if let Some(extra)=t["extraReminders"].as_array(){for r in extra{if let Some(at)=r["at"].as_str(){add(at,!r["sentAt"].is_null())}}}
 }
 out
}
fn committed_reminder_title(c:&Connection,scope:&str,task_id:&str,at:&str,now:chrono::DateTime<Local>)->Result<Option<String>,String>{
 let body:Option<String>=c.query_row("SELECT body FROM snapshots WHERE scope=?1",[scope],|r|r.get(0)).optional().map_err(|e|e.to_string())?;
 let Some(body)=body else{return Ok(None)};
 let state:serde_json::Value=serde_json::from_str(&body).map_err(|e|e.to_string())?;
 Ok(reminder_candidates(&state,now).into_iter().find(|(id,time,_)|id==task_id&&time==at).map(|(_,_,title)|title))
}
#[cfg(desktop)]
fn schedule(app:tauri::AppHandle){
 std::thread::spawn(move||loop{
  std::thread::sleep(Duration::from_secs(5));
  let active=app.state::<ActiveScope>();let Ok(active_guard)=active.0.lock() else{continue};let Some(scope)=active_guard.clone() else{continue};
  let db=app.state::<Database>();let Ok(c)=db.0.lock() else{continue};
  let body:Option<String>=c.query_row("SELECT body FROM snapshots WHERE scope=?1",[&scope],|r|r.get(0)).optional().ok().flatten();
  let Some(body)=body else{continue};let Ok(state)=serde_json::from_str::<serde_json::Value>(&body) else{continue};
  let now=Local::now();
  let _=c.execute("DELETE FROM reminder_retry WHERE scope=?1 AND next_at<?2",params![scope,now.timestamp()-7*86400]);
  for (id,at,title) in reminder_candidates(&state,now){
   let key=format!("{}:{}",id,at);
   let _=deliver_reminder(&c,&scope,&key,Local::now().timestamp(),||app.notification().builder().title("TODO").body(&title).action_type_id("todo-reminder-navigation-v1").show().map_err(|e|e.to_string()));
  }
 });
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(){
 let builder=tauri::Builder::default();
 #[cfg(desktop)] let builder=desktop::configure(builder);
 #[cfg(desktop)] let builder=if option_env!("TODO_SIGNED_RELEASE")==Some("1"){builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init())}else{builder};
 #[cfg(target_os="android")] let builder=builder.plugin(tauri_plugin_todo_mobile::init());
 builder.plugin(tauri_plugin_deep_link::init()).plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build()).plugin(tauri_plugin_notification::init())
 .invoke_handler(tauri::generate_handler![native_v3_cli_binding,native_v3_cli_pending,native_v3_cli_ack,native_v3_notify,native_v3_rebind,native_v3_binding,native_v3_session_open,native_v3_session_close,native_v3_read,native_v3_commit,native_load,native_load_store,native_write_store,native_activate,native_search,native_list_backups,native_read_backup,native_create_backup,native_notify,native_exit,native_test_notification,native_take_quick_capture,native_shortcut_status,native_open_capture,native_capture_generation,native_capture_handoff,native_capture_cancel,native_capture_submit_direct,native_capture_direct_status,native_direct_pending,native_direct_ack,native_direct_cancel_pending,native_cli_binding,native_activitywatch_status,native_activitywatch_report,native_cli_next,native_cli_write_store,native_operation_history])
 .setup(|app|{
  let path=app.path().app_data_dir()?;std::fs::create_dir_all(&path)?;let c=Connection::open(path.join("todo.sqlite3"))?;c.busy_timeout(std::time::Duration::from_secs(5))?;schema(&c)?;
  app.manage(Database(Mutex::new(c)));app.manage(ActiveScope(Mutex::new(None)));app.manage(V3Active(Mutex::new(V3Lease::default())));app.manage(QuickCapture(Mutex::new(CaptureState::default())));app.manage(ShortcutStatus(Mutex::new("not-registered".into())));
  #[cfg(desktop)] {desktop::setup(app)?;schedule(app.handle().clone());}
  Ok(())
 })

 .run(tauri::generate_context!()).expect("TODO native application failed")
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn v3_lease_fences_owner_scope_and_reopened_session(){
  let owner="10000000-0000-4000-8000-000000000001";
  let other="10000000-0000-4000-8000-000000000002";
  let scope=r#"["10000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000001","1"]"#;
  let newer=r#"["10000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000001","2"]"#;
  let mut active=V3Lease::default();assert!(active.open("guest",scope).is_err());
  let first=active.open(owner,scope).unwrap();
  assert!(active.open(other,scope).is_err());assert!(active.check(other,scope,&first).is_err());assert!(active.check(owner,newer,&first).is_err());
  assert!(active.check(owner,scope,&first).is_ok());active.close(&first).unwrap();
  let second=active.open(owner,scope).unwrap();assert_ne!(first,second);
  assert!(active.close(&first).is_err());assert!(active.check(owner,scope,&first).is_err());assert!(active.check(owner,scope,&second).is_ok());
  active.close(&second).unwrap();
 }

 #[test]fn capture_handoff_rejects_wrong_scope_stale_generation_and_overflow(){
 let mut c=CaptureState::default();let generation=c.begin("guest");
 assert!(c.handoff("other",generation,"hello").is_err());assert!(c.handoff("guest",generation,&"x".repeat(501)).is_err());
 assert!(c.handoff("guest",generation,"   ").is_err());c.handoff("guest",generation," hello ").unwrap();
 assert!(c.handoff("guest",generation,"duplicate").is_err());assert!(c.take("other").is_none());assert_eq!(c.take("guest"),Some("hello".into()));assert!(c.take("guest").is_none());
 let generation=c.begin("guest");c.invalidate();assert!(c.handoff("guest",generation,"stale").is_err());
 }
 #[test]fn durable_capture_survives_reopen_rollback_and_removal(){
  let dir=std::env::temp_dir().join(format!("todo-capture-test-{}-{}",std::process::id(),Local::now().timestamp_nanos_opt().unwrap()));
  std::fs::create_dir(&dir).unwrap();let path=dir.join("capture.sqlite");
  let id="00000000-0000-4000-8000-000000000021";let other="00000000-0000-4000-8000-000000000001";
  let mut state=CaptureState::default();let g=state.begin("guest");state.submit_direct("guest",g,id,"test 明天").unwrap();
  let d=state.direct.as_ref().unwrap();
  {let c=Connection::open(&path).unwrap();schema(&c).unwrap();enqueue_direct(&c,d).unwrap();enqueue_direct(&c,d).unwrap();
   assert!(pending_direct(&c,other).unwrap().is_none());
   let mut second=d.clone();second.id=other.into();assert!(enqueue_direct(&c,&second).is_err());
  }
  {let mut c=Connection::open(&path).unwrap();schema(&c).unwrap();
   let pending=pending_direct(&c,"guest").unwrap().unwrap();assert_eq!(pending.text,"test 明天");assert_eq!(pending.created_at,d.created_at);
   let body=serde_json::json!({"version":2,"tasks":[{"id":id,"title":"test","notes":""}]}).to_string();
   c.execute_batch("CREATE TRIGGER qa_abort BEFORE INSERT ON workspace_store BEGIN SELECT RAISE(ABORT,'QA rollback'); END;").unwrap();
   assert!(save_with_store(&mut c,"guest",&body,Some("{}")).is_err());
   assert_eq!(direct_status(&c,"guest",id).unwrap().as_deref(),Some("pending"));assert!(!direct_task_exists(&c,"guest",id).unwrap());
   c.execute_batch("DROP TRIGGER qa_abort").unwrap();save_with_store(&mut c,"guest",&body,Some("{}")).unwrap();
   assert_eq!(direct_status(&c,"guest",id).unwrap().as_deref(),Some("saved"));
   assert_eq!(c.query_row("SELECT text FROM direct_capture_requests WHERE scope='guest' AND id=?1",[id],|r|r.get::<_,String>(0)).unwrap(),"");
  }
  {let mut c=Connection::open(&path).unwrap();schema(&c).unwrap();
   save(&mut c,"guest",r#"{"version":2,"tasks":[]}"#).unwrap();assert!(pending_direct(&c,"guest").unwrap().is_none());assert!(!direct_task_exists(&c,"guest",id).unwrap());
   enqueue_direct(&c,d).unwrap();assert!(pending_direct(&c,"guest").unwrap().is_none());assert!(!cancel_direct(&c,"guest",id).unwrap());
   let mut second=d.clone();second.id=other.into();enqueue_direct(&c,&second).unwrap();
   assert!(!cancel_direct(&c,other,other).unwrap());assert!(cancel_direct(&c,"guest",other).unwrap());
   enqueue_direct(&c,&second).unwrap();assert!(pending_direct(&c,"guest").unwrap().is_none());
   assert_eq!(direct_status(&c,"guest",other).unwrap().as_deref(),Some("cancelled"));
  }
  std::fs::remove_dir_all(&dir).unwrap();
 }
 #[test]fn direct_receipt_requires_committed_task_in_correct_scope(){
 let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
 let id="00000000-0000-4000-8000-000000000021";
 assert!(!direct_task_exists(&c,"guest",id).unwrap());
 let state=serde_json::json!({"version":2,"tasks":[{"id":id,"title":"test","notes":""}]}).to_string();
 save(&mut c,"guest",&state).unwrap();
 assert!(direct_task_exists(&c,"guest",id).unwrap());
 assert!(!direct_task_exists(&c,"00000000-0000-4000-8000-000000000001",id).unwrap());
 }
 #[test]fn direct_capture_retries_keep_same_identity(){
 let mut c=CaptureState::default();let g=c.begin("guest");let id="00000000-0000-4000-8000-000000000001";
 assert!(c.submit_direct("other",g,id,"test").is_err());assert!(c.submit_direct("guest",g,"invalid","test").is_err());
 c.submit_direct("guest",g,id,"test").unwrap();c.submit_direct("guest",g,id,"test").unwrap();
 assert!(c.submit_direct("guest",g,id,"different").is_err());assert!(c.handoff("guest",g,"other").is_err());
 assert!(!c.direct.as_ref().unwrap().saved);c.invalidate();assert!(c.direct.is_none());assert!(c.submit_direct("guest",g,id,"test").is_err());
 }
 #[test]fn reminder_retry_persists_backoff_and_deduplicates(){
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  assert!(deliver_reminder(&c,"guest","task:at",100,||Err("test failure".into())).is_err());
  assert!(!deliver_reminder(&c,"guest","task:at",129,||panic!("must wait")).unwrap());
  assert!(deliver_reminder(&c,"guest","task:at",130,||Err("test failure".into())).is_err());
  assert!(!deliver_reminder(&c,"guest","task:at",189,||panic!("must wait")).unwrap());
  assert!(deliver_reminder(&c,"guest","task:at",190,||Ok(())).unwrap());
  assert!(deliver_reminder(&c,"guest","task:at",191,||panic!("already delivered")).unwrap());
  assert_eq!(c.query_row("SELECT count(*) FROM reminder_retry",[],|r|r.get::<_,i64>(0)).unwrap(),0);
  assert!(deliver_reminder(&c,"00000000-0000-4000-8000-000000000001","task:at",191,||Ok(())).unwrap());
 }
 #[test]fn recent_reminder_recovery_is_bounded_and_scoped_to_pending_tasks(){
  let now=Local::now();let at=(now-chrono::Duration::minutes(5)).format("%Y-%m-%dT%H:%M").to_string();
  let mut state=serde_json::json!({"tasks":[{"id":"t","title":"QA","status":"pending","deletedAt":null,"reminderAt":at,"remindedAt":now.to_rfc3339()}],"notifications":[{"taskId":"t","reminderAt":at,"at":now.to_rfc3339()}]});
  assert_eq!(reminder_candidates(&state,now).len(),1);
  state["notifications"][0]["at"]=serde_json::json!((now-chrono::Duration::hours(25)).to_rfc3339());
  assert!(reminder_candidates(&state,now).is_empty());
  state["tasks"][0]["remindedAt"]=serde_json::Value::Null;
  assert_eq!(reminder_candidates(&state,now).len(),1);
  state["tasks"][0]["status"]=serde_json::json!("completed");assert!(reminder_candidates(&state,now).is_empty());
 }

 #[test]fn committed_reminder_checks_current_scope_time_and_task_status(){
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let now=Local::now();let at=(now-chrono::Duration::minutes(5)).format("%Y-%m-%dT%H:%M").to_string();
  let future=(now+chrono::Duration::hours(1)).format("%Y-%m-%dT%H:%M").to_string();
  let mut state=serde_json::json!({"tasks":[{"id":"t","title":"current","status":"pending","deletedAt":null,"reminderAt":at,"extraReminders":[{"at":at},{"at":"0000-invalid"},{"at":future}]}],"notifications":[]});
  let save=|v:&serde_json::Value|{c.execute("INSERT INTO snapshots VALUES('guest',?1,0) ON CONFLICT(scope) DO UPDATE SET body=excluded.body",[v.to_string()]).unwrap();};
  save(&state);
  assert_eq!(reminder_candidates(&state,now.clone()).len(),1);
  assert_eq!(committed_reminder_title(&c,"guest","t",&at,now.clone()).unwrap(),Some("current".into()));
  assert_eq!(committed_reminder_title(&c,"other","t",&at,now.clone()).unwrap(),None);
  assert_eq!(committed_reminder_title(&c,"guest","t",&future,now.clone()).unwrap(),None);
  state["tasks"][0]["reminderAt"]=serde_json::json!(future);state["tasks"][0]["extraReminders"]=serde_json::json!([]);save(&state);
  assert_eq!(committed_reminder_title(&c,"guest","t",&at,now.clone()).unwrap(),None);
  state["tasks"][0]["reminderAt"]=serde_json::json!(at);state["tasks"][0]["status"]=serde_json::json!("completed");save(&state);
  assert_eq!(committed_reminder_title(&c,"guest","t",&at,now.clone()).unwrap(),None);
  state["tasks"][0]["status"]=serde_json::json!("pending");state["tasks"][0]["deletedAt"]=serde_json::json!("deleted");save(&state);
  assert_eq!(committed_reminder_title(&c,"guest","t",&at,now).unwrap(),None);
 }

 #[test]fn v15_backup_restore_keeps_account_and_extended_data(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let other="11111111-1111-1111-1111-111111111111";
  let state=serde_json::json!({"version":2,"tasks":[{"id":"t","title":"original title","notes":"original notes","planLocked":true,"planMinutes":30,"planSegments":[{"id":"segment","date":"2026-11-27","time":"10:00","minutes":20}]}],"queueHistory":[{"id":"run","actual":120}],"importRuns":[{"id":"r","entries":[{"id":"t","signature":"sha256:example"}]}]});
  let original=state.to_string();
  let store=|body:&str|serde_json::json!({"todo-workbench-v1":body}).to_string();
  let other_body=r#"{"version":2,"tasks":[{"id":"t","title":"other scope","notes":""}]}"#;
  persist_store(&mut c,"guest",&store(&original)).unwrap();
  persist_store(&mut c,other,&store(other_body)).unwrap();
  create_backup(&mut c,"guest").unwrap();
  let backup:String=c.query_row("SELECT body FROM backups WHERE scope='guest' ORDER BY saved_at DESC LIMIT 1",[],|r|r.get(0)).unwrap();
  assert_eq!(backup,original);
  let changed=r#"{"version":2,"tasks":[{"id":"t","title":"changed title","notes":""}]}"#;
  persist_store(&mut c,"guest",&store(changed)).unwrap();
  persist_store(&mut c,"guest",&store(&backup)).unwrap();
  assert_eq!(c.query_row("SELECT body FROM snapshots WHERE scope='guest'",[],|r|r.get::<_,String>(0)).unwrap(),original);
  assert_eq!(c.query_row("SELECT body FROM snapshots WHERE scope=?1",[other],|r|r.get::<_,String>(0)).unwrap(),other_body);
  assert_eq!(c.query_row("SELECT count(*) FROM task_search WHERE scope='guest' AND task_search MATCH 'original'",[],|r|r.get::<_,i32>(0)).unwrap(),1);
  assert_eq!(c.query_row("SELECT count(*) FROM task_search WHERE scope=?1 AND task_search MATCH 'other'",[other],|r|r.get::<_,i32>(0)).unwrap(),1);
  assert!(persist_store(&mut c,"guest",r#"{"todo-workbench-v1":"invalid"}"#).is_err());
  assert_eq!(c.query_row("SELECT body FROM workspace_store WHERE scope='guest'",[],|r|r.get::<_,String>(0)).unwrap(),store(&original));
 }
 #[test]fn feature_forward_snapshot_preserves_extensions_and_rollback(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let state=serde_json::json!({"version":2,"tasks":[{"id":"t","title":"计划","notes":"test","planMinutes":30,"planLocked":true,"planSegments":[{"id":"s","date":"2026-11-27","time":"09:00","minutes":25}]}],"queueHistory":[{"id":"run","actual":120}],"importRuns":[{"id":"r","entries":[{"id":"t","signature":"sha256:example"}]}],"habits":[{"id":"h","planVersions":[{"from":"2026-11-26","days":[1,3],"enabled":true}]}]});
  let body=state.to_string();let store=serde_json::json!({"todo-workbench-v1":body}).to_string();
  persist_store(&mut c,"guest",&store).unwrap();
  let saved:String=c.query_row("SELECT body FROM snapshots WHERE scope='guest'",[],|r|r.get(0)).unwrap();assert_eq!(serde_json::from_str::<serde_json::Value>(&saved).unwrap(),state);
  let before:String=c.query_row("SELECT body FROM workspace_store WHERE scope='guest'",[],|r|r.get(0)).unwrap();assert_eq!(before,store);
  assert!(persist_store(&mut c,"guest",r#"{"todo-workbench-v1":"bad"}"#).is_err());
  let after:String=c.query_row("SELECT body FROM workspace_store WHERE scope='guest'",[],|r|r.get(0)).unwrap();assert_eq!(after,before);
 }
 #[test]fn sqlite_transaction_and_search(){let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();save(&mut c,"guest",r#"{"version":2,"tasks":[{"id":"t","title":"测试任务","notes":"sqlite"}]}"#).unwrap();assert_eq!(c.query_row("SELECT count(*) FROM task_search WHERE task_search MATCH 'sqlite'",[],|r|r.get::<_,i32>(0)).unwrap(),1);assert!(save(&mut c,"guest","bad").is_err());assert_eq!(c.query_row("SELECT count(*) FROM snapshots",[],|r|r.get::<_,i32>(0)).unwrap(),1);}
 #[test]fn store_atomicity_and_scope(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let body=r#"{"version":2,"tasks":[]}"#;
  let store=serde_json::json!({"todo-workbench-v1":body,"todo-cloud-meta":"meta"}).to_string();
  persist_store(&mut c,"guest",&store).unwrap();
  assert!(persist_store(&mut c,"guest",r#"{"todo-workbench-v1":"bad"}"#).is_err());
  assert_eq!(c.query_row("SELECT body FROM workspace_store WHERE scope='guest'",[],|r|r.get::<_,String>(0)).unwrap(),store);
  assert_eq!(c.query_row("SELECT body FROM snapshots WHERE scope='guest'",[],|r|r.get::<_,String>(0)).unwrap(),body);
  assert_eq!(c.query_row("SELECT count(*) FROM workspace_store WHERE scope!='guest'",[],|r|r.get::<_,i32>(0)).unwrap(),0);
 }

 #[test]fn index_updates_and_backups(){
 let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
 let a=r#"{"version":2,"tasks":[{"id":"one","title":"alpha","notes":""},{"id":"two","title":"bravo","notes":""}]}"#;
 let b=r#"{"version":2,"tasks":[{"id":"one","title":"gamma","notes":""},{"id":"two","title":"bravo","notes":""}]}"#;
 save(&mut c,"guest",a).unwrap();create_backup(&mut c,"guest").unwrap();save(&mut c,"guest",b).unwrap();
 let n=|s:&str|c.query_row("SELECT count(*) FROM task_search WHERE task_search MATCH ?1",[s],|r|r.get::<_,i32>(0)).unwrap();
 assert_eq!(n("alpha"),0);assert_eq!(n("bravo"),1);assert_eq!(n("gamma"),1);
 for _ in 0..30{create_backup(&mut c,"guest").unwrap();}
 assert_eq!(c.query_row("SELECT count(*) FROM backups WHERE scope='guest'",[],|r|r.get::<_,i32>(0)).unwrap(),24);
 }

}
