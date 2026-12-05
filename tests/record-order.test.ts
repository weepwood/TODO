import test from 'node:test';
import assert from 'node:assert/strict';
import {initialRanks,rankBetween} from '../src/core/data/record-order.ts';
import {occurrenceKey} from '../src/core/data/occurrence-identity.ts';
test('initial ranks are unique, lexical and insertable without float rounding',()=>{
 const ranks=initialRanks(100000);assert.equal(new Set(ranks).size,100000);
 assert.deepEqual([...ranks].sort(),ranks);
 for(const [a,b] of [[null,ranks[0]],[ranks[0],ranks[1]],[ranks.at(-1)!,null]] as const){
  const mid=rankBetween(a,b)!;assert.ok((a===null||a<mid)&&(b===null||mid<b));
 }
 assert.deepEqual(initialRanks(0),[]);
});
test('rank exhaustion and invalid bounds are explicit',()=>{
 assert.equal(rankBetween('0000000000000001','0000000000000002'),null);
 assert.throws(()=>rankBetween('0000000000000002','0000000000000001'));
 assert.throws(()=>rankBetween('0',null));assert.throws(()=>initialRanks(100001));
});
test('recurrence keys distinguish fixed date from completion predecessor and escape arbitrary identifiers',()=>{
 assert.equal(occurrenceKey({kind:'scheduled',seriesId:'a',scheduledDate:'2026-12-05'}),occurrenceKey({kind:'scheduled',seriesId:'a',scheduledDate:'2026-12-05'}));
 assert.notEqual(occurrenceKey({kind:'after-completion',seriesId:'a',previousId:'x'}),occurrenceKey({kind:'after-completion',seriesId:'a',previousId:'y'}));
 assert.notEqual(occurrenceKey({kind:'after-completion',seriesId:'a:b',previousId:'c'}),occurrenceKey({kind:'after-completion',seriesId:'a',previousId:'b:c'}));
 assert.throws(()=>occurrenceKey({kind:'scheduled',seriesId:'a',scheduledDate:'2026-02-30'}));
});
