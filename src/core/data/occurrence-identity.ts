import {validDate} from '../civil-date.ts';
export type OccurrenceCandidate=
 |{kind:'scheduled';seriesId:string;scheduledDate:string}
 |{kind:'after-completion';seriesId:string;previousId:string};
/** Candidate uniqueness key, not a migration or recurrence generator.
 * Completion-based series use predecessor identity, not completion date.
 */
export function occurrenceKey(candidate:OccurrenceCandidate):string{
 if(typeof candidate.seriesId!=='string'||!candidate.seriesId)throw Error('Invalid series');
 if(candidate.kind==='scheduled'){
  if(!validDate(candidate.scheduledDate))throw Error('Invalid scheduled date');
  return JSON.stringify(['scheduled',candidate.seriesId,candidate.scheduledDate]);
 }
 if(candidate.kind==='after-completion'&&typeof candidate.previousId==='string'&&candidate.previousId)return JSON.stringify(['after-completion',candidate.seriesId,candidate.previousId]);
 throw Error('Invalid occurrence');
}
