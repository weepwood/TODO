import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
test('桌面 IPC 模拟：旧存储迁移、SQLite 优先与保存失败重试',async({page})=>{
 const task=newTask('旧 WebView 任务','inbox',dayKey());
 const legacy={...initialState(),tasks:[task]},mirror={...legacy,tasks:[{...task,title:'旧 SQLite 任务'}]};
 await page.addInitScript(({legacy,mirror})=>{
  window.isTauri=true;window.__testFail=false;
  if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(legacy));
  window.__TAURI_INTERNALS__={
   transformCallback:()=>1,
   invoke:async(cmd,args)=>{
    if(cmd==='native_load_store')return localStorage.getItem('test-sqlite-'+args.scope);
    if(cmd==='native_load')return JSON.stringify(mirror);
    if(cmd==='native_search'){window.__testSearch=(window.__testSearch||0)+1;const store=JSON.parse(localStorage.getItem('test-sqlite-'+args.scope));return JSON.parse(store['todo-workbench-v1']).tasks.filter(t=>(t.title+' '+t.notes).includes(args.query)).map(t=>t.id)}
    if(cmd==='native_list_backups')return [{saved_at:1760000000,bytes:1234}];
    if(cmd==='native_read_backup')return JSON.stringify(legacy);
    if(cmd==='native_create_backup')return null;
    if(cmd==='native_write_store'){if(window.__testFail)throw Error('模拟磁盘写入失败');localStorage.setItem('test-sqlite-'+args.scope,args.store);return null}
    if(cmd==='plugin:event|listen')return 1;
    return null
   }
  }
 },{legacy,mirror});
 await page.goto('/');
 await expect(page.locator('.task-body').filter({hasText:'旧 WebView 任务'})).toBeVisible();
 const persisted=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('test-sqlite-guest')));
 expect(JSON.parse((await persisted())['todo-native-migration-backup']).tasks[0].title).toBe('旧 SQLite 任务');
 await page.evaluate(()=>{window.__testFail=true});
 await page.getByRole('textbox',{name:'新任务名称'}).fill('等待保存的任务');
 await page.getByRole('button',{name:'添加',exact:true}).click();
 await expect(page.getByText(/SQLite 保存失败：/)).toBeVisible();
 expect(JSON.parse((await persisted())['todo-workbench-v1']).tasks.length).toBe(1);
 await page.evaluate(()=>{window.__testFail=false});
 await page.getByRole('button',{name:'重试保存'}).click();
 await expect.poll(async()=>JSON.parse((await persisted())['todo-workbench-v1']).tasks.length).toBe(2);
 await page.reload();
 await expect(page.locator('.task-body').filter({hasText:'等待保存的任务'})).toBeVisible();
 expect(JSON.parse(await page.evaluate(()=>localStorage.getItem('todo-workbench-v1'))).tasks.length).toBe(1);
 await page.getByRole('button',{name:'全局搜索',exact:true}).click();await page.getByRole('combobox',{name:'搜索命令与任务'}).fill('等待保存');await expect(page.getByRole('option').filter({hasText:'等待保存的任务'})).toBeVisible();await page.getByRole('button',{name:'查看全部任务结果'}).click();
 await expect.poll(()=>page.evaluate(()=>window.__testSearch||0)).toBeGreaterThan(0);
 await expect(page.locator('.task-body').filter({hasText:'等待保存的任务'})).toBeVisible();
 await page.getByRole('button',{name:'清除搜索',exact:true}).click();
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('button',{name:'SQLite 备份历史',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'SQLite 备份历史'})).toBeVisible();
 await page.getByRole('button',{name:'恢复',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'确认恢复工作空间'})).toBeVisible();
 await page.getByRole('button',{name:'确认恢复'}).click();
 await expect(page.locator('.task-body').filter({hasText:'等待保存的任务'})).toHaveCount(0);
});

