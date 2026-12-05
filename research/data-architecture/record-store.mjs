// Synthetic-only prototype; no path or production database is accepted.
import {DatabaseSync} from 'node:sqlite';
import {splitV2Snapshot,joinV2Snapshot} from '../../src/core/data/record-image.ts';
export const recordSchema=`PRAGMA foreign_keys=ON;
 CREATE TABLE image_manifest(slot INTEGER PRIMARY KEY CHECK(slot=1), body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
 CREATE TABLE root_fields(key TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL CHECK(json_valid(body))) STRICT;
 CREATE TABLE entity_rows(
  kind TEXT NOT NULL CHECK(kind IN ('folders','lists','tags','tasks','templates','habits','sessions','calendarEvents')),
  id TEXT NOT NULL CHECK(length(id)>0), ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991),
  payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object' AND json_type(payload,'$.id') IS 'text' AND json_extract(payload,'$.id')=id),
  list_kind TEXT GENERATED ALWAYS AS (CASE WHEN kind='tasks' THEN 'lists' END) STORED,
  list_id TEXT GENERATED ALWAYS AS (CASE WHEN kind='tasks' THEN json_extract(payload,'$.listId') END) STORED,
  parent_kind TEXT GENERATED ALWAYS AS (CASE WHEN kind='tasks' THEN 'tasks' END) STORED,
  parent_id TEXT GENERATED ALWAYS AS (CASE WHEN kind='tasks' THEN json_extract(payload,'$.parentId') END) STORED,
  folder_kind TEXT GENERATED ALWAYS AS (CASE WHEN kind='lists' THEN 'folders' END) STORED,
  folder_id TEXT GENERATED ALWAYS AS (CASE WHEN kind='lists' THEN json_extract(payload,'$.folderId') END) STORED,
  CHECK(kind<>'tasks' OR (json_type(payload,'$.listId') IS 'text' AND length(list_id)>0 AND (parent_id IS NULL OR parent_id<>id))),
  PRIMARY KEY(kind,id), UNIQUE(kind,ordinal),
  FOREIGN KEY(list_kind,list_id) REFERENCES entity_rows(kind,id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(parent_kind,parent_id) REFERENCES entity_rows(kind,id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(folder_kind,folder_id) REFERENCES entity_rows(kind,id) DEFERRABLE INITIALLY DEFERRED
 ) STRICT;
 CREATE INDEX task_list_lookup ON entity_rows(list_id,ordinal) WHERE kind='tasks';
 CREATE INDEX task_parent_lookup ON entity_rows(parent_id) WHERE kind='tasks';
 `;
export function openRecordPrototype(){
 const db=new DatabaseSync(':memory:');
 db.exec(recordSchema);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value}catch(e){db.exec('ROLLBACK');throw e}};
 const read=()=>{const manifest=db.prepare('SELECT body FROM image_manifest WHERE slot=1').get();if(!manifest)throw Error('Prototype not initialized');return joinV2Snapshot({...JSON.parse(manifest.body),root:Object.fromEntries(db.prepare('SELECT key,body FROM root_fields').all().map(r=>[r.key,JSON.parse(r.body)])),rows:db.prepare('SELECT kind,id,ordinal,payload FROM entity_rows').all().map(r=>({...r,payload:JSON.parse(r.payload)}))})};
 function load(raw){
  const image=splitV2Snapshot(raw);
  return tx(()=>{
   if(db.prepare('SELECT count(*) n FROM root_fields').get().n)throw Error('Prototype already initialized');
   db.prepare('INSERT INTO image_manifest VALUES(1,?)').run(JSON.stringify({format:1,counts:image.counts,rootKeys:image.rootKeys}));
   const root=db.prepare('INSERT INTO root_fields VALUES(?,?)');
   const row=db.prepare('INSERT INTO entity_rows(kind,id,ordinal,payload) VALUES(?,?,?,?)');
   for(const [key,value] of Object.entries(image.root))root.run(key,JSON.stringify(value));
   for(const r of image.rows)row.run(r.kind,r.id,r.ordinal,JSON.stringify(r.payload));
   return read();
  });
 }
 // Only independent scalar fields are supported; lifecycle/relations are NOT generic patches.
 function editTasks(edits){
  if(!Array.isArray(edits)||!edits.length)throw Error('Empty edits');
  return tx(()=>{
   const seen=new Set();const get=db.prepare("SELECT payload,revision FROM entity_rows WHERE kind='tasks' AND id=?");
   const put=db.prepare("UPDATE entity_rows SET payload=?,revision=revision+1 WHERE kind='tasks' AND id=? AND revision=?");
   for(const {id,expectedRevision,patch} of edits){
    if(typeof id!=='string'||seen.has(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||!patch||typeof patch!=='object'||Array.isArray(patch)||!Object.keys(patch).length)throw Error('Invalid edit');
    seen.add(id);
    if(Object.entries(patch).some(([k,v])=>k==='title'||k==='notes'?typeof v!=='string':k==='priority'?!Number.isInteger(v)||v<0||v>3:true))throw Error('Unsupported field');
    const before=get.get(id);
    if(!before||before.revision!==expectedRevision)throw Error('Revision conflict');
    const next={...JSON.parse(before.payload),...patch};
    if(JSON.stringify(next)===before.payload)continue;
    if(put.run(JSON.stringify(next),id,expectedRevision).changes!==1)throw Error('Revision conflict');
   }
  });
 }
 return {load,read,editTasks,revision:id=>db.prepare("SELECT revision FROM entity_rows WHERE kind='tasks' AND id=?").get(id)?.revision,close:()=>db.close()};
}
