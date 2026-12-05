import {useEffect,useState,useRef} from 'react';
import {listen} from '@tauri-apps/api/event';
import {desktopNative} from '../runtime.js';
import type {AccountHost} from '../../services/v3/account-host.ts';
import type {EntityId} from '../../core/v3/contracts.ts';
import {uuid} from '../../core/v3/contracts.ts';
export function QuickCapture({host}:{host:AccountHost}){
 const [opened,setOpened]=useState(false),[title,setTitle]=useState(''),[list,setList]=useState<EntityId|null>(null),[lists,setLists]=useState<Awaited<ReturnType<typeof host.app.listCatalog>>>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const busyRef=useRef(false),request=useRef<ReturnType<typeof makeRequest>|null>(null);
 function makeRequest(){return {id:uuid(crypto.randomUUID(),'operation'),taskId:uuid(crypto.randomUUID(),'entity')}}
 useEffect(()=>{if(!desktopNative)return;let active=true,unlisten:(()=>void)|undefined;void listen('todo-quick-add',()=>{if(active)setOpened(true)}).then(fn=>{if(active)unlisten=fn;else fn()});return()=>{active=false;unlisten?.()}},[]);
 useEffect(()=>{if(!opened)return;let active=true;host.app.listCatalog('list',100).then(rows=>{if(active){setLists(rows);setList(old=>old&&rows.some(r=>r.id===old)?old:rows[0]?.id??null)}}).catch(e=>{if(active)setError(String(e))});return()=>{active=false}},[host,opened]);
 const submit=async()=>{if(busyRef.current||!list||!title.trim())return;busyRef.current=true;setBusy(true);setError('');
  const r=request.current??=makeRequest();
  try{await host.app.capture({type:'task.create',id:r.taskId,listId:list,title:title.trim(),notes:'',priority:0},r.id);setTitle('');request.current=null;setOpened(false)}
  catch(e){setError(String(e))}
  finally{busyRef.current=false;setBusy(false)}
 };
 return <><button className="secondary" onClick={()=>setOpened(v=>!v)} disabled={busy}>快捷录入</button>{opened&&<form className="v3-form" aria-label="快捷录入" onSubmit={e=>{e.preventDefault();void submit()}}>
  <label>任务<input autoFocus aria-label="快捷任务标题" maxLength={1000} value={title} disabled={busy} onChange={e=>{request.current=null;setTitle(e.target.value)}}/></label>
  <label>清单<select aria-label="快捷任务清单" value={list??''} disabled={busy} onChange={e=>{request.current=null;setList(uuid(e.target.value,'entity'))}}>{lists.filter(r=>r.kind==='list').map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}<div className="v3-actions"><button className="primary" disabled={busy||!title.trim()||!list}>保存快捷任务</button><button type="button" className="secondary" disabled={busy} onClick={()=>setOpened(false)}>关闭快捷录入</button></div>
 </form>}</>
}
