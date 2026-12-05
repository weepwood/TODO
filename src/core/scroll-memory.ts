export const SCROLL_MEMORY_KEY='todo-scroll-memory-v1';
type ScrollStorage=Pick<Storage,'getItem'|'setItem'>;
type ScrollMemory=Record<string,number>;
export function readScrollMemory(storage:Pick<Storage,'getItem'>|null|undefined):ScrollMemory{
 try{const raw:unknown=JSON.parse(storage?.getItem(SCROLL_MEMORY_KEY)||'{}');return Object.fromEntries(Object.entries(raw||{}).filter((entry):entry is [string,number]=>entry[0].length<=1024&&typeof entry[1]==='number'&&Number.isFinite(entry[1])&&entry[1]>=0).slice(-300).map(([key,value])=>[key,Math.min(10000000,Math.round(value))]))}catch{return {}}
}
export function rememberScroll(storage:ScrollStorage|null|undefined,key:unknown,value:unknown):boolean{
 if(!storage||typeof key!=='string'||key.length>1024||typeof value!=='number'||!Number.isFinite(value)||value<0)return false;
 try{const previous=readScrollMemory(storage);const entries=Object.entries(previous).filter(([k])=>k!==key);storage.setItem(SCROLL_MEMORY_KEY,JSON.stringify(Object.fromEntries([...entries,[key,Math.min(10000000,Math.round(value))]].slice(-300))));return true}catch{return false}
}
