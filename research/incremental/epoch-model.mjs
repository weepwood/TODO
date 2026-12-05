// Isolated protocol model, NOT a deployed server or production migration API.
// One atomic state transition is the model's linearization point.
import {canonical} from '../../src/services/cloud-core.js';
export function transition(s,op){
 const reject=reason=>({state:s,ok:false,reason});
 if(op.scope!==s.scope||op.epoch!==s.epoch||op.protocol!==2)return reject('fenced');
 if(op.kind==='rotate'){
  if(s.phase!=='sealed'||s.pending!==0||op.checkpoint!==s.checkpoint||!Number.isSafeInteger(s.epoch+1))return reject('unsafe rotation');
  return {ok:true,state:{...s,epoch:s.epoch+1,phase:'active',acks:{},checkpoint:null}};
 }
 if(op.kind==='seal'){
  if(s.phase!=='active'||s.pending!==0||op.base!==s.revision||typeof op.checkpoint!=='string'||!op.checkpoint)return reject('unsafe seal');
  return {ok:true,state:{...s,phase:'sealed',checkpoint:op.checkpoint}};
 }
 if(op.kind!=='commit'||typeof op.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(op.id))return reject('invalid');
 const key='id:'+op.id,body=canonical([op.base,op.payload]);
 if(Object.hasOwn(s.acks,key))return s.acks[key].body===body?{ok:true,state:s,revision:s.acks[key].revision}:reject('id conflict');
 if(s.phase!=='active'||op.base!==s.revision||!Number.isSafeInteger(s.revision+1))return reject('stale or sealed');
 if(Object.keys(s.acks).length>=s.budget)return reject('receipt budget');
 const revision=s.revision+1;
 return {ok:true,revision,state:{...s,revision,acks:{...s.acks,[key]:{body,revision}}}};
}
