import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {createV3Transport,handshakeV3} from '../../src/services/v3/transport.ts';
import {createSyncEngine} from '../../src/services/v3/sync-engine.ts';
import {createSyncHandler,AccessDenied} from '../../server/v3/handler.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const w='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const user=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const dev=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const iso='2026-12-05T12:00:00.000Z';
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
function sql(statement,backend=false){
 // Hard fence: the runner supplies only a newly-created private Unix socket.
 if(!/^\/tmp\/todo-v3-pg-fixture\.[A-Za-z0-9]+\/socket$/.test(process.env.PGHOST??'')||process.env.PGPORT!=='55439'||process.env.PGDATABASE!=='postgres')throw Error('private V3 database required');
 try{return execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-c',(backend?'SET ROLE todo_v3_backend; ':'')+statement],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()}catch(e){if(/device or membership unauthorized|unknown workspace|permission denied/.test(String(e.stderr)))throw new AccessDenied('forbidden');throw Error(String(e.stderr))}
}
const pgJson=(statement)=>JSON.parse(sql(statement,true));
const db={
 async handshake(actor,input){return pgJson('SELECT todo_v3.handshake('+[actor,input.workspaceId,input.deviceId].map(q).join(',')+','+(input.createWorkspace?'true':'false')+')')},
 async revoke(actor,s,target){sql('SELECT todo_v3.revoke_device('+[actor,s.workspaceId,s.deviceId].map(q).join(',')+','+q(s.generation)+'::bigint,'+q(target)+')',true)},
 async bootstrap(actor,s){return pgJson('SELECT todo_v3.bootstrap('+[actor,s.workspaceId,s.deviceId].map(q).join(',')+','+q(s.generation)+'::bigint)')},
 async push(actor,o){return pgJson('SELECT todo_v3.push('+q(actor)+','+q(JSON.stringify(o))+'::jsonb)')},
 async ack(actor,s,cursor){sql('SELECT todo_v3.ack('+[actor,s.workspaceId,s.deviceId].map(q).join(',')+','+q(s.generation)+'::bigint,'+q(cursor)+'::bigint)',true)},
 async pull(actor,s,cursor,limit){return pgJson('SELECT todo_v3.pull('+[actor,s.workspaceId,s.deviceId].map(q).join(',')+','+q(s.generation)+'::bigint,'+q(cursor)+'::bigint,'+limit+')')}
};
const ident=(n,space=w)=>({workspaceId:space,deviceId:dev(n),generation:'1'});
test('real PostgreSQL, HTTP transport and five persistent SQLite devices converge',async()=>{
 sql("INSERT INTO todo_v3.workspaces(id) VALUES("+q(w)+"),("+q(other)+"); INSERT INTO todo_v3.members VALUES("+q(w)+","+q(user(1))+",'owner'),("+q(other)+","+q(user(2))+",'owner'),("+q(w)+","+q(user(3))+",'reader'); INSERT INTO todo_v3.devices(workspace_id,device_id,user_id) VALUES "+[1,2,3,4,5,8,9].map(n=>'('+[w,dev(n),user(1)].map(q).join(',')+')').join(',')+',('+[other,dev(6),user(2)].map(q).join(',')+'),('+[w,dev(7),user(3)].map(q).join(',')+')');
 const handler=createSyncHandler(db,async token=>({one:user(1),two:user(2),reader:user(3)})[token]??null);
 const http=createServer(async(req,res)=>{
  try{
   if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Isolated V3 test</title>');return}
   const body=Readable.toWeb(req),request=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,body,duplex:'half'});
   const reply=await handler(request);res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500);res.end()}
 });
 await new Promise(r=>http.listen(0,'127.0.0.1',r));
 const url=new URL('http://127.0.0.1:'+http.address().port+'/v3/sync');
 const stores=Array.from({length:5},()=>sqliteFixture()),browsers=[];
 try{
  const fresh='10000000-0000-4000-8000-000000000003',req={protocolVersion:1,workspaceId:fresh,deviceId:dev(80),createWorkspace:true};
  const registered=await handshakeV3(url,req,async()=>'one');
  assert.deepEqual(await handshakeV3(url,req,async()=>'one'),registered);
  await assert.rejects(handshakeV3(url,{...req,deviceId:dev(81)},async()=>'two'),/403/);
  const freshScope={workspaceId:fresh,deviceId:dev(80),generation:registered.generation};
  assert.equal((await createV3Transport(url,freshScope,async()=>'one').bootstrap()).rows[0].name,'Inbox');
  const repos=stores.map((s,i)=>createV3Repository(s,ident(i+1)));
  const transports=repos.map((_,i)=>createV3Transport(url,ident(i+1),async()=>'one'));
  const engines=repos.map((r,i)=>createSyncEngine(r,transports[i]));
  for(let i=0;i<5;i++)await repos[i].bootstrap(await transports[i].bootstrap());
  await repos[0].execute(op(1),{type:'list.create',id:id(1),name:'Inbox'},iso);
  await repos[0].execute(op(2),{type:'task.create',id:id(2),listId:id(1),title:'one',notes:'',priority:0},iso);
  await repos[0].execute(op(3),{type:'task.edit',id:id(2),baseRevision:'1',patch:{notes:'offline edit'}},iso);
  assert.equal((await repos[0].find(id(2))).notes,'offline edit');
  const first=await repos[0].nextPush(),receipt=await transports[0].push(first);
  stores[0].close();stores[0].reopen();assert.deepEqual(await repos[0].nextPush(),first);
  assert.deepEqual(await transports[0].push(first),receipt);await repos[0].receiveReceipt(receipt);
  await engines[0].sync();
  for(let i=1;i<5;i++)await engines[i].sync();
  for(let i=0;i<5;i++)assert.equal((await repos[i].find(id(2))).notes,'offline edit');
  // Distinct tasks edited offline on five devices; same-task stale edit is explicit conflict.
  for(let i=0;i<5;i++)await repos[i].execute(op(10+i),{type:'task.create',id:id(10+i),listId:id(1),title:'device '+i,notes:'',priority:0},iso);
  for(let i=0;i<5;i++)await engines[i].sync();
  for(let i=0;i<5;i++)await engines[i].sync();
  assert.equal((await repos[0].list()).length,7);
  await repos[0].execute(op(20),{type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'winner'}},iso);
  await repos[1].execute(op(21),{type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'loser'}},iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.status,'conflict');
  await repos[1].discardRejected();assert.equal((await repos[1].conflicts())[0].operation.command.patch.title,'loser');
  await repos[0].execute(op(30),{type:'task.complete',id:id(2),baseRevision:'3'},iso);await engines[0].sync();
  await repos[0].execute(op(31),{type:'task.delete',id:id(2),baseRevision:'4'},iso);await engines[0].sync();
  await repos[0].execute(op(32),{type:'task.restore',id:id(2),baseRevision:'5'},iso);await engines[0].sync();
  for(let i=0;i<5;i++)await engines[i].sync();
  const authoritative=await transports[0].bootstrap();
  const sorted=rs=>rs.toSorted((a,b)=>a.id.localeCompare(b.id));
  for(let i=0;i<5;i++){assert.deepEqual(sorted(await repos[i].list()),sorted(authoritative.rows));assert.equal((await repos[i].status()).cursor,authoritative.cursor)}
  assert.equal((await repos[0].find(id(2))).status,'completed');
  // Concurrent disjoint fields merge; a dependent draft must not reinterpret
  // its predicted revision as the actual server result after a remote merge.
  const base=(await repos[0].find(id(2))).revision;
  await repos[0].execute(op(50),{type:'task.edit',id:id(2),baseRevision:base,patch:{notes:'remote notes'}},iso);
  await repos[1].execute(op(51),{type:'task.edit',id:id(2),baseRevision:base,patch:{title:'disjoint title'}},iso);
  const predicted=(await repos[1].find(id(2))).revision;
  await repos[1].execute(op(52),{type:'task.edit',id:id(2),baseRevision:predicted,patch:{notes:'dependent notes'}},iso);
  await engines[0].sync();await engines[1].sync();
  const held=(await repos[1].status()).pending;
  assert.equal(held.length,1);assert.equal(held[0].receipt.reason,'predecessor-conflict');
  assert.equal((await repos[1].find(id(2))).title,'disjoint title');assert.equal((await repos[1].find(id(2))).notes,'remote notes');
  await repos[1].discardRejected();for(let i=0;i<5;i++)await engines[i].sync();
  let final=await transports[0].bootstrap();for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  const bundle=(await build({entryPoints:[fileURLToPath(new URL('./browser-entry.ts',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'TodoV3',platform:'browser',target:'es2022'})).outputFiles[0].text;
  for(const [n,engine] of [[8,chromium],[9,webkit]]){
   const browser=await engine.launch({headless:true});browsers.push({browser});
   {
    const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
    await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
    await page.goto(url.origin+'/');
    const init=async()=>{await page.addScriptTag({content:bundle});await page.evaluate(async scope=>{
     const store=await TodoV3.openV3IndexedDB('20000000-0000-4000-8000-000000000001');window.store=store;window.fail=false;
     const wrapped={transact:(scope,mode,fn)=>store.transact(scope,mode,async tx=>{const result=await fn(tx);if(mode==='readwrite'&&window.fail){window.fail=false;throw Error('injected browser abort')}return result})};
     window.repo=TodoV3.createV3Repository(wrapped,scope);
     window.transport=TodoV3.createV3Transport(new URL(location.origin+'/v3/sync'),scope,async()=>'one');
     window.engine=TodoV3.createSyncEngine(window.repo,window.transport);
    },ident(n))};
    await init();await page.evaluate(async()=>window.repo.bootstrap(await window.transport.bootstrap()));
    const call=(method,...args)=>page.evaluate(({method,args})=>window.repo[method](...args),{method,args});
    const create={type:'task.create',id:id(100+n),listId:id(1),title:'browser '+n,notes:'',priority:0};
    await page.evaluate(()=>{window.fail=true});
    await assert.rejects(call('execute',op(100+n),create,iso),/injected browser abort/);
    assert.equal(await call('find',create.id),undefined);
    const request=await call('execute',op(100+n),create,iso);
    await page.evaluate(()=>window.store.close());await page.reload();await init();
    assert.deepEqual(await call('nextPush'),request);
    await page.evaluate(()=>window.engine.sync());assert.equal((await call('status')).pending.length,0);
    final=await transports[0].bootstrap();assert.deepEqual(sorted(await call('list')),sorted(final.rows));
    Object.assign(browsers.at(-1),{page,call});
    console.log('V3_BROWSER_OK '+engine.name());
   }
  }
  for(let i=0;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();
  for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  for(const b of browsers){await b.page.evaluate(()=>window.engine.sync());assert.deepEqual(sorted(await b.call('list')),sorted(final.rows));assert.equal((await b.call('status')).cursor,final.cursor)}

  const noAccess=createV3Transport(url,ident(1),async()=>'two');
  await assert.rejects(noAccess.bootstrap(),/403/);
  const reader=createV3Transport(url,ident(7),async()=>'reader');
  await reader.bootstrap();
  await assert.rejects(reader.push({protocolVersion:1,...ident(7),operationId:op(40),predecessor:null,command:{type:'list.create',id:id(40),name:'forbidden'}}),/403/);
  await assert.rejects(createV3Transport(url,ident(1),async()=>'bad').bootstrap(),/401/);
  assert.throws(()=>sql("SET ROLE v3_untrusted; SELECT * FROM todo_v3.tasks"),/forbidden|permission denied/);
  const gateway='SELECT public.todo_v3_sync('+q(user(1))+",'bootstrap',"+q(JSON.stringify(ident(1)))+'::jsonb)';
  assert.throws(()=>sql('SET ROLE authenticated; '+gateway),/forbidden|permission denied/);
  assert.deepEqual(JSON.parse(sql('SET ROLE service_role; '+gateway)),final);
  // Rollback and old-generation fence. Admin changes here are isolated fixture setup.
  sql("BEGIN; UPDATE todo_v3.devices SET revoked=true WHERE workspace_id="+q(w)+" AND device_id="+q(dev(5))+"; ROLLBACK");
  await transports[4].bootstrap();
  await transports[0].revoke(dev(5));
  await assert.rejects(transports[4].bootstrap(),/403/);
  // Expired pull history resets confirmed data without erasing pending intent.
  assert.equal(sql('SELECT todo_v3.compact('+q(w)+','+final.cursor+')'),'0'); // unread reader pins the log
  sql('SELECT todo_v3.revoke_device('+[user(1),w,dev(1)].map(q).join(',')+',1,'+q(dev(7))+')',true);
  assert.equal(sql('SELECT todo_v3.compact('+q(w)+','+final.cursor+')'),final.cursor);
  const reset=await transports[0].pull('0',1);assert.equal(reset.status,'reset-required');
  console.log('V3_PG_FIVE_DEVICE_OK cursor='+final.cursor+' rows='+final.rows.length);
 }finally{for(const b of browsers)await b.browser.close();for(const s of stores)s.destroy();await new Promise(r=>http.close(r))}
});
