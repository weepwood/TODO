import {useEffect,useState} from 'react';
import type {AccountHost} from '../../services/v3/account-host.ts';
import type {DevicePage} from '../../services/v3/transport.ts';
import type {DeviceId} from '../../core/v3/contracts.ts';
export function DeviceManager({host,onClose,onRebind}:{host:AccountHost;onClose:()=>void;onRebind:()=>Promise<void>}){
 const [page,setPage]=useState<DevicePage|null>(null),[anchors,setAnchors]=useState<(DeviceId|null)[]>([null]),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;setBusy(true);setError('');host.devices(anchors.at(-1)).then(p=>{if(active)setPage(p)}).catch(e=>{if(active){setPage(null);setError(String(e))}}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[host,anchors,refresh]);
 return <section className="v3-form" aria-label="设备管理"><div className="v3-actions"><h2>设备管理</h2><button className="secondary" onClick={onClose} disabled={busy}>关闭</button><button className="secondary" disabled={busy} onClick={()=>{setAnchors([null]);setRefresh(n=>n+1)}}>刷新设备</button></div>
 <p>本机 ID：{host.scope.deviceId}</p>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">正在读取设备…</p>}
 {page?.currentRevoked&&<><p role="alert">本机已撤销。重新绑定会创建新的设备身份，保留旧本地数据；存在待同步或冲突操作时禁止切换。</p><button className="primary" disabled={busy} onClick={()=>{if(window.confirm('重新绑定本机？未保存的表单草稿不会保留，旧本地数据不会删除。'))void onRebind()}}>重新绑定本机</button></>}
 {page?.rows.map(r=><div className="v3-history-row" key={r.deviceId}><div><strong>{r.deviceId===host.scope.deviceId?'本机':r.deviceId}</strong><small> · {r.revoked?'已撤销':'有效'} · 已确认游标 {r.ackCursor}</small></div>{page.canRevoke&&!r.revoked&&r.deviceId!==host.scope.deviceId&&<button className="secondary" disabled={busy} onClick={async()=>{if(!window.confirm('撤销该设备？它将无法继续同步，本地副本不会被远程擦除。'))return;setBusy(true);try{await host.revoke(r.deviceId);setRefresh(n=>n+1)}catch(e){setError(String(e));setBusy(false)}}}>撤销 {r.deviceId}</button>}</div>)}
 <div className="v3-actions"><button className="secondary" disabled={busy||anchors.length===1} onClick={()=>setAnchors(a=>a.slice(0,-1))}>上一页设备</button><button className="secondary" disabled={busy||!page?.next} onClick={()=>setAnchors(a=>[...a,page!.next!])}>下一页设备</button></div>
 </section>
}
