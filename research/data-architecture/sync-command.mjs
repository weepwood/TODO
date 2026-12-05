import {parseId,parseRevision} from '../../src/core/data/identity-contract.ts';
import {rankBetween} from '../../src/core/data/record-order.ts';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
export const keys=(x,allowed)=>plain(x)&&Object.keys(x).every(k=>allowed.includes(k))&&allowed.every(k=>Object.hasOwn(x,k));
export const uuid=(kind,v)=>{const parsed=parseId(kind,v);if(!parsed||v!==v.toLowerCase())throw Error('Invalid '+kind);return v};
export const validText=v=>typeof v==='string'&&v.isWellFormed();
export const id=v=>{if(!validText(v)||!v||v.length>200||v.includes('\0'))throw Error('Invalid task id');return v};
export const revision=v=>{if(!parseRevision(v)||BigInt(v)>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Invalid revision');return Number(v)};
export const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':plain(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
function checkedCommand(c){
 if(!plain(c))throw Error('Invalid command');
 if(c.type==='edit'){
  if(!keys(c,['type','patch'])||!plain(c.patch)||!Object.keys(c.patch).length||Object.entries(c.patch).some(([k,v])=>k==='title'||k==='notes'?!validText(v):k==='priority'?!Number.isInteger(v)||v<0||v>3:true))throw Error('Invalid edit');
 }else if(c.type==='move'){
  if(!keys(c,['type','beforeId','afterId'])||c.beforeId===null&&c.afterId===null)throw Error('Invalid move');
  for(const v of [c.beforeId,c.afterId])if(v!==null)id(v);
 }else if(!['delete','restore','purge'].includes(c.type)||!keys(c,['type']))throw Error('Unsupported command');
}
export function checkOperation(o){
 if(!keys(o,['workspaceId','deviceId','operationId','entityId','baseRevision','command']))throw Error('Invalid operation');
 uuid('workspace',o.workspaceId);uuid('device',o.deviceId);uuid('operation',o.operationId);id(o.entityId);revision(o.baseRevision);checkedCommand(o.command);
}

// SQLite BINARY compares UTF-8 bytes; JS string comparison is UTF-16.
const encoder=new TextEncoder();
export function compareRows(a,b){
 if(a.rank!==b.rank)return a.rank<b.rank?-1:1;
 if(a.id===b.id)return 0;
 const x=encoder.encode(a.id),y=encoder.encode(b.id);
 for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];
 return x.length-y.length;
}
export function planTaskChange(row,c,readPeers){
  const next={...row};
  if(row.lifecycle==='purged')throw Error('Permanent deletion');
  if(c.type==='edit'){
   if(row.lifecycle!=='active')throw Error('Deleted task');
   Object.assign(next,c.patch);
  }else if(c.type==='delete'){
   if(row.lifecycle!=='active')throw Error('Not active');
   next.lifecycle='deleted';
  }else if(c.type==='restore'){
   if(row.lifecycle!=='deleted')throw Error('Not deleted');
   next.lifecycle='active';
  }else if(c.type==='purge'){
   if(row.lifecycle!=='deleted')throw Error('Not deleted');
   Object.assign(next,{lifecycle:'purged',title:'',notes:'',priority:0});
  }else if(c.type==='move'){
   if(row.lifecycle!=='active')throw Error('Deleted task');
   const peers=readPeers();
   const left=c.afterId===null?-1:peers.findIndex(x=>x.id===c.afterId),right=c.beforeId===null?peers.length:peers.findIndex(x=>x.id===c.beforeId);
   if(c.afterId!==null&&left<0||c.beforeId!==null&&right<0||right!==left+1)throw Error('Stale move anchors');
   const rank=rankBetween(left<0?null:peers[left].rank,right===peers.length?null:peers[right].rank);
   if(rank===null)throw Error('Rank exhaustion');next.rank=rank;
  }
  const changed=['title','notes','priority','rank','lifecycle'].some(k=>row[k]!==next[k]);
 return {next,changed};
}
