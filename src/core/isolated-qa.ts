// A QA capability is never enabled by a flag alone. Every gate is shared.
export interface IsolatedQaContext {
 url: unknown;
 externalApi: unknown;
 location: Pick<Location,'hostname'|'port'> | undefined;
 native: unknown;
}
export function isolatedQaEnabled(flag:unknown,ports:readonly string[],context:IsolatedQaContext={
 url:import.meta.env?.VITE_SUPABASE_URL,
 externalApi:import.meta.env?.VITE_TODO_EXTERNAL_API,
 location:globalThis.location,
 native:Reflect.get(globalThis,'__TAURI_INTERNALS__')
}):boolean{
 return flag==='1'&&context.url==='https://example.invalid'&&context.externalApi==='0'&&
 !!context.location&&['127.0.0.1','localhost'].includes(context.location.hostname)&&
 ports.includes(context.location.port)&&!context.native;
}
