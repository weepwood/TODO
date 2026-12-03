import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
for(const fail of [false,true])test('SQLite完整恢复必须等待实际落盘 '+(fail?'失败':'成功'),async({page})=>{
 const old={...initialState(),tasks:[newTask('原始磁盘任务','inbox',dayKey(),'original')]},restored={...initialState(),tasks:[newTask('恢复候选任务','inbox',dayKey(),'restored')]};
 await page.addInitScript(({old,restored,fail})=>{window.isTauri=true;localStorage.setItem('test-sqlite-guest',JSON.stringify({'todo-workbench-v1':JSON.stringify(old)}));window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{if(cmd==='native_load_store')return localStorage.getItem('test-sqlite-'+args.scope);if(cmd==='native_load')return null;if(cmd==='native_list_backups')return [{saved_at:1760000000,bytes:1234}];if(cmd==='native_read_backup')return JSON.stringify(restored);if(cmd==='native_search')return [];if(cmd==='native_write_store'){const data=JSON.parse(JSON.parse(args.store)['todo-workbench-v1']);if(data.tasks.some(t=>t.id==='restored')&&!window.allowRestore){window.restoreStarted=true;await new Promise(r=>window.releaseRestore=r);if(fail)throw Error('模拟恢复落盘失败');window.allowRestore=true}localStorage.setItem('test-sqlite-'+args.scope,args.store);return null}return null}}},{old,restored,fail});
 await page.goto('/');await expect(page.locator('.task-body').filter({hasText:'原始磁盘任务'})).toBeVisible();await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'SQLite 备份历史',exact:true}).click();await page.getByRole('button',{name:'恢复',exact:true}).click();await page.getByRole('dialog',{name:'确认恢复工作空间'}).getByRole('button',{name:'确认恢复',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.restoreStarted)).toBe(true);
 const disk=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('test-sqlite-guest'))['todo-workbench-v1']).tasks.map(t=>t.id));expect(await disk()).toEqual(['original']);await expect(page.locator('.toast')).toHaveText('恢复数据正在保存…');await page.evaluate(()=>window.releaseRestore());
 if(fail){await expect(page.locator('.toast')).toHaveText('恢复数据尚未持久化，请重试保存或导出');expect(await disk()).toEqual(['original']);await expect(page.getByText(/SQLite 保存失败：/)).toBeVisible();await page.evaluate(()=>window.allowRestore=true);await page.getByRole('button',{name:'重试保存'}).click()}else await expect(page.locator('.toast')).toHaveText('数据已恢复');
 await expect.poll(disk).toEqual(['restored']);await expect(page.locator('.task-body').filter({hasText:'恢复候选任务'})).toBeVisible();const prior=await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('test-sqlite-guest'))['todo-workbench-backup']).tasks.map(t=>t.id));expect(prior).toEqual(['original']);
});

test('异常计时器导入被拒绝且不替换原有工作空间',async({page})=>{
 const s={...initialState(),tasks:[newTask('原始任务','inbox',dayKey(),'original')]};await page.addInitScript(d=>localStorage.setItem('todo-workbench-v1',JSON.stringify(d)),s);await page.goto('/');await expect(page.locator('.task-body').filter({hasText:'原始任务'})).toBeVisible();const prior=await page.evaluate(()=>localStorage.getItem('todo-workbench-v1'));await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'本地数据',exact:true}).click();const corrupt={...s,timer:{mode:'focus',elapsed:0,target:60,startedAt:-1e20,createdAt:'2026-01-01T00:00:00Z',taskId:null}};await page.locator('input[type=file][accept=".json,application/json"]').first().setInputFiles({name:'corrupt.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(corrupt))});await expect(page.locator('.toast')).toHaveText('导入失败：计时器无效');await expect(page.getByRole('dialog',{name:'确认恢复工作空间'})).toHaveCount(0);expect(await page.evaluate(()=>localStorage.getItem('todo-workbench-v1'))).toBe(prior);
});

