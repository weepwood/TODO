import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const currentVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
const hash='a'.repeat(64),version='1.2.0-alpha.9',tag='v'+version,base='https://github.com/weepwood/TODO/releases/download/'+tag+'/';
const feed={schema:1,channel:'preview',release:{version,tag,notes:'测试更新日志',publishedAt:'2026-11-25T00:00:00Z',platforms:{
 'windows-x86_64':{url:base+'TODO_'+version+'_x64-setup.exe',size:1234,sha256:hash,signature:'s'.repeat(100)},
 'darwin-aarch64':{url:base+'TODO_'+version+'_aarch64.app.tar.gz',size:1234,sha256:hash,signature:'s'.repeat(100)},
 'android-aarch64':{url:base+'TODO_'+version+'_arm64.apk',size:1234,sha256:hash,versionCode:102009,certificate:hash,packageName:'com.weepwood.todo'}
}}};
test('软件更新：发现新版本、开发版禁止安装、错误与空清单',async({page})=>{
 let mode='release';await page.route('https://weepwood.github.io/TODO/updates/preview.json',route=>route.fulfill({status:mode==='error'?503:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify(mode==='empty'?{schema:1,channel:'preview',release:null}:feed)}));
 await page.goto('/');await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 const panel=page.getByLabel('软件更新',{exact:true});await expect(panel).toContainText('当前版本 '+currentVersion);
 await panel.getByRole('button',{name:'检查更新'}).click();await expect(panel).toContainText('V1.2.0-alpha.9');await expect(panel).toContainText('测试更新日志');await expect(panel.getByRole('button',{name:'下载并验证'})).toHaveCount(0);
 mode='error';await panel.getByRole('button',{name:'检查更新'}).click();await expect(panel.getByRole('alert')).toContainText('503');
 mode='empty';await panel.getByRole('button',{name:'检查更新'}).click();await expect(panel).toContainText('尚未发布正式签名更新');await expect(panel).not.toContainText('测试更新日志');
 await panel.getByRole('switch',{name:/自动检查更新/}).click();await page.reload();await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await expect(panel.getByRole('switch',{name:/自动检查更新/})).not.toBeChecked();
 await page.screenshot({path:'test-results/update-panel.png',animations:'disabled'});
});

