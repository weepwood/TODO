import {test,expect} from '@playwright/test';
import {initialState,newTask} from '../src/domain.js';
test('重复任务跨支持日期上限时保留有效提醒，保存与重载不损坏',async({page})=>{
 const s=initialState(),t={...newTask('日期上限任务','inbox','9998-12-30','boundary'),repeat:'daily',reminderAt:'9998-12-31T09:00',extraReminders:[{id:'a',at:'9998-12-31T10:00',sentAt:null},{id:'b',at:'9998-12-30T12:00',sentAt:null}]};s.tasks=[t];
 await page.addInitScript(s=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},s);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();
 await page.getByRole('button',{name:'完成 日期上限任务',exact:true}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 await expect.poll(async()=> (await read()).length).toBe(2);
 const next=(await read()).find(t=>t.status==='pending');expect(next.date).toBe('9998-12-31');expect(next.reminderAt).toBe('');expect(next.extraReminders.map(r=>r.at)).toEqual(['9998-12-31T12:00']);
 await page.reload();await page.locator('[data-view-key=inbox]').click();await expect(page.getByRole('button',{name:'完成 日期上限任务',exact:true})).toBeVisible();await expect(page.getByText('无法读取本地数据',{exact:false})).toHaveCount(0);
 await page.getByRole('button',{name:'完成 日期上限任务',exact:true}).click();await expect.poll(async()=> (await read()).filter(t=>t.status==='completed').length).toBe(2);expect((await read()).length).toBe(2);
});
