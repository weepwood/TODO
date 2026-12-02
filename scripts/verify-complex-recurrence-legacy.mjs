// Compare the exact pre-feature source; no installed app or remote database.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {initialState,newTask,migrateState} from '../src/core/domain.js';
import {assertCloudCapacity} from '../src/services/sync-durability.js';
const dir=mkdtempSync(join(tmpdir(),'todo-monthly-legacy-'));
const sha='49aa0885e76cb8edd4df7e026aaf54d72e1a36d9';
try{
 const tar=execFileSync('git',['archive',sha,'package.json','src/core','src/services/cloud-core.js','src/services/sync-durability.js'],{cwd:new URL('..',import.meta.url)});
 execFileSync('tar',['-xf','-','-C',dir],{input:tar});
 const old=await import(pathToFileURL(join(dir,'src/core/domain.js')));
 const cloud=await import(pathToFileURL(join(dir,'src/services/cloud-core.js')));
 const base=initialState(),legacy={...newTask('旧端月末','inbox','2027-01-31'),repeat:'monthly',anchor:31};
 const standard={...base,tasks:[legacy]};
 assert.equal(old.migrateState(standard).tasks[0].repeat,'monthly');
 assert.equal(old.nextOccurrence(legacy,legacy.date),'2027-02-28');
 const experimental={...base,tasks:[{...legacy,repeat:'monthly-rule',monthlyRule:{mode:'last-day',ordinal:2}}]};
 assert.throws(()=>old.migrateState(experimental),/任务字段无效/);
 assert.throws(()=>cloud.readRemote({revision:2,state:experimental}),/任务字段无效/);
 assert.throws(()=>migrateState(experimental),/隔离 QA/);
 assert.throws(()=>assertCloudCapacity(experimental),/禁止上传/);
 assert.equal(migrateState(experimental,{allowComplexRecurrence:true}).tasks[0].monthlyRule.ordinal,2);
 console.log('PASS actual old source accepts ordinary rules and refuses experimental task snapshot; current production validator and upload guard refuse it too: '+sha);
}finally{rmSync(dir,{recursive:true,force:true})}
