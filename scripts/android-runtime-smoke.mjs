import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
import {alarmNotification} from '../src/platform/android/reminder-plan.js';
import {readFocusedIme} from './android-window-insets.mjs';

const pkg='com.weepwood.todo.qa.runtime';
const out='android-runtime';
const title='Native Android QA';
const vaultKey='todo-android-auth-v1-code-verifier';
const sentinel='synthetic-vault-probe-'+Date.now();
const reports=[];
mkdirSync(out,{recursive:true});
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024}).trim();
const raw=(...args)=>execFileSync('adb',args,{timeout:30000,maxBuffer:16*1024*1024});
const pass=name=>{reports.push({name,status:'pass'});console.log('PASS: '+name)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function retry(fn,ms=60000){
 const end=Date.now()+ms;let error;
 while(Date.now()<end){try{return await fn()}catch(e){error=e;await sleep(500)}}
 throw error||Error('timeout');
}
async function connect(){
 const socket=await retry(()=>{
  const pid=adb('shell','pidof',pkg).split(/\s+/)[0];
  assert.match(pid,/^\d+$/);
  const line=adb('shell','cat','/proc/net/unix').split('\n').find(l=>l.endsWith('@webview_devtools_remote_'+pid));
  assert.ok(line,'debug WebView socket not ready');
  return 'webview_devtools_remote_'+pid;
 });
 adb('forward','tcp:9222','localabstract:'+socket);
 const browser=await retry(()=>chromium.connectOverCDP('http://127.0.0.1:9222',{timeout:5000,noDefaults:true}));
 const page=await retry(()=>{const p=browser.contexts().flatMap(c=>c.pages()).find(p=>!p.url().startsWith('devtools:'));assert.ok(p,'no WebView page');return p});
 await expect(page.locator('.native-mobile')).toBeVisible({timeout:60000});
 await expect(page.getByRole('textbox',{name:'新任务名称'})).toBeVisible({timeout:30000});
 return {browser,page};
}
function launch(){
 const component=adb('shell','cmd','package','resolve-activity','--brief','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',pkg).split('\n').at(-1);
 assert.ok(component?.startsWith(pkg+'/'),'unexpected launcher: '+component);
 const result=adb('shell','am','start','-W','-n',component);
 assert.ok(!/Error:|Exception/.test(result),result);
}
// Only on the disposable QA emulator: a background Pixel Launcher ANR
// can obscure a healthy TODO WebView and consume the hardware Back event.
async function waitForAppFocus(){
 const launcher='com.google.android.apps.nexuslauncher';
 let recovered=false;
 await retry(()=>{
  const windows=adb('shell','dumpsys','window');
  const focus=windows.split('\n').find(line=>line.includes('mCurrentFocus='))||'';
  assert.ok(!/Application Not Responding.*com\.weepwood\.todo|App Not Responding.*com\.weepwood\.todo/i.test(windows),'TODO application ANR');
  if(focus.includes(pkg+'/'))return;
  if(!recovered&&/Application Not Responding|App Not Responding|ANR/i.test(focus)&&focus.includes(launcher)){
   adb('shell','am','force-stop',launcher);
   recovered=true;console.log('Recovered isolated emulator Pixel Launcher ANR');
  }
  assert.fail('TODO is not the focused native window: '+focus.trim());
 },30000);
}
const screenshot=name=>writeFileSync(out+'/'+name+'.png',raw('exec-out','screencap','-p'));
async function expectIme(visible,phase){
 await retry(()=>{
  const windows=adb('shell','dumpsys','window','displays');
  writeFileSync(out+'/'+phase+'-window.txt',windows+'\n');
  const state=readFocusedIme(windows,pkg);
  assert.equal(state.visible,visible,phase+': '+state.source);
 },15000);
 screenshot(phase);
}
async function touchTextbox(page,textbox){
 await textbox.scrollIntoViewIfNeeded();
 const box=await textbox.boundingBox();
 assert.ok(box,'task title must be on screen before the native tap');
 const cdp=await page.context().newCDPSession(page);
 try{
  await cdp.send('Input.dispatchTouchEvent',{
   type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}],
  });
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{
  await cdp.detach();
 }
}

