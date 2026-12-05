// V3 Edge entry; schema provisioning and deployment are intentionally separate.
import {createClient} from 'npm:@supabase/supabase-js@2.119.2';
import {createSyncHandler,AccessDenied} from '../../../server/v3/handler.ts';
import type {Bootstrap,Receipt} from '../../../src/core/v3/contracts.ts';
import type {Pull,Handshake} from '../../../src/services/v3/transport.ts';
const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if(!url||!key)throw Error('server credentials unavailable');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
async function rpc<T>(actor:string,action:string,payload:unknown):Promise<T>{
 const {data,error}=await client.rpc('todo_v3_sync',{p_actor:actor,p_action:action,p_payload:payload});
 if(error){if(error.code==='42501')throw new AccessDenied('forbidden');throw Error('database request failed')}
 return data as T;
}
const handler=createSyncHandler({
 handshake:(actor,request)=>rpc<Handshake>(actor,'handshake',request),
 revoke:async(actor,scope,targetDeviceId)=>{await rpc(actor,'revoke',{...scope,targetDeviceId})},
 bootstrap:(actor,scope)=>rpc<Bootstrap>(actor,'bootstrap',scope),
 push:(actor,operation)=>rpc<Receipt>(actor,'push',operation),
 pull:(actor,scope,cursor,limit)=>rpc<Pull>(actor,'pull',{...scope,cursor,limit}),
 ack:async(actor,scope,cursor)=>{await rpc(actor,'ack',{...scope,cursor})}
},async token=>{
 const {data,error}=await client.auth.getUser(token);
 if(error){if(error.status===400||error.status===401||error.status===403)return null;throw Error('auth unavailable')}
 return data.user?.id??null;
});
// Explicit origin allowlist for browser/WebView callers. No cookie credentials.
const origins=new Set((Deno.env.get('TODO_V3_ALLOWED_ORIGINS')??'').split(',').map(x=>x.trim()).filter(Boolean));
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),allowed=origin!==null&&origins.has(origin);
 if(origin!==null&&!allowed)return new Response(null,{status:403});
 const cors=allowed?{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type,apikey,x-client-info','access-control-allow-methods':'POST,OPTIONS','vary':'Origin'}:undefined;
 if(req.method==='OPTIONS')return new Response(null,{status:allowed?204:403,headers:cors});
 const reply=await handler(req);
 if(!cors)return reply;
 const headers=new Headers(reply.headers);for(const [k,v] of Object.entries(cors))headers.set(k,v);
 return new Response(reply.body,{status:reply.status,headers});
});
