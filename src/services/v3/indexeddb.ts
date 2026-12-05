import type {RecordStore,RecordTransaction} from './record-store.ts';
const request=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('IndexedDB request failed'))});
export function openV3IndexedDB(owner:string,factory:IDBFactory=globalThis.indexedDB):Promise<RecordStore&{close():void}>{
 if(owner!=='guest'&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner))return Promise.reject(Error('invalid account scope'));
 if(!factory)return Promise.reject(Error('IndexedDB unavailable'));
 return new Promise((resolve,reject)=>{
  const q=factory.open('todo-v3-records',1);let blocked=false;
  q.onupgradeneeded=()=>{q.result.createObjectStore('records',{keyPath:['scope','key']})};
  q.onblocked=()=>{blocked=true;reject(Error('V3 database upgrade blocked'))};
  q.onerror=()=>reject(q.error);
  q.onsuccess=()=>{
   const db=q.result;if(blocked){db.close();return}db.onversionchange=()=>db.close();
   const transact=async<T>(scope:string,mode:'readonly'|'readwrite',fn:(tx:RecordTransaction)=>Promise<T>):Promise<T>=>{
    scope=JSON.stringify([owner,scope]);
    let t:IDBTransaction;
    try{t=db.transaction('records',mode,mode==='readwrite'?{durability:'strict'}:undefined)}catch(e){if(!(e instanceof TypeError))throw e;t=db.transaction('records',mode)}
    const end=new Promise<void>((res,rej)=>{t.oncomplete=()=>res();t.onabort=()=>rej(t.error??Error('IndexedDB transaction aborted'));t.onerror=()=>{}});
    end.catch(()=>{});const store=t.objectStore('records');
    const adapter:RecordTransaction={
     async get(key){return (await request(store.get([scope,key])))?.body},
     async put(key,body){await request(store.put({scope,key,body}))},
     async remove(key){await request(store.delete([scope,key]))},
     async scan(prefix,limit,after){
      // All record keys are ASCII protocol keys; the upper sentinel is exclusive.
      if(after!==undefined&&!after.startsWith(prefix)||limit!==undefined&&(!Number.isSafeInteger(limit)||limit<1||limit>400000))throw Error('invalid range');
      const range=IDBKeyRange.bound([scope,after??prefix],[scope,prefix+'\uffff'],after!==undefined,true);
      return (await request(store.getAll(range,limit))).map(r=>[r.key,r.body] as const)
     }
    };
    try{const out=await fn(adapter);await end;return out}catch(e){try{t.abort()}catch{}await end.catch(()=>{});throw e}
   };
   resolve({transact,close:()=>db.close()});
  }
 });
}