for(const mode of ['success','fail','quit','guest-import-success','guest-import-fail'])test('外部会话切换后同账号重入保留在途SQLite草稿 '+mode,async({browser})=>{
 const guestImport=mode.startsWith('guest-import'),fail=['fail','quit','guest-import-fail'].includes(mode);
 const uid='00000000-0000-4000-8000-000000000099',host=(process.env.VITE_SUPABASE_URL||'https://xepkhnatnpvopnlqnrrz.supabase.co').replace(/\/+$/,''),key='sb-'+new URL(host).hostname.split('.')[0]+'-auth-token',encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),expiry=Math.floor(Date.now()/1000)+3600;
 const session={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp:expiry,role:'authenticated'})+'.mock',refresh_token:'mock-refresh',token_type:'bearer',expires_in:3600,expires_at:expiry,user:{id:uid,email:'native-race@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}};
 const account={...initialState(),tasks:[newTask('账号原任务','inbox',dayKey(),'old')]},guest={...initialState(),tasks:[newTask('访客独立任务','inbox',dayKey(),'guest')]};
 const ctx=await browser.newContext();
 try{
  await ctx.routeWebSocket('**/realtime/v1/websocket**',ws=>ws.close());
  await ctx.route(host+'/**',async route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/user'))return route.fulfill({json:session.user});if(url.pathname.endsWith('/todo_workspaces'))return route.fulfill({json:[]});return route.fulfill({status:404,json:{message:'isolated mock'}})});
  const page=await ctx.newPage();
  await page.addInitScript(({key,session,uid,account,guest,fail,guestImport,mode})=>{
   window.isTauri=true;if(!guestImport)localStorage.setItem(key,JSON.stringify(session));else localStorage.removeItem(key);for(const [scope,state] of [[uid,account],['guest',guest]])localStorage.setItem('qa-native-'+scope,JSON.stringify({'todo-workbench-v1':JSON.stringify(state)}));
   window.loads=[];window.writeStarted=false;window.writeDone=false;window.blockWrite=true;window.exits=0;window.blockExit=mode==='quit';let seq=0;const callbacks=new Map(),listeners=new Map();window.emitQuit=()=>{for(const [id,v] of listeners)if(v.event==='todo-quit-request')callbacks.get(v.handler)?.({event:v.event,id,payload:null})};window.quitListeners=()=>[...listeners.values()].filter(v=>v.event==='todo-quit-request').length;
   window.switchSession=next=>{if(next)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);const channel=new BroadcastChannel(key);channel.postMessage({event:next?'SIGNED_IN':'SIGNED_OUT',session:next});channel.close()};
   window.__TAURI_INTERNALS__={transformCallback:fn=>{callbacks.set(++seq,fn);return seq},unregisterCallback:id=>callbacks.delete(id),invoke:async(cmd,args)=>{
    if(cmd==='plugin:event|listen'){listeners.set(++seq,args);return seq}
    if(cmd==='plugin:event|unlisten'){listeners.delete(args.eventId);return null}
    if(cmd==='native_exit'){window.exits++;if(window.blockExit){await new Promise(r=>window.releaseExit=r);window.blockExit=false;throw Error('injected exit failure')}return null}
    if(cmd==='native_load_store'){window.loads.push(args.scope);return localStorage.getItem('qa-native-'+args.scope)}
    if(cmd==='native_write_store'){
     if(args.scope===(guestImport?'guest':uid)&&JSON.parse(JSON.parse(args.store)['todo-workbench-v1']).tasks.some(t=>t.title===(guestImport?'在途访客草稿':'在途账号草稿'))&&window.blockWrite){
      window.writeStarted=true;await new Promise(r=>window.releaseWrite=r);window.writeDone=true;if(fail)throw Error('injected disk failure')
     }
     localStorage.setItem('qa-native-'+args.scope,args.store);return null
    }
    if(cmd==='native_search')return [];return null
   }};
  },{key,session,uid,account,guest,fail,guestImport,mode});
  await page.goto('/');
  if(guestImport){
   await expect(page.locator('.task-body').filter({hasText:'访客独立任务'})).toBeVisible();
   await page.getByRole('textbox',{name:'新任务名称'}).fill('在途访客草稿');await page.getByRole('button',{name:'添加',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.writeStarted)).toBe(true);
   await page.evaluate(session=>window.switchSession(session),session);await expect(page.locator('.task-body').filter({hasText:'账号原任务'})).toBeVisible();
   await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();const importButton=page.getByRole('button',{name:'导入访客数据',exact:true});await importButton.click();
   const confirmation=page.getByRole('dialog',{name:'确认恢复工作空间'});await expect(confirmation).toHaveCount(0);
   expect(await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('qa-native-guest'))['todo-workbench-v1']).tasks.map(t=>t.title))).toEqual(['访客独立任务']);
   await page.evaluate(()=>{window.blockWrite=false;window.releaseWrite()});
   if(fail){await expect(page.locator('.toast')).toContainText('访客工作空间尚未安全保存');await expect(confirmation).toHaveCount(0);await importButton.click()}
   await expect(confirmation).toContainText('即将导入 2 项任务');await confirmation.getByRole('button',{name:'确认恢复'}).click();
   await expect(page.locator('.task-body').filter({hasText:'在途访客草稿'})).toBeVisible();
   await expect.poll(()=>page.evaluate(uid=>JSON.parse(JSON.parse(localStorage.getItem('qa-native-'+uid))['todo-workbench-v1']).tasks.map(t=>t.title),uid)).toEqual(['访客独立任务','在途访客草稿']);
   return;
  }
  await expect(page.locator('.task-body').filter({hasText:'账号原任务'})).toBeVisible();
  await page.getByRole('textbox',{name:'新任务名称'}).fill('在途账号草稿');await page.getByRole('button',{name:'添加',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.writeStarted)).toBe(true);
  await page.evaluate(()=>window.switchSession(null));await expect(page.locator('.task-body').filter({hasText:'访客独立任务'})).toBeVisible();await expect(page.locator('.task-body').filter({hasText:'在途账号草稿'})).toHaveCount(0);
  if(mode==='quit'){
   await expect.poll(()=>page.evaluate(()=>window.quitListeners())).toBe(1);
   const dialog=page.waitForEvent('dialog').then(async notice=>{const message=notice.message();await notice.accept();expect(message).toContain('已取消退出')});await page.evaluate(()=>window.emitQuit());await page.evaluate(()=>{window.blockWrite=false;window.releaseWrite()});
   await dialog;expect(await page.evaluate(()=>window.exits)).toBe(0);
  }
  await page.evaluate(session=>window.switchSession(session),session);
  await expect(page.locator('.task-body').filter({hasText:'在途账号草稿'})).toBeVisible();expect(await page.evaluate(uid=>window.loads.filter(s=>s===uid).length,uid)).toBe(1);
  if(mode!=='quit')await page.evaluate(()=>{window.blockWrite=false;window.releaseWrite()});
  if(fail){await expect(page.getByText(/SQLite 保存失败：/)).toBeVisible();await page.getByRole('button',{name:'重试保存'}).click()}
  const persisted=()=>page.evaluate(uid=>JSON.parse(JSON.parse(localStorage.getItem('qa-native-'+uid))['todo-workbench-v1']).tasks.map(t=>t.title),uid);
  await expect.poll(persisted).toEqual(['账号原任务','在途账号草稿']);await expect(page.locator('.task-body').filter({hasText:'访客独立任务'})).toHaveCount(0);
  expect(await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('qa-native-guest'))['todo-workbench-v1']).tasks.map(t=>t.title))).toEqual(['访客独立任务']);
  if(mode==='quit'){
   await page.evaluate(()=>window.emitQuit());await expect.poll(()=>page.evaluate(()=>window.exits)).toBe(1);
   await expect(page.locator('.native-transition-notice')).toBeVisible();
   const input=page.getByRole('textbox',{name:'新任务名称'});await input.evaluate(e=>e.focus());await page.keyboard.type('退出期间编辑');await page.keyboard.press('Enter');
   await expect(input).toHaveValue('');expect(await persisted()).toEqual(['账号原任务','在途账号草稿']);
   const failedExit=page.waitForEvent('dialog').then(async notice=>{const message=notice.message();await notice.accept();expect(message).toContain('injected exit failure')});await page.evaluate(()=>window.releaseExit());await failedExit;await expect(page.locator('.native-transition-notice')).toHaveCount(0);
   await input.fill('退出失败后继续编辑');await page.getByRole('button',{name:'添加',exact:true}).click();await expect.poll(persisted).toEqual(['账号原任务','在途账号草稿','退出失败后继续编辑']);
   await page.evaluate(()=>window.emitQuit());await expect.poll(()=>page.evaluate(()=>window.exits)).toBe(2);await expect(page.locator('.native-transition-notice')).toBeVisible();
  }
 }finally{await ctx.close()}
});