for(const mode of ['corrupt-legacy','backup-only','invalid-sqlite','empty-sqlite'])test('原生迁移拒绝损坏或缺失主数据并可导出原始备份 '+mode,async({page})=>{
 const backup=JSON.stringify({...initialState(),tasks:[newTask('可恢复任务','inbox',dayKey(),'backup')]});
 await page.addInitScript(({mode,backup})=>{
  window.isTauri=true;window.migrationWrites=0;localStorage.setItem('todo-workbench-backup',backup);localStorage.setItem('unrelated-secret','must-not-export');
  if(mode==='corrupt-legacy')localStorage.setItem('todo-workbench-v1','{');
  window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
   if(cmd==='native_load_store')return mode==='invalid-sqlite'?'null':mode==='empty-sqlite'?'':null;
   if(cmd==='native_load')return null;
   if(cmd==='native_write_store'){window.migrationWrites++;return null}
   return null
  }};
 },{mode,backup});
 await page.goto('/');await expect(page.getByRole('heading',{name:'SQLite 读取失败'})).toBeVisible();
 expect(await page.evaluate(()=>window.migrationWrites)).toBe(0);
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出原始恢复数据'}).click();const file=await download;
 const {readFile}=await import('node:fs/promises');const payload=JSON.parse(await readFile(await file.path(),'utf8'));
 expect(payload.legacyStore['todo-workbench-backup']).toBe(backup);expect(payload.legacyStore['unrelated-secret']).toBeUndefined();
 expect(payload.sqliteStore).toBe(mode==='invalid-sqlite'?'null':mode==='empty-sqlite'?'':null);
 expect(await page.evaluate(()=>localStorage.getItem('todo-workbench-backup'))).toBe(backup);
 expect(await page.evaluate(()=>window.migrationWrites)).toBe(0);
});

for(const raw of [null,''])test('Web主记录缺失或为空时保留备份直到用户确认恢复 '+String(raw),async({page})=>{
 const backup=JSON.stringify({...initialState(),tasks:[newTask('备份中的任务','inbox',dayKey(),'backup')]});
 await page.addInitScript(({backup,raw})=>{localStorage.setItem('todo-workbench-backup',backup);if(raw===null)localStorage.removeItem('todo-workbench-v1');else localStorage.setItem('todo-workbench-v1',raw)},{backup,raw});
 await page.goto('/');await expect(page.getByRole('alert').filter({hasText:'无法读取本地数据'})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('todo-workbench-v1'))).toBe(raw);
 await page.getByRole('button',{name:'数据管理',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'本地数据',exact:true}).click();
 await page.getByRole('button',{name:'恢复自动备份',exact:true}).click();await page.getByRole('dialog',{name:'确认恢复工作空间'}).getByRole('button',{name:'确认恢复',exact:true}).click();
 await expect(page.locator('.task-body').filter({hasText:'备份中的任务'})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('todo-workbench-backup'))).toBe(backup);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks[0].id)).toBe('backup');
 if(raw==='')expect(await page.evaluate(()=>localStorage.getItem('todo-workbench-backup-corrupt'))).toBe('');
});

test('恢复前必须保护未持久化的Web草稿，重试保存后才允许确认',async({page})=>{
 const original={...initialState(),tasks:[newTask('旧主记录','inbox',dayKey(),'old')]},backup={...initialState(),tasks:[newTask('恢复任务','inbox',dayKey(),'restore')]};
 await page.addInitScript(({original,backup})=>{
  localStorage.setItem('todo-workbench-v1',JSON.stringify(original));localStorage.setItem('todo-workbench-backup',JSON.stringify(backup));localStorage.setItem('todo-workbench-backup-at',String(Date.now()));
  const set=Storage.prototype.setItem;window.failDraft=false;
  Storage.prototype.setItem=function(key,value){if(window.failDraft&&key==='todo-workbench-v1'&&JSON.parse(value).tasks.some(t=>t.title==='未保存草稿'))throw new DOMException('injected quota','QuotaExceededError');return set.call(this,key,value)};
 },{original,backup});
 await page.goto('/');await page.evaluate(()=>window.failDraft=true);
 await page.getByRole('textbox',{name:'新任务名称'}).fill('未保存草稿');await page.getByRole('button',{name:'添加',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'当前修改尚未保存'})).toBeVisible();
 await page.getByRole('button',{name:'数据管理',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'本地数据',exact:true}).click();await page.getByRole('button',{name:'恢复自动备份',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'确认恢复工作空间'});await confirm.getByRole('button',{name:'确认恢复',exact:true}).click();await expect(confirm).toBeVisible();await expect(page.locator('.toast')).toHaveText('请先完成当前保存或导出数据');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.map(t=>t.id))).toEqual(['old']);
 await confirm.getByRole('button',{name:'关闭',exact:true}).click();await expect(page.locator('.task-body').filter({hasText:'未保存草稿'})).toBeVisible();
 await page.evaluate(()=>window.failDraft=false);await page.getByRole('button',{name:'重试保存',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'当前修改尚未保存'})).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.some(t=>t.title==='未保存草稿'))).toBe(true);
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'本地数据',exact:true}).click();await page.getByRole('button',{name:'恢复自动备份',exact:true}).click();await confirm.getByRole('button',{name:'确认恢复',exact:true}).click();
 await expect(page.locator('.task-body').filter({hasText:'恢复任务'})).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-backup')).tasks.some(t=>t.title==='未保存草稿'))).toBe(true);
});
