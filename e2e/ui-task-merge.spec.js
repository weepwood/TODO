import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
const qa=process.env.TODO_TASK_MERGE_QA==='1';
test('预览、取消、合并、回收站及单步撤销',async({page})=>{
 const s=initialState();s.tasks=[{...newTask('主任务','inbox',dayKey(),'a'),notes:'主备注'},{...newTask('来源任务','inbox',dayKey(),'b'),notes:'来源备注',checklist:[{id:'c',text:'检查项',done:true}]}];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();
 await page.locator('[data-row-id=a] .task-body').click();await page.locator('[data-row-id=b] .task-body').click({modifiers:['Shift']});
 const trigger=page.getByRole('button',{name:'合并任务',exact:true});
 if(!qa){await expect(trigger).toHaveCount(0);return}
 await trigger.click();const dialog=page.getByRole('dialog',{name:'合并任务'});
 const confirm=dialog.getByRole('button',{name:'合并并移入回收站'});
 await expect(confirm).toBeEnabled();
 await dialog.getByRole('button',{name:'取消',exact:true}).click();await expect(page.locator('[data-row-id]')).toHaveCount(2);await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
 await trigger.click();await expect(confirm).toBeEnabled();
 await page.screenshot({path:'test-results/task-merge.png',animations:'disabled'});
 await confirm.click();await expect(dialog).toHaveCount(0);await expect(page.locator('[data-row-id]')).toHaveCount(1);
 const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
 await expect.poll(async()=>(await snapshot()).tasks[1].deletedAt).not.toBeNull();
 const after=await snapshot();expect(after.tasks[0].notes).toContain('来源备注');expect(after.tasks[0].checklist[0].done).toBe(true);expect(after.tasks[1].notes).toBe('来源备注');
 await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('[data-row-id]')).toHaveCount(2);
 await expect.poll(async()=>(await snapshot()).tasks[1].deletedAt).toBeNull();expect((await snapshot()).tasks[0].notes).toBe('主备注');
});
test('有独立提醒的来源任务禁止合并',async({page})=>{
 test.skip(!qa,'隔离QA');const s=initialState();s.tasks=[newTask('主','inbox',dayKey(),'a'),{...newTask('提醒来源','inbox',dayKey(),'b'),reminderAt:'2099-01-01T09:00'}];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();await page.locator('[data-row-id=a] .task-body').click();await page.locator('[data-row-id=b] .task-body').click({modifiers:['Shift']});
 await page.getByRole('button',{name:'合并任务',exact:true}).click();
 await expect(page.getByText('提醒来源：有独立时间安排或提醒')).toBeVisible();await expect(page.getByRole('button',{name:'合并并移入回收站'})).toBeDisabled();
});
test('本机附件阻止合并，关闭功能开关隐藏入口',async({page})=>{
 test.skip(!qa,'隔离QA');const s=initialState();s.tasks=[newTask('主','inbox',dayKey(),'a'),newTask('附件来源','inbox',dayKey(),'b')];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();
 await page.evaluate(()=>new Promise((resolve,reject)=>{const q=indexedDB.open('todo-local-attachments-v1',1);q.onupgradeneeded=()=>{const s=q.result.createObjectStore('files',{keyPath:'id'});s.createIndex('scope','scope');s.createIndex('task',['scope','taskId'])};q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction('files','readwrite');tx.objectStore('files').put({id:'qa-file',scope:'guest',taskId:'b',name:'test.txt',size:1,createdAt:new Date().toISOString(),blob:new Blob(['x'])});tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)}}));
 await page.locator('[data-row-id=a] .task-body').click();await page.locator('[data-row-id=b] .task-body').click({modifiers:['Shift']});
 await page.getByRole('button',{name:'合并任务',exact:true}).click();
 await expect(page.getByText('附件来源：有本机附件')).toBeVisible();await expect(page.getByRole('button',{name:'合并并移入回收站'})).toBeDisabled();
 await page.getByRole('button',{name:'取消',exact:true}).click();
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'功能管理'}).click();await page.getByRole('switch',{name:'显示任务合并'}).click();await page.keyboard.press('Escape');
 await expect(page.getByRole('button',{name:'合并任务',exact:true})).toHaveCount(0);
});
