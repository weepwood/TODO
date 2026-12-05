// R6 research only: immutable React graph, weak row/subtree canonical cache.
// Reject non-JSON values instead of silently changing JSON.stringify semantics.
// The writer retains its original full domain/replay and native ACK checks.
import {sealWorkspace} from '../../src/services/shard-state-plan.js';
const cache=new WeakMap();
function encode(v){
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
 if(!v||typeof v!=='object')throw Error('not strict JSON');
 if(cache.has(v))return cache.get(v);
 let raw;
 if(Array.isArray(v)){
  if(Reflect.ownKeys(v).length!==v.length+1)throw Error('decorated array');
  const parts=[];for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))throw Error('sparse array');parts.push(encode(v[i]))}
  raw='['+parts.join(',')+']';
 }else{
  const names=Reflect.ownKeys(v);if(names.some(k=>typeof k!=='string'||!Object.getOwnPropertyDescriptor(v,k).enumerable||k==='toJSON'))throw Error('not plain JSON');
  raw='{'+names.sort().map(k=>JSON.stringify(k)+':'+encode(v[k])).join(',')+'}';
 }
 // Cache rows and small subgraphs, not whole workspace/large arrays.
 if(raw.length<=65536)cache.set(v,raw);
 return raw;
}
export function captureCanonical(state){sealWorkspace(state);return encode(state)}