test('签名桌面更新检查所有作用域，失败拒绝安装，成功交接冻结编辑',async({browser})=>{
 test.skip(process.env.TODO_SIGNED_UPDATE_TEST!=='1','仅在隔离的签名入口模拟构建执行，不安装真实更新');
 const {initialState,newTask,dayKey}=await import('../src/domain.js');
 const uid='00000000-0000-4000-8000-000000000106',host=(process.env.VITE_SUPABASE_URL||'https://xepkhnatnpvopnlqnrrz.supabase.co').replace(/\/+$/,''),key='sb-'+new URL(host).hostname.split('.')[0]+'-auth-token',encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),expiry=Math.floor(Date.now()/1000)+3600;
 const session={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp:expiry,role:'authenticated'})+'.mock',refresh_token:'mock-refresh',token_type:'bearer',expires_in:3600,expires_at:expiry,user:{id:uid,email:'update@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}};
 const guest={...initialState(),tasks:[newTask('访客原任务','inbox',dayKey(),'old')]},account=initialState(),ctx=await browser.newContext();
 try{
  await ctx.routeWebSocket('**/realtime/v1/websocket**',ws=>ws.close());
  await ctx.route(host+'/**',async route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/user'))return route.fulfill({json:session.user});if(url.pathname.endsWith('/todo_workspaces'))return route.fulfill({json:[]});return route.fulfill({status:404,json:{message:'mock only'}})});
  await ctx.route('https://weepwood.github.io/TODO/updates/preview.json',route=>route.fulfill({json:feed,headers:{'access-control-allow-origin':'*'}}));
  const page=await ctx.newPage();
  await page.addInitScript(({uid,key,session,guest,account,version,currentVersion})=>{
   window.isTauri=true;localStorage.removeItem(key);localStorage.setItem('todo-update-auto','0');
   for(const [scope,state] of [['guest',guest],[uid,account]])localStorage.setItem('qa-update-'+scope,JSON.stringify({'todo-workbench-v1':JSON.stringify(state)}));
   window.writeStarted=false;window.failGuest=true;window.blockFirst=true;window.installCalls=0;window.restarts=0;window.backups=[];window.switchAccount=()=>{localStorage.setItem(key,JSON.stringify(session));const channel=new BroadcastChannel(key);channel.postMessage({event:'SIGNED_IN',session});channel.close()};
   window.__TAURI_INTERNALS__={transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(cmd,args)=>{
    if(cmd==='native_load_store')return localStorage.getItem('qa-update-'+args.scope);
    if(cmd==='native_write_store'){
     const value=JSON.parse(JSON.parse(args.store)['todo-workbench-v1']);
     if(args.scope==='guest'&&value.tasks.some(t=>t.title==='未提交访客草稿')){
      if(window.blockFirst){window.writeStarted=true;await new Promise(r=>window.releaseGuest=r);window.blockFirst=false}
      if(window.failGuest)throw Error('injected guest disk failure');
     }
     localStorage.setItem('qa-update-'+args.scope,args.store);return null
    }
    if(cmd==='native_create_backup'){window.backups.push(args.scope);return null}
    if(cmd==='plugin:updater|check')return {rid:1,currentVersion,version,date:'2026-11-25T00:00:00Z',body:'mock',rawJson:{}};
    if(cmd==='plugin:updater|download')return 2;
    if(cmd==='plugin:updater|install'){window.installCalls++;await new Promise(r=>window.releaseInstall=r);return null}
    if(cmd==='plugin:process|restart'){window.restarts++;return null}
    if(cmd==='native_search')return [];return null
   }};
  },{uid,key,session,guest,account,version,currentVersion});
  await page.goto('/');await expect(page.locator('.task-body').filter({hasText:'访客原任务'})).toBeVisible();
  await page.getByRole('textbox',{name:'新任务名称'}).fill('未提交访客草稿');await page.getByRole('button',{name:'添加',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.writeStarted)).toBe(true);
  await page.evaluate(()=>window.switchAccount());await expect(page.locator('.task-body').filter({hasText:'访客原任务'})).toHaveCount(0);
  await page.evaluate(()=>window.releaseGuest());
  await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
  const panel=page.getByLabel('软件更新',{exact:true});await panel.getByRole('button',{name:'检查更新'}).click();await expect(panel).toContainText('V'+version);
  await panel.getByRole('button',{name:'下载并验证'}).click();await expect(panel.getByRole('button',{name:'安装更新'})).toBeEnabled();
  await panel.getByRole('button',{name:'安装更新'}).click();await expect(panel.getByRole('alert')).toContainText('SQLite 保存失败');
  expect(await page.evaluate(()=>({calls:window.installCalls,restarts:window.restarts,backups:window.backups}))).toEqual({calls:0,restarts:0,backups:[]});await expect(page.locator('.native-transition-notice')).toHaveCount(0);
  await page.evaluate(()=>window.failGuest=false);
  await panel.getByRole('button',{name:'下载并验证'}).click();await panel.getByRole('button',{name:'安装更新'}).click();
  await expect.poll(()=>page.evaluate(()=>window.installCalls)).toBe(1);await expect(page.locator('.native-transition-notice')).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('qa-update-guest'))['todo-workbench-v1']).tasks.map(t=>t.title))).toEqual(['访客原任务','未提交访客草稿']);
  expect(await page.evaluate(()=>window.backups)).toEqual([uid]);expect(await page.evaluate(()=>window.restarts)).toBe(0);
  await page.evaluate(()=>window.releaseInstall());await expect.poll(()=>page.evaluate(()=>window.restarts)).toBe(1);await expect(page.locator('.native-transition-notice')).toBeVisible();
 }finally{await ctx.close()}
});
