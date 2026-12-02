import {test,expect} from '@playwright/test';
import {initialState,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const qa=process.env.TODO_HABIT_QUANTITY_QA==='1';
async function seed(page,state){await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},state);await page.goto('/');await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click()}
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
test('暂停归档恢复保留记录并从每日规划移除',async({page})=>{
 const today=dayKey(),yesterday=shiftDay(today,-1),s=initialState();s.habits=[{id:'h',name:'生命周期阅读',days:[yesterday],weeklyGoal:7,includeInPlan:true}];await seed(page,s);
 const pause=page.getByRole('button',{name:'暂停习惯',exact:true});
 if(!qa){await expect(pause).toHaveCount(0);return}
 await page.locator(".habit-management summary").click();await pause.click();await expect.poll(async()=>(await snapshot(page)).habits[0].lifecycle?.at(-1)?.status).toBe('paused');
 await expect(page.locator('.habit-row')).toHaveCount(0);
 await page.locator('.rail').getByRole('button',{name:'每日规划',exact:true}).click();
 await expect(page.getByRole('region',{name:'规划习惯'})).toHaveCount(0);
 await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'习惯状态筛选'}),'paused');
 await expect(page.locator('.habit-row').getByRole('button',{name:today+' 生命周期阅读'})).toBeDisabled();
 await page.locator('.habit-management summary').click();await page.getByRole('button',{name:'归档习惯',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'习惯状态筛选'}),'archived');
 await page.locator('.habit-management summary').click();await expect(page.getByRole('button',{name:'恢复习惯'})).toBeVisible();
 await page.reload();await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'习惯状态筛选'}),'archived');
 await page.getByRole('button',{name:'月度记录'}).click();await expect(page.getByRole('dialog',{name:'生命周期阅读 · 月度记录'})).toBeVisible();await page.keyboard.press('Escape');
 await page.locator('.habit-management summary').click();await page.getByRole('button',{name:'恢复习惯'}).click();
 await chooseOption(page.getByRole('combobox',{name:'习惯状态筛选'}),'active');
 await expect(page.locator('.habit-row')).toBeVisible();
 expect((await snapshot(page)).habits[0].days).toEqual([yesterday]);
 await page.locator('.rail').getByRole('button',{name:'每日规划',exact:true}).click();
 await expect(page.getByRole('region',{name:'规划习惯'})).toBeVisible();
});
test('习惯提醒配置、实际扫描、刷新去重与独立通知记录',async({page})=>{
 test.skip(!qa,'隔离QA才允许习惯提醒');
 const today=dayKey(),s=initialState();s.habits=[{id:'h',name:'提醒阅读',days:[],weeklyGoal:7}];await seed(page,s);
 await page.locator('.habit-management summary').click();await page.getByRole('button',{name:'习惯提醒',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'提醒阅读 · 习惯提醒'});
 await dialog.getByLabel('习惯提醒时间').fill('00:00');
 await dialog.getByRole('button',{name:'保存提醒'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].habitReminder?.sentOn).toBe(today);
 await expect.poll(async()=>(await snapshot(page)).notifications.filter(n=>n.habitId==='h').length).toBe(1);
 await page.reload();await page.locator('.rail').getByRole('button',{name:'提醒',exact:true}).click();
 const history=page.getByRole('dialog',{name:'提醒记录'});
 await expect(history.getByText('习惯：提醒阅读',{exact:true})).toBeVisible();
 await expect(history.getByRole('button',{name:'打开任务'})).toHaveCount(0);
 await expect(history.getByRole('button',{name:'稍后 5 分钟'})).toHaveCount(0);
 expect((await snapshot(page)).notifications.filter(n=>n.habitId==='h').length).toBe(1);
 await page.screenshot({path:'test-results/habit-lifecycle-reminder.png',animations:'disabled'});
});
