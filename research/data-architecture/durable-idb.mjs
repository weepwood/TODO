const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error??Error('Aborted transaction'));t.onerror=()=>{}});
export async function openDurableIDB(){
 if(location.origin!=='https://todo-sync-fixture.invalid')throw Error('Synthetic origin required');
 const q=indexedDB.open('todo-synthetic-durable-protocol-v1',1);
 q.onupgradeneeded=()=>q.result.createObjectStore('records',{keyPath:['space','device','key']});
 const db=await request(q);let fail=false;
 async function transact(space,device,fn){
  const t=db.transaction('records','readwrite'),end=done(t);end.catch(()=>{});
  try{
   const store=t.objectStore('records'),range=IDBKeyRange.bound([space,device],[space,device,[]],false,true);
   const before=new Map((await request(store.getAll(range))).map(r=>[r.key,r.body]));
   const {records,result}=fn(before);
   for(const key of before.keys())if(!records.has(key))await request(store.delete([space,device,key]));
   for(const [key,body] of records)if(before.get(key)!==body)await request(store.put({space,device,key,body}));
   if(fail){fail=false;throw Error('Injected client commit failure')}
   await end;return result;
  }catch(e){try{t.abort()}catch{}await end.catch(()=>{});throw e}
 }
 return {transact,close:()=>db.close(),failNextCommit:()=>{fail=true}};
}
export {bindDurableClient} from './durable-client.mjs';