const invoke=(page,cmd,args={})=>page.evaluate(async({cmd,args})=>{
 try{return await window.__TAURI_INTERNALS__.invoke(cmd,args)}
 catch(error){throw Error(cmd+': '+(error instanceof Error?error.message:JSON.stringify(error)??String(error)))}
},{cmd,args});
async function store(page){
 const value=await invoke(page,'native_load_store',{scope:'guest'});
 return JSON.parse(JSON.parse(value)['todo-workbench-v1']);
}
let browser,page;
try{
 adb('install','-t',out+'/qa.apk');
 adb('shell','input','keyevent','82');
 // QA emulator only: show the software keyboard even with a hardware keyboard.
 adb('shell','settings','put','secure','show_ime_with_hard_keyboard','1');
 launch();
 ({browser,page}=await connect());
 await waitForAppFocus();
 pass('APK install, Activity launch, real native WebView and mobile shell');
 await expect(page.locator('.mobile-nav button')).toHaveCount(5);
 await page.getByRole('textbox',{name:'新任务名称'}).fill(title+' 积分+10');
 await page.getByRole('button',{name:'添加',exact:true}).click();
 await retry(async()=>{const s=await store(page);assert.equal(s.tasks.filter(t=>t.title===title&&t.points===10).length,1)});
 pass('UI task creation, signed points and real SQLite IPC');
 // Inline capture intentionally keeps the mobile detail closed for continuous entry.
 await expect(page.locator('.details')).toHaveCount(0);
 await expect(page.getByRole('textbox',{name:'新任务名称'})).toHaveValue('');
 const created=page.locator('.task-body').filter({hasText:title});
 await expect(created).toHaveCount(1);
 await created.click();
 await expect(page.locator('.details')).toBeVisible();
 const textbox=page.locator('.details').getByRole('textbox',{name:'任务标题'});
 await expect(textbox).toHaveValue(title);
 // Current inspector exposes editable properties directly (no legacy section-edit button).
 const advanced=page.locator('.details .detail-advanced-plan');
 if(!await advanced.evaluate(e=>e.open))await advanced.locator(':scope > summary').click();
 const points=page.locator('.details').getByRole('spinbutton',{name:'任务积分',exact:true});
 await expect(points).toBeVisible();
 await expect(points).toHaveValue('10');
 await waitForAppFocus();
 screenshot('01-task-created');
 // First Back dismisses a proven visible keyboard and leaves the detail open.
 // Second Back closes the detail through the native bridge.
 await touchTextbox(page,textbox);
 await expect(textbox).toBeFocused();
 await expectIme(true,'01a-ime-shown');
 await expect(page.locator('.details')).toBeVisible();
 adb('shell','input','keyevent','4');
 await expectIme(false,'01b-ime-dismissed');
 await expect(page.locator('.details')).toBeVisible();
 await expect(textbox).toHaveValue(title);
 pass('first Android system Back dismisses the keyboard and preserves detail');
 await waitForAppFocus();
 adb('shell','input','keyevent','4');
 await expect(page.locator('.details')).toHaveCount(0,{timeout:10000});
 await expect(created).toBeVisible();
 await expectIme(false,'01c-detail-closed');
 pass('second Android system Back closes detail through native bridge');
 await assert.rejects(invoke(page,'native_shortcut_status'));
 pass('desktop-only IPC denied by native ACL');
 await invoke(page,'plugin:todo-mobile|session_write',{key:vaultKey,value:sentinel});
 assert.deepEqual(await invoke(page,'plugin:todo-mobile|session_read',{key:vaultKey}),{value:sentinel});
 const encrypted=raw('exec-out','run-as',pkg,'cat','no_backup/todo-mobile-v1/'+vaultKey);
 assert.ok(encrypted.length>=29&&encrypted[0]===1);
 assert.equal(encrypted.includes(Buffer.from(sentinel)),false);
 await assert.rejects(invoke(page,'plugin:todo-mobile|session_read',{key:'unapproved-key'}));
 pass('Android Keystore encrypted session file and fixed-key restriction');
 adb('shell','am','force-stop',pkg);
 await browser.close().catch(()=>{});
 browser=null;
 adb('forward','--remove','tcp:9222');
 launch();
 ({browser,page}=await connect());
 await waitForAppFocus();
 assert.equal((await store(page)).tasks.filter(t=>t.title===title&&t.points===10).length,1);
 await expect(page.locator('.task-body').filter({hasText:title})).toBeVisible();
 await waitForAppFocus();
 screenshot('02-restored');
 assert.deepEqual(await invoke(page,'plugin:todo-mobile|session_read',{key:vaultKey}),{value:sentinel});
 await invoke(page,'plugin:todo-mobile|session_remove',{key:vaultKey});
 assert.deepEqual(await invoke(page,'plugin:todo-mobile|session_read',{key:vaultKey}),{value:null});
 pass('force-stop/relaunch preserves SQLite task and encrypted session; removal works');
 adb('shell','pm','grant',pkg,'android.permission.POST_NOTIFICATIONS');
 assert.equal(await invoke(page,'plugin:notification|is_permission_granted'),true);
 await invoke(page,'native_test_notification');
 await retry(()=>{const dump=adb('shell','dumpsys','notification');assert.ok(dump.split('\n').some(line=>line.includes('NotificationRecord')&&line.includes(pkg)),'no OS notification record')},20000);
 pass('native notification permission and Android system notification record');
 const id=1000000042;
 // The production payload includes the native storage representation.
 const before=await invoke(page,'plugin:notification|get_pending');
 assert.ok(Array.isArray(before),'pending list before scheduling');
 const accepted=await invoke(page,'plugin:notification|batch',{notifications:[alarmNotification(id,Date.now()+600000)]});
 assert.ok(Array.isArray(accepted)&&accepted.includes(id));
 await retry(async()=>assert.ok((await invoke(page,'plugin:notification|get_pending')).some(r=>r.id===id)));
 await invoke(page,'plugin:notification|cancel',{notifications:[id]});
 await retry(async()=>assert.ok(!(await invoke(page,'plugin:notification|get_pending')).some(r=>r.id===id)));
 pass('native notification schedule accepted, pending list and cancellation');
 // Native IPC must not accept an obsolete or fabricated reminder even within
 // the active guest scope. Use the actual task from the committed QA database.
 const task=(await store(page)).tasks.find(t=>t.title===title);
 assert.ok(task);
 await assert.rejects(invoke(page,'native_notify',{scope:'guest',taskId:task.id,at:'2000-01-01T00:00',title:'stale QA reminder'}),/reminder no longer valid/);
 pass('native notification IPC rejects stale reminder from committed SQLite task');
 // This tests actual OS delivery while the Activity is in the background,
 // not force-stop, reboot, Doze, or a physical device. Use a fresh alarm ID.
 const fireId=1000000043;
 const fireAt=Date.now()+30000;
 const fireAccepted=await invoke(page,'plugin:notification|batch',{notifications:[alarmNotification(fireId,fireAt)]});
 assert.ok(Array.isArray(fireAccepted)&&fireAccepted.includes(fireId));
 await retry(async()=>assert.ok((await invoke(page,'plugin:notification|get_pending')).some(r=>r.id===fireId)));
 adb('shell','input','keyevent','3');
 await retry(()=>{const focus=adb('shell','dumpsys','window').split('\n').find(line=>line.includes('mCurrentFocus='))||'';assert.ok(focus&&!focus.includes(pkg+'/'),'TODO did not move to background')},10000);
 assert.ok(Date.now()<fireAt,'background transition exceeded alarm deadline');
 await retry(()=>{
  const dump=adb('shell','dumpsys','notification');
  const record=dump.split('\n').find(line=>line.includes('NotificationRecord(')&&line.includes(pkg)&&new RegExp('\\bid='+fireId+'\\b').test(line));
  assert.ok(record,'scheduled alarm not present in Android system notification records');
  writeFileSync(out+'/scheduled-notification.txt',record.trim()+'\n');
 },90000);
 pass('scheduled notification actually appears in OS records while Activity is backgrounded');
 launch();await waitForAppFocus();
 writeFileSync(out+'/result.json',JSON.stringify({status:'pass',reports,limitations:['x86_64 emulator, not ARM64 physical device','no authenticated cloud or WorkManager network test','reboot, force-stop alarm behavior and Doze not tested']},null,2));
}catch(e){
 writeFileSync(out+'/result.json',JSON.stringify({status:'fail',reports,error:String(e)},null,2));
 try{screenshot('failure')}catch{}
 try{writeFileSync(out+'/window-focus.txt',adb('shell','dumpsys','window'))}catch{}
 try{writeFileSync(out+'/android-runtime-log.txt',adb('logcat','-d','-s','AndroidRuntime:E'))}catch{}
 throw e;
}finally{
 await browser?.close().catch(()=>{});
 try{adb('forward','--remove','tcp:9222')}catch{}
}
