// A QA capability is never enabled by a flag alone. Every gate is shared.
export function isolatedQaEnabled(flag,ports,context={
 url:import.meta.env?.VITE_SUPABASE_URL,
 externalApi:import.meta.env?.VITE_TODO_EXTERNAL_API,
 location:globalThis.location,
 native:globalThis.__TAURI_INTERNALS__
}){
 return flag==='1'&&context.url==='https://example.invalid'&&context.externalApi==='0'&&
 !!context.location&&['127.0.0.1','localhost'].includes(context.location.hostname)&&
 ports.includes(context.location.port)&&!context.native;
}
