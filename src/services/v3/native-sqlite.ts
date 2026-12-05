import type {RecordStore,RecordTransaction} from './record-store.ts';
type Invoke=<T>(cmd:string,args:Record<string,unknown>)=>Promise<T>;
type Reply={version:string;rows:[string,string][]};
// IPC reads use a version fence, and a single Rust transaction commits every
// staged record or rejects all writes. No client callback can hold an open SQL
// transaction across the bridge.
export function createV3NativeStore(owner:string,invoke:Invoke):RecordStore{
 return {
  async transact<T>(scope:string,mode:'readonly'|'readwrite',fn:(tx:RecordTransaction)=>Promise<T>):Promise<T>{
   const {version}=await invoke<Reply>('native_v3_read',{owner,scope,expected:null,exact:null,prefix:null,after:null,limit:null});
   const staged=new Map<string,string|null>();
   const read=(exact:string|null,prefix:string|null,after:string|null=null,limit:number|null=null)=>invoke<Reply>('native_v3_read',{owner,scope,expected:version,exact,prefix,after,limit});
   const tx:RecordTransaction={
    async get(k){if(staged.has(k))return staged.get(k)??undefined;return (await read(k,null)).rows[0]?.[1]},
    async put(k,v){if(mode!=='readwrite')throw Error('readonly transaction');staged.set(k,v)},
    async remove(k){if(mode!=='readwrite')throw Error('readonly transaction');staged.set(k,null)},
    async scan(prefix,limit,after){
     const requested=limit===undefined?null:limit+staged.size;
     const rows=new Map((await read(null,prefix,after??null,requested)).rows);
     for(const [k,v] of staged)if(k.startsWith(prefix)&&(after===undefined||k>after)){if(v===null)rows.delete(k);else rows.set(k,v)}
     const result=[...rows].sort(([a],[b])=>a<b?-1:a>b?1:0);return limit===undefined?result:result.slice(0,limit)
    }
   };
   const result=await fn(tx);
   await invoke('native_v3_commit',{owner,scope,expected:version,writes:[...staged].map(([key,body])=>({key,body}))});
   return result;
  }
 }
}
