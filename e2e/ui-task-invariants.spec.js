import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
test('永久删除只作用于回收站记录，立即清理关系且不可通过撤销复活',async({page})=>{
 const day=dayKey(),state=initialState(),deleted={...newTask('已删除父任务','inbox',day,'parent'),deletedAt:new Date().toISOString()},child={...newTask('关联子任务','inbox',day,'child'),parentId:'parent',dependsOn:['parent']};
 state.tasks=[deleted,child];await page.addInitScript(s=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},state);
 await page.goto('/');await page.getByRole('textbox',{name:'新任务名称'}).fill('删除前操作');await page.getByRole('button',{name:'添加',exact:true}).click();await expect(page.locator('.task-body').filter({hasText:'删除前操作'})).toBeVisible();
 await page.locator('.nav-row').filter({hasText:'回收站'}).click();await page.locator('.task-body').filter({hasText:'已删除父任务'}).click({button:'right'});
 const confirmed=page.waitForEvent('dialog').then(async d=>{const msg=d.message();await d.accept();expect(msg).toContain('清除当前撤销与重做历史')});
 await page.getByRole('menuitem',{name:'永久删除'}).click();await confirmed;
 const disk=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 await expect.poll(async()=> (await disk()).some(t=>t.id==='parent')).toBe(false);
 const saved=(await disk()).find(t=>t.id==='child');expect(saved.parentId).toBeNull();expect(saved.dependsOn).toEqual([]);
 await page.keyboard.press('ControlOrMeta+z');expect((await disk()).some(t=>t.id==='parent')).toBe(false);
 await page.reload();expect((await disk()).find(t=>t.id==='child').parentId).toBeNull();await expect(page.getByText('无法读取本地数据',{exact:false})).toHaveCount(0);
});
test('重复系列已有活动实例时拒绝恢复旧待办，但普通删除仍可恢复',async({page})=>{
 const day=dayKey(),state=initialState(),deletedAt=new Date().toISOString();
 state.tasks=[{...newTask('旧系列待办','inbox',day,'old'),repeat:'daily',deletedAt},{...newTask('当前系列待办','inbox',day,'live'),repeat:'daily',seriesId:'old',previousId:'old',occurrenceIndex:2},{...newTask('普通已删除任务','inbox',day,'ordinary'),deletedAt}];
 await page.addInitScript(s=>localStorage.setItem('todo-workbench-v1',JSON.stringify(s)),state);await page.goto('/');await page.locator('.nav-row').filter({hasText:'回收站'}).click();
 await page.locator('.task-body').filter({hasText:'旧系列待办'}).click({button:'right'});await page.getByRole('menuitem',{name:'恢复任务'}).click();await expect(page.locator('.toast')).toContainText('已有活动待办');
 await expect(page.locator('.task-body').filter({hasText:'旧系列待办'})).toBeVisible();
 await page.locator('.task-body').filter({hasText:'普通已删除任务'}).click({button:'right'});await page.getByRole('menuitem',{name:'恢复任务'}).click();
 await expect(page.locator('.toast')).toHaveText('任务已恢复');await expect(page.locator('.task-body').filter({hasText:'普通已删除任务'})).toHaveCount(0);
 const rows=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);expect(rows.find(t=>t.id==='old').deletedAt).toBe(deletedAt);expect(rows.find(t=>t.id==='ordinary').deletedAt).toBeNull();
});
