import {splitV2Snapshot,joinV2Snapshot} from '../../src/core/data/record-image.ts';
import {occurrenceKey} from '../../src/core/data/occurrence-identity.ts';
import {canonical,keys} from './sync-command.mjs';
import {cursor} from './sync-protocol.mjs';
export const occurrence=t=>t.previousId?(t.repeat==='completion'?occurrenceKey({kind:'after-completion',seriesId:t.seriesId||t.id,previousId:t.previousId}):occurrenceKey({kind:'scheduled',seriesId:t.seriesId||t.id,scheduledDate:t.date})):null;
export function validateDomainState(s){
 splitV2Snapshot(JSON.stringify(s));const seen=new Set();
 for(const t of s.tasks){const k=occurrence(t);if(k!==null){if(seen.has(k))throw Error('Duplicate recurrence occurrence');seen.add(k)}}
}
export const encode=state=>{
 const {rows,...manifest}=splitV2Snapshot(JSON.stringify(state));
 return new Map([['manifest',canonical(manifest)],...rows.map(r=>[JSON.stringify([r.kind,r.id]),canonical(r)])]);
};
export const decode=records=>{
 const manifest=JSON.parse(records.get('manifest'));
 return JSON.parse(joinV2Snapshot({...manifest,rows:[...records].filter(([k])=>k!=='manifest').map(([k,v])=>{const r=JSON.parse(v);if(k!==JSON.stringify([r.kind,r.id]))throw Error('Record identity mismatch');return r})}));
};
export const serialize=records=>[...records].sort(([a],[b])=>a<b?-1:a>b?1:0);
export function prepareDomainDelta(snapshot,frame){
 if(!keys(frame,['workspaceId','from','to','delta'])||frame.workspaceId!==snapshot.workspaceId||cursor(frame.from)!==cursor(snapshot.cursor)||cursor(frame.to)!==cursor(frame.from)+1)throw Error('Invalid transaction frame');
 if(!keys(frame.delta,['put','remove','digest'])||!Array.isArray(frame.delta.put)||!Array.isArray(frame.delta.remove))throw Error('Invalid delta');
 const map=encode(snapshot.state),seen=new Set();
 for(const k of frame.delta.remove){if(typeof k!=='string'||seen.has(k)||!map.has(k)||k==='manifest')throw Error('Invalid delta removal');seen.add(k);map.delete(k)}
 for(const pair of frame.delta.put){if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string'||seen.has(pair[0]))throw Error('Invalid delta write');seen.add(pair[0]);map.set(...pair)}
 return {records:map,workspaceId:snapshot.workspaceId,cursor:frame.to,digestInput:canonical(serialize(map)),expectedDigest:frame.delta.digest};
}

export function finishDomainDelta(prepared){const state=decode(prepared.records);validateDomainState(state);return {workspaceId:prepared.workspaceId,cursor:prepared.cursor,state}}
