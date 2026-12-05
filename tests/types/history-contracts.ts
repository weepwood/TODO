import {initialState} from '../../src/core/domain.js';
import {buildHistoryPreview,prepareHistory} from '../../src/core/operation-history.ts';
import {validHistoryJournal,validFieldEvidence} from '../../src/core/history-evidence.ts';
import type {HistoryPreviewRequest,HistoryRequest,FieldEvidence,HistoryJournal} from '../../src/core/operation-history.types.ts';
const d=initialState(),now=new Date();
const request:HistoryPreviewRequest={op:'history-preview',version:1,selection:[{id:'a',fields:['priority','date']}]};
const journal:HistoryJournal={intact:true,head:1,entries:[{version:1,source:'cli',body:{rows:[{id:'a',fields:{priority:{before:{present:true,value:0},after:{present:true,value:3}}}}]}}]};
void buildHistoryPreview(d,request,journal,now);
void prepareHistory(d,{op:'history-apply',previewId:'a',confirm:true},'request',now,{journal});
const input:unknown=JSON.parse('{}');
if(validHistoryJournal(input)){const head:number=input.head;void head}
if(validFieldEvidence('priority',input)&&input.present){const value:unknown=input.value;void value}
// @ts-expect-error Select exactly one history scope.
const multi:HistoryPreviewRequest={op:'history-preview',version:1,afterVersion:0};
// @ts-expect-error Restore supports a limited, explicit list of fields.
const unsafe:HistoryPreviewRequest={op:'history-preview',version:1,selection:[{id:'a',fields:['notes']}]};
// @ts-expect-error An apply request requires an affirmative confirmation.
const unconfirmed:HistoryRequest={op:'history-apply',previewId:'a',confirm:false};
// @ts-expect-error Present fields must include the value, even if null.
const missingValue:FieldEvidence={present:true};
void [multi,unsafe,unconfirmed,missingValue];
